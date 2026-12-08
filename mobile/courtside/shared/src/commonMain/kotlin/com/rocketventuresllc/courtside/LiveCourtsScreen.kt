package com.rocketventuresllc.courtside

// Live courts, like the gym's TV board. "Live" shows the courts in play, one
// full-width card each with the match and how long it's been on, then the
// queue (the matches that go on next, in order). "All courts" lists every
// court, open ones included. A search box narrows the courts by number.
// Refreshes every 15 seconds, or on a pull.
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope

private class Live(val courts: List<CourtNow>, val queue: List<QueuedMatch>)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LiveCourtsScreen(tournamentId: String, name: String, nav: Navigator) {
    var live by remember { mutableStateOf<Live?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reloads by remember { mutableIntStateOf(0) }
    var refreshing by remember { mutableStateOf(false) }
    var showAll by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }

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
                contentPadding = PaddingValues(
                    start = ScreenSide,
                    end = ScreenSide,
                    top = 8.dp,
                    bottom = frame.calculateBottomPadding() + 40.dp,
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
                val searching = query.isNotBlank()
                item {
                    Segmented(
                        listOf("Live · ${playing.size}", "All courts · ${l.courts.size}"),
                        selected = if (showAll) 1 else 0,
                        onSelect = { showAll = it == 1 },
                    )
                }
                if (l.courts.isNotEmpty()) item { CourtSearch(query) { query = it } }

                val shown = (if (showAll) l.courts else playing).filter { courtMatches(it.courtName, query) }
                when {
                    shown.isEmpty() && searching -> item {
                        EmptyState(
                            "No court matches “${query.trim()}”",
                            if (showAll) "Try just the number, like 4." else "It may be open right now. Check All courts.",
                        )
                    }
                    shown.isEmpty() -> item {
                        PaddedPanel { Text("No matches on court right now.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    }
                    else -> shown.forEach { c ->
                        item {
                            if (c.matchId != null) CourtCard(c) else OpenCourtCard(c)
                        }
                    }
                }

                // The queue belongs with the live board; it's noise while looking up a court.
                if (!showAll && !searching) {
                    item { SectionTitle("Up next", Modifier.padding(top = 16.dp)) }
                    if (l.queue.isEmpty()) {
                        item {
                            PaddedPanel { Text("No matches waiting.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
                        }
                    } else {
                        item { Queue(l.queue) }
                    }
                }
            }
        }
    }
}

/**
 * Does a court's name match what was typed? A number matches that number
 * exactly ("1" finds Court 1, not Court 10); anything else is a plain
 * contains, so "main" finds Main court.
 */
private fun courtMatches(courtName: String, query: String): Boolean {
    val q = query.trim()
    if (q.isEmpty()) return true
    if (q.all { it.isDigit() }) {
        val want = q.trimStart('0')
        return Regex("\\d+").findAll(courtName).any { it.value.trimStart('0') == want }
    }
    return courtName.contains(q, ignoreCase = true)
}

@Composable
private fun CourtSearch(query: String, onChange: (String) -> Unit) {
    val focus = LocalFocusManager.current
    OutlinedTextField(
        value = query,
        onValueChange = onChange,
        placeholder = { Text("Find a court by number") },
        leadingIcon = { Icon(Icons.Search, contentDescription = null) },
        trailingIcon = if (query.isEmpty()) null else {
            { TextButton(onClick = { onChange(""); focus.clearFocus() }) { Text("Clear") } }
        },
        singleLine = true,
        shape = MaterialTheme.shapes.medium,
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
        keyboardActions = KeyboardActions(onSearch = { focus.clearFocus() }),
        colors = OutlinedTextFieldDefaults.colors(
            unfocusedContainerColor = MaterialTheme.colorScheme.surface,
            focusedContainerColor = MaterialTheme.colorScheme.surface,
            unfocusedBorderColor = MaterialTheme.colorScheme.surface,
            unfocusedLeadingIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
        ),
        modifier = Modifier.fillMaxWidth(),
    )
}

/** The website's podium colors: gold and bronze, with the text that reads on each. */
private val GoldColor = Color(0xFFD4A72C)
private val BronzeColor = Color(0xFFB5734A)

private fun Medal.color() = if (this == Medal.Gold) GoldColor else BronzeColor
private fun Medal.onColor() = if (this == Medal.Gold) Color.Black else Color.White
private fun Medal.title() = if (this == Medal.Gold) "Gold medal match" else "Bronze medal match"

/**
 * A court in play, full width: the court's name in full with how long the
 * match has been on beside it, the two teams, then the division (wrapping
 * rather than cut off). A gold or bronze match gets a border and a tag in
 * its medal's color so it stands out on the board.
 */
@Composable
private fun CourtCard(c: CourtNow) {
    val medal = c.medal
    Surface(
        color = MaterialTheme.colorScheme.surface,
        shape = MaterialTheme.shapes.large,
        border = medal?.let { BorderStroke(2.dp, it.color()) },
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Surface(
                    shape = CircleShape,
                    color = medal?.color() ?: MaterialTheme.colorScheme.primary,
                    modifier = Modifier.padding(top = 7.dp).size(8.dp),
                ) {}
                Text(
                    c.courtName,
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.weight(1f),
                )
                minutesSince(c.startedAt)?.let {
                    Text(
                        "$it min",
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 2.dp),
                    )
                }
            }
            medal?.let {
                Surface(color = it.color(), contentColor = it.onColor(), shape = CircleShape, modifier = Modifier.padding(top = 4.dp)) {
                    Text(
                        it.title(),
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }
            Spacer(Modifier.size(4.dp))
            Text(c.team1Name.orEmpty(), style = MaterialTheme.typography.bodyLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text("vs", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(c.team2Name.orEmpty(), style = MaterialTheme.typography.bodyLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
            val division = listOfNotNull(c.eventName, c.label).filter { it.isNotBlank() }.joinToString(" · ")
            if (division.isNotEmpty()) {
                Text(
                    division,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(top = 4.dp),
                )
            }
        }
    }
}

/** A court with nothing on it (All courts): one line, open or closed. */
@Composable
private fun OpenCourtCard(c: CourtNow) {
    Surface(color = MaterialTheme.colorScheme.surface, shape = MaterialTheme.shapes.large, modifier = Modifier.fillMaxWidth()) {
        Row(
            Modifier.padding(horizontal = 18.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(c.courtName, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            if (c.outOfService) StatusText("Closed", Tone.Bad) else StatusText("Open")
        }
    }
}

@Composable
private fun Queue(queue: List<QueuedMatch>) {
    Panel {
        queue.forEachIndexed { i, q ->
            if (i > 0) RowDivider(start = 64.dp)
            Row(
                Modifier.fillMaxWidth().padding(start = 20.dp, end = 20.dp, top = 16.dp, bottom = 16.dp),
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                // The place in line, large and plain; green when it's ready to go on.
                Text(
                    "${q.queueRank}",
                    style = MaterialTheme.typography.titleLarge,
                    color = if (q.blockedReason == null) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.width(30.dp),
                )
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
    null -> StatusText("Next up", Tone.Good)
    "waiting_for_championship_court" ->
        StatusText(q.waitingForCourt?.let { "Waiting for Main court ($it)" } ?: "Waiting for championship court", Tone.Warn)
    "division_not_started" -> StatusText("Division not started", Tone.Warn)
    else -> StatusText("Scheduled")
}
