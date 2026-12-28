package com.rocketventuresllc.courtside

// The player's tournament day, pinned to the top of every screen: the match
// they're called to (tap to enter the score), else their next match with
// their place in line and when it should start, else where they stand in
// their pool. Only on a tournament day, for registrations with a team.
// Refreshes every 30 seconds, and right after a score goes in; PinnedLoader
// keeps that light.
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext

/** Bumped when a score goes in, so My matches and the pinned bar reload at once. */
object LiveRefresh {
    var count by mutableIntStateOf(0)
        private set

    fun now() {
        count++
    }
}

/** What's pinned: the most pressing thing about the player's day. */
sealed interface Pinned {
    val tournamentId: String

    /** Called to a court. */
    data class OnCourt(
        override val tournamentId: String,
        val match: Match,
        val mine: Set<String>,
        val tournamentName: String = "",
        /** Only the desk enters scores: nothing to enter here. */
        val deskScores: Boolean = false,
    ) : Pinned

    /** Their next match. place: in line (1 is next up), null when it isn't queued yet. due: when it should start, in words. */
    data class InLine(override val tournamentId: String, val match: Match, val mine: Set<String>, val place: Int?, val due: String?) : Pinned

    /** No match coming: their place in their pool while the division plays. */
    data class Standing(
        override val tournamentId: String,
        val division: Division,
        val row: com.rocketventuresllc.courtside.Standing,
        val teamsInPool: Int,
        val poolCount: Int,
    ) : Pinned
}

private val onCourtStatuses = setOf("assigned", "in_progress")

/** A tournament day: a registration and the player's teams there. */
private class Today(val reg: MyRegistration, val teams: Set<String>, val deskScores: Boolean)

/**
 * Loads what's pinned, going easy on the server. Each refresh asks only for
 * the player's own matches on a tournament day (and the queue while one is
 * waiting); registrations and teams are kept for 10 minutes; a division's
 * standings are read only between matches. The expected start is worked out
 * once per match, as a clock time, and again only if it passes with the
 * match still waiting (at most every 15 minutes): that's the one call that
 * reads the whole tournament.
 */
class PinnedLoader {
    private var days: List<Today> = emptyList()
    private var daysAt = 0L
    /** By tournament: read when standings are shown, kept with days. */
    private val divisions = mutableMapOf<String, List<Division>>()
    private var etaFor: String? = null
    private var eta: Eta? = null
    private var etaAt = 0L

    private fun nowMs() = kotlin.time.Clock.System.now().toEpochMilliseconds()

    suspend fun load(): Pinned? = coroutineScope {
        val now = nowMs()
        if (now - daysAt > 10 * 60_000) {
            days = myRegistrations()
                .filter { it.status != "refunded" && isTournamentDay(it.startsOn) }
                .sortedBy { it.startsOn }
                .map { reg -> async { myTeams(reg.tournamentId).takeIf { it.isNotEmpty() }?.let { Today(reg, it.toSet(), deskScores(reg.tournamentId)) } } }
                .awaitAll()
                .filterNotNull()
            daysAt = now
            divisions.clear()
        }
        if (days.isEmpty()) return@coroutineScope null
        val matches = days.map { d -> async { d to matchesFor(d.reg.tournamentId, d.teams.toList()) } }.awaitAll()

        // 1. On a court now.
        for ((d, list) in matches) {
            list.firstOrNull { it.status in onCourtStatuses }?.let { return@coroutineScope Pinned.OnCourt(d.reg.tournamentId, it, d.teams, d.reg.tournamentName, d.deskScores) }
        }

        // 2. The next match: place in line and when it should start.
        for ((d, list) in matches) {
            val coming = list.filter { it.status == "queued" || it.status == "waiting" }
            if (coming.isEmpty()) continue
            val queue = upNextOrNone(d.reg.tournamentId)
            val rank = queue.associate { it.matchId to it.queueRank }
            val next = coming.sortedWith(compareBy<Match> { rank[it.id] ?: Int.MAX_VALUE }.thenBy { it.queueSeq ?: Double.MAX_VALUE }).first()
            val place = rank[next.id]
            if (place != null) estimate(d.reg.tournamentId, next.id, queue, now)
            val due = eta?.takeIf { place != null && etaFor == next.id }?.describe(now)
            return@coroutineScope Pinned.InLine(d.reg.tournamentId, next, d.teams, place, due)
        }

        // 3. Between matches in pool play: where they stand.
        for ((d, list) in matches) {
            // Into a bracket (or none played yet): standings aren't the story.
            if (list.isEmpty() || list.any { it.stage != "pool" }) continue
            val eventId = list.first().eventId
            // Kept with the registrations (10 minutes): a division's finish shows up by then.
            val known = divisions[d.reg.tournamentId]?.firstOrNull { it.id == eventId }
            val division = (if (known == null || known.startedAt == null) {
                divisions(d.reg.tournamentId).also { divisions[d.reg.tournamentId] = it }.firstOrNull { it.id == eventId }
            } else known) ?: continue
            if (division.startedAt == null || division.finalizedAt != null) continue
            val rows = standings(eventId)
            val mine = rows.firstOrNull { it.teamId in d.teams && it.played > 0 && it.poolRank > 0 } ?: continue
            return@coroutineScope Pinned.Standing(
                d.reg.tournamentId,
                division,
                mine,
                teamsInPool = rows.count { it.pool == mine.pool },
                poolCount = rows.map { it.pool }.distinct().size,
            )
        }
        null
    }

    /** Works out the next match's start: for a new match, or once the last estimate has passed (at most every 15 minutes). */
    private suspend fun estimate(tournamentId: String, matchId: String, queue: List<QueuedMatch>, now: Long) {
        val stale = eta.let { it == null || now > it.high } && now - etaAt > 15 * 60_000
        if (etaFor == matchId && !stale) return
        if (etaFor != matchId) eta = null
        etaFor = matchId
        etaAt = now
        // Extra: without it the bar still shows the place in line.
        runCatching {
            val input = waitInput(tournamentId, queue) ?: return
            withContext(Dispatchers.Default) { estimateWait(input, matchId) }?.let { eta = it.at(input.now) }
        }
    }
}

/** The pinned bar. Tapping it opens what it's about. */
@Composable
fun PinnedBar(pinned: Pinned, onOpen: () -> Unit, modifier: Modifier = Modifier) {
    val c = MaterialTheme.colorScheme
    val urgent = pinned is Pinned.OnCourt
    val bg = if (urgent) c.live else c.primaryContainer
    val fg = if (urgent) c.onLive else c.onPrimaryContainer

    val title: String
    val detail: String
    val action: String?
    when (pinned) {
        is Pinned.OnCourt -> {
            title = "Play now · ${pinned.match.courtName ?: "your court"}"
            detail = "vs ${opponent(pinned.match, pinned.mine)}"
            action = if (pinned.match.isTeamMatch || pinned.deskScores) null else "Score"
        }
        is Pinned.InLine -> {
            title = when (pinned.place) {
                1 -> "Next up"
                null -> "Coming up"
                else -> "${ordinal(pinned.place)} in line"
            } + (pinned.due?.let { " · $it" } ?: "")
            detail = "vs ${opponent(pinned.match, pinned.mine)}"
            action = null
        }
        is Pinned.Standing -> {
            val r = pinned.row
            val pool = if (pinned.poolCount > 1) " · Pool ${r.poolLetter ?: r.pool}" else ""
            title = "${ordinal(r.poolRank)} of ${pinned.teamsInPool}$pool"
            detail = "${pinned.division.name} · ${r.wins}–${r.losses}"
            action = null
        }
    }

    Surface(
        color = bg,
        contentColor = fg,
        shape = MaterialTheme.shapes.medium,
        modifier = modifier.fillMaxWidth(),
    ) {
        Row(
            Modifier.clickable(onClick = onOpen).heightIn(min = 60.dp).padding(horizontal = 16.dp, vertical = 10.dp).animateContentSize(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            when (pinned) {
                is Pinned.Standing -> Icon(Icons.Trophy, contentDescription = null, modifier = Modifier.size(20.dp))
                else -> Surface(shape = CircleShape, color = if (urgent) fg else c.primary, modifier = Modifier.size(10.dp)) {}
            }
            Column(Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    detail,
                    style = MaterialTheme.typography.bodySmall,
                    color = fg.copy(alpha = 0.8f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            action?.let { Text(it, style = MaterialTheme.typography.labelLarge) }
            Icon(Icons.Chevron, contentDescription = null, modifier = Modifier.size(20.dp))
        }
    }
}
