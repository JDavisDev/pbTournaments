package com.rocketventuresllc.courtside

// The same Supabase project as the website, through the same database
// functions and views (docs/api.md at the repo root is the spec). All the
// rules live in the database, so the app only reads and asks.
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.auth.OtpType
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.providers.builtin.Email
import io.github.jan.supabase.auth.providers.builtin.OTP
import io.github.jan.supabase.auth.status.SessionStatus
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.exceptions.RestException
import io.github.jan.supabase.postgrest.Postgrest
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import io.github.jan.supabase.serializer.KotlinXSerializer
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.io.IOException
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonArray

/** Work that should finish even when the screen that started it goes away. */
val appScope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.Default)

/** False until supabase.url and supabase.key are set in local.properties. */
val backendConfigured = Config.SUPABASE_URL.isNotBlank() && Config.SUPABASE_KEY.isNotBlank()

val supabase by lazy {
    createSupabaseClient(Config.SUPABASE_URL, Config.SUPABASE_KEY) {
        // The views have more columns than the app reads.
        defaultSerializer = KotlinXSerializer(Json { ignoreUnknownKeys = true; coerceInputValues = true })
        install(Auth)
        install(Postgrest)
    }
}

private const val CANT_CONNECT = "Can’t reach the server. Check your connection and try again."

/**
 * Waits for the login to be ready, before anything that needs the account.
 * The login library drops the session while the app is in the background and
 * loads it again (refreshing it when it's old) on the way back; a request sent
 * in between would go out signed out and be refused.
 */
private suspend fun awaitLogin() {
    val status = withTimeoutOrNull(15_000) { supabase.auth.sessionStatus.first { it !is SessionStatus.Initializing } }
    if (status == null || status is SessionStatus.RefreshFailure) throw IOException(CANT_CONNECT)
}

/** The login's access token, for the website's own pages (/api/...). */
private suspend fun accessToken(): String {
    awaitLogin()
    return supabase.auth.currentSessionOrNull()?.accessToken ?: error("Log in first")
}

// Sign-in: the same 6-digit email code as the website, or a password for
// accounts that set one there. Sign-up sends a code that makes the account.
// captchaToken: from TurnstileView, when Supabase's bot protection is on.

/** createUser: false to log in only (an email with no account is refused). data: a new account's details. */
suspend fun sendEmailCode(email: String, captchaToken: String?, createUser: Boolean, data: JsonObject? = null) {
    supabase.auth.signInWith(OTP) {
        this.email = email
        this.createUser = createUser
        this.captchaToken = captchaToken
        if (data != null) this.data = data
    }
}

suspend fun signInWithPassword(email: String, password: String, captchaToken: String?) {
    supabase.auth.signInWith(Email) {
        this.email = email
        this.password = password
        this.captchaToken = captchaToken
    }
}

/** After signing up: their name on a new profile. An existing profile is left alone. */
suspend fun saveNameIfNew(firstName: String, lastName: String) {
    val profile = supabase.postgrest.rpc("get_my_profile").decodeAsOrNull<JsonObject>()
    val hasName = profile?.get("first_name")?.jsonPrimitive?.contentOrNull.isNullOrBlank().not()
    if (hasName) return
    supabase.postgrest.rpc(
        "save_my_profile",
        buildJsonObject {
            put("p_profile", buildJsonObject {
                put("first_name", firstName)
                put("last_name", lastName)
            })
        },
    )
}

suspend fun verifyEmailCode(email: String, code: String) {
    supabase.auth.verifyEmailOtp(type = OtpType.Email.EMAIL, email = email, token = code)
}

/** Signs out; this phone stops getting the account's match alerts first. Works without a connection too. */
suspend fun signOut() {
    pushToken?.let { token -> withTimeoutOrNull(5_000) { runCatching { deletePushToken(token) } } }
    try {
        supabase.auth.signOut()
    } catch (e: kotlinx.coroutines.CancellationException) {
        throw e
    } catch (e: Throwable) {
        // The server couldn't be told: forget the login on this phone all the same.
        println("HyperTournaments: signed out on this phone only: ${e.message}")
        supabase.auth.clearSession()
    }
}

fun signedInEmail(): String? = if (sampleData) Sample.EMAIL else supabase.auth.currentUserOrNull()?.email

// What the player sees.

/** One of their registrations (my_registrations). */
@Serializable
data class MyRegistration(
    @SerialName("registration_id") val registrationId: String,
    @SerialName("tournament_id") val tournamentId: String,
    @SerialName("tournament_name") val tournamentName: String,
    @SerialName("starts_on") val startsOn: String,
    val status: String,
    val events: List<String> = emptyList(),
    /** The tournament's image (at /api/images/<id>), if it has one. */
    @SerialName("image_id") val imageId: String? = null,
)

/** A match, from the match_details view. Teams are team1 and team2; games are [team1, team2] points. */
@Serializable
data class Match(
    val id: String,
    @SerialName("tournament_id") val tournamentId: String,
    @SerialName("event_name") val eventName: String,
    val label: String = "",
    val status: String,
    @SerialName("team1_id") val team1Id: String? = null,
    @SerialName("team1_name") val team1Name: String = "",
    @SerialName("team2_id") val team2Id: String? = null,
    @SerialName("team2_name") val team2Name: String = "",
    @SerialName("court_name") val courtName: String? = null,
    val games: List<List<Int>>? = null,
    @SerialName("winner_team_id") val winnerTeamId: String? = null,
    val forfeit: Boolean = false,
    @SerialName("best_of") val bestOf: Int = 1,
    @SerialName("games_to") val gamesTo: Int = 11,
    /** A game ends at this score even when won by 1 (equal to games_to: win by 1). */
    @SerialName("point_cap") val pointCap: Int? = null,
    @SerialName("format_text") val formatText: String = "",
    /** The engine's call order (a number). */
    @SerialName("queue_seq") val queueSeq: Double? = null,
    @SerialName("event_id") val eventId: String = "",
    val stage: String = "pool",
    val side: String = "main",
    val round: Int = 0,
    val position: Int = 0,
    /** The bracket round: final, grand_final, bronze, semifinal, ... (null in pool play). */
    @SerialName("round_key") val roundKey: String? = null,
    @SerialName("pool_letter") val poolLetter: String? = null,
    @SerialName("is_bye") val isBye: Boolean = false,
    /** A slot no team will fill: the other team goes through without playing. */
    @SerialName("team1_bye") val team1Bye: Boolean = false,
    @SerialName("team2_bye") val team2Bye: Boolean = false,
    /** A team match (team events): its games in order, e.g. womens, mens, mixed, mixed. Empty otherwise. */
    @SerialName("team_games") val teamGames: List<String> = emptyList(),
    /** Team matches: the singles tiebreaker's game score when the games are tied. */
    @SerialName("tiebreaker_to") val tiebreakerTo: Int? = null,
    @SerialName("completed_at") val completedAt: String? = null,
)

/** A tournament run on HyperTournaments (the tournaments table; public once out of draft). */
@Serializable
data class TournamentInfo(
    val id: String,
    val name: String,
    @SerialName("starts_on") val startsOn: String,
    val status: String,
    val location: String? = null,
    val state: String? = null,
    val details: String? = null,
    val announcement: String? = null,
    val simple: Boolean = false,
    /** A team event: teams with rosters play matches of several doubles games. */
    @SerialName("team_play") val teamPlay: Boolean = false,
    @SerialName("is_demo") val isDemo: Boolean = false,
    /** Default minutes per match, for wait estimates. */
    @SerialName("match_slot_minutes") val matchSlotMinutes: Int = 20,
    @SerialName("registration_reopened") val registrationReopened: Boolean = false,
    @SerialName("registration_closes_at") val registrationClosesAt: String? = null,
    /** Its image (at /api/images/<id>), if it has one. */
    @SerialName("image_id") val imageId: String? = null,
    /** The ball used, e.g. "Franklin X-40". */
    val ball: String? = null,
    @SerialName("time_zone") val timeZone: String = "",
    /** The registration fee and the fee per event, after any price schedule. */
    @SerialName("entry_fee_cents") val entryFeeCents: Int = 0,
    @SerialName("extra_event_fee_cents") val extraEventFeeCents: Int = 0,
    @SerialName("first_event_included") val firstEventIncluded: Boolean = false,
    @SerialName("price_schedule") val priceSchedule: List<PriceStep> = emptyList(),
    /** Basic tournaments: players check in, as at a full one. */
    @SerialName("basic_checkin") val basicCheckin: Boolean = false,
) {
    val place: String get() = listOfNotNull(location, state).filter { it.isNotBlank() }.joinToString(", ")
}

/** Prices through a day ("2027-01-01"); the regular ones apply after the last. */
@Serializable
data class PriceStep(
    val through: String,
    @SerialName("registration_cents") val registrationCents: Int,
    @SerialName("event_cents") val eventCents: Int,
)

/** A division (the events table). */
@Serializable
data class Division(
    val id: String,
    val name: String,
    val kind: String = "doubles",
    @SerialName("started_at") val startedAt: String? = null,
    @SerialName("finalized_at") val finalizedAt: String? = null,
    /** A team division: the games of each match. Empty otherwise. */
    @SerialName("team_games") val teamGames: List<String> = emptyList(),
    /** The planned start; players see it only once the tournament's times are published. */
    @SerialName("not_before") val notBefore: String? = null,
    /** Its tournament's publish date for start times (embedded by divisions()). */
    val tournament: TimesPublished? = null,
    /** The desk's latest alert to the division (send_division_alert). */
    val alert: String? = null,
    @SerialName("alert_at") val alertAt: String? = null,
    // How it's played and who it's for, put into words in EventInfo.kt.
    /** round_robin, pools_to_bracket or single_elim. */
    val format: String = "",
    /** round_robin or swiss. */
    @SerialName("pool_play") val poolPlay: String = "round_robin",
    @SerialName("max_rounds") val maxRounds: Int? = null,
    @SerialName("round_robin_times") val roundRobinTimes: Int = 1,
    /** single, double or medal. */
    @SerialName("bracket_type") val bracketType: String = "single",
    @SerialName("games_to") val gamesTo: Int = 11,
    @SerialName("best_of") val bestOf: Int = 1,
    @SerialName("point_cap") val pointCap: Int? = null,
    @SerialName("skill_rule") val skillRule: String = "open",
    @SerialName("skill_level") val skillLevel: Double? = null,
    @SerialName("skill_level_to") val skillLevelTo: Double? = null,
    @SerialName("min_age") val minAge: Int? = null,
    @SerialName("max_age") val maxAge: Int? = null,
) {
    /** The alert while it's up: 30 minutes, as on the website. */
    val activeAlert: String?
        get() = alert?.takeIf { minutesSince(alertAt)?.let { it < 30 } == true }

    /** "Starts 9:00 AM" (or with the day, when it isn't today): published and not started yet, else null. */
    val startLabel: String?
        get() {
            if (tournament?.publishedAt == null || startedAt != null || finalizedAt != null) return null
            val time = formatTimeOf(notBefore) ?: return null
            return if (localDateOf(notBefore) == localToday()) "Starts $time" else "Starts ${formatDay(notBefore!!)} at $time"
        }
}

@Serializable
data class TimesPublished(@SerialName("times_published_at") val publishedAt: String? = null)

/** A court and what's on it now (the court_board view). */
@Serializable
data class CourtNow(
    @SerialName("court_name") val courtName: String,
    @SerialName("out_of_service") val outOfService: Boolean = false,
    @SerialName("match_id") val matchId: String? = null,
    @SerialName("event_name") val eventName: String? = null,
    @SerialName("team1_name") val team1Name: String? = null,
    @SerialName("team2_name") val team2Name: String? = null,
    val label: String? = null,
    @SerialName("started_at") val startedAt: String? = null,
    /** "pool" or "bracket". */
    val stage: String? = null,
    /** The bracket round: final, grand_final, bronze, semifinal, ... */
    @SerialName("round_key") val roundKey: String? = null,
    /** Scores so far: team matches save them game by game. */
    val games: List<List<Int>>? = null,
    @SerialName("team_games") val teamGames: List<String>? = null,
    @SerialName("tiebreaker_to") val tiebreakerTo: Int? = null,
    @SerialName("court_id") val courtId: String = "",
) {
    /** Gold or bronze when this is a medal match (the website's matchType), else null. */
    val medal: Medal?
        get() = when {
            stage != "bracket" -> null
            roundKey == "final" || roundKey == "grand_final" -> Medal.Gold
            roundKey == "bronze" -> Medal.Bronze
            else -> null
        }
}

enum class Medal { Gold, Bronze }

/** A team's line in its pool (the standings view). */
@Serializable
data class Standing(
    val pool: Int,
    @SerialName("pool_letter") val poolLetter: String? = null,
    @SerialName("team_id") val teamId: String,
    @SerialName("team_name") val teamName: String,
    val played: Int = 0,
    val wins: Int = 0,
    val losses: Int = 0,
    @SerialName("point_diff") val pointDiff: Int = 0,
    @SerialName("pool_rank") val poolRank: Int = 0,
    /** Games won and lost (team divisions count these after the match record). */
    @SerialName("games_won") val gamesWon: Int = 0,
    @SerialName("games_lost") val gamesLost: Int = 0,
)

/** A tournament that takes sign-ups on another site (tournament_listings). */
@Serializable
data class Listing(
    val id: String,
    val name: String,
    @SerialName("starts_on") val startsOn: String,
    @SerialName("ends_on") val endsOn: String? = null,
    val venue: String? = null,
    val city: String = "",
    val state: String = "",
    @SerialName("signup_url") val signupUrl: String,
    @SerialName("price_cents") val priceCents: Int? = null,
    @SerialName("image_id") val imageId: String? = null,
)

/** A match waiting for a court (up_next): queue_rank is its place in line. */
@Serializable
data class QueuedMatch(
    @SerialName("match_id") val matchId: String,
    @SerialName("queue_rank") val queueRank: Int,
    /** Null: it goes on the next free court. */
    @SerialName("blocked_reason") val blockedReason: String? = null,
    @SerialName("event_name") val eventName: String = "",
    val label: String = "",
    @SerialName("team1_name") val team1Name: String = "",
    @SerialName("team2_name") val team2Name: String = "",
    /** A final waiting for the Main court: its name. */
    @SerialName("waiting_for_court") val waitingForCourt: String? = null,
)

suspend fun myRegistrations(): List<MyRegistration> {
    if (sampleData) return Sample.registrations
    awaitLogin()
    return supabase.postgrest.rpc("my_registrations").decodeList()
}

/** The signed-in player's teams in a tournament (not withdrawn). */
suspend fun myTeams(tournamentId: String): List<String> {
    if (sampleData) return Sample.teams(tournamentId)
    awaitLogin()
    return supabase.postgrest.rpc("my_teams", buildJsonObject { put("p_tournament", tournamentId) }).decodeList()
}

/** Whether only the desk enters scores there (the tournament's score_entry): players tell the desk theirs. */
suspend fun deskScores(tournamentId: String): Boolean {
    if (sampleData) return false
    val row = supabase.from("tournaments").select(Columns.list("score_entry")) { filter { eq("id", tournamentId) } }.decodeSingleOrNull<JsonObject>()
    return row?.get("score_entry")?.jsonPrimitive?.contentOrNull == "staff"
}

suspend fun matchesFor(tournamentId: String, teamIds: List<String>): List<Match> =
    if (sampleData) Sample.myMatches(tournamentId) else supabase.from("match_details").select {
        filter {
            eq("tournament_id", tournamentId)
            or {
                isIn("team1_id", teamIds)
                isIn("team2_id", teamIds)
            }
        }
    }.decodeList()

suspend fun upNext(tournamentId: String): List<QueuedMatch> =
    if (sampleData) Sample.queue(tournamentId) else supabase.postgrest.rpc("up_next", buildJsonObject { put("p_tournament", tournamentId) }).decodeList()

/**
 * The queue of one of the player's tournaments. Empty when the server won't
 * give it (a cancelled or archived tournament), so that one doesn't hide the
 * player's other tournaments. A lost connection is still an error.
 */
suspend fun upNextOrNone(tournamentId: String): List<QueuedMatch> =
    try {
        upNext(tournamentId)
    } catch (_: RestException) {
        emptyList()
    }

/** Tournaments run on HyperTournaments, taking sign-ups or being played (not archived or practice ones). */
suspend fun openTournaments(): List<TournamentInfo> =
    if (sampleData) Sample.tournaments else supabase.from("tournaments").select {
        filter {
            isIn("status", listOf("registration", "live"))
            exact("archived_at", null)
            eq("is_demo", false)
        }
        order("starts_on", Order.ASCENDING)
        limit(100)
    }.decodeList()

/** Tournaments on other sites that haven't ended by `today` (YYYY-MM-DD). */
suspend fun listings(today: String): List<Listing> =
    if (sampleData) Sample.listings else supabase.from("tournament_listings").select {
        filter { gte("last_day", today) }
        order("starts_on", Order.ASCENDING)
        limit(200)
    }.decodeList()

suspend fun tournament(id: String): TournamentInfo =
    if (sampleData) Sample.tournament(id) else supabase.from("tournaments").select { filter { eq("id", id) } }.decodeSingle()

suspend fun divisions(tournamentId: String): List<Division> =
    if (sampleData) Sample.divisions(tournamentId) else supabase.from("events").select(Columns.raw("*, tournament:tournaments(times_published_at)")) {
        filter { eq("tournament_id", tournamentId) }
        order("sort_order", Order.ASCENDING)
    }.decodeList()

/** A team in a tournament. checkedInAt: once all its players are in. */
@Serializable
data class TeamEntry(
    val id: String,
    @SerialName("event_id") val eventId: String,
    val name: String = "",
    @SerialName("checked_in_at") val checkedInAt: String? = null,
)

/** Every team in a tournament that hasn't withdrawn, by name. */
suspend fun tournamentTeams(tournamentId: String): List<TeamEntry> =
    if (sampleData) Sample.entered(tournamentId) else supabase.from("teams").select(Columns.list("id", "event_id", "name", "checked_in_at")) {
        filter {
            eq("tournament_id", tournamentId)
            exact("withdrawn_at", null)
        }
        order("name", Order.ASCENDING)
    }.decodeList()

/** Whether each of the player's teams in a tournament is checked in. */
suspend fun allCheckedIn(teamIds: List<String>): Boolean =
    if (sampleData) true else supabase.from("teams").select(Columns.list("id", "event_id", "checked_in_at")) {
        filter { isIn("id", teamIds) }
    }.decodeList<TeamEntry>().all { it.checkedInAt != null }

@Serializable
private data class MatchState(@SerialName("event_id") val eventId: String, val status: String)

/** How far along a division is: matches played, of those it will play. */
data class Progress(val played: Int, val total: Int) {
    val finished get() = total > 0 && played == total
}

/** Each division's progress, by division id. Byes and cancelled matches don't count. */
suspend fun matchProgress(tournamentId: String): Map<String, Progress> {
    if (sampleData) return Sample.progress(tournamentId)
    // In pages: a big tournament can pass the server's 1000-row limit.
    val all = mutableListOf<MatchState>()
    val page = 1000L
    while (true) {
        val from = all.size.toLong()
        val rows = supabase.from("matches").select(Columns.list("event_id", "status")) {
            filter {
                eq("tournament_id", tournamentId)
                eq("is_bye", false)
                eq("team1_bye", false)
                eq("team2_bye", false)
                neq("status", "cancelled")
            }
            order("id", Order.ASCENDING)
            range(from, from + page - 1)
        }.decodeList<MatchState>()
        all += rows
        if (rows.size < page) break
    }
    return all.groupBy { it.eventId }.mapValues { (_, ms) -> Progress(ms.count { it.status == "completed" }, ms.size) }
}

suspend fun courtBoard(tournamentId: String): List<CourtNow> =
    if (sampleData) Sample.courts(tournamentId) else supabase.from("court_board").select {
        filter { eq("tournament_id", tournamentId) }
        order("sort_order", Order.ASCENDING)
    }.decodeList()

suspend fun standings(eventId: String): List<Standing> =
    if (sampleData) Sample.standings(eventId) else supabase.from("standings").select {
        filter { eq("event_id", eventId) }
        order("pool", Order.ASCENDING)
        order("pool_rank", Order.ASCENDING)
    }.decodeList()

/** A match, with just what the wait estimate needs (WaitTime.kt). */
@Serializable
data class WaitMatch(
    val id: String,
    @SerialName("event_id") val eventId: String,
    val stage: String = "pool",
    val status: String,
    @SerialName("team1_id") val team1Id: String? = null,
    @SerialName("team2_id") val team2Id: String? = null,
    @SerialName("court_id") val courtId: String? = null,
    @SerialName("assigned_at") val assignedAt: String? = null,
    @SerialName("started_at") val startedAt: String? = null,
    @SerialName("completed_at") val completedAt: String? = null,
    val forfeit: Boolean = false,
    @SerialName("queue_seq") val queueSeq: Double? = null,
)

/** A division, with just what the wait estimate needs. */
@Serializable
data class WaitEvent(
    val id: String,
    @SerialName("not_before") val notBefore: String? = null,
    @SerialName("pool_match_minutes") val poolMatchMinutes: Int? = null,
    @SerialName("bracket_match_minutes") val bracketMatchMinutes: Int? = null,
    @SerialName("court_ids") val courtIds: List<String> = emptyList(),
)

/** Everything the wait estimate reads for a tournament (not in sample builds). */
suspend fun waitInput(tournamentId: String, queue: List<QueuedMatch>): WaitInput? = coroutineScope {
    if (sampleData) return@coroutineScope null
    val t = async { tournament(tournamentId) }
    val events = async {
        supabase.from("events").select(Columns.list("id", "not_before", "pool_match_minutes", "bracket_match_minutes", "court_ids")) {
            filter { eq("tournament_id", tournamentId) }
        }.decodeList<WaitEvent>()
    }
    val courts = async { courtBoard(tournamentId) }
    val matches = async {
        // In pages: a big tournament can pass the server's 1000-row limit.
        val all = mutableListOf<WaitMatch>()
        val page = 1000L
        var from = 0L
        while (true) {
            val rows = supabase.from("match_details").select(
                Columns.list("id", "event_id", "stage", "status", "team1_id", "team2_id", "court_id", "assigned_at", "started_at", "completed_at", "forfeit", "queue_seq"),
            ) {
                filter { eq("tournament_id", tournamentId) }
                order("id", Order.ASCENDING)
                range(from, from + page - 1)
            }.decodeList<WaitMatch>()
            all += rows
            if (rows.size < page) break
            from += page
        }
        all
    }
    WaitInput(
        now = kotlin.time.Clock.System.now().toEpochMilliseconds() / 60_000 * 60_000,
        slotMinutes = t.await().matchSlotMinutes,
        events = events.await(),
        courts = courts.await(),
        matches = matches.await(),
        queue = queue,
    )
}

suspend fun divisionMatches(eventId: String): List<Match> =
    if (sampleData) Sample.divisionMatches(eventId) else supabase.from("match_details").select {
        filter { eq("event_id", eventId) }
        order("queue_seq", Order.ASCENDING)
    }.decodeList()

// Match alerts ------------------------------------------------------------------

/** This phone's push token once it's saved for the account, to remove it on sign-out. */
var pushToken: String? = null
    private set

/** The phone's token and platform when saving it didn't go through (no connection yet). */
private var unsavedPush: Pair<String, String>? = null

/** platform: "android" (Firebase) or "ios" (Apple). Only while signed in. */
suspend fun savePushToken(token: String, platform: String) {
    unsavedPush = token to platform
    if (supabase.auth.currentSessionOrNull() == null) return
    supabase.postgrest.rpc("save_app_push_token", buildJsonObject {
        put("p_token", token)
        put("p_platform", platform)
    })
    pushToken = token
    unsavedPush = null
}

/** Tries a token that didn't save again (with each refresh): without it, this phone gets no match alerts. */
suspend fun retryPushToken() {
    unsavedPush?.let { (token, platform) -> savePushToken(token, platform) }
}

suspend fun deletePushToken(token: String) {
    supabase.postgrest.rpc("delete_app_push_token", buildJsonObject { put("p_token", token) })
    if (pushToken == token) pushToken = null
}

// Self check-in (the desk's QR code, /k/<code>) ----------------------------------

@Serializable
data class SelfCheckinInfo(
    @SerialName("tournament_id") val tournamentId: String,
    @SerialName("tournament_name") val tournamentName: String,
)

/** One of the signed-in account's players in the tournament (my_self_checkin). */
@Serializable
data class SelfCheckinPlayer(
    @SerialName("player_id") val playerId: String,
    @SerialName("first_name") val firstName: String,
    @SerialName("last_name") val lastName: String,
    val teams: List<String> = emptyList(),
    @SerialName("checked_in") val checkedIn: Boolean = false,
)

/** The code in a scanned QR: the link "…/k/<code>", or the code itself. */
fun checkinCode(scanned: String): String? {
    val text = scanned.trim()
    Regex("/k/([A-Za-z0-9_-]+)").find(text)?.let { return it.groupValues[1] }
    return text.takeIf { Regex("^[A-Za-z0-9_-]{4,64}$").matches(it) }
}

/** Null when self check-in is off (or the code is wrong). */
suspend fun selfCheckinInfo(code: String): SelfCheckinInfo? =
    supabase.postgrest.rpc("self_checkin_info", buildJsonObject { put("p_code", code) }).decodeAsOrNull()

suspend fun mySelfCheckin(code: String): List<SelfCheckinPlayer> {
    awaitLogin()
    return supabase.postgrest.rpc("my_self_checkin", buildJsonObject { put("p_code", code) }).decodeList()
}

suspend fun selfCheckIn(code: String, playerId: String) {
    awaitLogin()
    supabase.postgrest.rpc("self_check_in", buildJsonObject {
        put("p_code", code)
        put("p_player", playerId)
        put("p_checked_in", true)
    })
}

// Profile and account -------------------------------------------------------------

/** The signed-in account's details (get_my_profile), or null before they've saved any. */
suspend fun myProfile(): JsonObject? {
    awaitLogin()
    return supabase.postgrest.rpc("get_my_profile").decodeAsOrNull<JsonObject>()
}

/** Saves every field (save_my_profile replaces them all). */
suspend fun saveProfile(profile: JsonObject) {
    awaitLogin()
    supabase.postgrest.rpc("save_my_profile", buildJsonObject { put("p_profile", profile) })
}

/** How the account hears about match day (my_notification_settings): per kind, a phone alert and/or an email. */
@Serializable
data class NotificationSettings(
    @SerialName("calls_alert") val callsAlert: Boolean = true,
    @SerialName("calls_email") val callsEmail: Boolean = false,
    @SerialName("starts_alert") val startsAlert: Boolean = true,
    @SerialName("starts_email") val startsEmail: Boolean = false,
    @SerialName("desk_alert") val deskAlert: Boolean = true,
    @SerialName("desk_email") val deskEmail: Boolean = true,
)

suspend fun myNotificationSettings(): NotificationSettings {
    if (sampleData) return NotificationSettings()
    awaitLogin()
    return supabase.postgrest.rpc("my_notification_settings").decodeAsOrNull<NotificationSettings>() ?: NotificationSettings()
}

suspend fun saveNotificationSettings(settings: NotificationSettings): NotificationSettings {
    if (sampleData) return settings
    awaitLogin()
    return supabase.postgrest.rpc(
        "save_notification_settings",
        buildJsonObject { put("p_settings", Json.encodeToJsonElement(NotificationSettings.serializer(), settings)) },
    ).decodeAs<NotificationSettings>()
}

suspend fun setPassword(password: String) {
    awaitLogin()
    supabase.auth.updateUser { this.password = password }
}

/** Deletes the account through the website (it needs the server's key), then signs out. */
suspend fun deleteAccount() {
    val token = accessToken()
    val client = io.ktor.client.HttpClient()
    try {
        val res = client.post(siteUrl("/api/account/delete")) {
            header("authorization", "Bearer $token")
        }
        if (res.status.value !in 200..299) {
            val text = res.bodyAsText()
            val message = runCatching { Json.parseToJsonElement(text).jsonObjectOrNull?.get("error")?.jsonPrimitive?.contentOrNull }.getOrNull()
            error(message ?: "Couldn’t delete the account (${res.status.value}). Try again, or delete it on the website.")
        }
    } finally {
        client.close()
    }
    pushToken = null
    runCatching { supabase.auth.signOut() }
}

/** The DUPR connection (get_my_dupr), or null when DUPR isn't connected. */
suspend fun myDupr(): JsonObject? {
    awaitLogin()
    return supabase.postgrest.rpc("get_my_dupr").decodeAsOrNull<JsonObject>()
}

/** DUPR's current ratings for the connected account, through the website. False when DUPR's login expired. */
suspend fun syncDupr(): Boolean {
    val token = accessToken()
    val client = io.ktor.client.HttpClient()
    try {
        val res = client.post(siteUrl("/api/dupr/sync")) { header("authorization", "Bearer $token") }
        val body = runCatching { Json.parseToJsonElement(res.bodyAsText()).jsonObjectOrNull }.getOrNull()
        if (res.status.value !in 200..299) error(body?.get("error")?.jsonPrimitive?.contentOrNull ?: "Try again later (${res.status.value}).")
        return body?.get("reconnect")?.jsonPrimitive?.contentOrNull != "true"
    } finally {
        client.close()
    }
}

/**
 * Whether players can connect DUPR: the website has DUPR keys, and they're not
 * for DUPR's test environment (uat), where real DUPR accounts don't work.
 * False when that can't be checked.
 */
suspend fun duprOpenToPlayers(): Boolean {
    val client = io.ktor.client.HttpClient()
    try {
        val res = client.post(siteUrl("/api/dupr/login"))
        if (res.status.value !in 200..299) return false
        // {available, url}: DUPR's login page, https://uat.dupr.gg/… on the test environment.
        val url = Json.parseToJsonElement(res.bodyAsText()).jsonObjectOrNull?.get("url")?.jsonPrimitive?.contentOrNull
        return url != null && !url.startsWith("https://uat.")
    } catch (e: kotlinx.coroutines.CancellationException) {
        throw e
    } catch (_: Throwable) {
        return false
    } finally {
        client.close()
    }
}

/** Connects the DUPR account these tokens (from DUPR's login, as JSON) belong to, through the website. */
suspend fun connectDupr(tokensJson: String) {
    val token = accessToken()
    val client = io.ktor.client.HttpClient()
    try {
        val res = client.post(siteUrl("/api/dupr/connect")) {
            header("authorization", "Bearer $token")
            setBody(io.ktor.http.content.TextContent(tokensJson, io.ktor.http.ContentType.Application.Json))
        }
        if (res.status.value !in 200..299) {
            val text = res.bodyAsText()
            val message = runCatching { Json.parseToJsonElement(text).jsonObjectOrNull?.get("error")?.jsonPrimitive?.contentOrNull }.getOrNull()
            error(message ?: "Couldn’t connect DUPR (${res.status.value}). Try again.")
        }
    } finally {
        client.close()
    }
}

/** Debug builds: a test notification to this account's phones (/api/push/app-test). Returns what happened. */
suspend fun sendTestNotification(): String {
    val token = accessToken()
    val client = io.ktor.client.HttpClient()
    try {
        val res = client.post(siteUrl("/api/push/app-test")) {
            header("authorization", "Bearer $token")
        }
        val json = runCatching { Json.parseToJsonElement(res.bodyAsText()).jsonObjectOrNull }.getOrNull()
        fun field(key: String) = json?.get(key)?.jsonPrimitive?.contentOrNull
        fun count(key: String) = field(key)?.toIntOrNull() ?: 0
        if (res.status.value !in 200..299) error(field("error") ?: "Test failed (${res.status.value})")
        if (json == null) error("Unexpected reply from ${siteUrl("")} (${res.status.value})")
        val failed = (json["failed"] as? kotlinx.serialization.json.JsonArray)?.mapNotNull { it.jsonPrimitive.contentOrNull }.orEmpty()
        return buildString {
            append("Sent to ${count("sent")} of ${count("phones")} phones.")
            if (count("gone") > 0) append(" ${count("gone")} no longer registered (removed).")
            if (failed.isNotEmpty()) append(" Failed: ${failed.joinToString("; ")}")
        }
    } finally {
        client.close()
    }
}

private val kotlinx.serialization.json.JsonElement.jsonObjectOrNull get() = this as? JsonObject

/** A page on the website, e.g. "/t/<id>/register". */
fun siteUrl(path: String) = Config.SITE_URL + path

/** Finishes the match and frees the court. games: [team1, team2] points per game. */
suspend fun reportScore(matchId: String, games: List<Pair<Int, Int>>) {
    // Sample data: nothing to save to, so it just takes a moment (to see what follows).
    if (sampleData) {
        kotlinx.coroutines.delay(500)
        return
    }
    awaitLogin()
    supabase.postgrest.rpc(
        "report_score",
        buildJsonObject {
            put("p_match", matchId)
            putJsonArray("p_games") {
                games.forEach { (a, b) ->
                    addJsonArray {
                        add(a)
                        add(b)
                    }
                }
            }
        },
    )
}

/** The message to show: the database writes its errors for people to read. */
fun Throwable.readable(): String {
    // The app misreading what came back: nothing the player can fix.
    if (this is kotlinx.serialization.SerializationException || this is IllegalArgumentException) {
        println("HyperTournaments: couldn't read a response: $message")
        return "Something went wrong loading this. Pull down to try again, or update the app."
    }
    // No connection, or it timed out. (The library's own message has the server's address in it.)
    if (this is IOException) {
        println("HyperTournaments: couldn't connect: $message")
        return CANT_CONNECT
    }
    val text = message.orEmpty()
    when {
        Regex("signups? not allowed", RegexOption.IGNORE_CASE).containsMatchIn(text) ->
            return "No account with that email yet. Sign up instead."
        text.contains("captcha", ignoreCase = true) ->
            return "The “not a robot” check didn’t go through. Wait for it to finish, then try again."
        text.contains("invalid login credentials", ignoreCase = true) ->
            return "Wrong email or password. No password? Use an emailed code instead."
        // Supabase's wrong or old code ("Token has expired or is invalid"), not an expired session.
        Regex("token has expired|otp.?expired|invalid.*otp", RegexOption.IGNORE_CASE).containsMatchIn(text) ->
            return "That code is wrong or has expired. Use the newest email, or send a new code."
        text.contains("rate limit", ignoreCase = true) || text.contains("security purposes", ignoreCase = true) ->
            return "We just sent a code. Wait a minute, then try again."
    }
    // PostgREST errors come back as JSON with a "message".
    Regex("\"message\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"").find(text)?.let { return it.groupValues[1] }
    return text.lineSequence().firstOrNull { it.isNotBlank() }?.take(200) ?: "Something went wrong. Try again."
}
