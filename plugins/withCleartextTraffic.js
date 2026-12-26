const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

// TV'ler cihaz bilgisini şifresiz http ile verir. Android bu izni IP aralığına göre
// sınırlayamadığı için tüm uygulamaya açılır. Yerel ağ sınırı src/adapters/findDevice.ts içindedir.
module.exports = function withCleartextTraffic(config) {
  return withAndroidManifest(config, (config) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
    application.$['android:usesCleartextTraffic'] = 'true';
    return config;
  });
};
