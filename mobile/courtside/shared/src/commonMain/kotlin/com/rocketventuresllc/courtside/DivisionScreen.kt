package com.rocketventuresllc.courtside

// One division: standings by pool, and its matches (pool play, then the
// bracket round by round) with scores, courts and who's next. Refreshes every
// 20 seconds.
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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

private class DivisionData(val standings: List<Standing>, val matches: List<Match>)

/** "Semifinal #1" → "Semifinal", as the website titles bracket rounds. */
private fun roundTitle(label: String) = label.replace(Regex(" #\\d+$"), "").replace(Regex(" \\d+$"), "")

private val sideOrder = mapOf("main" to 0, "losers" to 1, "final" to 2)

/** Playing now, then next, then later, then done. */
private val statusOrder = mapOf("in_progress" to 0, "assigned" to 0, "queued" to 1, "waiting" to 2, "completed" to 3, "cancelled" to 4)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DivisionScreen(tournamentId: String, division: Division, nav: Navigator) {
    var data by remember { mutableStateOf<DivisionData?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var view by remember { mutableIntStateOf(0) }

    PollWhileVisible(division.id, everyMs = 20_000) {
        try {
            data = coroutineScope {
                val s = async { standings(division.id) }
                val m = async { divisionMatches(division.id) }
                DivisionData(s.await(), m.await())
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
            item {
                SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                    listOf("Standings", "Matches").forEachIndexed { i, label ->
                        SegmentedButton(
                            selected = view == i,
                            onClick = { view = i },
                            shape = SegmentedButtonDefaults.itemShape(i, 2),
                        ) { Text(label) }
                    }
                }
            }
            error?.let { item { ErrorBanner(it) } }
            val d = data
            if (d == null) {
                if (error == null) item {
                    Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                }
                return@LazyColumn
            }
            if (d.matches.isEmpty() && d.standings.isEmpty()) {
                item { EmptyState("Not started yet", "The schedule and standings show up here once the division starts.") }
                return@LazyColumn
            }
            if (view == 0) {
                if (d.standings.isEmpty()) {
                    item { EmptyState("No standings", "This division goes straight to a bracket. See Matches.") }
                } else {
                    val pools = d.standings.groupBy { it.pool }.entries.sortedBy { it.key }
                    pools.forEach { pool ->
                        item { PoolCard(pool.value, showTitle = pools.size > 1) }
                    }
                }
            } else {
                // The bracket first once there is one (it's what people check later in the day),
                // its rounds in play order; then each pool, live and upcoming matches before results.
                val bracket = d.matches.filter { it.stage == "bracket" }
                    .sortedWith(compareBy<Match>({ sideOrder[it.side] ?: 0 }, { it.round }, { it.position }))
                bracket.groupBy { (sideOrder[it.side] ?: 0) * 100 + it.round }.values.forEach { round ->
                    item { SectionTitle(roundTitle(round.first().label)) }
                    item { MatchList(round) }
                }
                val pools = d.matches.filter { it.stage == "pool" && !it.isBye }.groupBy { it.poolLetter ?: "" }.entries.sortedBy { it.key }
                pools.forEach { (letter, matches) ->
                    item { SectionTitle(if (pools.size > 1 && letter.isNotBlank()) "Pool $letter" else "Pool play") }
                    item { MatchList(matches.sortedBy { statusOrder[it.status] ?: 9 }) }
                }
            }
        }
    }
}

@Composable
private fun PoolCard(rows: List<Standing>, showTitle: Boolean) {
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow)) {
        Column(Modifier.padding(vertical = 12.dp)) {
            if (showTitle) {
                Text(
                    "Pool ${rows.first().poolLetter ?: rows.first().pool}",
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 4.dp),
                )
            }
            Row(Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                Text("Team", Modifier.weight(1f), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("W–L", Modifier.width(56.dp), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.End)
                Text("+/−", Modifier.width(56.dp), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.End)
            }
            rows.sortedBy { it.poolRank }.forEach { s ->
                HorizontalDivider(Modifier.padding(horizontal = 20.dp), color = MaterialTheme.colorScheme.outlineVariant)
                Row(Modifier.padding(horizontal = 20.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Surface(
                        shape = CircleShape,
                        color = if (s.poolRank == 1) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHighest,
                        modifier = Modifier.size(30.dp),
                    ) {
                        Box(contentAlignment = Alignment.Center) { Text("${s.poolRank}", style = MaterialTheme.typography.labelMedium) }
                    }
                    Text(s.teamName, Modifier.weight(1f).padding(start = 12.dp), style = MaterialTheme.typography.bodyLarge)
                    Text("${s.wins}–${s.losses}", Modifier.width(56.dp), textAlign = TextAlign.End, fontWeight = FontWeight.SemiBold)
                    Text(
                        if (s.pointDiff > 0) "+${s.pointDiff}" else "${s.pointDiff}",
                        Modifier.width(56.dp),
                        textAlign = TextAlign.End,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

@Composable
private fun MatchList(matches: List<Match>) {
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow)) {
        matches.forEachIndexed { i, m ->
            if (i > 0) HorizontalDivider(Modifier.padding(start = 20.dp), color = MaterialTheme.colorScheme.outlineVariant)
            MatchRow(m)
        }
    }
}

/** Both teams, the winner in bold, and the score or where the match stands. */
@Composable
private fun MatchRow(m: Match) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            TeamLine(m.team1Name.ifBlank { "To be decided" }, m.winnerTeamId != null && m.winnerTeamId == m.team1Id, m.games?.mapNotNull { it.getOrNull(0) })
            TeamLine(m.team2Name.ifBlank { "To be decided" }, m.winnerTeamId != null && m.winnerTeamId == m.team2Id, m.games?.mapNotNull { it.getOrNull(1) })
        }
        Box(Modifier.padding(start = 12.dp)) {
            when (m.status) {
                "assigned", "in_progress" -> StatusChip(m.courtName ?: "On court", Tone.Live)
                "queued" -> StatusChip("Up next")
                "waiting" -> StatusChip("Later")
                "completed" -> if (m.forfeit) StatusChip("Forfeit")
                "cancelled" -> StatusChip(if (m.isBye) "Bye" else "Not played")
            }
        }
    }
}

@Composable
private fun TeamLine(name: String, won: Boolean, points: List<Int>?) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(
            name,
            Modifier.weight(1f),
            style = MaterialTheme.typography.bodyLarge,
            fontWeight = if (won) FontWeight.Bold else FontWeight.Normal,
        )
        points?.forEach { p ->
            Text(
                "$p",
                Modifier.width(32.dp),
                textAlign = TextAlign.End,
                fontWeight = if (won) FontWeight.Bold else FontWeight.Normal,
            )
        }
    }
}
