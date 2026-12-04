package com.rocketventuresllc.courtside

// Find a tournament: ones run on Courtside (open them: divisions, courts,
// standings; Register opens the website's form, where payment happens), then
// ones that take sign-ups on other sites (Sign up opens their page).
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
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
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope

private class Found(val courtside: List<TournamentInfo>, val elsewhere: List<Listing>)

private suspend fun loadFound(): Found = coroutineScope {
    val today = localToday().toString()
    val ours = async { openTournaments() }
    val theirs = async { listings(today) }
    Found(ours.await(), theirs.await())
}

/** Registration open to players now (the website's registrationOpen). */
fun TournamentInfo.registrationOpen(): Boolean {
    if (simple) return false
    if (status != "registration" && !(status == "live" && registrationReopened)) return false
    val closes = registrationClosesAt ?: return true
    return isFuture(closes) ?: true
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FindScreen(nav: Navigator) {
    var found by remember { mutableStateOf<Found?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var query by remember { mutableStateOf("") }
    var reloads by remember { mutableIntStateOf(0) }
    var refreshing by remember { mutableStateOf(false) }

    LaunchedEffect(reloads) {
        try {
            found = loadFound()
            error = null
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.readable()
        }
        refreshing = false
    }

    TabScreen("Tournaments") { frame ->
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = {
                refreshing = true
                reloads++
            },
            modifier = Modifier.fillMaxSize().padding(top = frame.calculateTopPadding()),
        ) {
            val q = query.trim().lowercase()
            val ours = found?.courtside.orEmpty().filter { q.isEmpty() || "${it.name} ${it.place}".lowercase().contains(q) }
            val theirs = found?.elsewhere.orEmpty()
                .filter { q.isEmpty() || "${it.name} ${it.venue.orEmpty()} ${it.city} ${it.state}".lowercase().contains(q) }
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item {
                    OutlinedTextField(
                        value = query,
                        onValueChange = { query = it },
                        placeholder = { Text("Search by name, city or state") },
                        leadingIcon = { Icon(Icons.Search, contentDescription = null) },
                        singleLine = true,
                        shape = MaterialTheme.shapes.extraLarge,
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                        colors = OutlinedTextFieldDefaults.colors(
                            unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                            focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                            unfocusedBorderColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                error?.let { item { ErrorBanner(it) } }
                when {
                    found == null && error == null -> item {
                        Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                    }
                    found != null && ours.isEmpty() && theirs.isEmpty() -> item {
                        EmptyState(if (q.isEmpty()) "No tournaments right now" else "Nothing matches “${query.trim()}”",
                            if (q.isEmpty()) "Check back soon: new ones are posted all the time." else "Try a city, a state like TX, or part of the name.",
                        )
                    }
                    else -> {
                        if (ours.isNotEmpty()) {
                            item { SectionTitle("On Courtside") }
                            items(ours, key = { it.id }) { t ->
                                CourtsideCard(t) { nav.open(Route.Tournament(t.id, t.name)) }
                            }
                        }
                        if (theirs.isNotEmpty()) {
                            item { SectionTitle("More tournaments") }
                            items(theirs, key = { it.id }) { ListingCard(it) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CourtsideCard(t: TournamentInfo, onOpen: () -> Unit) {
    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow),
        modifier = Modifier.fillMaxWidth().clickable(onClick = onOpen),
    ) {
        Row(Modifier.padding(start = 20.dp, end = 12.dp, top = 18.dp, bottom = 18.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(t.name, style = MaterialTheme.typography.titleLarge)
                IconLine(Icons.Matches, formatDay(t.startsOn))
                if (t.place.isNotBlank()) IconLine(Icons.Place, t.place)
                Box(Modifier.padding(top = 4.dp)) {
                    when {
                        t.registrationOpen() -> StatusChip("Registration open", Tone.Good)
                        t.status == "live" -> StatusChip("Playing now", Tone.Live)
                        else -> StatusChip("Registration closed")
                    }
                }
            }
            Icon(Icons.Chevron, contentDescription = "Open", tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun ListingCard(l: Listing) {
    val uri = LocalUriHandler.current
    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(l.name, style = MaterialTheme.typography.titleLarge)
            IconLine(Icons.Matches, formatDays(l.startsOn, l.endsOn))
            IconLine(Icons.Place, listOfNotNull(l.venue, l.city, l.state).filter { it.isNotBlank() }.joinToString(", "))
            Row(
                Modifier.fillMaxWidth().padding(top = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    l.priceCents?.let { formatDollars(it) }?.let { "From $it" } ?: "",
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                FilledTonalButton(onClick = { runCatching { uri.openUri(l.signupUrl) } }) {
                    Text("Sign up")
                    Icon(Icons.OpenIn, contentDescription = "Opens their site", modifier = Modifier.padding(start = 8.dp).size(18.dp))
                }
            }
        }
    }
}

/** "$50" or "$52.50". */
private fun formatDollars(cents: Int): String {
    val dollars = "\$" + (cents / 100)
    return if (cents % 100 == 0) dollars else dollars + "." + (cents % 100).toString().padStart(2, '0')
}
