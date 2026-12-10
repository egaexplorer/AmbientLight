package com.ambientlight

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.util.Base64
import com.facebook.react.bridge.*

class CaptureModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private data class Start(val hosts: ArrayList<String>, val promise: Promise)
    private var pending: Start? = null
    private val listener = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            if (requestCode != 7124) return
            val request = pending ?: return
            pending = null
            if (resultCode != Activity.RESULT_OK || data == null) {
                request.promise.resolve("Screen sharing cancelled.")
                return
            }
            try {
                val command = Intent(context, CaptureService::class.java).putExtra("grant", data)
                    .putStringArrayListExtra("hosts", request.hosts)
                CaptureService.launching = true
                if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(command) else context.startService(command)
                request.promise.resolve(null)
            } catch (e: Exception) {
                CaptureService.launching = false
                request.promise.reject("START", e)
            }
        }
    }

    init { context.addActivityEventListener(listener) }
    override fun getName() = "ScreenCapture"

    @ReactMethod fun readSettings(promise: Promise) {
        promise.resolve(context.getSharedPreferences("controls", Context.MODE_PRIVATE).getString("settings", null))
    }

    @ReactMethod fun saveSettings(settings: String, promise: Promise) {
        val saved = context.getSharedPreferences("controls", Context.MODE_PRIVATE).edit()
            .putString("settings", settings).commit()
        if (saved) promise.resolve(null) else promise.reject("SETTINGS_SAVE", "Could not save controls.")
    }

    @ReactMethod fun start(hosts: ReadableArray?, promise: Promise) {
        UiThreadUtil.runOnUiThread {
            val activity = context.currentActivity
            if (activity == null || pending != null || CaptureService.launching || CaptureService.instance != null) {
                promise.reject("BUSY", "Open the app to start a new capture.")
                return@runOnUiThread
            }
            pending = Start(ArrayList(hosts?.toArrayList()?.filterIsInstance<String>().orEmpty()), promise)
            try {
                val manager = activity.getSystemService(MediaProjectionManager::class.java)
                    ?: throw ActivityNotFoundException()
                activity.startActivityForResult(manager.createScreenCaptureIntent(), 7124)
            } catch (_: ActivityNotFoundException) {
                pending = null
                promise.reject("CONSENT", "Android screen sharing is unavailable on this device.")
            } catch (_: SecurityException) {
                pending = null
                promise.reject("CONSENT", "Android denied access to screen sharing. Check your device settings and try again.")
            } catch (e: Exception) {
                pending = null
                promise.reject("CONSENT", e)
            }
        }
    }

    @ReactMethod fun stop() {
        UiThreadUtil.runOnUiThread {
            pending?.promise?.resolve("Screen sharing cancelled.")
            pending = null
            if (CaptureService.launching) CaptureService.stopOnLaunch = true
            CaptureService.instance?.requestStop()
        }
    }

    @ReactMethod fun status(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            val service = CaptureService.instance
            val interrupted = if (service == null) context.getSharedPreferences("controls", Context.MODE_PRIVATE)
                .getString("pendingRestore", null) else null
            promise.resolve(Arguments.createMap().apply {
                putString("phase", service?.phase ?: if (CaptureService.launching) "starting" else "idle")
                val detail = when {
                    service != null -> service.detail()
                    CaptureService.launching -> "Starting screen capture…"
                    interrupted != null && CaptureService.lastRestoration != "unconfirmed" ->
                        "Restoration was not confirmed for $interrupted. Check the WiZ app."
                    else -> CaptureService.lastDetail
                }
                putString("detail", detail)
                putArray("hosts", Arguments.fromList(service?.hosts.orEmpty()))
                putInt("runId", service?.runId ?: 0)
                putString("lastColor", service?.lastColor)
                putString("restoration", if (interrupted != null) "unconfirmed" else if (service == null) CaptureService.lastRestoration else "none")
            })
        }
    }

    @ReactMethod fun latestFrame(runId: Int, promise: Promise) {
        val frame = CaptureService.instance?.latest(runId)
        promise.resolve(frame?.let {
            Arguments.createMap().apply {
                putInt("width", it.width)
                putInt("height", it.height)
                putString("rgba", Base64.encodeToString(it.pixels, Base64.NO_WRAP))
            }
        })
    }

    @ReactMethod fun waitForStop(runId: Int, promise: Promise) {
        UiThreadUtil.runOnUiThread {
            val service = CaptureService.instance?.takeIf { it.runId == runId }
            if (service == null) promise.resolve("Screen sync stopped.") else service.waitForStop(promise)
        }
    }

    @ReactMethod fun updateSync(runId: Int, phase: String, detail: String, color: String?) {
        UiThreadUtil.runOnUiThread {
            CaptureService.instance?.takeIf { it.runId == runId }?.updateSync(phase, detail, color)
        }
    }

    @ReactMethod fun finishSync(runId: Int, detail: String, restoration: String, unconfirmed: ReadableArray, promise: Promise) {
        UiThreadUtil.runOnUiThread {
            CaptureService.instance?.takeIf { it.runId == runId }
                ?.finish(detail, restoration, unconfirmed.toArrayList().filterIsInstance<String>())
            promise.resolve(null)
        }
    }

    override fun invalidate() {
        context.removeActivityEventListener(listener)
        super.invalidate()
    }
}
