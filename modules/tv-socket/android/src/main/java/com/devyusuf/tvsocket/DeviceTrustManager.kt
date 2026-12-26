package com.devyusuf.tvsocket

import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import javax.net.ssl.X509TrustManager

/**
 * TV'ler kendinden imzalı sertifika kullanır, bu yüzden sertifika zinciri yerine parmak izine bakılır.
 * Her bağlantı için ayrı oluşturulur, uygulamanın diğer bağlantılarını etkilemez.
 *
 * [expectedFingerprint] null ise (ilk bağlantı) sertifika kabul edilir ve [fingerprint] alanına yazılır.
 * Bu değeri kalıcı saymak, TV'de izin verilmesini bekleyen çağıranın işidir.
 */
internal class DeviceTrustManager(private val expectedFingerprint: String?) : X509TrustManager {
  @Volatile
  var fingerprint: String? = null
    private set

  @Volatile
  var rejected = false
    private set

  override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
    val certificate = chain?.firstOrNull()
    val actual = certificate?.let { sha256(it.encoded) }

    if (actual == null || (expectedFingerprint != null && actual != expectedFingerprint)) {
      rejected = true
      throw CertificateException("Sertifika kabul edilmedi")
    }
    fingerprint = actual
  }

  override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) {
    throw CertificateException("İstemci sertifikası desteklenmiyor")
  }

  override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()

  private fun sha256(bytes: ByteArray): String =
    MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
}
