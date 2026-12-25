package com.anotherwhy.zero.widget

import android.appwidget.AppWidgetManager
import android.content.Context
import android.os.Bundle
import android.widget.FrameLayout
import android.widget.TextView
import com.anotherwhy.zero.R
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * N-56 (launch fix run, Wave 12; ruling C7 extended): with amounts hidden the money-in line
 * shows its mask, but TalkBack says "Money in hidden", as the figures say "November spending
 * hidden", never "bullet bullet bullet bullet". With amounts shown the line is read as written.
 * The pinned contract snapshots (contracts/widget-snapshot-contract.json), bound into the real
 * medium and large layouts.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [30])
class WidgetIncomeSpeechTest {
  private val context: Context = RuntimeEnvironment.getApplication()

  private val contract: JSONObject by lazy {
    val stream = checkNotNull(javaClass.classLoader?.getResourceAsStream("widget-snapshot-contract.json"))
    JSONObject(stream.bufferedReader(Charsets.UTF_8).use { it.readText() })
  }

  /** A contract snapshot dated today, so its month and money-in line are the current ones. */
  private fun snapshot(name: String): WidgetSnapshot {
    val now = Date()
    val json =
        contract
            .getJSONObject(name)
            .put("monthKey", SimpleDateFormat("yyyy-MM", Locale.US).format(now))
            .put("todayKey", SimpleDateFormat("yyyy-MM-dd", Locale.US).format(now))
    return checkNotNull(WidgetSnapshot.parse(json.toString())) { "$name did not parse" }
  }

  /** The money-in line as drawn at this size. */
  private fun incomeLineView(name: String, widthDp: Int, heightDp: Int): TextView {
    val size =
        Bundle().apply {
          putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, widthDp)
          putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, heightDp)
        }
    val root = WidgetRenderer.build(context, size, snapshot(name)).apply(context, FrameLayout(context))
    return root.findViewById(R.id.income_line)
  }

  @Test
  fun `hidden amounts - the line is spoken as hidden, never the mask`() {
    val s = snapshot("hidden")
    assertEquals("Received •••• · Kept ••••", s.incomeLine)
    assertEquals("Money in hidden", s.spokenIncome())
  }

  @Test
  fun `amounts shown - the line is spoken as written`() {
    val s = snapshot("ready")
    assertEquals(s.incomeLine, s.spokenIncome())
  }

  @Test
  fun `no money in - nothing to speak`() {
    assertNull(snapshot("underBudget").spokenIncome())
  }

  @Test
  fun `a snapshot from before N-56 has no spoken form, so the line is read as written`() {
    val old = contract.getJSONObject("hidden")
    old.getJSONObject("labels").remove("hiddenIncome")
    val s = checkNotNull(WidgetSnapshot.parse(old.toString()))
    assertEquals(s.incomeLine, s.spokenIncome())
  }

  @Test
  fun `the medium and large widgets give the hidden line its spoken form`() {
    for ((width, height) in listOf(250 to 160, 250 to 300)) {
      val view = incomeLineView("hidden", width, height)
      assertEquals("Received •••• · Kept ••••", view.text.toString())
      assertEquals("Money in hidden", view.contentDescription?.toString())
      assertFalse(view.contentDescription.toString().contains("•"))
    }
  }

  @Test
  fun `the large widget reads a shown line as written`() {
    val view = incomeLineView("ready", 250, 300)
    assertEquals(view.text.toString(), view.contentDescription?.toString())
  }
}
