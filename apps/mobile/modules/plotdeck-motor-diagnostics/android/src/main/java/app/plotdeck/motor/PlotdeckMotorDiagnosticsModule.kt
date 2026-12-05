package app.plotdeck.motor

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothSocket
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.UUID

/**
 * Non-actuating diagnostic plus the WP-05b bounded session-handshake probe. There is
 * deliberately no outputStream accessor, no general write method and no method that accepts
 * caller-supplied bytes: the ONLY bytes this module may ever transmit are the two fixed
 * handshake templates (50 04 00 00, and 50 04 14 00 + a 20-byte digest that JS draws verbatim
 * from the committed replay table docs/test-results/protocol-replay-table.json, which is never
 * hardcoded here). At most one Frame A and one Frame B per connection epoch. A successful
 * RFCOMM connection says nothing about motor authority.
 *
 * Lifecycle, received bytes and echoed template sends are reported through `onDiagnosticEvent`,
 * each tagged with the connection epoch and device address so JS can drop stale or foreign
 * events (src/motor/observations.ts). Phases: disconnected -> connecting -> connected-read-only
 * -> teardown -> disconnected; teardown always names its reason.
 */
class PlotdeckMotorDiagnosticsModule : Module() {
  private val lock = Any()
  private var socket: BluetoothSocket? = null
  private var address: String? = null
  private var service: String? = null
  private var phase = "disconnected"
  private var epoch = 0L
  private var bytesReceived = 0L
  private var bytesSent = 0L
  private var lastReceiveMs: Long? = null
  private var teardownReason: String? = null
  private var frameAEpoch: Long? = null
  private var frameBEpoch: Long? = null

  private val allowedServices = setOf(
    UUID.fromString("00001101-0000-1000-8000-00805f9b34fb"),
    UUID.fromString("00000000-deca-fade-deca-deafdecacaff")
  )

  override fun definition() = ModuleDefinition {
    Name("PlotdeckMotorDiagnostics")

    Events(EVENT)

    AsyncFunction("inspect") {
      inspectEnvironment()
    }

    AsyncFunction("connectDiagnostic") { address: String, service: String ->
      connectReadOnly(address, service)
    }

    // WP-05b bounded handshake: digestHex null sends Frame A; a recorded 20-byte hex digest
    // sends Frame B (template + digest). No other send surface exists.
    AsyncFunction("sendSessionHandshake") { address: String, service: String, digestHex: String? ->
      sendHandshake(address, service, digestHex)
    }

    AsyncFunction("status") {
      snapshot()
    }

    // Also cancels a connect that is still blocked in BluetoothSocket.connect().
    AsyncFunction("disconnect") {
      val connecting = synchronized(lock) { phase == "connecting" }
      closeDiagnostic(if (connecting) "operator canceled connect" else "operator disconnected")
      snapshot()
    }

    OnActivityEntersBackground {
      closeDiagnostic("app backgrounded")
    }

    OnDestroy {
      closeDiagnostic("module destroyed")
    }
  }

  private fun hasConnectPermission(): Boolean {
    val context = appContext.reactContext ?: return false
    return Build.VERSION.SDK_INT < 31 ||
      context.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
  }

  @Suppress("DEPRECATION")
  @SuppressLint("MissingPermission")
  private fun inspectEnvironment(): Map<String, Any?> {
    val adapter = BluetoothAdapter.getDefaultAdapter()
      ?: return mapOf("platform" to "android", "status" to "unsupported", "reason" to "No Bluetooth adapter", "devices" to emptyList<Any>())
    if (!hasConnectPermission()) {
      return mapOf("platform" to "android", "status" to "permission-denied", "reason" to "Bluetooth Connect permission is required", "devices" to emptyList<Any>())
    }
    if (!adapter.isEnabled) {
      return mapOf("platform" to "android", "status" to "bluetooth-off", "reason" to "Turn on Bluetooth before inspecting bonded devices", "devices" to emptyList<Any>())
    }
    val devices = adapter.bondedDevices.map { device ->
      val services = device.uuids?.map { it.uuid } ?: emptyList()
      mapOf(
        "name" to (device.name ?: "Unnamed bonded device"),
        "address" to device.address,
        "services" to services.map { it.toString() },
        // Service UUIDs are the SDP record Android cached at bonding; no fresh SDP query is made.
        "serviceSource" to "cached-sdp",
        "auditedServices" to services.filter { it in allowedServices }.map { it.toString() },
        "deviceType" to when (device.type) {
          BluetoothDevice.DEVICE_TYPE_CLASSIC -> "classic"
          BluetoothDevice.DEVICE_TYPE_LE -> "le"
          BluetoothDevice.DEVICE_TYPE_DUAL -> "dual"
          else -> "unknown"
        },
        "classOfDevice" to (device.bluetoothClass?.toString() ?: "unknown"),
        "bondState" to if (device.bondState == BluetoothDevice.BOND_BONDED) "bonded" else "not-bonded"
      )
    }.sortedBy { it["name"] as String }
    return mapOf("platform" to "android", "status" to "inspection-only", "reason" to "No command sender exists", "devices" to devices)
  }

  @Suppress("DEPRECATION")
  @SuppressLint("MissingPermission")
  private fun connectReadOnly(address: String, service: String): Map<String, Any?> {
    require(hasConnectPermission()) { "Bluetooth Connect permission is required." }
    require(Regex("^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$").matches(address)) { "Invalid Bluetooth address." }
    val serviceId = try { UUID.fromString(service) } catch (_: IllegalArgumentException) { throw IllegalArgumentException("Invalid service UUID.") }
    require(serviceId in allowedServices) { "Service is not in the audited candidate set." }
    val adapter = BluetoothAdapter.getDefaultAdapter() ?: throw IllegalStateException("No Bluetooth adapter.")
    require(adapter.isEnabled) { "Bluetooth is off." }
    val device = adapter.bondedDevices.firstOrNull { it.address.equals(address, ignoreCase = true) }
      ?: throw IllegalArgumentException("Select an already bonded device.")
    require(device.uuids?.any { it.uuid == serviceId } == true) { "Selected service was not advertised by this bonded device." }

    val candidate = device.createRfcommSocketToServiceRecord(serviceId)
    val thisEpoch = synchronized(lock) {
      check(socket == null) { "A diagnostic session already exists." }
      epoch += 1
      socket = candidate
      this.address = device.address
      this.service = serviceId.toString()
      phase = "connecting"
      bytesReceived = 0
      bytesSent = 0
      frameAEpoch = null
      frameBEpoch = null
      lastReceiveMs = null
      teardownReason = null
      epoch
    }
    emitPhase(thisEpoch, device.address, "connecting", null)
    try {
      candidate.connect() // asynchronous Expo function; disconnect() closes a blocked socket
      synchronized(lock) {
        if (socket !== candidate || epoch != thisEpoch) throw CanceledException()
        phase = "connected-read-only"
      }
      emitPhase(thisEpoch, device.address, "connected-read-only", null)
      Thread({ readLoop(candidate, thisEpoch) }, "plotdeck-rfcomm-read-only").apply {
        isDaemon = true
        start()
      }
      return snapshot()
    } catch (error: Exception) {
      // If disconnect() already tore this epoch down, it was a cancel and teardown was reported there.
      val failed = error !is CanceledException && endSession(candidate, thisEpoch, "connect failed: ${error.javaClass.simpleName}")
      try { candidate.close() } catch (_: Exception) { }
      throw IllegalStateException(if (failed) "Diagnostic connection failed." else "Diagnostic connection was canceled.")
    }
  }

  private class CanceledException : Exception()

  /**
   * The one send path in the module. Produces ONLY the two fixed templates; every check runs
   * under the same lock that guards teardown so a disconnect cannot interleave.
   */
  @SuppressLint("MissingPermission")
  private fun sendHandshake(address: String, service: String, digestHex: String?): Map<String, Any?> {
    synchronized(lock) {
      val current = socket
      val thisEpoch = epoch
      check(current != null && phase == "connected-read-only") { "No connected diagnostic session. Frame sends exist only inside an open read-only session." }
      check(address.equals(this.address, ignoreCase = true) && service.equals(this.service, ignoreCase = true)) { "The handshake names a different device or service than the open session." }
      val frame: ByteArray
      val frameName: String
      if (digestHex == null) {
        check(frameAEpoch != thisEpoch) { "The empty handshake frame (50 04 00 00) was already sent in this connection epoch; at most one per epoch, refused not queued." }
        frame = FRAME_A
        frameName = "handshake-empty"
      } else {
        check(frameAEpoch == thisEpoch) { "Frame B requires the empty handshake frame to have been sent in this connection epoch." }
        check(frameBEpoch != thisEpoch) { "The recorded response frame was already sent in this connection epoch; at most one per epoch, refused not queued." }
        require(Regex("^[0-9A-Fa-f]{40}$").matches(digestHex)) { "The response digest must be exactly 20 hex bytes drawn from the committed replay table." }
        val digest = digestHex.chunked(2).map { it.toInt(16).toByte() }
        frame = FRAME_B_HEAD + digest.toByteArray()
        frameName = "handshake-response"
      }
      assertHandshakeTemplate(frame, frameName)
      try {
        @Suppress("DEPRECATION")
        val out = current.outputStream // fixed templates only; never an exposed or general writer
        out.write(frame)
        out.flush()
      } catch (error: Exception) {
        throw IllegalStateException("Handshake write failed: ${error.javaClass.simpleName}")
      }
      if (frameName == "handshake-empty") frameAEpoch = thisEpoch else frameBEpoch = thisEpoch
      bytesSent += frame.size
      sendEvent(EVENT, mapOf(
        "kind" to "sent",
        "epoch" to thisEpoch,
        "address" to address,
        "frame" to frameName,
        "bytes" to frame.map { it.toInt() and 0xff }
      ))
      return snapshot()
    }
  }

  /**
   * Mutation guard: refuses any buffer that is not byte-for-byte one of the two templates, and
   * any buffer whose body contains the `15 <code>` / `15 f1` button-frame adjacency
   * (docs/protocol.md). Nothing derivable, guessed or control-shaped ever leaves this module.
   */
  private fun assertHandshakeTemplate(frame: ByteArray, frameName: String) {
    if (frameName == "handshake-empty") check(frame.contentEquals(FRAME_A)) { "Refusing to send anything but the empty handshake template." }
    if (frameName == "handshake-response") {
      check(frame.size == 24) { "Frame B must be exactly 24 bytes." }
      check(frame.sliceArray(0..3).contentEquals(FRAME_B_HEAD)) { "Frame B must start with the 50 04 14 00 template." }
    }
    check(frame[0] == 0x50.toByte() && frame[1] == 0x04.toByte()) { "Refusing to send anything but a type=4 handshake template." }
    for (i in 0 until frame.size - 1) {
      if (frame[i] == 0x15.toByte() && frame[i + 1] in CONTROL_FOLLOW_BYTES) {
        throw IllegalStateException("A button/poll body sequence (15 ${"%02x".format(frame[i + 1].toInt() and 0xff)}) was produced; refusing to transmit.")
      }
    }
  }

  private fun readLoop(current: BluetoothSocket, currentEpoch: Long) {
    val buffer = ByteArray(4096)
    var reason = "remote closed the stream"
    try {
      while (true) {
        val count = current.inputStream.read(buffer)
        if (count <= 0) break
        val from = synchronized(lock) {
          if (socket !== current || epoch != currentEpoch) null
          else {
            bytesReceived += count
            lastReceiveMs = SystemClock.elapsedRealtime()
            address
          }
        } ?: break
        // Received bytes only, uninterpreted; framing and meaning are decided (or not) in JS.
        sendEvent(EVENT, mapOf(
          "kind" to "chunk",
          "epoch" to currentEpoch,
          "address" to from,
          "bytes" to buffer.copyOf(count).map { it.toInt() and 0xff }
        ))
      }
    } catch (error: Exception) {
      // A read failure is a disconnected diagnostic, not a motor-state observation.
      reason = "read failed: ${error.javaClass.simpleName}"
    } finally {
      endSession(current, currentEpoch, reason)
      try { current.close() } catch (_: Exception) { }
    }
  }

  private fun closeDiagnostic(reason: String) {
    val (old, oldEpoch) = synchronized(lock) { socket to epoch }
    if (old != null) endSession(old, oldEpoch, reason)
    try { old?.close() } catch (_: Exception) { }
  }

  /** Tears down [session] once; returns false if another path already ended that epoch. */
  private fun endSession(session: BluetoothSocket, sessionEpoch: Long, reason: String): Boolean {
    val from = synchronized(lock) {
      if (socket !== session || epoch != sessionEpoch) return false
      socket = null
      phase = "disconnected"
      teardownReason = reason
      address
    } ?: return false
    emitPhase(sessionEpoch, from, "teardown", reason)
    emitPhase(sessionEpoch, from, "disconnected", reason)
    return true
  }

  private fun emitPhase(sessionEpoch: Long, from: String, next: String, reason: String?) {
    sendEvent(EVENT, mapOf("kind" to "phase", "epoch" to sessionEpoch, "address" to from, "phase" to next, "reason" to reason))
  }

  private fun snapshot(): Map<String, Any?> = synchronized(lock) {
    mapOf(
      "platform" to "android",
      "phase" to phase,
      "epoch" to epoch,
      "bytesReceived" to bytesReceived,
      "bytesSent" to bytesSent,
      "handshakeFrameA" to (frameAEpoch == epoch),
      "handshakeFrameB" to (frameBEpoch == epoch),
      "lastReceiveMonotonicMs" to lastReceiveMs,
      "address" to address,
      "teardownReason" to teardownReason,
      "movementEnabled" to false,
      "propState" to "unknown"
    )
  }

  private companion object {
    const val EVENT = "onDiagnosticEvent"

    /** Frame A — the empty handshake the phone speaks first (fn 946, ipilot.btsnoop). */
    val FRAME_A = byteArrayOf(0x50, 0x04, 0x00, 0x00)
    /** Frame B head — 50 04 14 00; the 20 digest bytes are appended verbatim from the replay table. */
    val FRAME_B_HEAD = byteArrayOf(0x50, 0x04, 0x14, 0x00)
    /** `15 <f1|button>` body adjacency is never a legal outbound body (docs/protocol.md). */
    val CONTROL_FOLLOW_BYTES = byteArrayOf(0x11, 0x22, 0x33, 0x44, 0x55, 0x69.toByte(), 0x99.toByte(), 0xbb.toByte(), 0xf1.toByte())
  }
}
