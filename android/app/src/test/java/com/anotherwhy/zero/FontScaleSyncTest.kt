package com.anotherwhy.zero

import android.content.Context
import com.facebook.react.bridge.BridgeReactContext
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/**
 * A-400 (R6, a side effect of F06): with fontScale in MainActivity's
 * configChanges the activity is not recreated on a font-size change, and
 * React Native's DeviceInfo module re-reads the font scale only on a host
 * resume. Without FontScaleSync, Dimensions.fontScale (and every layout
 * keyed on it, useLargeText) kept the scale the process started with.
 *
 * Uses React Native's real DeviceInfo module (internal to react-android, so
 * built by name): a React Native upgrade that renames it or its font-scale
 * field fails here instead of silently on a phone.
 */
@RunWith(RobolectricTestRunner::class)
class FontScaleSyncTest {
  private class HostContext(base: Context) : BridgeReactContext(base) {
    var deviceInfo: NativeModule? = null

    override fun getNativeModule(moduleName: String): NativeModule? =
        if (moduleName == "DeviceInfo") deviceInfo else null
  }

  private fun deviceInfoFor(context: ReactApplicationContext): NativeModule {
    val ctor =
        Class.forName("com.facebook.react.modules.deviceinfo.DeviceInfoModule")
            .getDeclaredConstructor(ReactApplicationContext::class.java)
    ctor.isAccessible = true
    // Safe: DeviceInfoModule extends NativeDeviceInfoSpec, a NativeModule.
    return ctor.newInstance(context) as NativeModule
  }

  private fun fontScaleOf(deviceInfo: NativeModule): Float {
    val field = deviceInfo.javaClass.getDeclaredField("fontScale")
    field.isAccessible = true
    return field.getFloat(deviceInfo)
  }

  @Test
  fun `a live font size change reaches the font scale JavaScript reads`() {
    RuntimeEnvironment.setFontScale(1.0f)
    val context = HostContext(RuntimeEnvironment.getApplication())
    val deviceInfo = deviceInfoFor(context)
    context.deviceInfo = deviceInfo
    assertEquals(1.0f, fontScaleOf(deviceInfo))

    RuntimeEnvironment.setFontScale(2.0f)
    FontScaleSync.publish(context)
    assertEquals(2.0f, fontScaleOf(deviceInfo))

    RuntimeEnvironment.setFontScale(1.0f)
    FontScaleSync.publish(context)
    assertEquals(1.0f, fontScaleOf(deviceInfo))
  }

  @Test
  fun `does nothing before React Native is running`() {
    FontScaleSync.publish(null)
    FontScaleSync.publish(HostContext(RuntimeEnvironment.getApplication()))
  }
}
