package com.rocketventuresllc.courtside

// One tournament: when and where, the organizer's announcement, Register and
// the partner list (on the website), Live courts (every court and the queue)
// once play starts, and its divisions (tap for standings and matches).
// Refreshes every 20 seconds.
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay

private class TournamentData(
    val tournament: TournamentInfo,
    val divisions: List<Division>,
    val courts: List<CourtNow>,
    val queue: List<QueuedMatch>,
    /** The signed-in account's teams here: check-in is only for them. */
    val myTeams: List<String>,
)

@Composable
fun TournamentScreen(id: String, name: String, nav: Navigator) {
    val uri = LocalUriHandler.current
    var data by remember { mutableStateOf<TournamentData?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    PollWhileVisible(id, everyMs = 20_000) {
        try {
            data = coroutineScope {
                val t = async { tournament(id) }
                val d = async { divisions(id) }
                val c = async { courtBoard(id) }
                val q = async { upNext(id) }
                val mine = async { myTeams(id) }
                TournamentData(t.await(), d.await(), c.await(), q.await(), mine.await())
            }
            error = null
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.readable()
        }
    }

    DetailScreen(
        title = data?.tournament?.name ?: name,
        onBack = nav::back,
        actions = {
            IconButton(onClick = { runCatching { uri.openUri(siteUrl("/t/$id")) } }) {
                Icon(Icons.OpenIn, contentDescription = "Open on the website")
            }
        },
    ) { frame ->
        val d = data
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = listPadding(frame),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            error?.let { item { ErrorBanner(it) } }
            if (d == null) {
                if (error == null) item {
                    Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                }
                return@LazyColumn
            }
            val t = d.tournament
            item { Header(t) }
            t.announcement?.takeIf { it.isNotBlank() }?.let { item { Announcement(it) } }
            item { Actions(t, d.divisions) { path -> runCatching { uri.openUri(siteUrl(path)) } } }

            // Tournament day, for players with a team here: check in with the QR code at the desk.
            if (d.myTeams.isNotEmpty() && (t.status == "live" || (t.status == "registration" && isTournamentDay(t.startsOn)))) {
                item {
                    androidx.compose.material3.FilledTonalButton(
                        onClick = { nav.open(Route.CheckIn(id, t.name)) },
                        modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                    ) {
                        Icon(Icons.Scan, contentDescription = null, modifier = Modifier.size(22.dp))
                        Text("Check in", modifier = Modifier.padding(start = 8.dp))
                    }
                }
            }

            // Once play starts: every court and the queue, on their own screen.
            if (t.status == "live" || d.divisions.any { it.startedAt != null } || d.courts.any { it.matchId != null }) {
                item {
                    LiveCourtsButton(
                        playing = d.courts.count { it.matchId != null },
                        waiting = d.queue.size,
                        onOpen = { nav.open(Route.LiveCourts(id, t.name)) },
                    )
                }
            }

            if (d.divisions.isNotEmpty()) {
                item { SectionTitle("Divisions") }
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow)) {
                        d.divisions.forEachIndexed { i, division ->
                            if (i > 0) HorizontalDivider(Modifier.padding(start = 20.dp), color = MaterialTheme.colorScheme.outlineVariant)
                            DivisionRow(division) { nav.open(Route.Division(id, division)) }
                        }
                    }
                }
            }

            t.details?.takeIf { it.isNotBlank() }?.let { details ->
                item { SectionTitle("About") }
                item { Text(details, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(horizontal = 4.dp)) }
            }
        }
    }
}

@Composable
private fun Header(t: TournamentInfo) {
    Column(Modifier.padding(horizontal = 4.dp, vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        IconLine(Icons.Matches, formatDay(t.startsOn))
        if (t.place.isNotBlank()) IconLine(Icons.Place, t.place)
        Box(Modifier.padding(top = 4.dp)) {
            when {
                t.status == "complete" -> StatusChip("Finished")
                t.status == "cancelled" -> StatusChip("Cancelled", Tone.Bad)
                t.registrationOpen() -> StatusChip("Registration open", Tone.Good)
                t.status == "live" -> StatusChip("Playing now", Tone.Live)
                else -> StatusChip("Registration closed")
            }
        }
    }
}

/** The organizer's notice for last-minute changes. */
@Composable
private fun Announcement(text: String) {
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.tertiaryContainer)) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("From the organizers", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onTertiaryContainer)
            Text(text, color = MaterialTheme.colorScheme.onTertiaryContainer)
        }
    }
}

/** Register and the partner list: pages on the website (payment happens there). */
@Composable
private fun Actions(t: TournamentInfo, divisions: List<Division>, open: (String) -> Unit) {
    if (!t.registrationOpen()) return
    Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 4.dp)) {
        Button(onClick = { open("/t/${t.id}/register") }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) {
            Text("Register")
            Icon(Icons.OpenIn, contentDescription = null, modifier = Modifier.padding(start = 8.dp).width(18.dp))
        }
        if (divisions.any { it.kind == "doubles" && it.startedAt == null }) {
            OutlinedButton(onClick = { open("/t/${t.id}/partners") }, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp)) {
                Text("Find a partner")
            }
        }
        Text(
            "Registering opens the website, where you pay.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(horizontal = 4.dp),
        )
    }
}

/** Opens Live courts, with how many matches are on court and waiting. */
@Composable
private fun LiveCourtsButton(playing: Int, waiting: Int, onOpen: () -> Unit) {
    Card(
        onClick = onOpen,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow),
        modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
    ) {
        Row(Modifier.padding(start = 20.dp, end = 12.dp, top = 16.dp, bottom = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("Live courts", style = MaterialTheme.typography.titleMedium)
                Text(
                    "${if (playing == 1) "1 match" else "$playing matches"} on court · $waiting waiting",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Icon(Icons.Chevron, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun DivisionRow(d: Division, onOpen: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onOpen).padding(start = 20.dp, end = 12.dp, top = 16.dp, bottom = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(d.name, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
        when {
            d.finalizedAt != null -> Text("Final", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            d.startedAt != null -> Text("Playing", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
            else -> {}
        }
        Icon(Icons.Chevron, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
