package com.devyusuf.tvsocket

import android.util.Log
import java.io.IOException
import java.net.ProtocolException
import java.net.Proxy
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLException
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener

internal enum class CloseReason(val value: String) {
  /** TV bağlantıyı düzgün kapattı. */
  CLOSED("closed"),

  /** Açık bağlantı koptu veya TV ping'e cevap vermedi. */
  LOST("lost"),

  /** Bağlantı kurulamadı veya süresinde açılmadı. */
  UNREACHABLE("unreachable"),

  /** Sertifika beklenen parmak iziyle uyuşmadı. */
  CERTIFICATE("certificate"),
  UNKNOWN("unknown"),
}

/** Kapanmanın loglanabilir ayrıntısı. Hata metni ve TV'nin kapatma metni bilerek taşınmaz. */
internal class CloseDetails(
  /** Hata sınıfının adı. */
  val cause: String? = null,
  /** TV'nin gönderdiği WebSocket kapatma kodu. */
  val closeCode: Int? = null,
  /** TV WebSocket'e geçmeyi kabul etmediyse HTTP durum kodu. */
  val httpStatus: Int? = null,
)

/** Tek bir TV'ye tek bir WebSocket bağlantısı. Kapandıktan sonra yeniden kullanılmaz. */
internal class TvSocket(
  private val url: HttpUrl,
  expectedFingerprint: String?,
  private val listener: Listener,
) {
  interface Listener {
    fun onOpen(fingerprint: String)
    fun onMessage(text: String)

    /**
     * Bağlantı başına en fazla bir kez çağrılır. [close] çağrıldıysa hiç çağrılmaz.
     * [details] loglanabilir: hata metni adresi ve token'ı içerebildiği için yer almaz.
     */
    fun onClose(reason: CloseReason, details: CloseDetails)

    /** Ağ soketi tamamen kapandı. [close] veya [cancel] çağrıldıysa da bildirilir. */
    fun onReleased()
  }

  private val trustManager = DeviceTrustManager(expectedFingerprint)
  private val finished = AtomicBoolean(false)

  @Volatile
  private var opened = false

  @Volatile
  private var released = false

  @Volatile
  private var webSocket: WebSocket? = null

  fun connect() {
    val sslContext = SSLContext.getInstance("TLS").apply {
      init(null, arrayOf(trustManager), null)
    }
    val client = baseClient.newBuilder()
      .sslSocketFactory(sslContext.socketFactory, trustManager)
      // Sertifikadaki ad IP ile uyuşmaz. Kimliği parmak izi doğrular, burada yalnızca adres sınırlanır.
      .hostnameVerifier(HostnameVerifier { host, _ -> host == url.host })
      .build()

    webSocket = client.newWebSocket(Request.Builder().url(url).build(), socketListener)
  }

  /** Mesaj gönderim sırasına alındıysa true döner. TV'ye ulaştığı anlamına gelmez. */
  fun send(text: String): Boolean = !finished.get() && webSocket?.send(text) == true

  /**
   * Sıradaki tuşlar gidebilsin diye önce düzgün kapatır. TV cevap vermezse soket kısa süre sonra
   * zorla kesilir, OkHttp kendisi 60 saniye beklerdi. Süre burada tutulur, çünkü uygulama arka
   * plandayken JS zamanlayıcıları çalışmaz.
   */
  fun close() {
    if (!opened) {
      cancel()
      return
    }
    finished.set(true)
    webSocket?.close(NORMAL_CLOSURE, null)
    closeTimer.schedule(
      {
        if (!released) {
          Log.i(TAG, "TV kapatmaya cevap vermedi, soket zorla kapatılıyor")
          cancel()
        }
      },
      FORCE_CLOSE_DELAY_MS,
      TimeUnit.MILLISECONDS,
    )
  }

  /** Beklemeden keser. Gönderilmemiş mesajlar kaybolur. */
  fun cancel() {
    finished.set(true)
    webSocket?.cancel()
  }

  private fun release() {
    released = true
    listener.onReleased()
  }

  private fun finish(reason: CloseReason, details: CloseDetails = CloseDetails()) {
    if (finished.compareAndSet(false, true)) listener.onClose(reason, details)
  }

  private val socketListener = object : WebSocketListener() {
    override fun onOpen(webSocket: WebSocket, response: Response) {
      opened = true
      val fingerprint = trustManager.fingerprint
      when {
        // Bağlantı açılırken close() çağrılmış.
        finished.get() -> webSocket.cancel()
        fingerprint == null -> {
          webSocket.cancel()
          finish(CloseReason.CERTIFICATE)
        }
        else -> listener.onOpen(fingerprint)
      }
    }

    override fun onMessage(webSocket: WebSocket, text: String) {
      if (!finished.get()) listener.onMessage(text)
    }

    override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
      webSocket.close(NORMAL_CLOSURE, null)
      finish(CloseReason.CLOSED, CloseDetails(closeCode = code))
    }

    override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = release()

    override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
      val httpStatus = response?.code?.takeIf { it != SWITCHING_PROTOCOLS }
      finish(closeReasonOf(t), CloseDetails(cause = t.javaClass.simpleName, httpStatus = httpStatus))
      release()
    }
  }

  private fun closeReasonOf(error: Throwable): CloseReason = when {
    trustManager.rejected -> CloseReason.CERTIFICATE
    opened -> CloseReason.LOST
    error is SSLException || error is ProtocolException -> CloseReason.UNKNOWN
    error is IOException -> CloseReason.UNREACHABLE
    else -> CloseReason.UNKNOWN
  }

  private companion object {
    const val TAG = "TvSocket"
    const val FORCE_CLOSE_DELAY_MS = 1_000L
    const val NORMAL_CLOSURE = 1000
    const val SWITCHING_PROTOCOLS = 101

    /**
     * Cevapsız ping bir sonraki ping'de anlaşılır, yani kopma en geç iki aralıkta fark edilir.
     * Kısaltmak kopmayı erken gösterir ama yavaş cevap veren TV'de sağlam bağlantıyı da koparabilir.
     */
    const val PING_INTERVAL_SECONDS = 5L
    const val UNACKNOWLEDGED_DATA_TIMEOUT_MS = 5_000

    val closeTimer = Executors.newSingleThreadScheduledExecutor { task ->
      Thread(task, "TvSocketClose").apply { isDaemon = true }
    }

    // İş parçacıkları bağlantılar arasında paylaşılır, sertifika ayarları paylaşılmaz.
    val baseClient: OkHttpClient = OkHttpClient.Builder()
      // Adres ve sertifika el sıkışması dahil soketin açılma süresi. Açıldıktan sonra uygulanmaz.
      .callTimeout(5, TimeUnit.SECONDS)
      .pingInterval(PING_INTERVAL_SECONDS, TimeUnit.SECONDS)
      .socketFactory(TvSocketFactory(UNACKNOWLEDGED_DATA_TIMEOUT_MS))
      .proxy(Proxy.NO_PROXY)
      .followRedirects(false)
      .followSslRedirects(false)
      .retryOnConnectionFailure(false)
      .build()
  }
}
