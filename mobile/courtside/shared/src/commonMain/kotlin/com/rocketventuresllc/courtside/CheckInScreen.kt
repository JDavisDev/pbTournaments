package com.rocketventuresllc.courtside

// Self check-in, opened from a tournament the account has a team in: scan the
// QR code at that tournament's desk (the website's /k/<code> link), and every
// one of the account's entries there is checked in at once, the same as the
// website's self check-in page. A code for another tournament is refused.
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

private sealed interface CheckinState {
    data object Scanning : CheckinState
    data class Working(val scanned: String) : CheckinState
    data class Done(val tournament: String, val players: List<SelfCheckinPlayer>, val newlyIn: Int) : CheckinState
    data class Problem(val message: String) : CheckinState
}

/** Checks in every one of the account's entries in this tournament that isn't in yet. */
private suspend fun checkIn(scanned: String, tournamentId: String, tournamentName: String): CheckinState {
    val code = checkinCode(scanned) ?: return CheckinState.Problem("That isn’t a Courtside check-in code. Scan the one at the tournament desk.")
    val info = selfCheckinInfo(code) ?: return CheckinState.Problem("Self check-in isn’t on right now. Please check in at the desk.")
    if (info.tournamentId != tournamentId) {
        return CheckinState.Problem("That code is for ${info.tournamentName}, not $tournamentName. Scan the one at this tournament’s desk.")
    }
    val mine = mySelfCheckin(code)
    if (mine.isEmpty()) {
        return CheckinState.Problem(
            "We couldn’t find you in ${info.tournamentName} under ${signedInEmail() ?: "this account"}. " +
                "If you registered with another email, sign in with that one, or check in at the desk.",
        )
    }
    val waiting = mine.filter { !it.checkedIn }
    waiting.forEach { selfCheckIn(code, it.playerId) }
    return CheckinState.Done(info.tournamentName, mySelfCheckin(code), waiting.size)
}

@Composable
fun CheckInScreen(tournamentId: String, tournamentName: String, nav: Navigator) {
    var state by remember { mutableStateOf<CheckinState>(CheckinState.Scanning) }
    var tries by remember { mutableIntStateOf(0) }

    (state as? CheckinState.Working)?.let { working ->
        LaunchedEffect(working) {
            state = try {
                checkIn(working.scanned, tournamentId, tournamentName)
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Throwable) {
                CheckinState.Problem(e.readable())
            }
        }
    }

    DetailScreen("Check in", onBack = nav::back) { frame ->
        Box(Modifier.fillMaxSize().padding(frame)) {
            when (val s = state) {
                CheckinState.Scanning -> Column(Modifier.fillMaxSize()) {
                    Text(
                        "Point your camera at the check-in QR code at the tournament desk.",
                        style = MaterialTheme.typography.bodyLarge,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 12.dp),
                    )
                    androidx.compose.runtime.key(tries) {
                        QrScanner(
                            onCode = { state = CheckinState.Working(it) },
                            onClosed = { problem -> if (problem != null) state = CheckinState.Problem(problem) else nav.back() },
                            modifier = Modifier.fillMaxWidth().weight(1f),
                        )
                    }
                }
                is CheckinState.Working -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        CircularProgressIndicator()
                        Text("Checking you in…")
                    }
                }
                is CheckinState.Done -> Done(s, onDone = nav::back)
                is CheckinState.Problem -> Problem(s.message, onRetry = {
                    tries++
                    state = CheckinState.Scanning
                }, onDone = nav::back)
            }
        }
    }
}

@Composable
private fun Done(s: CheckinState.Done, onDone: () -> Unit) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text(
            if (s.newlyIn > 0) "You’re checked in" else "You’re already checked in",
            style = MaterialTheme.typography.headlineMedium,
            color = MaterialTheme.colorScheme.primary,
            textAlign = TextAlign.Center,
        )
        Text(s.tournament, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                s.players.forEach { p ->
                    Text("${p.firstName} ${p.lastName}", style = MaterialTheme.typography.titleMedium)
                    p.teams.forEach { team -> IconLine(Icons.Court, team) }
                }
            }
        }
        Text(
            "Watch My matches or Live courts: you’ll be called to a court when it’s your turn.",
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )
        Button(onClick = onDone, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text("Done") }
    }
}

@Composable
private fun Problem(message: String, onRetry: () -> Unit, onDone: () -> Unit) {
    Column(
        Modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
    ) {
        Text("Not checked in", style = MaterialTheme.typography.headlineMedium)
        Text(message, textAlign = TextAlign.Center, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Button(onClick = onRetry, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text("Scan again") }
        OutlinedButton(onClick = onDone, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp)) { Text("Back") }
    }
}
