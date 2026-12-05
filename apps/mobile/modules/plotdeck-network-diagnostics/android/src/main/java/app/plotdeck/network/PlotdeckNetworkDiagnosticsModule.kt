package app.plotdeck.network

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.net.InetSocketAddress
import java.net.Socket
import java.time.Instant

/** DNS-SD only. HTTP OPTIONS * is sent only to a resolved, plotter-named HTTP advertisement. */
class PlotdeckNetworkDiagnosticsModule : Module() {
  private val lock = Any()
  private var active = false
  private var nsd: NsdManager? = null
  private var network: Network? = null
  private val listeners = mutableListOf<NsdManager.DiscoveryListener>()
  private val sockets = mutableSetOf<Socket>()
  private val seenTypes = mutableSetOf<String>()

  override fun definition() = ModuleDefinition {
    Name("PlotdeckNetworkDiagnostics")
    Events("onDiscovery")
    AsyncFunction("start") { start() }
    AsyncFunction("stop") { stop() }
    OnActivityEntersBackground { stop() }
    OnDestroy { stop() }
  }

  private fun emit(event: Map<String, Any?>) {
    if (synchronized(lock) { active }) sendEvent("onDiscovery", event + ("at" to Instant.now().toString()))
  }

  private fun start() {
    stop()
    val context = appContext.reactContext ?: return
    val connectivity = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    val wifi = connectivity.allNetworks.firstOrNull {
      connectivity.getNetworkCapabilities(it)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
    }
    synchronized(lock) { active = true; network = wifi }
    emit(mapOf("kind" to "association", "connected" to (wifi != null),
      "evidence" to if (wifi == null) "No Wi-Fi transport observed" else "Wi-Fi transport available"))
    if (wifi == null) return
    nsd = context.getSystemService(Context.NSD_SERVICE) as NsdManager
    browse("_services._dns-sd._udp.", true)
  }

  private fun browse(type: String, typeQuery: Boolean) {
    val manager = nsd ?: return
    val listener = object : NsdManager.DiscoveryListener {
      override fun onDiscoveryStarted(serviceType: String) {}
      override fun onDiscoveryStopped(serviceType: String) {}
      override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
        emit(mapOf("kind" to "error", "evidence" to "DNS-SD browse failed: $errorCode"))
        try { manager.stopServiceDiscovery(this) } catch (_: Exception) {}
      }
      override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}
      override fun onServiceLost(serviceInfo: NsdServiceInfo) {}
      override fun onServiceFound(serviceInfo: NsdServiceInfo) {
        if (!synchronized(lock) { active }) return
        if (typeQuery) {
          val found = serviceInfo.serviceName
          if (found.matches(Regex("^_[A-Za-z0-9-]+\\._(?:tcp|udp)\\.?$")) && synchronized(lock) { seenTypes.add(found) }) {
            browse(if (found.endsWith('.')) found else "$found.", false)
          }
        } else {
          val name = serviceInfo.serviceName
          if (!name.contains(Regex("garmin|echomap|uhd2", RegexOption.IGNORE_CASE))) return
          manager.resolveService(serviceInfo, object : NsdManager.ResolveListener {
            override fun onResolveFailed(info: NsdServiceInfo, errorCode: Int) {}
            override fun onServiceResolved(info: NsdServiceInfo) {
              if (!synchronized(lock) { active }) return
              val id = "${info.serviceName}|${info.serviceType}"
              emit(mapOf("kind" to "advertised", "id" to id, "name" to info.serviceName,
                "serviceType" to info.serviceType, "evidence" to "DNS-SD advertisement resolved"))
              if (info.serviceType.trimEnd('.').equals("_http._tcp", true)) probeHttp(info, id)
            }
          })
        }
      }
    }
    synchronized(lock) { if (active) listeners.add(listener) else return }
    try { manager.discoverServices(type, NsdManager.PROTOCOL_DNS_SD, listener) }
    catch (error: Exception) { emit(mapOf("kind" to "error", "evidence" to "DNS-SD unavailable: ${error.javaClass.simpleName}")) }
  }

  private fun probeHttp(info: NsdServiceInfo, id: String) {
    val wifi = synchronized(lock) { network } ?: return
    Thread({
      val socket = wifi.socketFactory.createSocket()
      synchronized(lock) { if (active) sockets.add(socket) else { socket.close(); return@Thread } }
      try {
        socket.connect(InetSocketAddress(info.host, info.port), 1500)
        socket.soTimeout = 1500
        // OPTIONS * has no resource path or application API; only read the status line.
        socket.getOutputStream().write("OPTIONS * HTTP/1.0\r\n\r\n".toByteArray(Charsets.US_ASCII))
        val line = socket.getInputStream().bufferedReader().readLine() ?: return@Thread
        if (line.matches(Regex("^HTTP/1\\.[01] [1-5][0-9][0-9].*"))) {
          emit(mapOf("kind" to "response", "id" to id, "evidence" to line.take(80)))
        }
      } catch (_: Exception) { /* no response stays unknown */ }
      finally { synchronized(lock) { sockets.remove(socket) }; try { socket.close() } catch (_: Exception) {} }
    }, "plotdeck-dns-sd-http").start()
  }

  private fun stop() {
    val manager: NsdManager?
    val oldListeners: List<NsdManager.DiscoveryListener>
    val oldSockets: List<Socket>
    synchronized(lock) {
      active = false
      manager = nsd
      oldListeners = listeners.toList()
      oldSockets = sockets.toList()
      listeners.clear(); sockets.clear(); seenTypes.clear(); network = null; nsd = null
    }
    oldSockets.forEach { try { it.close() } catch (_: Exception) {} }
    oldListeners.forEach { try { manager?.stopServiceDiscovery(it) } catch (_: Exception) {} }
  }
}
