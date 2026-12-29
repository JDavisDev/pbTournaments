package com.rocketventuresllc.courtside

// What an event says about itself, in a shape the screens can lay out: the
// clock times and sections in the organizer's details (free text on the
// website), a division's format in words, and what registering costs.
import kotlinx.datetime.TimeZone
import kotlinx.datetime.todayIn
import kotlin.time.Clock
import kotlin.time.ExperimentalTime

/** A time in the organizer's details: "Check-in", "8:15 AM". */
data class InfoTime(val label: String, val time: String)

/** A paragraph of the details. title: its first line, when that reads as a heading ("Parking"). */
data class InfoSection(val title: String?, val body: String)

class EventInfo(val times: List<InfoTime>, val sections: List<InfoSection>)

private const val ONE_TIME = "(?:\\d{1,2}:\\d{2}(?:\\s*[ap]\\.?m\\.?)?|\\d{1,2}\\s*[ap]\\.?m\\.?)"
private const val TIMES = "$ONE_TIME(?:\\s*(?:to|[–—-])\\s*$ONE_TIME)?"
private const val BULLET = "^\\s*(?:[•*–—-]\\s*)?"

private val oneTime = Regex(ONE_TIME, RegexOption.IGNORE_CASE)
/** "Check-in: 8:15 AM", "Check-in closes at 8:45 AM", "Lunch 12 PM". */
private val labelFirst = Regex("$BULLET(.+?)(?:\\s*[:–—-]\\s*|\\s+at\\s+|\\s+)($TIMES)\\s*$", RegexOption.IGNORE_CASE)
/** "8:15 AM - Check-in". */
private val timeFirst = Regex("$BULLET($TIMES)(?:\\s*[:–—-]\\s*|\\s+)(.+?)\\s*$", RegexOption.IGNORE_CASE)
private val weekday = Regex("(?:mon|tues|wednes|thurs|fri|satur|sun)day", RegexOption.IGNORE_CASE)

/** A heading that only announces times ("Schedule:"), so nothing is lost without it. */
private val timesHeading = Regex("schedule|\\btimes?\\b|agenda|itinerary|timeline", RegexOption.IGNORE_CASE)
private val blankLine = Regex("\\n\\s*\\n")

private fun timeIn(line: String): InfoTime? {
    val row = labelFirst.find(line)?.let { InfoTime(it.groupValues[1].trim(), it.groupValues[2].trim()) }
        ?: timeFirst.find(line)?.let { InfoTime(it.groupValues[2].trim(), it.groupValues[1].trim()) }
        ?: return null
    // A sentence that happens to have a time in it stays a sentence.
    val short = row.label.length <= 36 && row.label.any { it.isLetter() } && !oneTime.containsMatchIn(row.label)
    return row.takeIf { short }
}

/** Times under a heading that says whose they are ("Pickleball", "Women's"). */
private fun namesItsTimes(block: String): Boolean {
    val lines = block.lines().map { it.trim() }.filter { it.isNotEmpty() }
    val first = lines.firstOrNull() ?: return false
    return timeIn(first) == null && first.last() !in ".!?" && !timesHeading.containsMatchIn(first) && lines.any { timeIn(it) != null }
}

/**
 * Reads the organizer's details. Lines that are just a name and a time become
 * times; the rest stays as written, by paragraph. When times could belong to
 * different days or groups (a weekday is mentioned, a name repeats, or a
 * heading says whose they are), nothing is pulled out, so no time shows
 * without its context.
 */
fun readDetails(details: String): EventInfo {
    val lines = details.lines()
    val found = lines.map(::timeIn)
    val times = found.filterNotNull()
    val clear = times.isNotEmpty() && !weekday.containsMatchIn(details) &&
        times.map { it.label.lowercase() }.distinct().size == times.size &&
        details.split(blankLine).none(::namesItsTimes)
    val rest = if (!clear) details else lines.filterIndexed { i, line ->
        // A heading with only times under it ("Schedule:") goes with them.
        val headsTimes = line.trim().length <= 24 && timesHeading.containsMatchIn(line) && found.getOrNull(i + 1) != null
        found[i] == null && !headsTimes
    }.joinToString("\n")
    val sections = rest.split(blankLine).map { it.trim() }.filter { it.isNotEmpty() }.map { block ->
        val first = block.lineSequence().first().trim()
        val body = block.substringAfter('\n', "").trim()
        val heading = body.isNotEmpty() && first.length <= 24 && first.last() !in ".!?," && first.first().isLetterOrDigit()
        if (heading) InfoSection(first.removeSuffix(":"), body) else InfoSection(null, block)
    }
    return EventInfo(if (clear) times else emptyList(), sections)
}

/** Minutes into the day at which this is over ("8:00 – 8:45 AM": 525), or null without an AM or PM. */
fun InfoTime.endsAt(): Int? {
    val last = oneTime.findAll(time).lastOrNull()?.value?.lowercase() ?: return null
    val pm = when {
        'p' in last -> true
        'a' in last -> false
        else -> return null
    }
    val numbers = Regex("\\d+").findAll(last).map { it.value.toInt() }.toList()
    val hour = numbers.first()
    if (hour !in 1..12) return null
    return (hour % 12 + if (pm) 12 else 0) * 60 + (numbers.getOrNull(1) ?: 0)
}

// A division in words --------------------------------------------------------------

/** "Pool play, then a bracket": how the division is played. */
val Division.formatLabel: String
    get() {
        val bracket = when (bracketType) {
            "double" -> "double elimination"
            "medal" -> "medal matches"
            else -> "single elimination"
        }
        if (format == "single_elim") return bracket.replaceFirstChar { it.uppercase() }
        val play = when {
            poolPlay == "swiss" -> maxRounds?.let { "$it Swiss rounds" } ?: "Swiss rounds"
            format == "pools_to_bracket" -> "Pool play"
            roundRobinTimes == 3 -> "Triple round robin"
            roundRobinTimes == 2 -> "Double round robin"
            else -> "Round robin"
        }
        return if (format == "pools_to_bracket") "$play, then $bracket" else play
    }

/** "One game to 11, win by 2", the wording scores are checked against. */
val Division.gamesLabel: String
    get() {
        val games = when {
            teamGames.isNotEmpty() -> "${teamGames.size} games to $gamesTo"
            bestOf == 1 -> "One game to $gamesTo"
            else -> "Best of $bestOf, games to $gamesTo"
        }
        val win = if (pointCap == gamesTo) "win by 1" else "win by 2" + (pointCap?.let { ", cap $it" } ?: "")
        return "$games, $win"
    }

private fun level(n: Double): String {
    val tenths = (n * 10 + 0.5).toInt()
    return "${tenths / 10}.${tenths % 10}"
}

/** "3.5 & under · ages 50+", or null when it's open to everyone. */
val Division.levelLabel: String?
    get() {
        val low = skillLevel?.let(::level)
        val skill = if (low == null) null else when (skillRule) {
            "only" -> low
            "and_under" -> "$low & under"
            "and_above" -> "$low+"
            "range" -> skillLevelTo?.let { "$low–${level(it)}" } ?: low
            else -> null
        }
        val ages = when {
            minAge != null && maxAge != null -> "ages $minAge–$maxAge"
            minAge != null -> "ages $minAge+"
            maxAge != null -> "ages $maxAge & under"
            else -> null
        }
        return listOfNotNull(skill, ages).joinToString(" · ").ifBlank { null }
    }

/** "12 teams", or players in singles. */
fun Division.entryCount(n: Int): String {
    val one = if (kind == "singles") "player" else "team"
    return if (n == 1) "1 $one" else "$n ${one}s"
}

// Registering ---------------------------------------------------------------------

/** "$58 for one event until Fri, Jan 1": what one event costs now (the website's oneEventPrice). */
@OptIn(ExperimentalTime::class)
fun TournamentInfo.priceLine(): String {
    val today = (runCatching { Clock.System.todayIn(TimeZone.of(timeZone)) }.getOrNull() ?: localToday()).toString()
    val step = priceSchedule.sortedBy { it.through }.firstOrNull { today <= it.through }
    val registration = step?.registrationCents ?: entryFeeCents
    val event = step?.eventCents ?: extraEventFeeCents
    val cost = registration + if (firstEventIncluded) 0 else event
    if (cost == 0) return "Free"
    return "${formatDollars(cost)} for one event" + (step?.let { " until ${formatDay(it.through)}" } ?: "")
}

/** Whether players check in: always, except Basic tournaments that haven't turned it on. */
val TournamentInfo.usesCheckIn: Boolean get() = !simple || basicCheckin
