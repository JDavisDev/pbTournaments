package com.rocketventuresllc.courtside

// The signed-in player's tournament day: for each tournament coming up or
// going on, the court to go to now, their place in line, and results. They
// enter the score when they finish, which frees the court. Refreshes every
// 20 seconds, or on a pull. Tapping a tournament opens it.
import androidx.compose.foundation.clickable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip
import androidx.compose.material3.Surface
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** One tournament's day for this player. */
private data class Day(
    val registration: MyRegistration,
    val teamIds: List<String>,
    val matches: List<Match>,
    /** Place in line by match id, for matches waiting for a court. */
    val inLine: Map<String, Int>,
    /** Only the desk enters scores there. */
    val deskScores: Boolean = false,
    /** Tournament day, before their first result: still to check in. */
    val toCheckIn: Boolean = false,
)

private val onCourt = setOf("assigned", "in_progress")

private suspend fun loadDays(): List<Day> = coroutineScope {
    // Tournaments from a week ago on (the phone's calendar), so a multi-day one stays while it runs.
    val since = weekAgo()
    myRegistrations()
        .filter { it.startsOn >= since && it.status != "refunded" }
        .sortedBy { it.startsOn }
        .map { reg ->
            async {
                if (reg.status != "paid") return@async Day(reg, emptyList(), emptyList(), emptyMap())
                val teams = myTeams(reg.tournamentId)
                if (teams.isEmpty()) return@async Day(reg, teams, emptyList(), emptyMap())
                val matches = async { matchesFor(reg.tournamentId, teams) }
                val queue = async { upNextOrNone(reg.tournamentId) }
                val desk = async { deskScores(reg.tournamentId) }
                val toCheckIn = isTournamentDay(reg.startsOn) && matches.await().none { it.status == "completed" } && !allCheckedIn(teams)
                Day(reg, teams, matches.await(), queue.await().associate { it.matchId to it.queueRank }, desk.await(), toCheckIn)
            }
        }
        .awaitAll()
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MatchesScreen(nav: Navigator) {
    val scope = rememberCoroutineScope()
    var days by remember { mutableStateOf<List<Day>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reloads by remember { mutableIntStateOf(0) }
    var refreshing by remember { mutableStateOf(false) }
    var scoring by remember { mutableStateOf<Match?>(null) }

    PollWhileVisible(reloads, LiveRefresh.count, everyMs = 20_000) {
        try {
            days = loadDays()
            error = null
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.readable()
        }
        refreshing = false
    }

    TabScreen("My matches", actions = { AccountMenu(nav) }) { frame ->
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
                contentPadding = androidx.compose.foundation.layout.PaddingValues(start = ScreenSide, end = ScreenSide, top = 8.dp, bottom = 40.dp),
                verticalArrangement = Arrangement.spacedBy(40.dp),
            ) {
                error?.let { item { ErrorBanner(it) } }
                val list = days
                when {
                    list == null && error == null -> item {
                        Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) {
                            androidx.compose.material3.CircularProgressIndicator()
                        }
                    }
                    list != null && list.isEmpty() -> item {
                        EmptyState("No tournaments coming up",
                            "Register for one with this email and your matches show up here.",
                        )
                    }
                    list != null -> items(list, key = { it.registration.registrationId }) { day ->
                        DayCard(
                            day,
                            onOpen = { nav.open(Route.Tournament(day.registration.tournamentId, day.registration.tournamentName)) },
                            onScore = { scoring = it },
                            onCheckIn = { nav.open(Route.CheckIn(day.registration.tournamentId, day.registration.tournamentName)) },
                        )
                    }
                }
            }
        }
    }

    scoring?.let { match ->
        val day = days?.firstOrNull { d -> d.matches.any { it.id == match.id } }
        ScoreSheet(match, mine = day?.teamIds?.toSet().orEmpty(), tournamentName = day?.registration?.tournamentName.orEmpty(), onDismiss = { scoring = null }, onDone = {
            scoring = null
            LiveRefresh.now()
        })
    }
}

/** Who's signed in, their profile, and Sign out. */
@Composable
fun AccountMenu(nav: Navigator) {
    val scope = rememberCoroutineScope()
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }) { Icon(Icons.Account, contentDescription = "Account") }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            signedInEmail()?.let {
                DropdownMenuItem(text = { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant) }, onClick = {}, enabled = false)
                HorizontalDivider()
            }
            DropdownMenuItem(text = { Text("Your profile") }, onClick = {
                open = false
                nav.open(Route.Profile)
            })
            DropdownMenuItem(text = { Text("Sign out") }, onClick = {
                open = false
                scope.launch { signOut() }
            })
        }
    }
}

@Composable
private fun DayCard(day: Day, onOpen: () -> Unit, onScore: (Match) -> Unit, onCheckIn: () -> Unit) {
    val reg = day.registration
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        // The tournament: tap for its page.
        Row(
            Modifier.fillMaxWidth().clip(MaterialTheme.shapes.small).clickable(onClick = onOpen).padding(start = 4.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // The tournament's image, small, when it has one.
            reg.imageId?.let { TournamentImage(it, Modifier.size(56.dp)) }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(reg.tournamentName, style = MaterialTheme.typography.headlineSmall)
                Text(
                    listOf(formatDay(reg.startsOn), reg.events.joinToString(", ")).filter { it.isNotBlank() }.joinToString(" · "),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            Icon(Icons.Chevron, contentDescription = "Open", tint = MaterialTheme.colorScheme.outline)
        }
        // Tournament day, until they're checked in: the desk's QR code.
        if (day.toCheckIn) {
            androidx.compose.material3.FilledTonalButton(
                onClick = onCheckIn,
                shape = PillShape,
                modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            ) {
                Icon(Icons.Scan, contentDescription = null, modifier = Modifier.size(20.dp))
                Text("Check in", modifier = Modifier.padding(start = 10.dp))
            }
        }
        when {
            reg.status == "pending" -> Note("Not paid yet", "Finish your registration on the website.", Tone.Warn)
            reg.status == "waitlisted" -> Note("On the waitlist", "We’ll email you if a spot opens.", Tone.Neutral)
            day.teamIds.isEmpty() -> Note("No team yet", "It’s set once your partner registers, or the desk pairs you.", Tone.Neutral)
            day.matches.isEmpty() -> Note(
                if (isTournamentDay(reg.startsOn)) { if (day.toCheckIn) "Today" else "You’re checked in" }
                else listOfNotNull("Registered", daysUntilLabel(reg.startsOn)?.lowercase()).joinToString(" · "),
                "Your matches show up here when your division starts.",
                Tone.Good,
            )
            else -> Matches(day, onScore)
        }
    }
}

@Composable
private fun Note(title: String, body: String, tone: Tone) {
    PaddedPanel(spacing = 6.dp) {
        StatusText(title, tone)
        Text(body, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun Matches(day: Day, onScore: (Match) -> Unit) {
    val mine = day.teamIds.toSet()
    val now = day.matches.filter { it.status in onCourt }
    val waiting = day.matches.filter { it.status == "queued" || it.status == "waiting" }
        .sortedWith(compareBy<Match> { day.inLine[it.id] ?: Int.MAX_VALUE }.thenBy { it.queueSeq })
    // Latest first, as on the website.
    val done = day.matches.filter { it.status == "completed" }.sortedByDescending { it.completedAt.orEmpty() }

    now.forEach { m -> NowCard(m, mine, day.deskScores, onScore) }

    if (waiting.isNotEmpty()) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            SectionTitle("Coming up")
            Panel {
                waiting.forEachIndexed { i, m ->
                    if (i > 0) RowDivider()
                    val place = day.inLine[m.id]
                    ListRow("vs ${opponent(m, mine)}", subtitle = m.eventName, trailing = {
                        when {
                            place == 1 -> StatusText("Next up", Tone.Good)
                            place != null -> StatusText("${ordinal(place)} in line")
                            else -> StatusText("Later")
                        }
                    })
                }
            }
        }
    }

    if (done.isNotEmpty()) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            SectionTitle("Results")
            Panel {
                done.forEachIndexed { i, m ->
                    if (i > 0) RowDivider()
                    val won = m.winnerTeamId != null && m.winnerTeamId in mine
                    val score = if (m.isTeamMatch) {
                        // Games won, their side first.
                        val (a, b) = teamWins(m.games, m.teamGames)
                        if (m.team1Id in mine) "Games $a–$b" else "Games $b–$a"
                    } else m.games.orEmpty().filter { it.size >= 2 }.joinToString("   ") { g ->
                        // Their side first.
                        if (m.team1Id in mine) "${g[0]}–${g[1]}" else "${g[1]}–${g[0]}"
                    }
                    ListRow("vs ${opponent(m, mine)}", subtitle = if (m.forfeit) "Forfeit" else score, trailing = {
                        StatusText(if (won) "Won" else "Lost", if (won) Tone.Good else Tone.Neutral)
                    })
                }
            }
        }
    }
}

/** Called to a court: the one thing to look at. Where to go, who they play, and the score button. */
@Composable
private fun NowCard(m: Match, mine: Set<String>, deskScores: Boolean, onScore: (Match) -> Unit) {
    val on = MaterialTheme.colorScheme.onLive
    Surface(
        color = MaterialTheme.colorScheme.live,
        contentColor = on,
        shape = MaterialTheme.shapes.extraLarge,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(horizontal = 24.dp, vertical = 24.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Surface(shape = CircleShape, color = on, modifier = Modifier.size(8.dp)) {}
                Text("Play now", style = MaterialTheme.typography.labelLarge, color = on.copy(alpha = 0.85f))
            }
            Text(m.courtName ?: "Your court", style = MaterialTheme.typography.displaySmall, modifier = Modifier.padding(top = 10.dp))
            Text("vs ${opponent(m, mine)}", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(top = 6.dp))
            Text(
                listOf(m.eventName, m.formatText).filter { it.isNotBlank() }.joinToString(" · "),
                style = MaterialTheme.typography.bodySmall,
                color = on.copy(alpha = 0.8f),
                modifier = Modifier.padding(top = 2.dp),
            )
            if (m.isTeamMatch) {
                // Team matches are scored game by game on the website or at the desk.
                RollingText(
                    if (m.games.isNullOrEmpty()) "Scores go in at the desk, game by game." else m.teamGamesLine(),
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.padding(top = 18.dp),
                )
            } else if (deskScores) {
                Text(
                    "When you finish, tell the tournament desk the score. They enter it.",
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.padding(top = 18.dp),
                )
            } else {
                Button(
                    onClick = { onScore(m) },
                    colors = ButtonDefaults.buttonColors(containerColor = on, contentColor = MaterialTheme.colorScheme.live),
                    shape = PillShape,
                    modifier = Modifier.padding(top = 22.dp).fillMaxWidth().heightIn(min = 56.dp),
                ) { Text("Enter the score") }
            }
        }
    }
}

fun opponent(m: Match, mine: Set<String>) =
    (if (m.team1Id in mine) m.team2Name else m.team1Name).ifBlank { "to be decided" }

fun ordinal(n: Int): String {
    val suffix = if (n % 100 in 11..13) "th" else when (n % 10) { 1 -> "st"; 2 -> "nd"; 3 -> "rd"; else -> "th" }
    return "$n$suffix"
}
