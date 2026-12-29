package com.rocketventuresllc.courtside

// One tournament, showing what matters at the time:
//   * before the day: its image, when and where, what's in it, Register, the
//     day's times and the organizer's notes;
//   * on the day, until the player's division starts: check-in first, with
//     their start time;
//   * while they play: Live courts and how far along each division is. When
//     and where shrink to a line, check-in times go, and the organizer's
//     notes fold away;
//   * once it's over: the results.
// Someone without a team here follows the tournament as a whole. Notices from
// the organizers and the desk always show. Refreshes every 20 seconds.
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.ktor.http.encodeURLParameter
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope

/** Where the day is for the person looking. */
private enum class Phase { Ahead, Today, Playing, Over }

private enum class Stage { Ahead, Playing, Finished }

private class TournamentData(
    val tournament: TournamentInfo,
    val divisions: List<Division>,
    val courts: List<CourtNow>,
    val queue: List<QueuedMatch>,
    val teams: List<TeamEntry>,
    val progress: Map<String, Progress>,
    /** The signed-in account's teams here: check-in is only for them. */
    val myTeamIds: List<String>,
) {
    val myTeams = teams.filter { it.id in myTeamIds }
    val myDivisions = divisions.filter { d -> myTeams.any { it.eventId == d.id } }

    fun stage(d: Division) = when {
        d.finalizedAt != null -> Stage.Finished
        d.startedAt == null -> Stage.Ahead
        tournament.status == "complete" -> Stage.Finished
        progress[d.id]?.finished == true -> Stage.Finished
        else -> Stage.Playing
    }

    val phase: Phase = run {
        // The player's own divisions decide; another one starting doesn't end their check-in.
        val theirs = myDivisions.ifEmpty { divisions }.map { stage(it) }
        when {
            tournament.status == "complete" || tournament.status == "cancelled" -> Phase.Over
            divisions.isNotEmpty() && divisions.all { stage(it) == Stage.Finished } -> Phase.Over
            theirs.any { it != Stage.Ahead } -> Phase.Playing
            tournament.status == "live" || isTournamentDay(tournament.startsOn) -> Phase.Today
            else -> Phase.Ahead
        }
    }

    /** Teams of theirs still to check in, now that checking in is possible. */
    val toCheckIn: List<TeamEntry> =
        if (!tournament.usesCheckIn || phase == Phase.Ahead || phase == Phase.Over) emptyList()
        else myTeams.filter { team ->
            team.checkedInAt == null && divisions.firstOrNull { it.id == team.eventId }?.let { stage(it) } != Stage.Finished
        }

    val anyStarted = divisions.any { it.startedAt != null } || courts.any { it.matchId != null }
}

/**
 * Teams and match progress: bigger reads that change slowly, so they're kept
 * for 2 minutes. Teams are read each time while the player still has to check
 * in, so the button goes once the desk has done it.
 */
private class SlowReads(private val tournamentId: String) {
    private var teams: List<TeamEntry> = emptyList()
    private var progress: Map<String, Progress> = emptyMap()
    private var readAt = 0L

    suspend fun load(mine: List<String>, today: Boolean): Pair<List<TeamEntry>, Map<String, Progress>> = coroutineScope {
        val due = epochMs() - readAt > 2 * 60_000
        val checkingIn = today && teams.any { it.id in mine && it.checkedInAt == null }
        val t = if (due || checkingIn) async { tournamentTeams(tournamentId) } else null
        val p = if (due) async { matchProgress(tournamentId) } else null
        t?.let { teams = it.await() }
        p?.let { progress = it.await() }
        if (due) readAt = epochMs()
        teams to progress
    }
}

@Composable
fun TournamentScreen(id: String, name: String, nav: Navigator) {
    val uri = LocalUriHandler.current
    var data by remember { mutableStateOf<TournamentData?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val slow = remember(id) { SlowReads(id) }
    val list = rememberLazyListState()
    // The name is large on the page; the bar takes it over once that scrolls away.
    val scrolled by remember { derivedStateOf { list.firstVisibleItemIndex > 0 } }

    PollWhileVisible(id, everyMs = 20_000) {
        try {
            data = coroutineScope {
                val t = async { tournament(id) }
                val d = async { divisions(id) }
                val c = async { courtBoard(id) }
                val q = async { upNext(id) }
                val mine = async { myTeams(id) }
                val (teams, progress) = slow.load(mine.await(), t.await().let { it.status == "live" || isTournamentDay(it.startsOn) })
                TournamentData(t.await(), d.await(), c.await(), q.await(), teams, progress, mine.await())
            }
            error = null
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.readable()
        }
    }

    fun open(url: String) {
        runCatching { uri.openUri(url) }
    }

    DetailScreen(
        title = if (data == null || scrolled) data?.tournament?.name ?: name else "",
        onBack = nav::back,
        actions = {
            IconButton(onClick = { open(siteUrl("/t/$id")) }) {
                Icon(Icons.OpenIn, contentDescription = "Open on the website")
            }
        },
    ) { frame ->
        val d = data
        LazyColumn(
            Modifier.fillMaxSize(),
            state = list,
            contentPadding = listPadding(frame),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (d == null) {
                error?.let { item { ErrorBanner(it) } }
                if (error == null) item {
                    Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                }
                return@LazyColumn
            }
            val t = d.tournament
            val before = d.phase == Phase.Ahead || d.phase == Phase.Today

            item { Hero(t, d.phase) }
            error?.let { item { ErrorBanner(it) } }
            t.announcement?.takeIf { it.isNotBlank() }?.let { item { Announcement(it) } }
            d.divisions.filter { it.activeAlert != null }.sortedByDescending { it.alertAt }.forEach { item { DivisionAlertCard(it) } }

            if (d.toCheckIn.isNotEmpty()) {
                item { CheckInCard(d) { nav.open(Route.CheckIn(id, t.name)) } }
            } else if (before && d.myDivisions.isNotEmpty()) {
                item { YouAreIn(d) }
            }

            if (d.anyStarted && d.phase != Phase.Over) {
                item { LiveCourtsCard(d) { nav.open(Route.LiveCourts(id, t.name)) } }
            }

            if (t.registrationOpen()) item { RegisterCard(t, d) { path -> open(siteUrl(path)) } }

            if (before) {
                item { WhenAndWhere(t) { open("https://www.google.com/maps/search/?api=1&query=${t.place.encodeURLParameter()}") } }
            }

            val info = t.details?.takeIf { it.isNotBlank() }?.let(::readDetails)
            if (info != null) times(info, d)

            divisions(d) { nav.open(Route.Division(id, it)) }

            if (info != null) {
                if (before) notes(info)
                // Everything they wrote is still a tap away.
                else item {
                    Box(Modifier.padding(top = 10.dp)) {
                        ExpandPanel("Event details") { Text(t.details.orEmpty(), style = MaterialTheme.typography.bodyMedium) }
                    }
                }
            }
        }
    }
}

/** The name, large, with where things stand; the image, date and countdown are for before play. */
@Composable
private fun Hero(t: TournamentInfo, phase: Phase) {
    val c = MaterialTheme.colorScheme
    val before = phase == Phase.Ahead || phase == Phase.Today
    Column(Modifier.fillMaxWidth().padding(bottom = 6.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (before) t.imageId?.let {
            TournamentImage(it, Modifier.fillMaxWidth().height(200.dp), MaterialTheme.shapes.large)
        }
        Column(Modifier.padding(horizontal = 4.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Box(Modifier.padding(top = 4.dp)) {
                when {
                    t.status == "cancelled" -> StatusText("Cancelled", Tone.Bad)
                    phase == Phase.Over -> StatusText("Finished")
                    phase == Phase.Playing -> StatusText("Playing now", Tone.Live)
                    phase == Phase.Today -> StatusText(daysUntilLabel(t.startsOn) ?: "Today", Tone.Good)
                    t.registrationOpen() -> StatusText("Registration open", Tone.Good)
                    else -> StatusText("Registration closed")
                }
            }
            Text(t.name.uppercase(), style = MaterialTheme.typography.headlineLarge)
            // Before play these have their own panel, with directions.
            if (!before) {
                Text(
                    listOf(formatDay(t.startsOn), t.place).filter { it.isNotBlank() }.joinToString(" · "),
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.onSurfaceVariant,
                )
            }
        }
    }
}

/** The organizer's notice for last-minute changes. */
@Composable
private fun Announcement(text: String) {
    PaddedPanel(color = MaterialTheme.colorScheme.tertiaryContainer, spacing = 6.dp) {
        Text("From the organizers", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onTertiaryContainer)
        Text(text, color = MaterialTheme.colorScheme.onTertiaryContainer, style = MaterialTheme.typography.bodyMedium)
    }
}

/** The one thing to do on arriving, in ink so nothing else competes with it. Opens the QR scanner. */
@Composable
private fun CheckInCard(d: TournamentData, onCheckIn: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val waiting = d.divisions.filter { division -> d.toCheckIn.any { it.eventId == division.id } }
    val late = waiting.filter { it.startedAt != null }
    Surface(color = c.primary, contentColor = c.onPrimary, shape = MaterialTheme.shapes.large, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("CHECK IN", style = MaterialTheme.typography.headlineLarge)
            if (late.isNotEmpty()) {
                Text(
                    "${late.joinToString(" and ") { it.name }} ${if (late.size == 1) "has" else "have"} started. Check in right away.",
                    style = MaterialTheme.typography.titleSmall,
                )
            } else {
                waiting.forEach { division ->
                    Text(listOfNotNull(division.name, division.startLabel).joinToString(" · "), style = MaterialTheme.typography.titleSmall)
                }
                Text("Scan the QR code at the tournament desk.", style = MaterialTheme.typography.bodyMedium, color = c.onPrimary.copy(alpha = 0.75f))
            }
            Button(
                onClick = onCheckIn,
                colors = ButtonDefaults.buttonColors(containerColor = c.onPrimary, contentColor = c.primary),
                shape = PillShape,
                modifier = Modifier.padding(top = 14.dp).fillMaxWidth().heightIn(min = 56.dp),
            ) {
                Icon(Icons.Scan, contentDescription = null, modifier = Modifier.size(22.dp))
                Text("Scan code", modifier = Modifier.padding(start = 10.dp))
            }
        }
    }
}

/** Registered, or checked in: their divisions and when each starts. */
@Composable
private fun YouAreIn(d: TournamentData) {
    val checkedIn = d.phase == Phase.Today && d.tournament.usesCheckIn
    Panel {
        Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 18.dp, bottom = 14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(if (checkedIn) "You’re checked in" else "You’re in", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.live)
            if (d.phase == Phase.Today) {
                Text(
                    "You’ll be called to a court when it’s your turn.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        d.myDivisions.forEach { division ->
            RowDivider()
            ListRow(division.name, subtitle = division.startLabel)
        }
    }
}

/** What it costs and until when, Register, and the partner list: pages on the website (payment happens there). */
@Composable
private fun RegisterCard(t: TournamentInfo, d: TournamentData, open: (String) -> Unit) {
    PaddedPanel(spacing = 10.dp) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(t.priceLine(), style = MaterialTheme.typography.titleMedium)
            t.registrationClosesAt?.let {
                Text(
                    "Registration closes ${formatDay(it)}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        val label: @Composable () -> Unit = {
            Text("Register")
            Icon(Icons.OpenIn, contentDescription = "Opens the website", modifier = Modifier.padding(start = 8.dp).size(18.dp))
        }
        val wide = Modifier.fillMaxWidth().heightIn(min = 56.dp)
        // Already in: registering again (for someone else, say) steps back.
        if (d.myTeamIds.isEmpty()) {
            Button(onClick = { open("/t/${t.id}/register") }, shape = PillShape, modifier = wide) { label() }
        } else {
            OutlinedButton(onClick = { open("/t/${t.id}/register") }, shape = PillShape, modifier = wide) { label() }
        }
        if (d.divisions.any { it.kind == "doubles" && it.startedAt == null }) {
            OutlinedButton(onClick = { open("/t/${t.id}/partners") }, shape = PillShape, modifier = wide) { Text("Find a partner") }
        }
    }
}

/** The date with a countdown, the place with directions, the ball. */
@Composable
private fun WhenAndWhere(t: TournamentInfo, onDirections: () -> Unit) {
    Panel {
        ListRow(formatDay(t.startsOn), subtitle = daysUntilLabel(t.startsOn), leading = { RowIcon(Icons.Matches) })
        if (t.place.isNotBlank()) {
            RowDivider(start = 58.dp)
            ListRow(t.place, subtitle = "Get directions", onClick = onDirections, leading = { RowIcon(Icons.Place) })
        }
        t.ball?.takeIf { it.isNotBlank() }?.let {
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            FactRow("Ball", it)
        }
    }
}

@Composable
private fun RowIcon(icon: androidx.compose.ui.graphics.vector.ImageVector) {
    Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(24.dp))
}

/** Live courts, in numbers: tap for every court and the queue. */
@Composable
private fun LiveCourtsCard(d: TournamentData, onOpen: () -> Unit) {
    val playing = d.courts.count { it.matchId != null }
    val open = d.courts.count { it.matchId == null && !it.outOfService }
    val all = Progress(d.progress.values.sumOf { it.played }, d.progress.values.sumOf { it.total })
    Panel {
        Column(Modifier.clickable(onClick = onOpen)) {
            Row(
                Modifier.fillMaxWidth().padding(start = 20.dp, end = 12.dp, top = 16.dp, bottom = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Surface(shape = CircleShape, color = MaterialTheme.colorScheme.live, modifier = Modifier.size(10.dp)) {}
                Text("LIVE COURTS", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
                Icon(Icons.Chevron, contentDescription = null, tint = MaterialTheme.colorScheme.outline, modifier = Modifier.size(22.dp))
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            StatStrip(listOf(Stat("$playing", "On court", live = playing > 0), Stat("${d.queue.size}", "Waiting"), Stat("$open", "Open courts")))
            if (all.total > 0) {
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                ProgressLine(all, Modifier.padding(horizontal = 20.dp, vertical = 16.dp))
            }
        }
    }
}

/** The day's times from the organizer's details: all of them before play, then only what's still to come. */
private fun LazyListScope.times(info: EventInfo, d: TournamentData) {
    val shown = when (d.phase) {
        Phase.Ahead, Phase.Today -> info.times
        Phase.Playing -> if (daysUntil(d.tournament.startsOn) != 0) emptyList() else {
            val now = localMinuteOfDay()
            info.times.filter { row -> row.endsAt()?.let { it > now } == true }
        }
        Phase.Over -> emptyList()
    }
    if (shown.isEmpty()) return
    item { SectionTitle(if (d.phase == Phase.Playing) "Later today" else "Schedule", Modifier.padding(top = 14.dp)) }
    item {
        Panel {
            shown.forEachIndexed { i, row ->
                if (i > 0) RowDivider()
                FactRow(row.label, row.time)
            }
        }
    }
}

/** The organizer's notes, a panel with a part per paragraph. */
private fun LazyListScope.notes(info: EventInfo) {
    if (info.sections.isEmpty()) return
    item { SectionTitle("Good to know", Modifier.padding(top = 14.dp)) }
    item {
        Panel {
            info.sections.forEachIndexed { i, section ->
                if (i > 0) RowDivider()
                Column(Modifier.padding(horizontal = 20.dp, vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    section.title?.let { Text(it, style = MaterialTheme.typography.titleSmall) }
                    Text(
                        section.body,
                        style = MaterialTheme.typography.bodyMedium,
                        color = if (section.title != null) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                    )
                }
            }
        }
    }
}

/** The divisions by where they are: playing, still to start, finished. The player's own come first. */
private fun LazyListScope.divisions(d: TournamentData, onOpen: (Division) -> Unit) {
    val groups = d.divisions.groupBy { d.stage(it) }
    val mine = d.myDivisions.map { it.id }.toSet()
    listOf(Stage.Playing, Stage.Ahead, Stage.Finished).forEach { stage ->
        val group = groups[stage]?.sortedByDescending { it.id in mine } ?: return@forEach
        val title = when {
            stage == Stage.Finished -> "Results"
            groups.size == 1 -> "Divisions"
            stage == Stage.Playing -> "Playing now"
            else -> "Still to start"
        }
        item { SectionTitle(title, Modifier.padding(top = 14.dp)) }
        item {
            Panel {
                group.forEachIndexed { i, division ->
                    if (i > 0) RowDivider()
                    DivisionRow(division, stage, d, yours = division.id in mine) { onOpen(division) }
                }
            }
        }
    }
}

/** A division: when it starts and how it's played beforehand, how far along it is during play. */
@Composable
private fun DivisionRow(division: Division, stage: Stage, d: TournamentData, yours: Boolean, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val teams = d.teams.count { it.eventId == division.id }.takeIf { it > 0 }?.let { division.entryCount(it) }
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onOpen).padding(start = 20.dp, end = 12.dp, top = 16.dp, bottom = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            if (yours) Text("Your division", style = MaterialTheme.typography.labelSmall, color = c.live)
            Text(division.name, style = MaterialTheme.typography.titleMedium)
            when (stage) {
                Stage.Ahead -> {
                    val facts = listOfNotNull(division.startLabel, teams).joinToString(" · ")
                    if (facts.isNotEmpty()) Text(facts, style = MaterialTheme.typography.bodySmall, color = c.onSurface, fontWeight = FontWeight.Medium)
                    if (division.format.isNotBlank()) Text(division.formatLabel, style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant)
                }
                Stage.Playing -> {
                    val progress = d.progress[division.id]
                    if (progress != null) ProgressLine(progress, Modifier.padding(top = 6.dp)) else StatusText("Playing", Tone.Live)
                }
                Stage.Finished -> Text(
                    listOfNotNull(if (division.finalizedAt != null) "Final" else "Finished", teams).joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall,
                    color = c.onSurfaceVariant,
                )
            }
        }
        Icon(Icons.Chevron, contentDescription = null, tint = c.outline, modifier = Modifier.size(22.dp))
    }
}
