package com.ambientlight

import android.app.*
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.res.Configuration
import android.graphics.PixelFormat
import android.graphics.Point
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.*
import android.view.WindowManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import java.io.FileDescriptor
import java.io.PrintWriter
import kotlin.math.roundToInt

internal data class PackedFrame(val width: Int, val height: Int, val pixels: ByteArray) {
    fun center(): String {
        val i = ((height / 2) * width + width / 2) * 4
        return (0..2).joinToString(", ") { (pixels[i + it].toInt() and 255).toString() }
    }
}

class CaptureService : Service() {
    companion object {
        const val ACTION_STOP = "com.ambientlight.STOP_CAPTURE"
        const val TASK = "AmbientLightSync"
        @Volatile internal var instance: CaptureService? = null
            private set
        internal var launching = false
        internal var stopOnLaunch = false
        internal var lastDetail = ""
        internal var lastRestoration = "none"
        private var nextRunId = 0
    }

    private val handler = Handler(Looper.getMainLooper())
    private var projection: MediaProjection? = null
    private var display: VirtualDisplay? = null
    private var reader: ImageReader? = null
    @Volatile private var frame: PackedFrame? = null
    @Volatile internal var phase = "starting"
        private set
    internal val runId = ++nextRunId
    internal var hosts: List<String> = emptyList()
        private set
    private var taskStarted = false
    private var finishing = false
    private var stopWaiter: Promise? = null
    private var stopDetail = "Screen sync stopped."
    private var watchingScreen = false
    private val screenOff = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.action == Intent.ACTION_SCREEN_OFF) requestStop("Screen turned off.")
        }
    }
    private var syncDetail = ""
    internal var lastColor: String? = null
        private set
    private val firstFrameTimeout = Runnable { fail("Timed out waiting for a screen frame.") }
    private val callback = object : MediaProjection.Callback() {
        override fun onStop() { requestStop("Screen sharing ended.") }
        override fun onCapturedContentResize(width: Int, height: Int) {
            if (phase != "stopping") resize(width, height)
        }
    }

    override fun onCreate() {
        super.onCreate()
        instance = this
    }

    override fun onBind(intent: Intent?) = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP || intent == null) {
            requestStop()
            return START_NOT_STICKY
        }
        if (projection != null || finishing) return START_NOT_STICKY
        try {
            hosts = intent.getStringArrayListExtra("hosts").orEmpty()
            val manager = getSystemService(NotificationManager::class.java)
            val builder = if (Build.VERSION.SDK_INT >= 26) {
                manager.createNotificationChannel(NotificationChannel("capture", "Screen capture", NotificationManager.IMPORTANCE_LOW))
                Notification.Builder(this, "capture")
            } else Notification.Builder(this)
            val stop = PendingIntent.getService(this, 1, Intent(this, CaptureService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE)
            val controls = PendingIntent.getActivity(this, 2, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
            val text = when (hosts.size) {
                0 -> "Screen capture is running"
                1 -> "Screen sync with ${hosts.single()}"
                else -> "Screen sync with ${hosts.size} WiZ bulbs"
            }
            startForeground(14, builder.setSmallIcon(R.drawable.ic_sync)
                .setContentTitle("I'm bien light").setContentText(text).setContentIntent(controls)
                .setOngoing(true).addAction(android.R.drawable.ic_media_pause, "Stop", stop).build())

            val filter = IntentFilter(Intent.ACTION_SCREEN_OFF)
            if (Build.VERSION.SDK_INT >= 33) registerReceiver(screenOff, filter, Context.RECEIVER_NOT_EXPORTED)
            else registerReceiver(screenOff, filter)
            watchingScreen = true

            if (stopOnLaunch) {
                requestStop()
            } else if (!getSystemService(PowerManager::class.java).isInteractive) {
                requestStop("Screen turned off.")
            } else {
                val grant = requireNotNull(intent.getParcelableExtra<Intent>("grant"))
                val screen = requireNotNull(getSystemService(MediaProjectionManager::class.java).getMediaProjection(Activity.RESULT_OK, grant))
                projection = screen
                screen.registerCallback(callback, handler)
                resizeToScreen()
                handler.postDelayed(firstFrameTimeout, 10_000)
            }
        } catch (e: Exception) {
            fail(e.message ?: "Could not start screen capture.")
        } finally {
            launching = false
            stopOnLaunch = false
        }
        return START_NOT_STICKY
    }

    private fun startSync() {
        val context = (application as MainApplication).reactHost.currentReactContext
        check(context != null && context.hasActiveReactInstance()) { "Could not start the screen sync task." }
        val data = Arguments.createMap().apply {
            putInt("runId", runId)
            putArray("hosts", Arguments.fromList(hosts))
            putString("settings", getSharedPreferences("controls", MODE_PRIVATE).getString("settings", null))
        }
        // Android may kill the process before JS can record a restore result.
        getSharedPreferences("controls", MODE_PRIVATE).edit().putString("pendingRestore", hosts.joinToString()).apply()
        HeadlessJsTaskContext.getInstance(context).startTask(HeadlessJsTaskConfig(TASK, data, 0, true))
        taskStarted = true
    }

    internal fun latest(expectedRunId: Int): PackedFrame? =
        if (expectedRunId == runId && phase != "stopping") frame else null

    internal fun waitForStop(promise: Promise) {
        if (phase == "stopping") promise.resolve(stopDetail)
        else if (stopWaiter == null) stopWaiter = promise
        else promise.reject("BUSY", "A screen sync task is already registered.")
    }

    internal fun updateSync(state: String, detail: String, color: String?) {
        if (color != null) lastColor = color
        if (state == "running" && phase != "stopping") phase = state
        syncDetail = detail
    }

    internal fun requestStop(detail: String = if (hosts.isEmpty()) "Screen capture stopped." else "Screen sync stopped.") {
        if (phase == "stopping") return
        stopDetail = detail
        phase = "stopping"
        handler.removeCallbacks(firstFrameTimeout)
        stopWaiter?.resolve(stopDetail)
        stopWaiter = null
        if (!taskStarted) finish(stopDetail)
    }

    internal fun finish(detail: String, restoration: String = "none", unconfirmed: List<String> = emptyList()) {
        if (finishing) return
        finishing = true
        phase = "stopping"
        lastDetail = detail
        lastRestoration = restoration
        if (taskStarted) {
            val settings = getSharedPreferences("controls", MODE_PRIVATE).edit()
            if (unconfirmed.isEmpty()) settings.remove("pendingRestore")
            else settings.putString("pendingRestore", unconfirmed.joinToString())
            settings.apply()
        }
        stopSelf()
    }

    internal fun detail(): String {
        if (finishing) return lastDetail
        val image = frame?.let { "${it.width} × ${it.height} · Center RGB (${it.center()})" }
        val status = when {
            phase == "stopping" -> "Stopping screen sync…"
            syncDetail.isNotEmpty() -> syncDetail
            taskStarted -> "Reading WiZ bulb states…"
            else -> null
        }
        return listOfNotNull(status, image).joinToString("\n").ifEmpty { "Waiting for a screen frame…" }
    }

    private fun fail(message: String) {
        if (taskStarted) {
            requestStop("Capture failed. $message")
        } else {
            finish("Capture failed. $message")
        }
    }

    private fun resizeToScreen() {
        val size = Point()
        (getSystemService(Context.WINDOW_SERVICE) as WindowManager).defaultDisplay.getRealSize(size)
        resize(size.x, size.y)
    }

    override fun onConfigurationChanged(config: Configuration) {
        super.onConfigurationChanged(config)
        if (phase != "stopping" && Build.VERSION.SDK_INT < 34) resizeToScreen()
    }

    private fun resize(sourceWidth: Int, sourceHeight: Int) {
        if (sourceWidth <= 0 || sourceHeight <= 0) return
        val width = 96
        val height = (width.toDouble() * sourceHeight / sourceWidth).roundToInt().coerceIn(1, 2048)
        if (reader?.width == width && reader?.height == height) return
        val old = reader
        try {
            val next = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
            reader = next
            next.setOnImageAvailableListener({ source ->
                if (source === reader && phase != "stopping") {
                    try {
                        val packed = source.acquireLatestImage()?.use { image ->
                            val plane = image.planes[0]
                            PackedFrame(width, height, packRgba(plane.buffer, width, height, plane.rowStride, plane.pixelStride))
                        }
                        if (packed != null) {
                            val first = frame == null
                            frame = packed
                            if (first) {
                                handler.removeCallbacks(firstFrameTimeout)
                                if (hosts.isEmpty()) phase = "running" else startSync()
                            }
                        }
                    } catch (e: Exception) {
                        fail(e.message ?: "Could not pack the screen frame.")
                    }
                }
            }, handler)
            val dpi = resources.displayMetrics.densityDpi
            val current = display
            if (current == null) display = requireNotNull(projection!!.createVirtualDisplay("AmbientLight", width, height, dpi,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, next.surface, null, handler))
            else { current.resize(width, height, dpi); current.surface = next.surface }
        } catch (e: Exception) {
            fail(e.message ?: "Could not resize screen capture.")
        } finally { if (reader !== old) old?.close() }
    }

    override fun onDestroy() {
        phase = "stopping"
        handler.removeCallbacks(firstFrameTimeout)
        if (watchingScreen) unregisterReceiver(screenOff)
        stopWaiter?.resolve(stopDetail)
        stopWaiter = null
        display?.release()
        reader?.setOnImageAvailableListener(null, null)
        reader?.close()
        reader = null
        projection?.unregisterCallback(callback)
        projection?.stop()
        frame = null
        if (!finishing) {
            lastDetail = if (taskStarted) "Screen sharing ended. Check ${hosts.joinToString()} in the WiZ app." else "Screen capture stopped."
            lastRestoration = if (taskStarted) "unconfirmed" else "none"
        }
        instance = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }

    override fun dump(fd: FileDescriptor, writer: PrintWriter, args: Array<String>) {
        writer.println("run=$runId phase=$phase hosts=${hosts.joinToString()}")
        writer.println(detail())
    }
}
