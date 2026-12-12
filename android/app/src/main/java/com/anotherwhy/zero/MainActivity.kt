package com.anotherwhy.zero

import android.content.Intent
import android.content.res.Configuration
import android.os.Bundle
import androidx.core.view.WindowCompat
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  override fun getMainComponentName(): String = "zero"

  override fun onCreate(savedInstanceState: Bundle?) {
    // Pass null to prevent Android from restoring fragments after the OS
    // kills the app in the background. react-native-screens does not
    // support fragment restoration and will crash with IllegalStateException.
    super.onCreate(null)
    applySystemBarAppearance(resources.configuration)
  }

  /**
   * The in-app theme reaches AppCompat's night mode through
   * Appearance.setColorScheme (X4). `uiMode` is in the manifest's
   * configChanges, so the activity is not recreated: the nav bar's buttons
   * are set here again, dark on a light theme and light on a dark one.
   * `fontScale` is there too (F06): FontScaleSync hands the new text size to
   * JavaScript, which React Native itself does only on the next resume (A-400).
   */
  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    applySystemBarAppearance(newConfig)
    FontScaleSync.publish(reactHost?.currentReactContext)
  }

  private fun applySystemBarAppearance(config: Configuration) {
    val night = (config.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightNavigationBars = !night
  }

  /**
   * Keeps the newest intent as the activity's own. A widget tap on a task
   * whose process the system killed lands here before React is running: RN
   * drops a URL it cannot emit yet, but React Navigation's first read
   * (Linking.getInitialURL) uses getIntent(), so the tap still opens the
   * screen it named instead of Home.
   */
  override fun onNewIntent(intent: Intent) {
    setIntent(intent)
    super.onNewIntent(intent)
  }

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
