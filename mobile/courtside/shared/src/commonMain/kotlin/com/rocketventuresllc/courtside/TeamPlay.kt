package com.rocketventuresllc.courtside

// Team events (the website's lib/teamPlay.ts): a match between two teams is
// several doubles games (women's, men's, mixed...) played on one court, and a
// singles tiebreaker when the games are tied. games holds one [team1, team2]
// score per game, then the tiebreaker's. The app shows them; scores are
// entered on the website or at the desk.

private val kindShort = mapOf("womens" to "WD", "mens" to "MD", "mixed" to "MX", "open" to "D")
private val kindName = mapOf("womens" to "Women’s doubles", "mens" to "Men’s doubles", "mixed" to "Mixed doubles", "open" to "Doubles")

/** "MX2" when a kind repeats, else "WD". */
fun teamGameShort(games: List<String>, index: Int): String {
    val kind = games[index]
    val short = kindShort[kind] ?: "G"
    if (games.count { it == kind } < 2) return short
    return short + games.take(index + 1).count { it == kind }
}

/** "Mixed doubles 2" when a kind repeats, else "Women's doubles". */
fun teamGameLabel(games: List<String>, index: Int): String {
    val kind = games[index]
    val name = kindName[kind] ?: "Game ${index + 1}"
    if (games.count { it == kind } < 2) return name
    return "$name ${games.take(index + 1).count { it == kind }}"
}

/** Games won by each team (team 1 first), not counting the tiebreaker. */
fun teamWins(games: List<List<Int>>?, teamGames: List<String>): Pair<Int, Int> {
    var a = 0
    var b = 0
    games.orEmpty().take(teamGames.size).filter { it.size >= 2 }.forEach { if (it[0] > it[1]) a++ else b++ }
    return a to b
}

val Match.isTeamMatch get() = teamGames.isNotEmpty()

/** "WD 11–7 · MD 9–11 · TB 21–18", team 1 first. */
fun Match.teamGamesLine(): String =
    games.orEmpty().filter { it.size >= 2 }.mapIndexed { i, g ->
        val label = if (i < teamGames.size) teamGameShort(teamGames, i) else "TB"
        "$label ${g[0]}–${g[1]}"
    }.joinToString(" · ")

/** A team match on court: "Games 2–1 · now Mixed doubles 1". Null for other matches. */
fun CourtNow.teamLine(): String? {
    val kinds = teamGames.orEmpty()
    if (kinds.isEmpty()) return null
    val (a, b) = teamWins(games, kinds)
    val played = games.orEmpty().take(kinds.size).size
    val now = when {
        played < kinds.size -> " · now ${teamGameLabel(kinds, played)}"
        a == b && tiebreakerTo != null && (games?.size ?: 0) <= kinds.size -> " · now the tiebreaker"
        else -> ""
    }
    return "Games $a–$b$now"
}
