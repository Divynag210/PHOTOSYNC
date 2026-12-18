const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins')

// The app talks plain HTTP to the PC over Wi-Fi or hotspot. Android cannot limit that permission to private
// addresses, so src/lib/offer.ts does: no other address is accepted.
module.exports = (config) =>
  withAndroidManifest(config, (config) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults).$['android:usesCleartextTraffic'] = 'true'
    return config
  })
