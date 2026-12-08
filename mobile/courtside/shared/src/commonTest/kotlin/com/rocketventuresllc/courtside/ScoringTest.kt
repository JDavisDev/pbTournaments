package com.rocketventuresllc.courtside

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class ScoringTest {
    private val oneTo11 = ScoringRules(gamesTo = 11, bestOf = 1, cap = null)
    private val bestOf3 = ScoringRules(gamesTo = 11, bestOf = 3, cap = null)

    @Test
    fun aWinNeedsNoSecondLook() {
        val c = checkScore(listOf("11" to "7"), oneTo11)
        assertEquals(1, c.winner)
        assertNull(c.error)
        assertEquals(emptyList(), c.warnings)
        assertEquals("11–7", c.winnerScoreline())
    }

    @Test
    fun tiesAndMissingScoresCantBeSaved() {
        assertEquals("Game 1 can’t end tied.", checkScore(listOf("9" to "9"), oneTo11).error)
        assertEquals("Enter both scores for game 1.", checkScore(listOf("11" to ""), oneTo11).error)
        assertEquals("Enter the score.", checkScore(listOf("" to ""), oneTo11).error)
        assertEquals("Best of 3: a team needs 2 game wins.", checkScore(listOf("11" to "5", "" to ""), bestOf3).error)
        assertEquals("The match was already won before game 3.", checkScore(listOf("11" to "5", "11" to "6", "11" to "3"), bestOf3).error)
    }

    @Test
    fun unusualScoresGetAWarning() {
        assertEquals(listOf("The game was won by 1 point (11–10)."), checkScore(listOf("11" to "10"), oneTo11).warnings)
        assertEquals(listOf("The game ended at 9–4, before reaching 11."), checkScore(listOf("9" to "4"), oneTo11).warnings)
        assertEquals(listOf("The game would have ended at 11–6, not 14–6."), checkScore(listOf("14" to "6"), oneTo11).warnings)
        assertEquals(emptyList(), checkScore(listOf("11" to "10"), ScoringRules(11, 1, 11)).warnings)
    }

    @Test
    fun theScorelineIsFromTheWinnersSide() {
        val c = checkScore(listOf("9" to "11", "11" to "8", "6" to "11"), bestOf3)
        assertEquals(2, c.winner)
        assertEquals("2–1 (11–9, 8–11, 11–6)", c.winnerScoreline())
        assertEquals("Best of 3 to 11, win by 2", bestOf3.describe())
    }
}
