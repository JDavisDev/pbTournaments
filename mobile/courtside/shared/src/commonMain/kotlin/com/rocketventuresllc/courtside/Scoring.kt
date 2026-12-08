package com.rocketventuresllc.courtside

// Checks a score before it's saved, the same as the website
// (web/src/lib/scoring.ts): what blocks saving (a tie, too few games) and what
// only needs a second look (11-10 without a cap, 14-11). The database accepts
// any finished score, because formats vary.
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

data class ScoringRules(val gamesTo: Int, val bestOf: Int, val cap: Int?)

fun Match.rules() = ScoringRules(gamesTo, bestOf.coerceAtLeast(1), pointCap)

fun ScoringRules.describe(): String {
    val games = if (bestOf == 1) "One game" else "Best of $bestOf"
    // A cap equal to the game score is win by 1.
    if (cap == gamesTo) return "$games to $gamesTo, win by 1"
    return "$games to $gamesTo, win by 2" + (cap?.let { ", capped at $it" } ?: "")
}

data class ScoreCheck(
    /** Team 1's points first. */
    val games: List<Pair<Int, Int>>,
    /** 1 or 2; null when it can't be saved. */
    val winner: Int?,
    val wins: Pair<Int, Int>,
    /** Can't be saved. */
    val error: String?,
    /** Can be saved once the player confirms. */
    val warnings: List<String>,
)

/** rows: each game's points as typed, team 1 first; games not played are left empty. */
fun checkScore(rows: List<Pair<String, String>>, rules: ScoringRules): ScoreCheck {
    val needed = rules.bestOf / 2 + 1
    val games = mutableListOf<Pair<Int, Int>>()
    var wins1 = 0
    var wins2 = 0
    val warnings = mutableListOf<String>()
    fun fail(error: String) = ScoreCheck(games, null, wins1 to wins2, error, warnings)

    rows.forEachIndexed { i, (a, b) ->
        val n = i + 1
        if (a.isEmpty() && b.isEmpty()) return@forEachIndexed
        if (a.isEmpty() || b.isEmpty()) return fail("Enter both scores for game $n.")
        if (wins1 == needed || wins2 == needed) return fail("The match was already won before game $n.")
        val g = a.toInt() to b.toInt()
        val hi = max(g.first, g.second)
        val lo = min(g.first, g.second)
        if (hi > 99) return fail("Game $n: $hi isn’t a possible score.")
        if (hi == lo) return fail("Game $n can’t end tied.")
        games += g
        if (g.first > g.second) wins1++ else wins2++

        val label = if (rules.bestOf == 1) "The game" else "Game $n"
        val cappedFinish = rules.cap != null && hi == rules.cap
        when {
            rules.cap != null && hi > rules.cap -> warnings += "$label went past the cap of ${rules.cap} ($hi–$lo)."
            hi < rules.gamesTo -> warnings += "$label ended at $hi–$lo, before reaching ${rules.gamesTo}."
            hi - lo == 1 && !cappedFinish -> warnings += "$label was won by 1 point ($hi–$lo)."
            // Past the target, a game ends as soon as one side leads by 2.
            hi > rules.gamesTo && abs(hi - lo) > 2 && !cappedFinish ->
                warnings += "$label would have ended at ${max(rules.gamesTo, lo + 2)}–$lo, not $hi–$lo."
        }
    }

    if (games.isEmpty()) return fail("Enter the score.")
    if (wins1 < needed && wins2 < needed) return fail("Best of ${rules.bestOf}: a team needs $needed game wins.")
    return ScoreCheck(games, if (wins1 == needed) 1 else 2, wins1 to wins2, null, warnings)
}

/** "11–9" or "2–1 (11–9, 8–11, 11–6)", from the winner's side. */
fun ScoreCheck.winnerScoreline(): String {
    val w = winner ?: return ""
    val games = games.map { (a, b) -> if (w == 1) "$a–$b" else "$b–$a" }
    if (games.size == 1) return games[0]
    val (won, lost) = if (w == 1) wins else wins.second to wins.first
    return "$won–$lost (${games.joinToString(", ")})"
}
