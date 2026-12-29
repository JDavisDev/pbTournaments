package com.rocketventuresllc.courtside

// One division. Before it starts: when, how it's played and who's in it. Once
// it has started: how far along it is, standings by pool, and its matches (pool play, then the
// bracket round by round) with scores, courts and who's next. Refreshes every
// 20 seconds.
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay

/** teams: who's entered, read only until the division starts. */
private class DivisionData(val standings: List<Standing>, val matches: List<Match>, val teams: List<TeamEntry>)

/** "Semifinal #1" → "Semifinal", as the website titles bracket rounds. */
private fun roundTitle(label: String) = label.replace(Regex(" #\\d+$"), "").replace(Regex(" \\d+$"), "")

private val sideOrder = mapOf("main" to 0, "losers" to 1, "final" to 2)

/** Playing now, then next, then later, then done. */
private val statusOrder = mapOf("in_progress" to 0, "assigned" to 0, "queued" to 1, "waiting" to 2, "completed" to 3, "cancelled" to 4)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DivisionScreen(tournamentId: String, opened: Division, nav: Navigator) {
    // As it was when opened, then kept current: the desk's alerts, and its start time until it starts.
    var division by remember(opened.id) { mutableStateOf(opened) }
    var data by remember { mutableStateOf<DivisionData?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var view by remember { mutableIntStateOf(0) }

    PollWhileVisible(opened.id, everyMs = 20_000) {
        try {
            data = coroutineScope {
                val now = async { divisions(tournamentId).firstOrNull { it.id == opened.id } }
                val s = async { standings(opened.id) }
                val m = async { divisionMatches(opened.id) }
                now.await()?.let { division = it }
                val teams = if (division.startedAt == null) tournamentTeams(tournamentId).filter { it.eventId == opened.id } else emptyList()
                DivisionData(s.await(), m.await(), teams)
            }
            error = null
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.readable()
        }
    }

    DetailScreen(division.name, onBack = nav::back) { frame ->
        LazyColumn(Modifier.fillMaxSize(), contentPadding = listPadding(frame), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (division.activeAlert != null) item { DivisionAlertCard(division) }
            error?.let { item { ErrorBanner(it) } }
            val d = data
            if (d == null) {
                if (error == null) item {
                    Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                }
                return@LazyColumn
            }
            if (division.startedAt == null) {
                item { Facts(division, d.teams.size) }
                // Before the schedule is built, who's in it is what there is to see.
                if (d.matches.isEmpty()) {
                    if (d.teams.isNotEmpty()) {
                        item { SectionTitle(if (division.kind == "singles") "Players" else "Teams", Modifier.padding(top = 14.dp)) }
                        item { Entered(d.teams) }
                    }
                    return@LazyColumn
                }
            } else {
                item { UnderWay(division, d.matches) }
            }
            item { Segmented(listOf("Standings", "Matches"), view, onSelect = { view = it }, Modifier.padding(vertical = 8.dp)) }
            if (view == 0) {
                if (d.standings.isEmpty()) {
                    item { EmptyState("No standings", "This division goes straight to a bracket. See Matches.") }
                } else {
                    val pools = d.standings.groupBy { it.pool }.entries.sortedBy { it.key }
                    pools.forEach { pool ->
                        item { PoolCard(pool.value, showTitle = pools.size > 1, teamPlay = division.teamGames.isNotEmpty()) }
                    }
                }
            } else {
                // The bracket first once there is one (it's what people check later in the day),
                // its rounds in play order; then each pool, live and upcoming matches before results.
                val places = medalPlaces(d.matches)
                val bracket = d.matches.filter { it.stage == "bracket" }
                    .sortedWith(compareBy<Match>({ sideOrder[it.side] ?: 0 }, { it.round }, { it.position }))
                bracket.groupBy { (sideOrder[it.side] ?: 0) * 100 + it.round }.values.forEach { round ->
                    item { SectionTitle(roundTitle(round.first().label), Modifier.padding(top = 8.dp)) }
                    item { MatchList(round, places) }
                }
                val pools = d.matches.filter { it.stage == "pool" && !it.isBye }.groupBy { it.poolLetter ?: "" }.entries.sortedBy { it.key }
                pools.forEach { (letter, matches) ->
                    item { SectionTitle(if (pools.size > 1 && letter.isNotBlank()) "Pool $letter" else "Pool play", Modifier.padding(top = 8.dp)) }
                    item { MatchList(matches.sortedBy { statusOrder[it.status] ?: 9 }, places) }
                }
            }
        }
    }
}

/** Before it starts: when, how it's played, and for whom. */
@Composable
private fun Facts(d: Division, teams: Int) {
    val facts = listOfNotNull(
        d.startLabel?.let { "Starts" to it.removePrefix("Starts ") },
        if (teams > 0) "Entered" to d.entryCount(teams) else null,
        if (d.format.isNotBlank()) "Format" to d.formatLabel else null,
        "Games" to d.gamesLabel,
        d.levelLabel?.let { "Level" to it },
    )
    Panel {
        facts.forEachIndexed { i, (label, value) ->
            if (i > 0) RowDivider()
            FactRow(label, value)
        }
    }
}

@Composable
private fun Entered(teams: List<TeamEntry>) {
    Panel {
        teams.forEachIndexed { i, team ->
            if (i > 0) RowDivider()
            Text(team.name, Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 16.dp), style = MaterialTheme.typography.bodyLarge)
        }
    }
}

/** Once it has started: whether it's still going, how far along it is, and the game format. */
@Composable
private fun UnderWay(d: Division, matches: List<Match>) {
    val playable = matches.filter { !it.isBye && !it.team1Bye && !it.team2Bye && it.status != "cancelled" }
    val progress = Progress(playable.count { it.status == "completed" }, playable.size)
    Column(Modifier.padding(horizontal = 4.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        when {
            d.finalizedAt != null -> StatusText("Final results")
            progress.finished -> StatusText("Finished")
            else -> {
                StatusText("Playing now", Tone.Live)
                ProgressLine(progress)
                Text(d.gamesLabel, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun PoolCard(rows: List<Standing>, showTitle: Boolean, teamPlay: Boolean) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (showTitle) SectionTitle("Pool ${rows.first().poolLetter ?: rows.first().pool}", Modifier.padding(top = 8.dp))
        Panel {
            Row(Modifier.padding(start = 20.dp, end = 20.dp, top = 14.dp, bottom = 6.dp)) {
                Text("Team", Modifier.weight(1f).padding(start = 36.dp), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("W–L", Modifier.width(56.dp), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.End)
                // Team divisions: games won–lost rank next, so they replace +/−.
                Text(if (teamPlay) "Games" else "+/−", Modifier.width(64.dp), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.End)
            }
            rows.sortedBy { it.poolRank }.forEachIndexed { index, s ->
                // Keyed by team: a team that moves up or down slides to its new place.
                key(s.teamId) {
                    Column(Modifier.slideToPlace(index)) {
                        RowDivider(start = 56.dp)
                        val leader = s.poolRank == 1
                        Row(Modifier.padding(horizontal = 20.dp, vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                            // The rank, plain; the leader in green.
                            RollingText(
                                "${s.poolRank}",
                                Modifier.width(36.dp),
                                style = MaterialTheme.typography.titleSmall,
                                color = if (leader) MaterialTheme.colorScheme.live else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                                s.teamName,
                                Modifier.weight(1f),
                                style = MaterialTheme.typography.bodyLarge,
                                fontWeight = if (leader) FontWeight.SemiBold else FontWeight.Normal,
                            )
                            RollingText("${s.wins}–${s.losses}", Modifier.width(56.dp), textAlign = TextAlign.End, fontWeight = FontWeight.SemiBold)
                            RollingText(
                                if (teamPlay) "${s.gamesWon}–${s.gamesLost}" else if (s.pointDiff > 0) "+${s.pointDiff}" else "${s.pointDiff}",
                                Modifier.width(64.dp),
                                textAlign = TextAlign.End,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MatchList(matches: List<Match>, places: Map<String, Place>) {
    Panel {
        matches.forEachIndexed { i, m ->
            // Keyed by match: pool matches reorder as they finish, and each row keeps its own glow.
            key(m.id) {
                if (i > 0) RowDivider()
                MatchRow(m, places)
            }
        }
    }
}

/**
 * Both teams, the winner in bold, and the score or where the match stands.
 * Medal places in their color (Celebrate.kt); a fresh win glows green.
 */
@Composable
private fun MatchRow(m: Match, places: Map<String, Place>) {
    fun place(teamId: String?) = teamId?.let { places["${m.id}:$it"] }
    // Each team line pads itself by 8dp (for its medal color), so the row's start is 8dp less.
    Row(Modifier.fillMaxWidth().padding(start = 12.dp, end = 20.dp, top = 16.dp, bottom = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            if (m.isTeamMatch) {
                // A team match: games won by each team, then each game's score below.
                val wins = if (m.games.isNullOrEmpty()) null else teamWins(m.games, m.teamGames)
                TeamLine(m.team1Name.ifBlank { "To be decided" }, m.winnerTeamId != null && m.winnerTeamId == m.team1Id, wins?.let { listOf(it.first) }, place(m.team1Id))
                TeamLine(m.team2Name.ifBlank { "To be decided" }, m.winnerTeamId != null && m.winnerTeamId == m.team2Id, wins?.let { listOf(it.second) }, place(m.team2Id))
                if (!m.games.isNullOrEmpty()) {
                    RollingText(m.teamGamesLine(), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            } else {
                TeamLine(m.team1Name.ifBlank { "To be decided" }, m.winnerTeamId != null && m.winnerTeamId == m.team1Id, m.games?.mapNotNull { it.getOrNull(0) }, place(m.team1Id))
                TeamLine(m.team2Name.ifBlank { "To be decided" }, m.winnerTeamId != null && m.winnerTeamId == m.team2Id, m.games?.mapNotNull { it.getOrNull(1) }, place(m.team2Id))
            }
        }
        Box(Modifier.padding(start = 12.dp)) {
            when (m.status) {
                "assigned", "in_progress" -> StatusText(m.courtName ?: "On court", Tone.Live)
                "queued" -> StatusText("Up next")
                "waiting" -> StatusText("Later")
                "completed" -> if (m.forfeit) StatusText("Forfeit")
                "cancelled" -> StatusText(if (m.isBye) "Bye" else "Not played")
            }
        }
    }
}

@Composable
private fun TeamLine(name: String, won: Boolean, points: List<Int>?, place: Place? = null) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(6.dp)).resultGlow(won, place).padding(horizontal = 8.dp, vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            name,
            Modifier.weight(1f, fill = false),
            style = MaterialTheme.typography.bodyLarge,
            fontWeight = if (won || place != null) FontWeight.SemiBold else FontWeight.Normal,
            color = if (won || place != null || points.isNullOrEmpty()) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (place == Place.Gold) {
            Icon(Icons.Trophy, contentDescription = "Champion", tint = Color(0xFFA9831A), modifier = Modifier.padding(start = 6.dp).size(16.dp))
        }
        Spacer(Modifier.weight(1f))
        points?.forEach { p ->
            RollingText(
                "$p",
                Modifier.width(34.dp),
                textAlign = TextAlign.End,
                fontWeight = if (won) FontWeight.SemiBold else FontWeight.Normal,
                color = if (won) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
