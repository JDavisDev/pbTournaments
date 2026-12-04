package com.rocketventuresllc.courtside

// Live courts, like the gym's TV board: the courts in play with their match
// and how long it's been on, then the queue (the matches that go on next, in
// order), then the open courts in a line. Refreshes every 15 seconds, or on a pull.
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay

private class Live(val courts: List<CourtNow>, val queue: List<QueuedMatch>)


@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LiveCourtsScreen(tournamentId: String, name: String, nav: Navigator) {
    var live by remember { mutableStateOf<Live?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reloads by remember { mutableIntStateOf(0) }
    var refreshing by remember { mutableStateOf(false) }

    PollWhileVisible(reloads, everyMs = 15_000) {
        try {
            live = coroutineScope {
                val c = async { courtBoard(tournamentId) }
                val q = async { upNext(tournamentId) }
                Live(c.await(), q.await())
            }
            error = null
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.readable()
        }
        refreshing = false
    }

    DetailScreen("Live courts", onBack = nav::back) { frame ->
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = {
                refreshing = true
                reloads++
            },
            modifier = Modifier.fillMaxSize().padding(top = frame.calculateTopPadding()),
        ) {
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(
                    start = 16.dp,
                    end = 16.dp,
                    top = 4.dp,
                    bottom = frame.calculateBottomPadding() + 24.dp,
                ),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item {
                    Text(
                        "$name · updates on its own",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(horizontal = 4.dp),
                    )
                }
                error?.let { item { ErrorBanner(it) } }
                val l = live
                if (l == null) {
                    if (error == null) item {
                        Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                    }
                    return@LazyColumn
                }
                if (l.courts.isEmpty() && l.queue.isEmpty()) {
                    item { EmptyState("Nothing on court yet", "Courts and the queue show up here once play starts.") }
                    return@LazyColumn
                }

                val playing = l.courts.filter { it.matchId != null }
                if (playing.isNotEmpty()) {
                    item { SectionTitle("On court · ${playing.size} of ${l.courts.size}") }
                    // Two to a row.
                    playing.chunked(2).forEach { pair ->
                        item {
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                pair.forEach { CourtCard(it, Modifier.weight(1f)) }
                                if (pair.size == 1) Spacer(Modifier.weight(1f))
                            }
                        }
                    }
                }

                item { SectionTitle("Up next") }
                if (l.queue.isEmpty()) {
                    item {
                        Text(
                            "No matches waiting.",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 4.dp),
                        )
                    }
                } else {
                    item { Queue(l.queue) }
                }

                val open = l.courts.filter { it.matchId == null }
                if (open.isNotEmpty()) {
                    item { SectionTitle(if (playing.isEmpty()) "Courts · all ${l.courts.size} open" else "Open courts") }
                    item { OpenCourts(open) }
                }
            }
        }
    }
}

/** A court in play: its match and how long it's been on. */
@Composable
private fun CourtCard(c: CourtNow, modifier: Modifier) {
    Card(
        modifier = modifier.heightIn(min = 150.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.primaryContainer,
            contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
        ),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(c.courtName, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                minutesSince(c.startedAt)?.let { Text("$it min", style = MaterialTheme.typography.labelMedium) }
            }
            Text(c.team1Name.orEmpty(), style = MaterialTheme.typography.bodyLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text("vs", style = MaterialTheme.typography.labelMedium)
            Text(c.team2Name.orEmpty(), style = MaterialTheme.typography.bodyLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
            c.eventName?.let { Text(it, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        }
    }
}

/** Courts with nothing on them, as small chips; closed ones say so. */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun OpenCourts(courts: List<CourtNow>) {
    androidx.compose.foundation.layout.FlowRow(
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.padding(horizontal = 4.dp),
    ) {
        courts.forEach { c ->
            StatusChip(if (c.outOfService) "${c.courtName} · closed" else c.courtName, if (c.outOfService) Tone.Bad else Tone.Neutral)
        }
    }
}

@Composable
private fun Queue(queue: List<QueuedMatch>) {
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow)) {
        queue.forEachIndexed { i, q ->
            if (i > 0) HorizontalDivider(Modifier.padding(start = 64.dp), color = MaterialTheme.colorScheme.outlineVariant)
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Surface(
                    shape = CircleShape,
                    color = if (q.blockedReason == null) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHighest,
                    contentColor = if (q.blockedReason == null) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(36.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) { Text("${q.queueRank}", style = MaterialTheme.typography.labelLarge) }
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text("${q.team1Name} vs ${q.team2Name}", style = MaterialTheme.typography.bodyLarge)
                    Text(
                        listOf(q.eventName, q.label).filter { it.isNotBlank() }.joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Box(Modifier.padding(top = 4.dp)) { QueueStatus(q) }
                }
            }
        }
    }
}

/** What players see about a queued match (the website's QueueStatus, player view). */
@Composable
private fun QueueStatus(q: QueuedMatch) = when (q.blockedReason) {
    null -> StatusChip("Next up", Tone.Good)
    "waiting_for_championship_court" ->
        StatusChip(q.waitingForCourt?.let { "Waiting for Main court ($it)" } ?: "Waiting for championship court", Tone.Warn)
    "division_not_started" -> StatusChip("Division not started", Tone.Warn)
    else -> StatusChip("Scheduled")
}
