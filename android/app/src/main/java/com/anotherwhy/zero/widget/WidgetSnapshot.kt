package com.anotherwhy.zero.widget

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.GregorianCalendar
import java.util.Locale
import org.json.JSONException
import org.json.JSONObject

/**
 * What the widget shows, as written by src/widgets/snapshot.ts. Every string
 * is final, translated and formatted by the app; the widget only picks which
 * ones to show. A snapshot of an unknown version is not read at all: the
 * widget shows "Open zero to start" and the app writes a fresh one.
 */
internal data class WidgetSnapshot(
    val ready: Boolean,
    val locale: String,
    val monthKey: String,
    val todayKey: String,
    /**
     * The day of the month the user's month starts on, 1 to 28 (3.0, P11; 1 for everyone else).
     * [monthKey] names the month it starts in: with 7, "2026-11" is 7 Nov to 6 Dec.
     */
    val monthStartDay: Int = 1,
    val monthLabel: String,
    val spentMonth: String,
    val spentToday: String,
    val zero: String,
    val budget: Budget?,
    val incomeLine: String?,
    val labels: Labels,
    val preview: Preview,
    /** Category chips for a one-tap quick add, most used first (names only). */
    val quick: List<QuickCategory> = emptyList(),
    /** "Add again": expenses entered often, most recent first (empty with amounts hidden). */
    val again: List<Again> = emptyList(),
    /** The latest expense, for "repeat my last expense" (null with amounts hidden). */
    val last: Again? = null,
) {
  data class QuickCategory(val id: String, val name: String)

  /** [accountId]: the account the repeated entry was paid from, so the copy lands there too (F34); null when unknown. */
  data class Again(
      val title: String,
      val categoryId: String,
      val amount: Double,
      val amountText: String,
      val accountId: String? = null,
  )

  data class Budget(val progress: Double, val over: Boolean, val text: String)

  data class Labels(
      val today: String,
      val addExpense: String,
      val addIncome: String,
      val summary: String,
      /** With amounts hidden, the spoken summary with %@ for the month ("%@ spending hidden"); "" otherwise (C7). */
      val hiddenSummary: String = "",
      /** With amounts hidden, the money-in line as spoken ("Money in hidden"); "" otherwise (N-56). */
      val hiddenIncome: String = "",
  )

  data class Preview(val spentMonth: String, val spentToday: String, val budgetText: String)

  /**
   * The snapshot as it reads at [now]. Figures belong to the day and month
   * they were computed for: once the date has moved on, today reads as zero,
   * and in a new month the month does too (with the new month's name), with
   * no budget or money-in line until the app has computed the new month.
   * Null when the date is earlier than the snapshot's.
   */
  fun asOf(now: Calendar): WidgetSnapshot? {
    if (!ready) return this
    val month = periodKeyOf(now, monthStartDay)
    val today = dayKeyOf(now)
    if (monthKey == month && todayKey == today) return this
    // The clock went back past the day these figures belong to (a manual
    // correction): nothing here is known to be true, so the caller shows
    // "Open zero", and opening it writes the right figures.
    if (today < todayKey) return null
    if (monthKey == month) return copy(todayKey = today, spentToday = zero, labels = labels.copy(summary = ""))
    return copy(
        monthKey = month,
        todayKey = today,
        monthLabel = monthLabelFor(month, monthStartDay, locale, now),
        spentMonth = zero,
        spentToday = zero,
        budget = null,
        incomeLine = null,
        labels = labels.copy(summary = ""),
    )
  }

  /** What a screen reader says for the figures. */
  fun spokenSummary(): String =
      labels.summary.ifEmpty {
        // Amounts hidden: say so for this (possibly new) month, never the mask (F35).
        if (labels.hiddenSummary.isNotEmpty()) labels.hiddenSummary.replace("%@", monthLabel)
        else "$monthLabel: $spentMonth. ${labels.today}: $spentToday."
      }

  /**
   * What a screen reader says for the money-in line, or null when there is none. Amounts
   * hidden: says so, never the mask (N-56, as [spokenSummary]). A snapshot from before N-56
   * has no spoken form, and its line is read as written until zero next publishes.
   */
  fun spokenIncome(): String? = incomeLine?.let { line -> labels.hiddenIncome.ifEmpty { line } }

  companion object {
    /** An "add again" entry; its account is absent in snapshots written before F34 (null: the default). */
    private fun againOf(o: JSONObject): Again =
        Again(
            o.getString("title"),
            o.getString("categoryId"),
            o.getDouble("amount"),
            o.getString("amountText"),
            if (o.isNull("accountId")) null else o.getString("accountId"),
        )

    const val VERSION = 1

    fun parse(json: String?): WidgetSnapshot? {
      if (json.isNullOrEmpty()) return null
      return try {
        val o = JSONObject(json)
        if (o.optInt("v", -1) != VERSION) return null
        val labels = o.getJSONObject("labels")
        val preview = o.getJSONObject("preview")
        val budget = o.optJSONObject("budget")
        // Absent in a snapshot written before quick add existed: no chips, nothing else changes.
        val quick = o.optJSONArray("quick")
        // Absent before "add again" existed: none offered.
        val again = o.optJSONArray("again")
        val last = o.optJSONObject("last")
        WidgetSnapshot(
            ready = o.getString("state") == "ready",
            locale = o.getString("locale"),
            monthKey = o.getString("monthKey"),
            todayKey = o.getString("todayKey"),
            // Absent in a snapshot written before 3.0, and anything but 1 to 28 is not a day
            // every month has: both read as the 1st.
            monthStartDay = o.optInt("monthStartDay", 1).let { if (it in 1..28) it else 1 },
            monthLabel = o.getString("monthLabel"),
            spentMonth = o.getString("spentMonth"),
            spentToday = o.getString("spentToday"),
            zero = o.getString("zero"),
            budget =
                budget?.let {
                  Budget(
                      progress = it.getDouble("progress").coerceIn(0.0, 1.0),
                      over = it.getBoolean("over"),
                      text = it.getString("text"),
                  )
                },
            incomeLine = if (o.isNull("incomeLine")) null else o.getString("incomeLine"),
            labels =
                Labels(
                    today = labels.getString("today"),
                    addExpense = labels.getString("addExpense"),
                    addIncome = labels.getString("addIncome"),
                    summary = labels.getString("summary"),
                    // Absent before F35: the figures are spoken as they are.
                    hiddenSummary = labels.optString("hiddenSummary", ""),
                    // Absent before N-56: the money-in line is spoken as written.
                    hiddenIncome = labels.optString("hiddenIncome", ""),
                ),
            preview =
                Preview(
                    spentMonth = preview.getString("spentMonth"),
                    spentToday = preview.getString("spentToday"),
                    budgetText = preview.getString("budgetText"),
                ),
            quick =
                (0 until (quick?.length() ?: 0)).mapNotNull { i ->
                  quick?.optJSONObject(i)?.let { QuickCategory(it.getString("id"), it.getString("name")) }
                },
            again =
                (0 until (again?.length() ?: 0)).mapNotNull { i ->
                  again?.optJSONObject(i)?.let(::againOf)
                },
            last =
                last?.let(::againOf),
        )
      } catch (e: JSONException) {
        null
      }
    }

    fun monthKeyOf(c: Calendar): String =
        String.format(Locale.US, "%04d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1)

    fun dayKeyOf(c: Calendar): String =
        String.format(Locale.US, "%s-%02d", monthKeyOf(c), c.get(Calendar.DAY_OF_MONTH))

    /**
     * The key of the month [c] falls in when months start on [startDay]: its calendar month,
     * or the one before while the day is still before the start day (src/domain/period.ts).
     */
    fun periodKeyOf(c: Calendar, startDay: Int): String {
      if (c.get(Calendar.DAY_OF_MONTH) >= startDay) return monthKeyOf(c)
      val index = c.get(Calendar.YEAR) * 12 + c.get(Calendar.MONTH) - 1
      return String.format(Locale.US, "%04d-%02d", index / 12, index % 12 + 1)
    }

    /**
     * What a month is called on the widget: its name when months start on the 1st, else its
     * first and last day ("7 Nov – 6 Dec"), as the app's own label reads.
     */
    fun monthLabelFor(monthKey: String, startDay: Int, languageTag: String, now: Calendar): String {
      val first = (now.clone() as Calendar).apply {
        clear()
        set(monthKey.substring(0, 4).toInt(), monthKey.substring(5, 7).toInt() - 1, startDay)
      }
      if (startDay == 1) return monthName(first, languageTag)
      val last = (first.clone() as Calendar).apply {
        add(Calendar.MONTH, 1)
        add(Calendar.DAY_OF_MONTH, -1)
      }
      val locale = Locale.forLanguageTag(languageTag)
      val pattern = android.text.format.DateFormat.getBestDateTimePattern(locale, "dMMM")
      val format = gregorianFormat(pattern, locale, now)
      return "${format.format(first.time)} – ${format.format(last.time)}"
    }

    /** The month's stand-alone name ("November"), capitalised as the app shows it. */
    fun monthName(c: Calendar, languageTag: String): String {
      val locale = Locale.forLanguageTag(languageTag)
      // Format in the calendar's own zone: the formatter's default is the device zone, which names the
      // wrong month for a moment near midnight in another zone (CI runs in UTC, the tests in Asia/Kolkata).
      val name = gregorianFormat("LLLL", locale, c).format(c.time)
      return name.replaceFirstChar { if (it.isLowerCase()) it.titlecase(locale) else it.toString() }
    }

    /**
     * A formatter for [pattern] on the Gregorian calendar in [c]'s zone. Month keys are Gregorian
     * ('YYYY-MM'), so a locale whose own calendar is another one (th-TH is Buddhist on the JVM, or a
     * `-u-ca-` tag) must not name a different month or day; the app's labels pin it too (dateFormat.ts).
     */
    fun gregorianFormat(pattern: String, locale: Locale, c: Calendar): SimpleDateFormat =
        SimpleDateFormat(pattern, locale).apply {
          calendar = GregorianCalendar(c.timeZone, locale)
          timeZone = c.timeZone
        }
  }
}
