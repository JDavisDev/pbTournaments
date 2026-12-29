package com.rocketventuresllc.courtside

// Dates and times: the server stores and sends UTC; the app always works in
// the phone's local time. Every "today" comes from here, server timestamps
// become local dates and times here, and nothing elsewhere slices an ISO
// string or compares against UTC.
//
// Two kinds of value come from the server:
//   * calendar dates ("2026-11-07": a tournament's day, a birthday): no time
//     zone, shown as they are;
//   * timestamps ("2026-11-07T15:04:05+00:00"): instants, converted to the
//     phone's local time to show or to compare by day.
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.daysUntil
import kotlinx.datetime.minus
import kotlinx.datetime.number
import kotlinx.datetime.toLocalDateTime
import kotlinx.datetime.todayIn
import kotlin.time.Clock
import kotlin.time.ExperimentalTime
import kotlin.time.Instant

private val zone get() = TimeZone.currentSystemDefault()

/** Today where the phone is. */
@OptIn(ExperimentalTime::class)
fun localToday(): LocalDate = Clock.System.todayIn(zone)

/** A server timestamp as an instant, or null if it isn't one. */
@OptIn(ExperimentalTime::class)
fun parseInstant(value: String?): Instant? = value?.let { runCatching { Instant.parse(it) }.getOrNull() }

/**
 * A server value as a local calendar date: a date as it is, a timestamp as
 * the phone's local date at that moment.
 */
@OptIn(ExperimentalTime::class)
fun localDateOf(value: String?): LocalDate? {
    if (value.isNullOrBlank()) return null
    if (value.length == 10) return runCatching { LocalDate.parse(value) }.getOrNull()
    return parseInstant(value)?.toLocalDateTime(zone)?.date
}

/** Whole minutes since a server timestamp (for "12 min" on court), or null. */
@OptIn(ExperimentalTime::class)
fun minutesSince(value: String?): Long? =
    parseInstant(value)?.let { (Clock.System.now() - it).inWholeMinutes.coerceAtLeast(0) }

/** Whether a server timestamp is still ahead of now. */
@OptIn(ExperimentalTime::class)
fun isFuture(value: String?): Boolean? = parseInstant(value)?.let { it > Clock.System.now() }

private val months = listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
private val weekdays = mapOf(
    DayOfWeek.MONDAY to "Mon", DayOfWeek.TUESDAY to "Tue", DayOfWeek.WEDNESDAY to "Wed", DayOfWeek.THURSDAY to "Thu",
    DayOfWeek.FRIDAY to "Fri", DayOfWeek.SATURDAY to "Sat", DayOfWeek.SUNDAY to "Sun",
)

/** "Sat, Nov 7": a date as it is, a timestamp on the phone's local day. */
fun formatDay(value: String): String {
    val date = localDateOf(value) ?: return value
    return "${weekdays[date.dayOfWeek]}, ${months[date.month.number - 1]} ${date.day}"
}

/** "Sat, Nov 7 – Sun, Nov 8", or one day. */
fun formatDays(start: String, end: String?) =
    if (end.isNullOrBlank() || end == start) formatDay(start) else "${formatDay(start)} – ${formatDay(end)}"

/** "Mar 21, 1992" for a birth date. */
fun formatLongDate(value: String): String {
    val date = localDateOf(value) ?: return value
    return "${months[date.month.number - 1]} ${date.day}, ${date.year}"
}

/** A week before today, as the server's date text: a multi-day tournament stays "current" while it runs. */
fun weekAgo(): String = localToday().minus(7, DateTimeUnit.DAY).toString()

/** On or after the start day and within the week (multi-day events), by the phone's calendar: when checking in makes sense. */
fun isTournamentDay(startsOn: String): Boolean {
    val start = localDateOf(startsOn) ?: return false
    val today = localToday()
    return start <= today && start >= today.minus(7, DateTimeUnit.DAY)
}

/** Days from today to a date: 0 today, negative once it's past. */
fun daysUntil(value: String): Int? = localDateOf(value)?.let { localToday().daysUntil(it) }

/** "Today", "Tomorrow", "In 24 days"; null once it's past. */
fun daysUntilLabel(value: String): String? = when (val days = daysUntil(value)) {
    null -> null
    0 -> "Today"
    1 -> "Tomorrow"
    else -> if (days > 1) "In $days days" else null
}

/** "JAN" and "22", for a date shown as a block. */
fun monthAndDay(value: String): Pair<String, String>? =
    localDateOf(value)?.let { months[it.month.number - 1].uppercase() to it.day.toString() }

/** Minutes into the day on the phone's clock. */
@OptIn(ExperimentalTime::class)
fun localMinuteOfDay(): Int = Clock.System.now().toLocalDateTime(zone).let { it.hour * 60 + it.minute }

/** Now, in ms since the epoch. */
@OptIn(ExperimentalTime::class)
fun epochMs(): Long = Clock.System.now().toEpochMilliseconds()

/** A moment (ms since the epoch) as the phone's clock time, to the nearest 5 minutes: "11:15 AM". */
@OptIn(ExperimentalTime::class)
fun formatClock(epochMs: Long): String {
    val five = 5 * 60_000L
    return clockText(Instant.fromEpochMilliseconds((epochMs + five / 2) / five * five).toLocalDateTime(zone))
}

/** A server timestamp as the phone's clock time, as it is: "9:00 AM". */
@OptIn(ExperimentalTime::class)
fun formatTimeOf(value: String?): String? = parseInstant(value)?.let { clockText(it.toLocalDateTime(zone)) }

private fun clockText(t: kotlinx.datetime.LocalDateTime): String {
    val hour = if (t.hour % 12 == 0) 12 else t.hour % 12
    return "$hour:${t.minute.toString().padStart(2, '0')} ${if (t.hour < 12) "AM" else "PM"}"
}
