package com.rocketventuresllc.courtside

// Signed out: welcome, sign up, log in. Signed in: two tabs (My matches and
// Tournaments) with a bottom bar, and screens opened on top of them
// (a tournament, a division) with a back arrow and the system back gesture.
// On a tournament day, the player's match or standing is pinned above them all.
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.status.SessionStatus

/** A screen opened on top of the tabs. */
sealed interface Route {
    data class Tournament(val id: String, val name: String) : Route
    data class Division(val tournamentId: String, val division: com.rocketventuresllc.courtside.Division) : Route
    data class LiveCourts(val tournamentId: String, val name: String) : Route
    /** Self check-in for this tournament (the account has a team in it). */
    data class CheckIn(val tournamentId: String, val name: String) : Route
    data object Profile : Route
}

/** Opens screens on top of the tabs; Back closes the top one. */
class Navigator {
    val stack = mutableStateListOf<Route>()
    fun open(route: Route) = stack.add(route)
    fun back() {
        if (stack.isNotEmpty()) stack.removeAt(stack.lastIndex)
    }
}

private enum class Tab(val label: String) { Matches("My matches"), Tournaments("Tournaments") }

/**
 * startScreen: for screenshot builds (sample data) only, the screen to open:
 * welcome, matches, tournaments, tournament, division, live, checkin.
 */
@Composable
fun App(startScreen: String? = null) {
    CourtsideTheme {
        // Sideways, keep everything clear of the camera cutout (the bars handle the top and bottom).
        Surface(
            Modifier.fillMaxSize().windowInsetsPadding(
                androidx.compose.foundation.layout.WindowInsets.displayCutout.only(androidx.compose.foundation.layout.WindowInsetsSides.Horizontal),
            ),
            color = MaterialTheme.colorScheme.background,
        ) {
            if (sampleData) {
                if (startScreen == "welcome") SignInScreen() else SignedIn(startScreen)
                return@Surface
            }
            if (!backendConfigured) {
                Column(Modifier.safeDrawingPadding().padding(24.dp)) {
                    Text("Not set up yet", style = MaterialTheme.typography.headlineMedium)
                    Text(
                        "Add supabase.url and supabase.key to mobile/courtside/local.properties, then build again.",
                        Modifier.padding(top = 8.dp),
                    )
                }
                return@Surface
            }
            val status by supabase.auth.sessionStatus.collectAsState()
            // Signed in or out, as last known. The login library says Initializing each time the app
            // comes back from the background, and RefreshFailure while an old login can't be renewed
            // for lack of a connection. Neither is signed out: the screens stay as they were, with
            // whatever was open or half typed, and requests wait for the login (awaitLogin).
            val login = remember { LoginMemory() }
            when (status) {
                is SessionStatus.Authenticated, is SessionStatus.RefreshFailure -> login.signedIn = true
                is SessionStatus.NotAuthenticated -> login.signedIn = false
                is SessionStatus.Initializing -> {}
            }
            when (login.signedIn) {
                true -> SignedIn(offline = status is SessionStatus.RefreshFailure)
                false -> SignInScreen()
                null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
            }
        }
    }
}

/** Whether someone is signed in, as last known; null until the login has loaded. */
private class LoginMemory {
    var signedIn: Boolean? = null
}

/** offline: the login has expired and can't be renewed until there's a connection. */
@Composable
private fun SignedIn(startScreen: String? = null, offline: Boolean = false) {
    val nav = remember {
        Navigator().apply {
            // Screenshot builds open straight onto a screen.
            if (sampleData && startScreen in setOf("tournament", "division", "live", "checkin")) {
                open(Route.Tournament(Sample.LIVE, "Fall Classic"))
                when (startScreen) {
                    "division" -> open(Route.Division(Sample.LIVE, Division(Sample.MENS, "Men's 3.5", startedAt = "2026-01-01T00:00:00Z")))
                    "live" -> open(Route.LiveCourts(Sample.LIVE, "Fall Classic"))
                }
            }
        }
    }
    var tab by rememberSaveable { mutableStateOf(if (sampleData && startScreen == "tournaments") Tab.Tournaments else Tab.Matches) }
    SystemBack(enabled = nav.stack.isNotEmpty()) { nav.back() }
    MatchAlertsSetup()

    // The player's day, pinned above every screen (PinnedBar.kt).
    var pinned by remember { mutableStateOf<Pinned?>(null) }
    var scoring by remember { mutableStateOf<Match?>(null) }
    // The player's teams in the match being scored, to tell a win from a loss.
    var scoringMine by remember { mutableStateOf(emptySet<String>()) }
    var scoringTournament by remember { mutableStateOf("") }
    val pinnedLoader = remember { PinnedLoader() }
    PollWhileVisible(LiveRefresh.count, everyMs = 30_000) {
        try {
            pinned = pinnedLoader.load()
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (_: Throwable) {
            // Keep what's showing; the next refresh tries again.
        }
        if (!sampleData) {
            try {
                retryPushToken()
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (_: Throwable) {
                // The next refresh tries again.
            }
        }
    }
    // Back online after the login had lapsed: refresh at once.
    var wasOffline by remember { mutableStateOf(offline) }
    LaunchedEffect(offline) {
        if (wasOffline && !offline) LiveRefresh.now()
        wasOffline = offline
    }
    val top = nav.stack.lastOrNull()
    val shown = pinned?.takeIf { p ->
        when (p) {
            // My matches already shows the match, big.
            is Pinned.OnCourt, is Pinned.InLine -> !(tab == Tab.Matches && top == null)
            // Not on top of its own division.
            is Pinned.Standing -> !(top is Route.Division && top.division.id == p.division.id)
        }
    }
    fun openPinned(p: Pinned) {
        when {
            p is Pinned.OnCourt && !p.match.isTeamMatch && !p.deskScores -> {
                scoringMine = p.mine
                scoringTournament = p.tournamentName
                scoring = p.match
            }
            p is Pinned.Standing -> nav.open(Route.Division(p.tournamentId, p.division))
            else -> {
                // Matches scored at the desk and the next match: My matches has the details.
                nav.stack.clear()
                tab = Tab.Matches
            }
        }
    }

    Column(Modifier.fillMaxSize()) {
        AnimatedVisibility(visible = shown != null, enter = expandVertically(), exit = shrinkVertically()) {
            // Keeps the last one while it slides away.
            var last by remember { mutableStateOf(shown) }
            if (shown != null) last = shown
            last?.let { p ->
                PinnedBar(
                    p,
                    onOpen = { openPinned(p) },
                    modifier = Modifier
                        .windowInsetsPadding(WindowInsets.statusBars)
                        .padding(start = ScreenSide, end = ScreenSide, top = 8.dp),
                )
            }
        }
        // The bar takes the status bar's space, so the screens below don't leave room for it again.
        Box(Modifier.fillMaxWidth().weight(1f).then(if (shown != null) Modifier.consumeWindowInsets(WindowInsets.statusBars) else Modifier)) {
            // The tabs stay underneath an opened screen, so Back returns to the same place.
            Tabs(tab, onTab = { tab = it }, nav)
            top?.let { top ->
                Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    when (top) {
                        is Route.Tournament -> TournamentScreen(top.id, top.name, nav)
                        is Route.Division -> DivisionScreen(top.tournamentId, top.division, nav)
                        is Route.LiveCourts -> LiveCourtsScreen(top.tournamentId, top.name, nav)
                        is Route.CheckIn -> CheckInScreen(top.tournamentId, top.name, nav)
                        Route.Profile -> ProfileScreen(nav)
                    }
                }
            }
        }
    }

    scoring?.let { match ->
        ScoreSheet(match, mine = scoringMine, tournamentName = scoringTournament, onDismiss = { scoring = null }, onDone = {
            scoring = null
            LiveRefresh.now()
        })
    }
    // Last, so it covers everything: the champions' moment after winning the final.
    ChampionsTakeover()
}

@Composable
private fun Tabs(tab: Tab, onTab: (Tab) -> Unit, nav: Navigator) {
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        bottomBar = {
            // Flat, on the page color with a hairline above; the open tab in ink.
            Column {
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                NavigationBar(containerColor = MaterialTheme.colorScheme.background, tonalElevation = 0.dp) {
                    Tab.entries.forEach { t ->
                        NavigationBarItem(
                            selected = tab == t,
                            onClick = { onTab(t) },
                            icon = { Icon(if (t == Tab.Matches) Icons.Matches else Icons.Search, contentDescription = null) },
                            label = { Text(t.label, style = MaterialTheme.typography.labelMedium) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = MaterialTheme.colorScheme.primary,
                                selectedTextColor = MaterialTheme.colorScheme.primary,
                                indicatorColor = Color.Transparent,
                                unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
                            ),
                        )
                    }
                }
            }
        },
    ) { padding ->
        Box(Modifier.padding(bottom = padding.calculateBottomPadding())) {
            when (tab) {
                Tab.Matches -> MatchesScreen(nav)
                Tab.Tournaments -> FindScreen(nav)
            }
        }
    }
}
