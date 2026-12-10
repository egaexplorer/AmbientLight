package com.ambientlight

import android.view.View
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil

class TvControls(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "TvControls"

    // React Native 0.88 leaves imperative focus on ordinary views disabled.
    @ReactMethod
    fun focus(tag: Int) {
        UiThreadUtil.runOnUiThread {
            val view = reactApplicationContext.currentActivity?.findViewById<View>(tag)
            view?.post { if (view.isAttachedToWindow) view.requestFocus() }
        }
    }
}
