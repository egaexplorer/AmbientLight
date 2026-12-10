package com.ambientlight

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import java.net.*
import java.util.concurrent.Executors

/** One short-lived broadcast socket per search. JS validates WiZ replies using the shared parser. */
class BulbDiscovery(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private val worker = Executors.newSingleThreadExecutor()
    override fun getName() = "BulbDiscovery"
    override fun invalidate() {
        worker.shutdownNow()
        super.invalidate()
    }

    @ReactMethod
    fun search(message: String, port: Int, promise: Promise) {
        worker.execute {
            try {
                val replies = Arguments.createArray()
                DatagramSocket().use { socket ->
                    socket.broadcast = true
                    val destinations = mutableSetOf(InetAddress.getByName("255.255.255.255"))
                    NetworkInterface.getNetworkInterfaces().asSequence()
                        .filter { it.isUp && !it.isLoopback }
                        .flatMap { it.interfaceAddresses.asSequence() }
                        .mapNotNull { it.broadcast }.forEach { destinations.add(it) }
                    // An emulator NAT has its own subnet. The test launcher can supply
                    // the host LAN broadcast address for a routed, directed broadcast.
                    if (android.os.Build.MODEL.startsWith("sdk_gphone")) {
                        val hint = context.currentActivity?.intent?.getStringExtra("lanBroadcast")
                        if (hint != null && android.util.Patterns.IP_ADDRESS.matcher(hint).matches() &&
                            hint.endsWith(".255")) destinations.add(InetAddress.getByName(hint))
                    }
                    val bytes = message.toByteArray(Charsets.UTF_8)
                    repeat(3) {
                        var sent = false
                        var error: Exception? = null
                        for (address in destinations) {
                            try {
                                socket.send(DatagramPacket(bytes, bytes.size, address, port))
                                sent = true
                            } catch (e: java.io.IOException) { error = e }
                        }
                        if (!sent) throw error ?: SocketException("Broadcast failed")
                        val until = android.os.SystemClock.elapsedRealtime() + 670
                        val buffer = ByteArray(8192)
                        while (true) {
                            val remaining = until - android.os.SystemClock.elapsedRealtime()
                            if (remaining <= 0) break
                            socket.soTimeout = remaining.toInt()
                            val packet = DatagramPacket(buffer, buffer.size)
                            try { socket.receive(packet) } catch (_: SocketTimeoutException) { break }
                            if (packet.port != port || replies.size() >= 256) continue
                            replies.pushMap(Arguments.createMap().apply {
                                putString("address", packet.address.hostAddress)
                                putString("message", String(buffer, 0, packet.length, Charsets.UTF_8))
                            })
                        }
                    }
                }
                promise.resolve(replies)
            } catch (e: Exception) {
                promise.reject("DISCOVERY", "Could not search this Wi-Fi: " + e.message, e)
            }
        }
    }
}

class DiscoveryPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
        listOf(BulbDiscovery(context), CaptureModule(context), TitleStore(context), TvControls(context))
    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
