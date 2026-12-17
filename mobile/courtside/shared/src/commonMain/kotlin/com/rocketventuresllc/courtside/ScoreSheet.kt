package com.rocketventuresllc.courtside

// Entering a score, in a sheet and in two steps, the same as the website
// (web/src/components/ScoreEntry.tsx): type the games, then tap the winner to
// confirm (winner's row green, loser's below). Tapping the loser points out
// the scores are likely in the wrong boxes. Unusual scores get a warning on
// the confirm step. Nothing is saved until the winner is tapped. When the
// player saves their own win, the sheet celebrates for 2 seconds (Celebrate.kt);
// winning the final takes over the whole screen instead. Any other score
// closes it at once.
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SheetValue
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ScoreSheet(match: Match, onDismiss: () -> Unit, onDone: () -> Unit, mine: Set<String> = emptySet(), tournamentName: String = "") {
    val rules = remember(match) { match.rules() }
    // Each game's points as typed, team 1 first.
    val rows = remember { mutableStateListOf<Pair<String, String>>().apply { repeat(rules.bestOf) { add("" to "") } } }
    var confirming by remember { mutableStateOf(false) }
    var tried by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var saveError by remember { mutableStateOf<String?>(null) }
    // The winner (1 or 2) once the player's own win is saved: the sheet celebrates.
    var saved by remember { mutableStateOf<Int?>(null) }
    // They tapped the losing team on the confirm step.
    var mismatch by remember { mutableStateOf(false) }
    val check = checkScore(rows.toList(), rules)
    val teams = listOf(match.team1Name, match.team2Name)
    val scope = rememberCoroutineScope()
    val focus = LocalFocusManager.current
    // No closing it while the score is saving.
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true, confirmValueChange = { !busy || it != SheetValue.Hidden })

    fun review() {
        tried = true
        if (check.error == null) {
            focus.clearFocus()
            mismatch = false
            confirming = true
        }
    }

    fun save() {
        busy = true
        saveError = null
        scope.launch {
            try {
                reportScore(match.id, check.games)
                val winnerId = if (check.winner == 1) match.team1Id else match.team2Id
                val won = winnerId != null && winnerId in mine
                // The final (or the grand final's reset) decides the champions: the whole screen is theirs.
                val champions = match.stage == "bracket" && (match.roundKey == "final" || (match.roundKey == "grand_final" && match.round == 2))
                when {
                    won && champions -> {
                        val opponent = if (match.team1Id in mine) match.team2Name else match.team1Name
                        Champions.show(ChampionsMoment(match.eventName, tournamentName, "Won the final ${check.winnerScoreline()} over $opponent"))
                        onDone()
                    }
                    won -> saved = check.winner
                    else -> onDone()
                }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Throwable) {
                saveError = e.readable()
            } finally {
                busy = false
            }
        }
    }

    ModalBottomSheet(
        onDismissRequest = { if (saved != null) onDone() else if (!busy) onDismiss() },
        sheetState = sheet,
        // Never taller than the screen below the status bar, with room to spare; the content scrolls instead.
        modifier = Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top)).padding(top = 24.dp),
        // Above the keyboard and the home indicator (the top is the margin above).
        contentWindowInsets = { WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom) },
    ) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            val winner = check.winner
            val savedWinner = saved
            if (savedWinner != null) {
                SavedResult(match, teams, savedWinner, check, mine, onDone)
            } else if (confirming && winner != null) {
                val loser = 3 - winner
                Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("Tap the winner to confirm", style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center)
                    if (check.games.size > 1) {
                        Text(
                            "Games ${check.games.indices.joinToString(", ") { "${it + 1}" }}, left to right",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                if (check.warnings.isNotEmpty()) {
                    Notice {
                        Text("Is this score correct?", style = MaterialTheme.typography.titleSmall)
                        check.warnings.forEach { Text("• $it", style = MaterialTheme.typography.bodyMedium) }
                        Text("${rules.describe()}.", style = MaterialTheme.typography.bodySmall)
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    TeamResult(
                        name = teams[winner - 1], team = winner, games = check.games, won = true, busy = busy,
                        description = "Confirm score: ${teams[winner - 1]} won ${check.winnerScoreline()}",
                        onClick = { save() },
                    )
                    TeamResult(
                        name = teams[loser - 1], team = loser, games = check.games, won = false, busy = busy,
                        description = "${teams[loser - 1]} won?",
                        onClick = { mismatch = true },
                    )
                }
                // Tapping the other team usually means the scores went in the wrong boxes.
                if (mismatch) {
                    Notice {
                        Text(
                            "The scores say ${teams[winner - 1]} won. If ${teams[loser - 1]} won, the scores are in the wrong boxes.",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Button(onClick = {
                            for (i in rows.indices) rows[i] = rows[i].second to rows[i].first
                            mismatch = false
                        }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Swap the scores") }
                    }
                }
                saveError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                OutlinedButton(
                    onClick = { mismatch = false; confirming = false },
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                ) { Text("Go back and edit") }
            } else {
                Column {
                    Text("Enter the score", style = MaterialTheme.typography.headlineSmall)
                    Text("${rules.describe()}.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                val first = remember { FocusRequester() }
                LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("", Modifier.weight(1f))
                        repeat(rules.bestOf) { g ->
                            Text(
                                if (rules.bestOf == 1) "Score" else "Game ${g + 1}",
                                Modifier.width(BOX),
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                    teams.forEachIndexed { t, name ->
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(name.ifBlank { "Team ${t + 1}" }, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                            rows.forEachIndexed { g, (a, b) ->
                                val last = t == 1 && g == rules.bestOf - 1
                                ScoreBox(
                                    value = if (t == 0) a else b,
                                    onChange = { v -> rows[g] = if (t == 0) v to rows[g].second else rows[g].first to v },
                                    label = "$name, ${if (rules.bestOf == 1) "score" else "game ${g + 1}"}",
                                    last = last,
                                    onDone = { review() },
                                    modifier = if (t == 0 && g == 0) Modifier.focusRequester(first) else Modifier,
                                )
                            }
                        }
                    }
                }
                if (rules.bestOf > 1) {
                    Text("Leave games you didn’t play empty.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                if (tried) check.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    OutlinedButton(onClick = onDismiss, modifier = Modifier.weight(1f).heightIn(min = 56.dp)) { Text("Cancel") }
                    Button(onClick = { review() }, modifier = Modifier.weight(1f).heightIn(min = 56.dp)) { Text("Next") }
                }
            }
        }
    }
}

private val BOX = 64.dp

/** The player's saved win, and the celebration to match. */
@Composable
private fun SavedResult(match: Match, teams: List<String>, winner: Int, check: ScoreCheck, mine: Set<String>, onDone: () -> Unit) {
    val opponent = teams[(if (match.team1Id in mine) 2 else 1) - 1]
    val score = check.winnerScoreline()
    val grandFinal = match.stage == "bracket" && match.roundKey == "grand_final"
    val (outcome, headline, detail) = when {
 // Winning the final takes over the screen instead (Champions, Celebrate.kt).
        // The grand final's first game may still need a reset, so it doesn't say champions.
        grandFinal -> Triple(Outcome.Champion, "You won the grand final!", "$score over $opponent.")
        match.stage == "bracket" && match.roundKey == "bronze" -> Triple(Outcome.Bronze, "Bronze medal!", "You won $score.")
        else -> Triple(Outcome.Won, "You won!", "$score over $opponent.")
    }
    ScoreSaved(outcome, headline, detail, onDone)
}

@Composable
private fun ScoreBox(value: String, onChange: (String) -> Unit, label: String, last: Boolean, onDone: () -> Unit, modifier: Modifier) {
    OutlinedTextField(
        value = value,
        onValueChange = { v -> onChange(v.filter { it.isDigit() }.take(2)) },
        singleLine = true,
        textStyle = MaterialTheme.typography.headlineSmall.copy(textAlign = TextAlign.Center, fontWeight = FontWeight.Bold),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = if (last) ImeAction.Done else ImeAction.Next),
        keyboardActions = if (last) KeyboardActions(onDone = { onDone() }) else KeyboardActions.Default,
        shape = MaterialTheme.shapes.small,
        modifier = modifier.width(BOX).semantics { contentDescription = label },
    )
}

/** One team on the confirm step: Won (green, saves when tapped) or Lost, and its points in each game. */
@Composable
private fun TeamResult(
    name: String,
    team: Int,
    games: List<Pair<Int, Int>>,
    won: Boolean,
    busy: Boolean,
    description: String,
    onClick: () -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    Surface(
        onClick = onClick,
        enabled = !busy,
        shape = MaterialTheme.shapes.large,
        color = if (won) colors.primaryContainer else colors.surface,
        border = BorderStroke(2.dp, if (won) colors.primary else colors.outlineVariant),
        modifier = Modifier.fillMaxWidth().semantics(mergeDescendants = true) {
            contentDescription = description
        },
    ) {
        Row(Modifier.padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Surface(
                    shape = MaterialTheme.shapes.extraLarge,
                    color = if (won) colors.primary else colors.surfaceVariant,
                    contentColor = if (won) colors.onPrimary else colors.onSurfaceVariant,
                ) {
                    Row(Modifier.padding(horizontal = 8.dp, vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                        if (won) Icon(Icons.Check, contentDescription = null, modifier = Modifier.size(14.dp).padding(end = 2.dp))
                        Text(if (!won) "Lost" else if (busy) "Saving…" else "Won", style = MaterialTheme.typography.labelMedium)
                    }
                }
                Text(name, style = MaterialTheme.typography.titleLarge)
            }
            games.forEach { (a, b) ->
                val mine = if (team == 1) a else b
                val theirs = if (team == 1) b else a
                Text(
                    "$mine",
                    Modifier.width(52.dp).alpha(if (mine > theirs) 1f else 0.6f),
                    style = if (won) MaterialTheme.typography.displaySmall else MaterialTheme.typography.headlineMedium,
                    fontWeight = FontWeight.ExtraBold,
                    color = if (won) colors.primary else colors.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

/** An amber note: a score to double-check, or a likely mix-up. */
@Composable
private fun Notice(content: @Composable () -> Unit) {
    Surface(shape = MaterialTheme.shapes.medium, color = MaterialTheme.colorScheme.tertiaryContainer, contentColor = MaterialTheme.colorScheme.onTertiaryContainer) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) { content() }
    }
}
