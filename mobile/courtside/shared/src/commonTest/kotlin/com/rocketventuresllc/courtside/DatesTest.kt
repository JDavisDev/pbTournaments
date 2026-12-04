package com.rocketventuresllc.courtside

import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.TimeZone
import kotlinx.datetime.minus
import kotlinx.datetime.plus
import kotlinx.datetime.toLocalDateTime
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.ExperimentalTime
import kotlin.time.Instant

@OptIn(ExperimentalTime::class)
class DatesTest {
    @Test
    fun calendarDatesShowAsTheyAre() {
        assertEquals("Sat, Nov 7", formatDay("2026-11-07"))
        assertEquals("Fri, Feb 26 – Sun, Feb 28", formatDays("2027-02-26", "2027-02-28"))
        assertEquals("Mar 21, 1992", formatLongDate("1992-03-21"))
        assertEquals("not a date", formatDay("not a date"))
    }

    @Test
    fun timestampsBecomeThePhonesLocalDate() {
        val stamp = "2026-11-07T03:30:00+00:00"
        val local = Instant.parse(stamp).toLocalDateTime(TimeZone.currentSystemDefault()).date
        assertEquals(local, localDateOf(stamp))
    }

    @Test
    fun tournamentDayUsesThePhonesCalendar() {
        val today = localToday()
        assertTrue(isTournamentDay(today.toString()))
        assertTrue(isTournamentDay(today.minus(3, DateTimeUnit.DAY).toString()))
        assertFalse(isTournamentDay(today.plus(1, DateTimeUnit.DAY).toString()))
        assertFalse(isTournamentDay(today.minus(8, DateTimeUnit.DAY).toString()))
        assertEquals(today.minus(7, DateTimeUnit.DAY).toString(), weekAgo())
    }

    @Test
    fun instantsCompareAndCount() {
        val soon = (Clock.System.now() + kotlin.time.Duration.parse("1h")).toString()
        val earlier = (Clock.System.now() - kotlin.time.Duration.parse("12m")).toString()
        assertEquals(true, isFuture(soon))
        assertEquals(false, isFuture(earlier))
        assertEquals(12L, minutesSince(earlier))
        assertNull(minutesSince("garbage"))
    }
}
