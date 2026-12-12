package com.anotherwhy.zero

import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.ReactContext

/**
 * Passes a live system font-size change on to JavaScript (A-400).
 *
 * fontScale is in the activities' configChanges (F06), so a font-size change
 * no longer recreates them. React Native then refreshes its own text metrics
 * (DisplayMetricsHolder, so glyphs grow), but its DeviceInfo module re-reads
 * the font scale only when the host resumes: Dimensions.fontScale, and every
 * layout keyed on it (useLargeText), kept the old scale until the next pause
 * and resume. DeviceInfo's resume handler re-reads the scale and emits
 * didUpdateDimensions only when it changed, so calling it here is the same
 * thing React Native does on a resume, at the moment the change happens.
 * Called after super.onConfigurationChanged, on the UI thread.
 */
internal object FontScaleSync {
  /** React Native's DeviceInfo module name (NativeDeviceInfoSpec.NAME). */
  private const val DEVICE_INFO = "DeviceInfo"

  fun publish(reactContext: ReactContext?) {
    val deviceInfo = reactContext?.getNativeModule(DEVICE_INFO) as? LifecycleEventListener ?: return
    deviceInfo.onHostResume()
  }
}
