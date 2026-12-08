package com.rocketventuresllc.courtside

// Signed out: welcome, sign up, log in. Signed in: two tabs (My matches and
// Tournaments) with a bottom bar, and screens opened on top of them
// (a tournament, a division) with a back arrow and the system back gesture.
import androidx.compose.foundation.layout.Box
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
            when (status) {
                is SessionStatus.Authenticated -> SignedIn()
                is SessionStatus.Initializing -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
                else -> SignInScreen()
            }
        }
    }
}

@Composable
private fun SignedIn(startScreen: String? = null) {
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

    // The tabs stay underneath an opened screen, so Back returns to the same place.
    Box(Modifier.fillMaxSize()) {
        Tabs(tab, onTab = { tab = it }, nav)
        nav.stack.lastOrNull()?.let { top ->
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

@Composable
private fun Tabs(tab: Tab, onTab: (Tab) -> Unit, nav: Navigator) {
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        bottomBar = {
            // Flat, on the page color with a hairline above; the open tab in green.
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
