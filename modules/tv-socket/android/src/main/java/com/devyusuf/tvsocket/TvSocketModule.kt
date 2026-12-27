package com.devyusuf.tvsocket

import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

class TvSocketModule : Module() {
  private val sockets = ConcurrentHashMap<Int, TvSocket>()

  /** Kapatılması istenmiş ama ağ soketi henüz kapanmamış olanlar. */
  private val closingSockets = ConcurrentHashMap<Int, TvSocket>()
  private val nextId = AtomicInteger(1)
  private var networkMonitor: LocalNetworkMonitor? = null

  override fun definition() = ModuleDefinition {
    Name("TvSocket")

    Events("onOpen", "onMessage", "onClose", "onNetworkAvailable")

    Function("connect") { url: String, fingerprint: String? ->
      // Kapanmakta olan eski bağlantı beklenmez, TV'ye aynı anda ikinci bir bağlantı açılmaz.
      cancelAll(closingSockets)
      val id = nextId.getAndIncrement()
      val socket = TvSocket(parseUrl(url), fingerprint, listenerFor(id))
      sockets[id] = socket
      socket.connect()
      return@Function id
    }

    Function("send") { id: Int, text: String ->
      return@Function sockets[id]?.send(text) ?: false
    }

    Function("close") { id: Int ->
      sockets.remove(id)?.let { socket ->
        closingSockets[id] = socket
        socket.close()
      }
      return@Function Unit
    }

    OnStartObserving("onNetworkAvailable") {
      val context = appContext.reactContext
      if (networkMonitor == null && context != null) {
        networkMonitor = LocalNetworkMonitor(context) { sendEvent("onNetworkAvailable") }
      }
      networkMonitor?.start()
    }

    OnStopObserving("onNetworkAvailable") {
      networkMonitor?.stop()
    }

    // Uygulama yeniden yüklenince açık veya kapanmakta olan soket kalmaz.
    OnDestroy {
      networkMonitor?.stop()
      cancelAll(sockets)
      cancelAll(closingSockets)
    }
  }

  private fun cancelAll(target: ConcurrentHashMap<Int, TvSocket>) {
    target.values.forEach { it.cancel() }
    target.clear()
  }

  private fun listenerFor(id: Int) = object : TvSocket.Listener {
    override fun onOpen(fingerprint: String) {
      sendEvent("onOpen", mapOf("id" to id, "fingerprint" to fingerprint))
    }

    override fun onMessage(text: String) {
      sendEvent("onMessage", mapOf("id" to id, "text" to text))
    }

    override fun onClose(reason: CloseReason, details: CloseDetails) {
      sockets.remove(id)
      sendEvent(
        "onClose",
        mapOf(
          "id" to id,
          "reason" to reason.value,
          "cause" to details.cause,
          "closeCode" to details.closeCode,
          "httpStatus" to details.httpStatus,
        ),
      )
    }

    override fun onReleased() {
      closingSockets.remove(id)
    }
  }

  /** Yalnızca şifreli adres kabul edilir. Adres token içerebildiği için hata metnine yazılmaz. */
  private fun parseUrl(url: String): HttpUrl {
    val httpUrl = if (url.startsWith("wss://")) {
      "https://${url.removePrefix("wss://")}".toHttpUrlOrNull()
    } else {
      null
    }
    return httpUrl ?: throw CodedException("ERR_TV_SOCKET_URL", "Soket adresi geçersiz", null)
  }
}
