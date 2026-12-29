package com.rocketventuresllc.courtside

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class EventInfoTest {
    @Test
    fun timesComeOutAndNotesStay() {
        val info = readDetails(
            """
            Schedule:
            Check-in: 8:15 AM
            • Check-in closes at 8:45 AM
            8:50 AM - Announcements & Rules

            Pickleball
            Games to 11, win by 1, 15-minute cap.
            Side-out scoring.
            """.trimIndent(),
        )
        assertEquals(
            listOf(InfoTime("Check-in", "8:15 AM"), InfoTime("Check-in closes", "8:45 AM"), InfoTime("Announcements & Rules", "8:50 AM")),
            info.times,
        )
        assertEquals(listOf(InfoSection("Pickleball", "Games to 11, win by 1, 15-minute cap.\nSide-out scoring.")), info.sections)
    }

    @Test
    fun sentencesAndMixedDaysAreLeftAlone() {
        val prose = "Check-in opens at 7:30 in the main lobby.\nFree parking in the north lot."
        assertTrue(readDetails(prose).times.isEmpty())
        assertEquals(listOf(InfoSection(null, prose)), readDetails(prose).sections)
        assertTrue(readDetails("Saturday\nCheck-in 8:15 AM\n\nSunday\nWarm-up 8:45 AM").times.isEmpty())
        assertTrue(readDetails("Pickleball\nCheck-in 8:15 AM\n\nCornhole\nWarm-up 9 AM").times.isEmpty())
        assertTrue(readDetails("Men's\nCheck-in 8:15 AM\n\nWomen's\nCheck-in 11 AM").times.isEmpty())
    }

    @Test
    fun timesEnd() {
        assertEquals(495, InfoTime("", "8:15 AM").endsAt())
        assertEquals(525, InfoTime("", "8:00 – 8:45 AM").endsAt())
        assertEquals(12 * 60, InfoTime("", "12 PM").endsAt())
        assertNull(InfoTime("", "7:30").endsAt())
    }

    @Test
    fun divisionsInWords() {
        val d = Division("d", "Men's 3.5", format = "pools_to_bracket", gamesTo = 15, pointCap = 15, skillRule = "and_under", skillLevel = 3.5, minAge = 50)
        assertEquals("Pool play, then single elimination", d.formatLabel)
        assertEquals("One game to 15, win by 1", d.gamesLabel)
        assertEquals("3.5 & under · ages 50+", d.levelLabel)
        assertNull(Division("d", "Open").levelLabel)
    }
}
