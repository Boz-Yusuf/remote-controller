package com.devyusuf.tvsocket

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.util.Log

/**
 * Telefon Wi-Fi gibi yerel bir ağa geçince [onAvailable] çağırır. Yalnızca varsayılan ağa bakar:
 * soketler oradan açılır, Wi-Fi bağlansa da varsayılan olmadan TV'ye ulaşılamaz.
 *
 * Başlatıldığında zaten yerel bir ağ varsa onu da bildirir.
 */
internal class LocalNetworkMonitor(context: Context, private val onAvailable: () -> Unit) {
  private val connectivityManager = context.getSystemService(ConnectivityManager::class.java)

  // Bildirimler tek bir iş parçacığında sırayla gelir.
  private val callback = object : ConnectivityManager.NetworkCallback() {
    private var localNetwork: Network? = null

    override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
      // Sinyal gücü değişince de çağrılır, her ağ bir kez bildirilir.
      val isLocal = !capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
      val isNew = isLocal && network != localNetwork
      localNetwork = network.takeIf { isLocal }
      if (isNew) onAvailable()
    }

    override fun onLost(network: Network) {
      localNetwork = null
    }
  }

  private var started = false

  @Synchronized
  fun start() {
    if (started) return
    try {
      connectivityManager.registerDefaultNetworkCallback(callback)
      started = true
    } catch (error: RuntimeException) {
      // Kumanda yine çalışır, yalnızca ağ dönünce kendiliğinden bağlanmaz.
      Log.w(TAG, "Ağ izlenemiyor: ${error.javaClass.simpleName}")
    }
  }

  @Synchronized
  fun stop() {
    if (!started) return
    started = false
    connectivityManager.unregisterNetworkCallback(callback)
  }

  private companion object {
    const val TAG = "TvSocket"
  }
}
