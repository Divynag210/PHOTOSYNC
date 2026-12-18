const { withAppBuildGradle } = require('expo/config-plugins')

// The default CMake 3.22 ships a ninja that stops at Windows' 260-character path limit, which the
// generated C++ object paths exceed. 3.31 honours the LongPathsEnabled system setting.
const CMAKE = '3.31.6'

module.exports = (config) =>
  withAppBuildGradle(config, (config) => {
    const block = `\nandroid.externalNativeBuild.cmake.version = "${CMAKE}"\n`
    if (!config.modResults.contents.includes(block)) config.modResults.contents += block
    return config
  })
