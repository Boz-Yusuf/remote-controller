package com.devyusuf.tvsocket

import java.io.IOException
import java.net.ProtocolException
import java.net.Proxy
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
     * [cause] yalnızca hata sınıfının adıdır: hata metni adresi ve token'ı içerebilir.
     */
    fun onClose(reason: CloseReason, cause: String?)
  }

  private val trustManager = DeviceTrustManager(expectedFingerprint)
  private val finished = AtomicBoolean(false)

  @Volatile
  private var opened = false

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

  fun close() {
    finished.set(true)
    if (opened) webSocket?.close(NORMAL_CLOSURE, null) else webSocket?.cancel()
  }

  private fun finish(reason: CloseReason, cause: String?) {
    if (finished.compareAndSet(false, true)) listener.onClose(reason, cause)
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
          finish(CloseReason.CERTIFICATE, null)
        }
        else -> listener.onOpen(fingerprint)
      }
    }

    override fun onMessage(webSocket: WebSocket, text: String) {
      if (!finished.get()) listener.onMessage(text)
    }

    override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
      webSocket.close(NORMAL_CLOSURE, null)
      finish(CloseReason.CLOSED, null)
    }

    override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
      finish(closeReasonOf(t), t.javaClass.simpleName)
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
    const val NORMAL_CLOSURE = 1000

    // İş parçacıkları bağlantılar arasında paylaşılır, sertifika ayarları paylaşılmaz.
    val baseClient: OkHttpClient = OkHttpClient.Builder()
      // Adres ve sertifika el sıkışması dahil soketin açılma süresi. Açıldıktan sonra uygulanmaz.
      .callTimeout(5, TimeUnit.SECONDS)
      .pingInterval(10, TimeUnit.SECONDS)
      .proxy(Proxy.NO_PROXY)
      .followRedirects(false)
      .followSslRedirects(false)
      .retryOnConnectionFailure(false)
      .build()
  }
}
