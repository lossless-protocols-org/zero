package com.anotherwhy.zero.widget

import android.app.Application
import java.text.NumberFormat
import java.util.Locale
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * contracts/widget-assets.json, read on the Android side (launch item E-10): the widget's
 * colours and the picker's made-up figures as the resources really resolve, against the one
 * file both platforms are generated from. scripts/widget-assets.mjs --check compares text;
 * this reads what a widget would draw. The Swift twin is WidgetAssetsContractTests.swift.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class WidgetAssetsContractTest {
  private val app: Application = RuntimeEnvironment.getApplication()

  private val contract: JSONObject by lazy {
    val stream = checkNotNull(javaClass.classLoader?.getResourceAsStream("widget-assets.json")) {
      "widget-assets.json missing from contracts/ (android/app/build.gradle test resources)"
    }
    JSONObject(stream.bufferedReader(Charsets.UTF_8).use { it.readText() })
  }

  /** Every palette role Android draws: its role name and its entry. */
  private fun androidRoles(): List<Pair<String, JSONObject>> {
    val palette = contract.getJSONObject("palette")
    return palette.keys().asSequence().map { it to palette.getJSONObject(it) }.filter { it.second.has("android") }.toList()
  }

  private fun colour(name: String, pkg: String = app.packageName): Int {
    val id = app.resources.getIdentifier(name, "color", pkg)
    assertTrue("no colour resource $pkg:$name", id != 0)
    return app.getColor(id)
  }

  private fun hex(colour: Int): String = String.format(Locale.ROOT, "#%06X", colour and 0xFFFFFF)

  private fun check(mode: String) {
    val roles = androidRoles()
    assertTrue("the contract names Android's roles", roles.size >= 8)
    for ((role, entry) in roles) {
      val drawn = colour(entry.getString("android"))
      val dynamic = entry.optJSONObject("dynamic")
      if (dynamic == null) {
        // Fixed on every Android version (the warning colour: no tonal palette is a warning).
        assertEquals("$role, $mode", entry.getString(mode).uppercase(Locale.ROOT), hex(drawn))
      } else {
        // Android 12 and later: from the wallpaper, by the system palette entry the contract names.
        assertEquals("$role, $mode", colour(dynamic.getString(mode), "android"), drawn)
      }
    }
  }

  @Test
  fun `in light mode each colour is the one the contract names`() {
    RuntimeEnvironment.setQualifiers("notnight")
    check("light")
  }

  @Test
  fun `in dark mode each colour is the one the contract names`() {
    RuntimeEnvironment.setQualifiers("night")
    check("dark")
  }

  @Test
  fun `the picker's static preview shows the contract's made-up figures`() {
    val preview = contract.getJSONObject("preview")
    val grouped = NumberFormat.getIntegerInstance(Locale.US)
    fun text(name: String): String = app.getString(app.resources.getIdentifier(name, "string", app.packageName))
    assertEquals(grouped.format(preview.getLong("spentMonth")), text("widget_preview_month"))
    assertEquals(grouped.format(preview.getLong("spentToday")), text("widget_preview_today"))
    assertTrue(text("widget_preview_left").contains(grouped.format(preview.getLong("budgetLeft"))))
  }
}
