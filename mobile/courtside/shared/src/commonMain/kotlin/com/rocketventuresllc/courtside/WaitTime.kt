package com.rocketventuresllc.courtside

// Expected wait for a queued match: the website's lib/waitTime.ts, ported.
// Keep the two in step.
//
// The queue is played forward onto the courts the way the engine calls
// matches. A court frees up when its match should end (its start plus the
// expected length); whenever one does, it takes the first match in line that
// may use it (court sections) and is ready: its teams off court and its
// division started. Held and not-checked-in matches are skipped, as the
// engine skips them.
//
// Expected length: the division's planned minutes until a few of its matches
// have finished, then how long they've actually taken.
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToLong
import kotlin.time.ExperimentalTime

private const val MIN = 60_000L

class WaitInput(
    val now: Long,
    /** The tournament's default minutes per match. */
    val slotMinutes: Int,
    val events: List<WaitEvent>,
    val courts: List<CourtNow>,
    val matches: List<WaitMatch>,
    /** up_next, top to bottom. */
    val queue: List<QueuedMatch>,
)

/** A likely wait in ms from now: low and high bracket most runs, mid is the typical one. */
class Wait(val low: Long, val mid: Long, val high: Long)

@OptIn(ExperimentalTime::class)
private fun time(iso: String?): Long? = parseInstant(iso)?.toEpochMilliseconds()

/** Minutes a match of this division and stage is expected to take. */
private fun expectedMinutes(input: WaitInput, eventId: String, stage: String): Double {
    val played = input.matches
        .filter { it.eventId == eventId && it.stage == stage && it.status == "completed" && !it.forfeit && it.assignedAt != null && it.completedAt != null }
        .sortedByDescending { time(it.completedAt) ?: 0 }
        .take(10)
        .map { ((time(it.completedAt) ?: 0) - (time(it.assignedAt) ?: 0)).toDouble() / MIN }
        .sorted()
    if (played.size >= 3) return min(120.0, max(5.0, played[played.size / 2]))
    val e = input.events.firstOrNull { it.id == eventId }
    val planned = if (stage == "bracket") e?.bracketMatchMinutes ?: e?.poolMatchMinutes else e?.poolMatchMinutes
    return (planned ?: input.slotMinutes).toDouble()
}

/**
 * The likely wait: the day played forward many times with match lengths
 * varying by up to 20%, since who finishes first decides what gets called
 * next. Seeded, so the numbers hold steady between refreshes.
 */
fun estimateWait(input: WaitInput, matchId: String, runs: Int = 40): Wait? {
    var seed = "$matchId:${input.now / MIN}".fold(7) { h, c -> h * 31 + c.code }
    val random = {
        seed += 0x6d2b79f5
        var t = (seed xor (seed ushr 15)) * (1 or seed)
        t = (t + ((t xor (t ushr 7)) * (61 or t))) xor t
        ((t xor (t ushr 14)).toLong() and 0xFFFFFFFFL).toDouble() / 4294967296.0
    }
    val starts = ArrayList<Long>(runs)
    repeat(runs) {
        val start = simulate(input, matchId) { 0.8 + random() * 0.4 } ?: return null
        starts.add(start - input.now)
    }
    starts.sort()
    fun at(q: Double) = starts[min(starts.size - 1, (q * starts.size).toInt())]
    return Wait(at(0.2), at(0.5), at(0.8))
}

private fun simulate(input: WaitInput, matchId: String, stretch: () -> Double): Long? {
    val now = input.now
    val byId = input.matches.associateBy { it.id }
    val eventOf = input.events.associateBy { it.id }
    val courts = input.courts.filter { !it.outOfService && it.courtId.isNotEmpty() }.map { it.courtId }
    if (courts.isEmpty()) return null
    val planned = mutableMapOf<String, Double>()
    fun length(m: WaitMatch): Long {
        val minutes = planned.getOrPut("${m.eventId}:${m.stage}") { expectedMinutes(input, m.eventId, m.stage) }
        return (minutes * MIN * stretch()).roundToLong()
    }

    // Courts and teams busy now: free when their match should end.
    val courtFree = courts.associateWith { now }.toMutableMap()
    val teamFree = mutableMapOf<String, Long>()
    for (m in input.matches) {
        if ((m.status != "assigned" && m.status != "in_progress") || m.courtId == null) continue
        val start = time(m.startedAt) ?: time(m.assignedAt) ?: now
        // A match running long is about to finish.
        val end = max(start + length(m), now + 2 * MIN)
        if (m.courtId in courtFree) courtFree[m.courtId] = end
        listOfNotNull(m.team1Id, m.team2Id).forEach { teamFree[it] = end }
    }

    // Court sections in force: divisions with matches still to play hold their courts.
    val left = mutableMapOf<String, Int>()
    for (m in input.matches) if (m.status in setOf("waiting", "queued", "assigned", "in_progress")) left[m.eventId] = (left[m.eventId] ?: 0) + 1
    val held = input.events.filter { (left[it.id] ?: 0) > 0 }.flatMap { it.courtIds }.toMutableSet()
    fun mayUse(eventId: String, court: String): Boolean {
        val own = eventOf[eventId]?.courtIds.orEmpty()
        return if (own.isNotEmpty()) court in own else court !in held
    }

    // The engine skips held and not-checked-in matches; the asked-about one counts regardless.
    val pending = input.queue
        .mapNotNull { q -> byId[q.matchId]?.let { q to it } }
        .filter { (q, m) -> m.id == matchId || (q.blockedReason != "on_hold" && q.blockedReason != "not_checked_in") }
        .map { it.second }
        .sortedWith(compareBy<WaitMatch> { it.queueSeq ?: Double.MAX_VALUE }.thenBy { it.id })
        .toMutableList()
    if (pending.none { it.id == matchId }) return null
    val startsAt = input.events.associate { it.id to (time(it.notBefore) ?: now) }
    fun ready(m: WaitMatch) = maxOf(
        now,
        startsAt[m.eventId] ?: now,
        m.team1Id?.let { teamFree[it] } ?: now,
        m.team2Id?.let { teamFree[it] } ?: now,
    )

    // Play the queue forward: whenever a court frees, it takes the first match
    // in line that may use it and is ready by then.
    var guard = pending.size * (courts.size + 2) + 50
    while (guard-- > 0) {
        val court = courts.minBy { courtFree[it]!! }
        val at = courtFree[court]!!
        if (at == Long.MAX_VALUE) return null

        val i = pending.indexOfFirst { mayUse(it.eventId, court) && ready(it) <= at }
        if (i == -1) {
            // Nothing for this court yet: wait for a match it may take, or another court.
            val next = (pending.filter { mayUse(it.eventId, court) }.map { ready(it) } +
                courts.filter { it != court && courtFree[it]!! > at }.map { courtFree[it]!! }).minOrNull() ?: Long.MAX_VALUE
            courtFree[court] = if (next > at) next else Long.MAX_VALUE
            continue
        }
        val m = pending.removeAt(i)
        if (m.id == matchId) return at
        val end = at + length(m)
        courtFree[court] = end
        listOfNotNull(m.team1Id, m.team2Id).forEach { teamFree[it] = end }
        left[m.eventId] = (left[m.eventId] ?: 1) - 1
        // A sectioned division that's done gives its courts back.
        if (left[m.eventId] == 0 && eventOf[m.eventId]?.courtIds?.isNotEmpty() == true) {
            held.clear()
            input.events.filter { (left[it.id] ?: 0) > 0 }.forEach { held.addAll(it.courtIds) }
        }
    }
    return null
}

/** When the match should go on a court, as clock times (ms since the epoch). */
class Eta(val low: Long, val mid: Long, val high: Long)

fun Wait.at(now: Long) = Eta(now + low, now + mid, now + high)

/** "around 11:15 AM", "11:05–11:30 AM" when the runs disagree, or "any minute now" once it's due. */
fun Eta.describe(now: Long): String = when {
    now >= mid -> "any minute now"
    high - low <= 10 * MIN -> "around ${formatClock(mid)}"
    else -> {
        val from = formatClock(max(low, now))
        val to = formatClock(high)
        // One AM/PM when both share it: "11:05–11:30 AM".
        if (from == to) "around $to" else if (from.takeLast(2) == to.takeLast(2)) "${from.dropLast(3)}–$to" else "$from–$to"
    }
}
