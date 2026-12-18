package expo.modules.localaddresses

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.net.Inet4Address
import java.net.NetworkInterface

/**
 * Every private IPv4 address of this phone. The system's "active network" is not enough: while the
 * phone is a hotspot or tethers over USB, the PC is on an interface that is not the active one.
 */
class LocalAddressesModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LocalAddresses")

    Function("get") {
      NetworkInterface.getNetworkInterfaces().toList()
        .filter { it.isUp && !it.isLoopback }
        .flatMap { it.inetAddresses.toList() }
        .filter { it is Inet4Address && it.isSiteLocalAddress }
        .mapNotNull { it.hostAddress }
    }
  }
}
