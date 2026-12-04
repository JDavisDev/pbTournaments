package com.rocketventuresllc.courtside

// The signed-in player's tournament day: for each tournament coming up or
// going on, the court to go to now, their place in line, and results. They
// enter the score when they finish, which frees the court. Refreshes every
// 20 seconds, or on a pull. Tapping a tournament opens it.
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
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
                val queue = async { upNext(reg.tournamentId) }
                Day(reg, teams, matches.await(), queue.await().associate { it.matchId to it.queueRank })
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

    PollWhileVisible(reloads, everyMs = 20_000) {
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
                contentPadding = androidx.compose.foundation.layout.PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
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
                            "Find one on the Tournaments tab and register with this email. Your matches show up here.",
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
        ScoreDialog(match, onDismiss = { scoring = null }, onDone = {
            scoring = null
            reloads++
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
    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow),
        modifier = Modifier.fillMaxWidth(),
    ) {
        // The tournament: tap for its page.
        Row(
            Modifier.fillMaxWidth().clickable(onClick = onOpen).padding(start = 20.dp, end = 12.dp, top = 18.dp, bottom = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(reg.tournamentName, style = MaterialTheme.typography.titleLarge)
                Text(
                    listOf(formatDay(reg.startsOn), reg.events.joinToString(", ")).filter { it.isNotBlank() }.joinToString(" · "),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            Icon(Icons.Chevron, contentDescription = "Open", tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Column(Modifier.padding(start = 20.dp, end = 20.dp, bottom = 20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            // Tournament day, before they've played: check in with the desk's QR code.
            if (reg.status == "paid" && day.teamIds.isNotEmpty() && isTournamentDay(reg.startsOn) && day.matches.none { it.status == "completed" }) {
                androidx.compose.material3.FilledTonalButton(onClick = onCheckIn, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp)) {
                    Icon(Icons.Scan, contentDescription = null, modifier = Modifier.size(20.dp))
                    Text("Check in", modifier = Modifier.padding(start = 8.dp))
                }
            }
            when {
                reg.status == "pending" -> Note("Not paid yet", "Finish your registration on the website.", Tone.Warn)
                reg.status == "waitlisted" -> Note("On the waitlist", "We’ll email you if a spot opens.", Tone.Neutral)
                day.teamIds.isEmpty() -> Note("No team yet", "It’s set once your partner registers, or the desk pairs you.", Tone.Neutral)
                day.matches.isEmpty() -> Note("Registered", "Your schedule shows up here when your division starts.", Tone.Good)
                else -> Matches(day, onScore)
            }
        }
    }
}

@Composable
private fun Note(title: String, body: String, tone: Tone) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        StatusChip(title, tone)
        Text(body, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun Matches(day: Day, onScore: (Match) -> Unit) {
    val mine = day.teamIds.toSet()
    val now = day.matches.filter { it.status in onCourt }
    val waiting = day.matches.filter { it.status == "queued" || it.status == "waiting" }
        .sortedWith(compareBy<Match> { day.inLine[it.id] ?: Int.MAX_VALUE }.thenBy { it.queueSeq })
    val done = day.matches.filter { it.status == "completed" }

    now.forEach { m -> NowCard(m, mine, onScore) }

    if (waiting.isNotEmpty()) {
        Text("Coming up", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        waiting.forEach { m ->
            val place = day.inLine[m.id]
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("vs ${opponent(m, mine)}", style = MaterialTheme.typography.bodyLarge)
                    Text(m.eventName, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                }
                when {
                    place == 1 -> StatusChip("Next up", Tone.Good)
                    place != null -> StatusChip("${ordinal(place)} in line")
                    else -> StatusChip("Later")
                }
            }
        }
    }

    if (done.isNotEmpty()) {
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        Text("Results", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        done.forEach { m ->
            val won = m.winnerTeamId != null && m.winnerTeamId in mine
            val score = m.games.orEmpty().filter { it.size >= 2 }.joinToString("  ") { g ->
                // Their side first.
                if (m.team1Id in mine) "${g[0]}–${g[1]}" else "${g[1]}–${g[0]}"
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                StatusChip(if (won) "Won" else "Lost", if (won) Tone.Good else Tone.Neutral)
                Column(Modifier.weight(1f)) {
                    Text("vs ${opponent(m, mine)}", style = MaterialTheme.typography.bodyLarge)
                    Text(
                        if (m.forfeit) "Forfeit" else score,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
        }
    }
}

/** Called to a court: where to go, who they play, and the score button. */
@Composable
private fun NowCard(m: Match, mine: Set<String>, onScore: (Match) -> Unit) {
    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primary, contentColor = MaterialTheme.colorScheme.onPrimary),
        shape = MaterialTheme.shapes.large,
    ) {
        Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(Icons.Court, contentDescription = null, modifier = Modifier.size(22.dp))
                Text("Play now", style = MaterialTheme.typography.labelLarge)
            }
            Text(m.courtName ?: "Your court", style = MaterialTheme.typography.headlineLarge)
            Text("vs ${opponent(m, mine)}", style = MaterialTheme.typography.titleMedium)
            Text(
                listOf(m.eventName, m.formatText).filter { it.isNotBlank() }.joinToString(" · "),
                style = MaterialTheme.typography.bodySmall,
            )
            Spacer(Modifier.width(0.dp).heightIn(min = 8.dp))
            Button(
                onClick = { onScore(m) },
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.onPrimary,
                    contentColor = MaterialTheme.colorScheme.primary,
                ),
                modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            ) { Text("Enter the score") }
        }
    }
}

private fun opponent(m: Match, mine: Set<String>) =
    (if (m.team1Id in mine) m.team2Name else m.team1Name).ifBlank { "to be decided" }

fun ordinal(n: Int): String {
    val suffix = if (n % 100 in 11..13) "th" else when (n % 10) { 1 -> "st"; 2 -> "nd"; 3 -> "rd"; else -> "th" }
    return "$n$suffix"
}

/** Points per game for both teams; the database checks they make a finished match. */
@Composable
private fun ScoreDialog(match: Match, onDismiss: () -> Unit, onDone: () -> Unit) {
    val scope = rememberCoroutineScope()
    val rows = remember { mutableStateListOf<Pair<String, String>>().apply { repeat(match.bestOf.coerceAtLeast(1)) { add("" to "") } } }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text("Enter the score") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(match.formatText.ifBlank { "Games to ${match.gamesTo}" }, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(match.team1Name, Modifier.weight(1f), style = MaterialTheme.typography.labelLarge)
                    Text(match.team2Name, Modifier.weight(1f), style = MaterialTheme.typography.labelLarge)
                }
                rows.forEachIndexed { i, (a, b) ->
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        val label = if (rows.size > 1) "Game ${i + 1}" else "Points"
                        ScoreBox(a, { rows[i] = it to rows[i].second }, Modifier.weight(1f), label)
                        ScoreBox(b, { rows[i] = rows[i].first to it }, Modifier.weight(1f), label)
                    }
                }
                if (rows.size > 1) Text("Leave games you didn’t play empty.", style = MaterialTheme.typography.bodySmall)
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            Button(
                enabled = !busy,
                onClick = {
                    val games = rows.filter { it.first.isNotBlank() || it.second.isNotBlank() }
                        .map { (it.first.toIntOrNull() ?: -1) to (it.second.toIntOrNull() ?: -1) }
                    if (games.isEmpty() || games.any { it.first < 0 || it.second < 0 }) {
                        error = "Enter both teams’ points for each game you played."
                        return@Button
                    }
                    busy = true
                    error = null
                    scope.launch {
                        try {
                            reportScore(match.id, games)
                            onDone()
                        } catch (e: kotlinx.coroutines.CancellationException) {
                            throw e
                        } catch (e: Throwable) {
                            error = e.readable()
                        } finally {
                            busy = false
                        }
                    }
                },
                modifier = Modifier.heightIn(min = 48.dp),
            ) { Text(if (busy) "Saving…" else "Save score") }
        },
        dismissButton = { TextButton(onClick = onDismiss, enabled = !busy) { Text("Cancel") } },
    )
}

@Composable
private fun ScoreBox(value: String, onChange: (String) -> Unit, modifier: Modifier, label: String) {
    OutlinedTextField(
        value = value,
        onValueChange = { v -> onChange(v.filter { it.isDigit() }.take(2)) },
        label = { Text(label) },
        singleLine = true,
        textStyle = MaterialTheme.typography.headlineSmall,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        shape = MaterialTheme.shapes.small,
        modifier = modifier,
    )
}
