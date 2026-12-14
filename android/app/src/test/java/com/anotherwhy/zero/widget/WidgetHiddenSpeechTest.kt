package com.anotherwhy.zero.widget

import android.appwidget.AppWidgetManager
import android.content.Context
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import com.anotherwhy.zero.R
import java.text.SimpleDateFormat
import java.util.Date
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
 * Ruling C7 (Wave 12 follow-up): with amounts hidden, TalkBack never reads the mask on any
 * widget size. The figures group speaks the hidden summary ("November spending hidden"); the
 * figure text views inside it are not spoken on their own (they showed "••••" and TalkBack
 * focused them separately, beside the group's description). Pinned contract snapshots bound
 * into every layout; "spoken" is what TalkBack can land on: a visible view important for
 * accessibility, read by its content description, else its text.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [30])
class WidgetHiddenSpeechTest {
  private val context: Context = RuntimeEnvironment.getApplication()

  private val contract: JSONObject by lazy {
    val stream = checkNotNull(javaClass.classLoader?.getResourceAsStream("widget-snapshot-contract.json"))
    JSONObject(stream.bufferedReader(Charsets.UTF_8).use { it.readText() })
  }

  private fun snapshot(name: String): WidgetSnapshot {
    val now = Date()
    val json =
        contract
            .getJSONObject(name)
            .put("monthKey", SimpleDateFormat("yyyy-MM", Locale.US).format(now))
            .put("todayKey", SimpleDateFormat("yyyy-MM-dd", Locale.US).format(now))
    return checkNotNull(WidgetSnapshot.parse(json.toString())) { "$name did not parse" }
  }

  /** Every size the size map has (WidgetRenderer.Layout), in dp. */
  private val sizes =
      listOf(110 to 50, 250 to 50, 110 to 150, 110 to 200, 250 to 160, 250 to 200, 250 to 300)

  private fun draw(name: String, widthDp: Int, heightDp: Int): View {
    val size =
        Bundle().apply {
          putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, widthDp)
          putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, heightDp)
        }
    return WidgetRenderer.build(context, size, snapshot(name)).apply(context, FrameLayout(context))
  }

  /** What TalkBack can say for this view and everything in it. */
  private fun spoken(view: View): List<String> {
    if (view.visibility != View.VISIBLE) return emptyList()
    if (view.importantForAccessibility == View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS) return emptyList()
    val own =
        if (view.importantForAccessibility == View.IMPORTANT_FOR_ACCESSIBILITY_NO) null
        else view.contentDescription?.toString() ?: (view as? TextView)?.text?.toString()
    val children = (view as? ViewGroup)?.let { g -> (0 until g.childCount).flatMap { spoken(g.getChildAt(it)) } }
    return listOfNotNull(own?.takeIf { it.isNotBlank() }) + children.orEmpty()
  }

  @Test
  fun `hidden amounts - no size speaks the mask`() {
    for ((w, h) in sizes) {
      val said = spoken(draw("hidden", w, h))
      assertTrue("${w}x$h says $said", said.none { it.contains("•") })
    }
  }

  @Test
  fun `hidden amounts - every size says the figures are hidden`() {
    for ((w, h) in sizes) {
      val figures = draw("hidden", w, h).findViewById<View>(R.id.figures)
      assertTrue("${w}x$h", figures.contentDescription.toString().endsWith("spending hidden"))
      assertTrue("${w}x$h", spoken(draw("hidden", w, h)).any { it.endsWith("spending hidden") })
    }
  }

  @Test
  fun `amounts shown - the figures are spoken once, as the summary`() {
    val s = snapshot("ready")
    for ((w, h) in sizes) {
      val said = spoken(draw("ready", w, h))
      assertEquals("${w}x$h says $said", 1, said.count { it.contains(s.spentMonth) })
    }
  }
}
