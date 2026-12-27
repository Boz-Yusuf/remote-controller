package com.devyusuf.tvsocket

import android.os.Build
import android.os.ParcelFileDescriptor
import android.system.Os
import android.system.OsConstants
import android.util.Log
import java.net.InetAddress
import java.net.Socket
import java.net.SocketAddress
import javax.net.SocketFactory

/**
 * TV'nin [unacknowledgedDataTimeoutMs] içinde almadığı veriyi bekletmek yerine bağlantıyı düşüren
 * soketler üretir. Böylece uzun bir kesintide biriken tuşlar, ağ dönünce topluca gitmez.
 *
 * Android 8'den eski sürümlerde bu ayar yoktur, orada kopmayı yalnızca ping fark eder.
 */
internal class TvSocketFactory(private val unacknowledgedDataTimeoutMs: Int) : SocketFactory() {
  override fun createSocket(): Socket = object : Socket() {
    override fun connect(endpoint: SocketAddress?, timeout: Int) {
      super.connect(endpoint, timeout)
      limitUnacknowledgedData(this)
    }
  }

  private fun limitUnacknowledgedData(socket: Socket) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    try {
      // Tanıtıcı bir kopyadır, kapatılması soketi etkilemez. Ayar ikisinde de geçerlidir.
      ParcelFileDescriptor.fromSocket(socket).use { descriptor ->
        Os.setsockoptInt(
          descriptor.fileDescriptor,
          OsConstants.IPPROTO_TCP,
          OsConstants.TCP_USER_TIMEOUT,
          unacknowledgedDataTimeoutMs,
        )
      }
    } catch (error: Exception) {
      // Bağlantı kullanılabilir, kopma yalnızca ping ile fark edilir.
      Log.w(TAG, "Soket süresi ayarlanamadı: ${error.javaClass.simpleName}")
    }
  }

  // OkHttp yalnızca bağlanmamış soket ister.
  override fun createSocket(host: String?, port: Int): Socket = unsupported()

  override fun createSocket(host: String?, port: Int, localHost: InetAddress?, localPort: Int): Socket =
    unsupported()

  override fun createSocket(host: InetAddress?, port: Int): Socket = unsupported()

  override fun createSocket(
    address: InetAddress?,
    port: Int,
    localAddress: InetAddress?,
    localPort: Int,
  ): Socket = unsupported()

  private fun unsupported(): Nothing =
    throw UnsupportedOperationException("Yalnızca bağlanmamış soket üretilir")

  private companion object {
    const val TAG = "TvSocket"
  }
}
