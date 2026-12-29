package com.rocketventuresllc.courtside

// Made-up data for store screenshots: with sample.data=true in
// local.properties the app shows these instead of calling the server, signed
// in as a sample player, so no real player appears in a screenshot. Off by
// default; never ship a build with it on (STORE.md says so). The screen to
// open comes from a launch option (see App's startScreen).
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.plus
import kotlin.time.Clock
import kotlin.time.Duration.Companion.minutes
import kotlin.time.ExperimentalTime

/** On for screenshot builds only. */
val sampleData = Config.SAMPLE_DATA

object Sample {
    const val EMAIL = "alex.rivera@example.com"
    const val LIVE = "sample-fall-classic"
    const val WINTER = "sample-winter-open"
    const val SPRING = "sample-spring-fling"
    const val MENS = "sample-mens-35"
    const val MIXED = "sample-mixed-35"
    const val WOMENS = "sample-womens-40"
    private const val MY_TEAM = "sample-team-rivera"

    private val today get() = localToday()
    private fun day(plusDays: Int) = today.plus(plusDays, DateTimeUnit.DAY).toString()

    @OptIn(ExperimentalTime::class)
    private fun ago(minutes: Int) = (Clock.System.now() - minutes.minutes).toString()

    val registrations: List<MyRegistration>
        get() = listOf(
            MyRegistration("sample-reg-1", LIVE, "Fall Classic", today.toString(), "paid", listOf("Men's 3.5")),
            MyRegistration("sample-reg-2", WINTER, "Winter Open", day(24), "paid", listOf("Mixed 3.5")),
        )

    fun teams(tournamentId: String) = if (tournamentId == LIVE) listOf(MY_TEAM) else emptyList()

    private fun match(
        id: String,
        label: String,
        status: String,
        opponent: String,
        court: String? = null,
        games: List<List<Int>>? = null,
        won: Boolean? = null,
        seq: Double,
    ) = Match(
        id = id,
        tournamentId = LIVE,
        eventName = "Men's 3.5",
        label = label,
        status = status,
        team1Id = MY_TEAM,
        team1Name = "Rivera/Chen",
        team2Id = "opp-$id",
        team2Name = opponent,
        courtName = court,
        games = games,
        winnerTeamId = when (won) {
            true -> MY_TEAM
            false -> "opp-$id"
            null -> null
        },
        bestOf = 1,
        gamesTo = 11,
        formatText = "One game to 11, win by 2",
        queueSeq = seq,
        eventId = MENS,
        stage = "pool",
        round = seq.toInt(),
        poolLetter = "A",
    )

    fun myMatches(tournamentId: String): List<Match> = if (tournamentId != LIVE) emptyList() else listOf(
        match("m1", "Pool A · Round 1", "completed", "Brooks/Patel", games = listOf(listOf(11, 7)), won = true, seq = 1.0),
        match("m2", "Pool A · Round 2", "completed", "Nguyen/Hale", games = listOf(listOf(9, 11)), won = false, seq = 2.0),
        match("m3", "Pool A · Round 3", "in_progress", "Okafor/Lind", court = "Court 4", seq = 3.0),
        match("m4", "Pool A · Round 4", "queued", "Moreau/Diaz", seq = 4.0),
        match("m5", "Pool A · Round 5", "waiting", "Sato/Grant", seq = 5.0),
    )

    fun queue(tournamentId: String): List<QueuedMatch> = if (tournamentId != LIVE) emptyList() else listOf(
        QueuedMatch("q1", 1, null, "Mixed 3.5", "Pool B · Round 2", "Kim/Owens", "Reyes/Fox"),
        QueuedMatch("m4", 2, null, "Men's 3.5", "Pool A · Round 4", "Rivera/Chen", "Moreau/Diaz"),
        QueuedMatch("q3", 3, null, "Women's 4.0", "Round 3", "Hart/Lowe", "Singh/Park"),
        QueuedMatch("q4", 4, "player_on_court", "Men's 3.5", "Pool B · Round 3", "Webb/Ford", "Cole/Ruiz"),
    )

    val tournaments: List<TournamentInfo>
        get() = listOf(
            TournamentInfo(LIVE, "Fall Classic", today.toString(), "live", "Riverside Pickleball Center", "CO",
                details = "Check-in: 7:30 AM\nCheck-in closes: 8:15 AM\nAwards: 11:45 PM\n\nParking\nFree in the north lot. Food trucks from 11.",
                announcement = "Courts 9–12 open at 10:00. Water and shade by the north fence."),
            TournamentInfo(WINTER, "Winter Open", day(24), "registration", "Summit Indoor Courts", "CO",
                details = "Check-in: 8:15 AM\nCheck-in closes: 8:45 AM\nAnnouncements and rules: 8:50 AM\n\nParking\nFree in the garage on Summit Ave.",
                ball = "Franklin X-40", entryFeeCents = 4000, extraEventFeeCents = 1800),
            TournamentInfo(SPRING, "Spring Fling", day(52), "registration", "Lakeside Park", "UT"),
        )

    val listings: List<Listing>
        get() = listOf(
            Listing("sample-l1", "Mountain States Doubles", day(38), day(39), "Aspen Grove Courts", "Denver", "CO", "https://example.com", 5500),
            Listing("sample-l2", "Desert Dink Classic", day(61), null, "Sun Valley Club", "Phoenix", "AZ", "https://example.com", 4800),
        )

    fun tournament(id: String) = tournaments.firstOrNull { it.id == id } ?: tournaments.first()

    fun divisions(tournamentId: String): List<Division> = if (tournamentId != LIVE) {
        // Published start times, in UTC like the server's.
        val day = tournament(tournamentId).startsOn
        val published = TimesPublished("${day}T00:00:00Z")
        listOf(
            Division("$tournamentId-a", "Men's 3.5", notBefore = "${day}T15:00:00Z", tournament = published, format = "pools_to_bracket"),
            Division("$tournamentId-b", "Mixed 3.5", notBefore = "${day}T17:30:00Z", tournament = published, format = "pools_to_bracket"),
            Division("$tournamentId-c", "Women's 4.0", notBefore = "${day}T20:00:00Z", tournament = published, format = "round_robin"),
        )
    } else listOf(
        Division(MENS, "Men's 3.5", startedAt = ago(95)),
        Division(MIXED, "Mixed 3.5", startedAt = ago(70)),
        Division(WOMENS, "Women's 4.0", startedAt = ago(40)),
    )

    private val names = listOf(
        "Brooks/Patel", "Cole/Ruiz", "Kim/Owens", "Lopez/Shaw", "Moreau/Diaz", "Nguyen/Hale", "Okafor/Lind", "Reyes/Fox", "Sato/Grant", "Webb/Ford",
    )

    fun entered(tournamentId: String): List<TeamEntry> =
        divisions(tournamentId).flatMap { d -> names.map { TeamEntry("${d.id}-$it", d.id, it) } } +
            if (tournamentId == LIVE) listOf(TeamEntry(MY_TEAM, MENS, "Rivera/Chen", ago(150))) else emptyList()

    fun progress(tournamentId: String): Map<String, Progress> =
        if (tournamentId != LIVE) emptyMap() else mapOf(MENS to Progress(18, 28), MIXED to Progress(24, 24), WOMENS to Progress(7, 21))

    fun courts(tournamentId: String): List<CourtNow> = if (tournamentId != LIVE) emptyList() else listOf(
        CourtNow("Court 1", matchId = "c1", eventName = "Mixed 3.5", team1Name = "Kim/Owens", team2Name = "Vega/Stone", startedAt = ago(14)),
        CourtNow("Court 2", matchId = "c2", eventName = "Women's 4.0", team1Name = "Hart/Lowe", team2Name = "Ames/Quinn", startedAt = ago(9)),
        CourtNow("Court 3", matchId = "c3", eventName = "Men's 3.5", team1Name = "Webb/Ford", team2Name = "Lopez/Shaw", startedAt = ago(17), stage = "bracket", roundKey = "final"),
        CourtNow("Court 4", matchId = "m3", eventName = "Men's 3.5", team1Name = "Rivera/Chen", team2Name = "Okafor/Lind", startedAt = ago(3)),
        CourtNow("Court 5", matchId = "c5", eventName = "Mixed 3.5", team1Name = "Reyes/Fox", team2Name = "Bell/Young", startedAt = ago(11)),
        CourtNow("Court 6", matchId = "c6", eventName = "Women's 4.0", team1Name = "Singh/Park", team2Name = "Ross/Mills", startedAt = ago(6), stage = "bracket", roundKey = "bronze"),
        CourtNow("Court 7"),
        CourtNow("Court 8"),
    )

    fun standings(eventId: String): List<Standing> = listOf(
        Standing(1, "A", "s1", "Brooks/Patel", 4, 4, 0, 18, 1),
        Standing(1, "A", MY_TEAM, "Rivera/Chen", 4, 3, 1, 11, 2),
        Standing(1, "A", "s3", "Nguyen/Hale", 4, 2, 2, 2, 3),
        Standing(1, "A", "s4", "Moreau/Diaz", 4, 1, 3, -9, 4),
        Standing(1, "A", "s5", "Okafor/Lind", 4, 0, 4, -22, 5),
        Standing(2, "B", "s6", "Webb/Ford", 4, 4, 0, 20, 1),
        Standing(2, "B", "s7", "Lopez/Shaw", 4, 3, 1, 9, 2),
        Standing(2, "B", "s8", "Cole/Ruiz", 4, 2, 2, -1, 3),
        Standing(2, "B", "s9", "Sato/Grant", 4, 1, 3, -12, 4),
        Standing(2, "B", "s10", "Pryor/Wade", 4, 0, 4, -16, 5),
    )

    /** Mixed 3.5 has finished its bracket (medals to show); the others show this player's pool. */
    fun divisionMatches(eventId: String): List<Match> = if (eventId == MIXED) mixedBracket else myMatches(LIVE)

    private fun played(id: String, label: String, round: Int, position: Int, roundKey: String, a: String, b: String, score: List<Int>, side: String = "main") = Match(
        id = id,
        tournamentId = LIVE,
        eventName = "Mixed 3.5",
        label = label,
        status = "completed",
        team1Id = "mx-$a",
        team1Name = a,
        team2Id = "mx-$b",
        team2Name = b,
        games = listOf(score),
        winnerTeamId = if (score[0] > score[1]) "mx-$a" else "mx-$b",
        eventId = MIXED,
        stage = "bracket",
        side = side,
        round = round,
        position = position,
        roundKey = roundKey,
    )

    private val mixedBracket = listOf(
        played("mx-sf1", "Semifinal 1", 1, 0, "semifinal", "Kim/Owens", "Bell/Young", listOf(11, 6)),
        played("mx-sf2", "Semifinal 2", 1, 1, "semifinal", "Reyes/Fox", "Vega/Stone", listOf(9, 11)),
        played("mx-f", "Final", 2, 0, "final", "Kim/Owens", "Vega/Stone", listOf(11, 8)),
        played("mx-b", "Bronze", 1, 0, "bronze", "Bell/Young", "Reyes/Fox", listOf(7, 11), side = "final"),
    )
}
