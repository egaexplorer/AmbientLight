package com.ambientlight

import android.app.UiModeManager
import android.content.res.Configuration
import android.graphics.Color
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.widget.EditText
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.facebook.react.views.view.ReactViewGroup

class MainActivity : ReactActivity() {
  private val isTv by lazy {
    getSystemService(UiModeManager::class.java).currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val content = findViewById<View>(android.R.id.content)
    content.setBackgroundColor(Color.rgb(21, 23, 25))
    androidx.core.view.WindowCompat.getInsetsController(window, content).isAppearanceLightNavigationBars = false
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val edges = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
      view.setPadding(edges.left, edges.top, edges.right, edges.bottom)
      insets
    }
    ViewCompat.requestApplyInsets(content)
  }

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (isTv && event.keyCode == KeyEvent.KEYCODE_DPAD_CENTER) {
      val focused = currentFocus
      if (focused is EditText && focused.isEnabled) {
        if (event.action == KeyEvent.ACTION_UP) {
          WindowCompat.getInsetsController(window, focused).show(WindowInsetsCompat.Type.ime())
        }
        return true
      }
      if (focused is ReactViewGroup && focused.isClickable) {
        if (event.action == KeyEvent.ACTION_UP && !event.isCanceled) focused.performClick()
        return true
      }
    }
    return super.dispatchKeyEvent(event)
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "AmbientLight"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
