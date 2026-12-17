# Backend API

Everything the website and the Kotlin apps do goes through Supabase: table and view reads (with row-level security) and the database functions below. All rules live in the database, so every client behaves the same.

Call a function from TypeScript with `supabase.rpc('report_score', { p_match, p_games })`, or from Kotlin (supabase-kt) with `supabase.postgrest.rpc("report_score", params)`. Errors come back with a Postgres error code and a message written to show to the director as-is:

| Code | Meaning |
|---|---|
| `42501` | Not allowed (wrong user) |
| `P0002` | Not found |
| `22023` | Bad input (an invalid score, too few teams for the pools) |
| `55000` | Wrong state (scoring a match that isn't on a court, moving a finished match) |

## Who can do what

- **Organizations** (a club, gym or tournament director) own tournaments. Every member (owner, admin, director) is staff for all of that organization's tournaments. `tournament_staff` adds a helper to just one tournament.
- **Players** need no account to follow a tournament. A player linked to an account (`players.user_id`) can check their team in, tap "we're here" and report their own match's score.
- **The public** can read any tournament that isn't a draft, cancelled or archived: events, teams, courts, matches, standings. Player contact details are never public.

## Organizations and tournaments

| Function | Who | What it does |
|---|---|---|
| `create_organization(p_name, p_slug)` → organization | Signed-in user | Caller becomes owner |
| `add_organization_member(p_organization, p_email, p_role = 'director')` | Owner/admin | Adds an existing account by email |
| `create_tournament(p_organization, p_name, p_starts_on, p_court_count = 0)` → tournament | Org member | Draft tournament with "Court 1".."Court N" |
| `new_tournament(p_organization = null)` → tournament | Org member, or any signed-in account with no organization given (it gets its own) | What "New tournament" does: a draft with 4 courts and one division (Mixed Doubles 3.5: round robin, top 4 to a bracket), named "New tournament" four weeks out for the director to change. On a demo site: "Demo #N" today, practice prices and venue, in the user's first organization (or a new "Demo Club") |
| `new_simple_tournament(p_organization = null)` → tournament | As `new_tournament` | The same draft as a simple tournament (see below): free, texts off, no check-in deadline, prices zero, one open "Doubles" division that isn't DUPR rated |
| `add_teams(p_event, p_teams, p_first_seed)` → int | Staff | Pasted teams in one call, all or none: `p_teams` = `[{"name": "Davis/Lee", "players": [{"first_name": "Pat", "last_name": "Davis"}, …]}, …]` (1–256 teams of 1–4 players), best seed first, seeded from `p_first_seed` |
| `copy_event(p_event)` → event | Staff | A new division with every setting of this one (not its teams), "<name> (copy)", listed last |
| `add_mock_teams(p_event, p_count = 4)` → int | Staff, practice tournaments only | Made-up teams (players, for singles) who fit the division: gender, rating within its skill rule and team limit, ages, a DUPR ID; seeded after its teams |
| `set_tournament_status(p_tournament, p_status)` → tournament | Staff | `draft` → `registration` → `live` → `complete`. Going live starts assignment. Refuses a cancelled tournament, and `cancelled` itself (use `cancel_tournament`) |
| `cancel_tournament(p_tournament, p_announcement = null)` → tournament | Staff | Status `cancelled` (archived): hidden from the public like a draft, closed to registration and play, still editable by staff, never reopened. Posts `p_announcement` (default "<name> is cancelled.") and emails it to everyone paid, waitlisted or on a team; cancels pending and waitlisted registrations; credits each player's entry fees still charged (ledger `credit`, "Tournament cancelled"), so what they paid shows as owed. Sends no refunds. Afterwards no registrations or withdrawal credits are accepted |
| `refunds_due(p_tournament)` → rows `{player_id, name, email, owed_cents, card_cents}` | Staff | Everyone the tournament owes money; `card_cents` is what's left to refund on their card payments. Refund with `/api/refunds` |
| `cancelled_tournament(p_tournament)` → `{id, name, starts_on, time_zone, announcement, cancelled_at}` or null | Anyone | What a cancelled tournament's link shows the public |
| `tournament_deletable(p_tournament)` → boolean | Anyone | Nothing on record to lose: no paid, waitlisted or refunded registration, no checkout in the last hour, no ledger entries, Stripe notices or fees paid to HyperTournaments |
| `tournament_removal(p_tournament)` → `{can_delete, deletable}` | Staff | Whether this account may delete it (the organization's owners and admins; a standalone Basic tournament's admins), and `tournament_deletable` |
| `delete_tournament(p_tournament)` | As `can_delete` | Deletes it and everything in it, only when `tournament_deletable`; otherwise says to cancel it. A plain `delete` on `tournaments` follows the same rules (it deletes nothing otherwise) |
| `is_platform_admin()` → boolean | Signed in | Whether this account is one of HyperTournaments' platform admins (`private.platform_admins`) |
| `admin_tournaments(p_query = null, p_archived = null)` → rows | Platform admins | Any tournament, newest first (at most 100; `p_archived`: only the archive, newest archived first, or only the rest), matching `p_query` against its name, organization or owner's email; a tournament id, or a link with one in it, finds that one. Each row: id, name, starts_on, status, simple, is_demo, organization_name, owner_email, created_at, teams, registrations (pending, paid, waitlisted), paid_registrations, paid_cents, archived_at, archived_by (the admin's email, or the clean-up), last_activity_at (its last change: settings, divisions, teams, courts, matches, check-ins or a registration), delete_problem (why it can't be deleted; null when it can) |
| `admin_archive_tournament(p_tournament, p_archive = true)` | Platform admins | Archive any tournament, or restore it (`false`). Archived (`tournaments.archived_at`, separate from its status): hidden from the public like a draft, its divisions, teams and matches too; closed to registration, to reopening or starting, and nothing new goes on court; kept whole for its staff (records, books, refunds). Archiving cancels unfinished checkouts, so a late card payment lands in its Stripe notices. Logged |
| `admin_delete_tournament(p_tournament, p_name)` | Platform admins | Deletes a tournament for good, once `p_name` is its name: an archived one with nothing on record (`tournament_deletable`), whenever the admin chooses; otherwise only an abandoned one (never started, its date passed, nothing changed in 30 days, nothing on record). Anything else is refused: archive it, and delete it from the archive later. Logged in `private.deleted_tournaments`. The daily clean-up deletes abandoned tournaments by itself too, but never archived ones |
| `archived_tournament(p_tournament)` → `{id, name, starts_on, archived_at}` | Anyone | An archived tournament's name, for its link; null otherwise |
| `set_auto_assign(p_tournament, p_on)` → tournament | Staff | Pause (false) or resume sending matches to courts |
| `set_court_count(p_tournament, p_count)` → int | Staff | Any number of courts, any time. Removed courts' live matches go back to the queue; courts with history are retired, not deleted. A new court is named one past the highest-numbered court ("Court 12" after courts 7-11) |
| `set_courts(p_tournament, p_courts)` → int | Staff | Setup's court list in one go: `[{id, name}]` top to bottom. An id renames that court, no id adds one (bringing back a removed court of that name), courts left out are removed as above. Names are trimmed, unique ignoring case, at most 40 characters, and can trade places |

Tournament settings (`no_show_minutes`, `checkin_grace_minutes`, `overdue_after_minutes`, `match_slot_minutes`, name, date, time zone) are plain column updates.

**Simple tournaments** (`tournaments.simple`, set only by `new_simple_tournament`): free, with no registration, payments or texts, like a bracket site. The director pastes in the teams (`add_teams`) and runs pools and brackets on the same engine; players find their names on the court board. `registration` status means published (public, not taking sign-ups). The database enforces it: registrations are refused, no notifications of any kind are created, the setup and per-player fees are zero, and every player put on a team is checked in at once (there's no check-in). `anyone_scores` (staff update it directly): anyone with the link, signed in or not, may `report_score` a match on court; corrections stay with staff.

### Team events

A team event (`tournaments.team_play`, set only by `new_team_event`) is a simple tournament whose divisions play team matches: teams with rosters (usually two men and two women) meet in matches made of several doubles games, by default women's, men's and two mixed, played one after another on the same court. A match takes one court and goes through the same queue, pools and brackets as any other. Every division of a team event is a team division and no other tournament's is (`events.team_games` is filled in or cleared by trigger).

| Column / view | |
|---|---|
| `events.team_games` text[] | The games of each match, in order: `womens`, `mens`, `mixed`, `open` (doubles, anyone). Empty: not a team division. Staff may update it (with `tiebreaker_to`) until a game is scored |
| `events.tiebreaker_to` int | Tied on games: a singles tiebreaker to 11, 15 or 21 (rally scoring; each team's players take turns, a new one every 4 points). Required when the number of games is even; null otherwise means no tiebreaker. A team division plays `best_of` 1 and no `round_formats` |
| `matches.games` | One `[team1, team2]` score per game in `team_games` order, then the tiebreaker's score when it was played. Every game is played; more games won wins, the tiebreaker decides a tie |
| `matches.lineups` jsonb | `{"1": [[player, player], …], "2": […]}` by team slot: one list per game, then the tiebreaker's playing order. An empty list is a game not set |
| `match_details` | Also `team_games`, `tiebreaker_to`, `lineups`; `format_text` reads e.g. "4 games (women's, men's, mixed, mixed) to 11, win by 2; if tied, a singles tiebreaker to 21" |
| `court_board` | Also `games` (so far), `team_games`, `tiebreaker_to` |
| `standings` | Also `games_won`, `games_lost` (every division). In a team division these and the points count the team games alone, not the tiebreaker, and teams rank by win %, head-to-head, games won − lost, point differential |

| Function | Who | |
|---|---|---|
| `new_team_event(p_organization = null)` → tournament | Signed in | A team event draft (as `new_simple_tournament`) with one "Teams" division: women's, men's and 2 mixed, tiebreaker to 21, pool play then a 4-team bracket, 70-minute matches |
| `add_team_rosters(p_event, p_teams, p_first_seed)` → int | Staff | Teams with rosters, all or none: `[{"name": "Kitchen Kings", "players": [{"first_name", "last_name", "gender": "male"/"female"/null}, …]}]` (1–128 teams of 1–16 players), seeded from `p_first_seed` |
| `save_team_roster(p_team, p_name, p_players)` | Staff | A team's name and whole roster: players with an `id` are updated (unless they have an account), new ones added, the rest removed (and taken out of lineups of matches not finished) |
| `team_rosters(p_tournament)` → rows | Anyone who can see it | `team_id, player_id, name, first_name, last_name, gender`. The public gets `name` as "Pat D." and nulls for the rest; staff get full names and genders |
| `set_lineup(p_match, p_team, p_lineup)` → match | Staff | One team's lineup: a list of player ids per game (two, or empty), then optionally the tiebreaker order. Players must be on the team and fit a women's, men's or mixed game when their gender is known. Null clears it |
| `save_game_scores(p_match, p_games)` → match | As `report_score` | A team match on court: the games so far (any number, in order). Puts it in progress; once the games decide it (or the tiebreaker is in) the match finishes like `report_score`. An empty list clears them. A match sent back to the queue loses its saved games |
| `add_mock_rosters(p_event, p_count = 4)` → int | Staff, practice tournaments | Made-up teams of two men and two women |

`report_score`, `report_score_by_code` and `correct_score` take a team match's full score: every game, plus the tiebreaker when tied 2–2.

## Events

Event fields: `dupr_rated` (results go to DUPR; `dupr_results` leaves the rest out), `format` (`round_robin`, `pools_to_bracket`, `single_elim`), `pool_count`, `advance_per_pool`, `games_to`, `best_of`, optional `playoff_games_to`/`playoff_best_of` for the bracket, an optional `not_before` start time, and `court_ids`, the event's court section (empty = any court; see below).

Pools and brackets:

- `pool_play`: `round_robin` (everyone in a pool plays each other) or `swiss`. Swiss plays as one group (`pool_count` 1) for `max_rounds` rounds: round 1 pairs the top half of the seeds with the bottom half (1 v 5, 2 v 6, … for 8 teams); each later round is drawn from the standings when the round before it finishes, pairing teams with similar records who haven't played. With an odd number of teams, the lowest-ranked team that has sat out least sits out. Only the current round's matches exist.
- `round_robin_times`: 1, 2 or 3 (default 1). How many times teams in a pool play each other: 2 is a double round robin, played as the full round robin and then again with team 1 and team 2 swapped. A bracket after it works as usual. A late team placed in the pool gets this many matches against each team there. Ignored for Swiss.
- `max_rounds`: round robin stops after this many rounds (an 8-team pool can play 6 rounds instead of 7; one pool of 15 can play 6 instead of 15). Null = everyone plays everyone. With `round_robin_times` it caps the total rounds across the repeats. For Swiss it's the number of rounds and is required (at most teams − 1, or teams for an odd count).
- `bracket_size`: teams in the bracket after pool play; null = `pool_count × advance_per_pool`. Any number: the bracket takes every pool winner, then every runner-up, and so on, so 3 pools with 8 in the bracket is the top 2 of each pool plus the 2 best third-place teams (compared by win percentage, then point differential and points per match).
- `bracket_type`: `single` or `double` elimination, or `medal`: straight to the medal matches, seeds 1 v 2 for gold (`Final`) and 3 v 4 for bronze. Needs a bracket of 4 (or 2, gold only). With 2 pools, the pool winners play for gold and the runners-up for bronze.
- `third_place_match`: single elimination; the semifinal losers play for bronze. On by default.
- `grand_final_reset`: double elimination; if the losers-bracket team wins the grand final, a second final ("Grand Final (if needed)") decides it. If the winners-bracket team wins, that match is `cancelled`.
- `confirm_seeds`: a bracket-only division's bracket is held (`on_hold`) so the director can review and swap seeds, then `start_bracket`. After pool play the bracket always waits: the director finalizes pool play (`finalize_pool_play`), which seeds it held, then starts it.
- `round_formats`: a game format per bracket round, overriding the playoff format: `[{"key": "final", "games_to": 15, "best_of": 3, "point_cap": null}]`. Keys (`matches.round_key`): `final`, `semifinal`, `quarterfinal`, `earlier`, `bronze` (single elimination); `winners`, `losers`, `grand_final` (double elimination). A new event defaults to gold (`final`, `grand_final`) best of 3 games to 11 and bronze one game to 15, all win by 2.

Each match has `side` (`main`: pools, single elimination and the winners bracket; `losers`; `final`: grand final and bronze), `round_key`, and `loser_to_match_id`/`loser_to_slot` (double elimination, bronze). Brackets of any size work: empty seeds are byes (`team1_bye`/`team2_bye`), and a match against a bye completes by itself with `is_bye = true`; screens don't count it as played. `match_details` gives every match its effective `games_to`, `best_of`, `point_cap` and `format_text` ("one game to 15, win by 2"; a `point_cap` equal to `games_to` reads "win by 1").

| Function | Who | What it does |
|---|---|---|
| `generate_matches(p_event)` → int | Staff | Builds the schedule from the event's teams (by `seed`): pools are snake-seeded; brackets give top seeds byes. Pools-to-bracket events get their bracket up front with "Seed 1".."Seed N" placeholders |
| `set_bracket_size(p_event, p_size)` → int | Staff | Change how many teams go to the bracket. After the schedule is built, the bracket is rebuilt for the new number of seeds; not possible once it's seeded |
| `set_advance_per_pool(p_event, p_advance)` → int | Staff | The same, as a number per pool (`set_bracket_size` with `pool_count × p_advance`) |
| `clear_matches(p_event)` | Staff | Deletes the schedule so teams or format can change, and un-starts the division. Works until a match has a result: matches on court are called off (players get a text) and forfeits for missing check-in go too |
| `end_pool_play(p_event)` → int | Staff | Ends pool play early: pool matches not yet on a court are `cancelled` (returns how many). Matches on court finish normally; then the director reviews and finalizes pool play (`finalize_pool_play`). Swiss play stops after the round being played (`max_rounds` becomes that round) Standings rank by win percentage, so uneven match counts are fair |
| `resume_pool_play(p_event)` → int | Staff | Undoes `end_pool_play`, until pool play is finalized: cancelled matches come back and Swiss rounds carry on |
| `reset_bracket(p_event)` → int | Staff | Starts the bracket over, until its second round has started. First-round results and matches on court are discarded (returns how many). After pools it goes back to reviewing pool play; a bracket-only division is rebuilt from the current seeds and held |
| `merge_events(p_from, p_into)` → int | Staff | Moves a division's teams and entries into another of the same kind and removes it; players are emailed. Neither may have a schedule, and nobody may be in both. Returns teams moved. Merged divisions are in `event_merges` |
| `unmerge_event(p_source)` | Staff | Brings a merged division back with the same id, while the one it went into has no schedule |
| `place_team_in_pool(p_team, p_pool)` → int | Staff | During pool play: adds a late entry or alternate, or moves a team that hasn't played. It gets a match against each team in the pool. In Swiss it joins the next draw |
| `swap_pool_teams(p_event, p_team_a, p_team_b)` | Staff | Two teams trade pools and schedules. Neither may have played |
| `set_team_seed(p_team, p_seed)` | Staff | Moves a team in its division's seed order; the others shift. Used when the schedule or a bracket is next built |
| `reinstate_team(p_team)` → int | Staff | Brings back a team that was dropped, replaced or marked a no-show, and excuses it from the check-in deadline. Forfeits nothing has been played on top of go back in the queue (returns how many). Undoes a replacement while the alternate hasn't started |
| `start_event(p_event)` → `{not_checked_in, sitting_out, deadline}` | Staff | Officially starts a division (and makes the tournament live if it isn't). Until then none of its matches go on court (`blocked_reason` `division_not_started`), whatever `not_before` says, and once started they play right away, even ahead of `not_before` (which still orders the queue and the Planner); `events.started_at` records it. It can start before every team is checked in: a team that isn't takes its pool's round-1 sit-out where there is one (an odd round-robin pool, or Swiss), and its players who aren't checked in get a `division_started` text. Teams still not checked in `checkin_grace_minutes` (default 10; null = never) after the start become no-shows (`teams.no_show_at`): every match they're in completes as a forfeit once the opponent is known. Checking in clears `no_show_at`; forfeits already made stand. Needs a schedule; `clear_matches` un-starts it |
| `finalize_event(p_event)` → event | Staff | Marks a started division's results final once no match is left to play (`events.finalized_at`). Its matches' scores, winners and teams are then locked (marking them sent to DUPR still works); only final divisions are in `dupr_results` |
| `reopen_event(p_event)` → event | Staff | Clears `finalized_at` so a result can be fixed |
| `finalize_pool_play(p_event)` | Staff | Once every pool match is played or cancelled: pool play is final (`events.pools_finalized_at`) and the bracket is seeded from the standings, held for review |
| `start_bracket(p_event)` | Staff | Releases a bracket held for seed review |
| `swap_bracket_teams(p_event, p_team_a, p_team_b)` | Staff | Swaps two teams' places in the bracket (manual seeding). Neither may have played a bracket match yet |
| `check_in_team(p_team, p_checked_in = true)` → team | Staff or court monitors | Check in (or undo). A team past the check-in deadline gets back the forfeits nothing has been played on top of. Only a team that has never arrived can miss the deadline, so checking a team out later doesn't forfeit it |

When a pools-to-bracket event's last pool match finishes (or is cancelled), the bracket is seeded automatically: all pool winners first (best record first), then all runners-up, and so on. Where possible, first-round matchups between teams from the same pool are swapped within the same finishing place.

## The queue

Every match sits in one ordered queue per tournament (`matches.queue_seq`). By default the order follows the expected schedule: event start time + wave × `match_slot_minutes`, where wave 1 is every event's round 1. Whenever a court is free, the engine walks the queue from the top and sends out the first **playable** matches. A match is playable when:

- it isn't on hold,
- its event has started,
- both teams are checked in, and
- none of its players is on another court.

There are no rest periods: a player is on court, in the queue or on a bye, and can be called again as soon as their score is in.

**Court sections** (`events.court_ids`): a sectioned event's matches go only on its courts, and while it has matches left to play those courts are its own; events without a section use the other courts. Once a sectioned event is done its courts go back to everyone. Events can share a section. Each playable match, top of the queue first, takes the first free court it may use; one whose courts are all busy keeps its place. Directors sending a match to a court by hand aren't limited by sections.

**Championship courts** (`courts.championship_rank`: 1 = Main, 2 = the next, ...; null = ordinary): featured courts that play ordinary matches until the big rounds, then get those first. A championship match is a bracket match whose `round_key` is in `tournaments.championship_rounds` (default `semifinal`, `final`, `bronze`, `grand_final`; `quarterfinal` can be added; in double elimination only `grand_final` counts). When a championship court is free, playable championship matches go first, ahead of the queue: the bigger round first and onto the better court (final and grand final, then bronze, semifinal, quarterfinal; equal rounds in the order they became ready). `tournaments.championship_mode` says what happens when they're all busy:

- `wait` (default): the match waits for a championship court, and a final for the Main court. After `championship_wait_minutes` (default 15; `final_wait_minutes`, default 30, for finals; null = no limit) from when it could first be played (the latest of `matches.ready_since`, set when it joins or rejoins the queue or is released from a hold, its event's start and its players' last match), it takes the first free court its event may use, ahead of the queue. While a championship match is about to be ready (every match feeding it is on court or done), a free championship court is kept for it (the Main court for a final) instead of starting an ordinary match; `championship_holds(p_tournament)` lists those courts (`court_id`, `court_name`, `match_id`, `event_name`, `label`).
- `first_available`: it takes the best free championship court, otherwise the first free court its event may use, ahead of the queue.
- `off`: championship courts are ordinary courts.

Championship matches may leave their event's court section. When no championship court can be used (all paused or removed), everything plays as if the mode were `off`. Directors sending a match to a court by hand aren't limited by any of this. Staff edit these columns directly.

Matches that aren't playable keep their place and are skipped. **Overdue holds**: once a team's next match has been ready in its event for `overdue_after_minutes`, it holds its players, so matches further down can't take them.

Assignment runs after every score, check-in, queue or court change in a live, unpaused tournament, and every 30 seconds via pg_cron, which catches event start times passing.

| Function | Who | What it does |
|---|---|---|
| `up_next(p_tournament)` → rows | Anyone (staff for drafts) | The queue: matches that go on the next free court first (in the order they'll be called: championship matches going ahead of the queue first), then the rest in queue order. `queue_rank` is the place in that list; also `blocked_reason`, `overdue`, `court_names` (the event's section), `championship` (a championship match) and, for a playable championship match whose courts are busy in Wait mode, `blocked_reason = 'waiting_for_championship_court'` with `waiting_for_court` (the Main court's name for a final, null = any championship court) and `wait_until` (null = no limit) |
| `move_in_queue(p_match, p_before_match = null)` | Staff | Put a match just above another one, or at the bottom |
| `hold_match(p_match, p_hold)` | Staff | Hold: keeps its place but is skipped |
| `rebuild_queue(p_tournament)` | Staff | Undo manual moves; back to schedule order |
| `assign_courts(p_tournament)` → int | Staff | Fill open courts now, even while paused or not live |

`blocked_reason`: `on_hold`, `division_not_started` (no director has started it), `not_checked_in`, `player_on_court`, `player_needed_elsewhere` (a match above it, or an overdue match, needs one of its players). Null means it goes on the next free court. The screens show null as **Next up** and the rest as **Scheduled**; directors also see On hold and Not checked in.

## Matches on court

**Called means playing.** When a match is sent to a court it's `in_progress` right away (`started_at` = `assigned_at`): players head over and play, and reporting the score finishes the match and frees the court. There's no "we're on court" step; `confirm_on_court` remains only for old clients and does nothing on a called match. **Players can only report scores** (`report_score` for players in the match, or the text link); check-in and every other change is staff only.


| Function | Who | What it does |
|---|---|---|
| `confirm_on_court(p_match)` | Staff or the match's players | The "we're here" tap; stops the no-show timer |
| `report_score(p_match, p_games)` | Staff or the match's players, logged in (their players row, or one under their login's email; not at a simple tournament kept to directors); anyone, at a simple tournament with `anyone_scores`. Staff can also score a queued match, for play on paper | `p_games` is team 1 first, e.g. `[[11,7],[9,11],[11,5]]`. Validates (to `games_to`, win by 2, `best_of`; playoff settings for bracket matches), completes the match, moves the winner on, pulls the next match |
| `correct_score(p_match, p_games)` | Staff | Fix a finished match, any time before the division is final. A new winner moves through the next matches, byes included, while nothing has been played on top of the old one; once something has, the bracket stands and the result changes for the record. A pool match fixed after the bracket is seeded seeds it again until a bracket match has been played. A Swiss round no one has played is drawn again. The match goes to DUPR again |
| `forfeit_match(p_match, p_winner_team)` | Staff | Award without play. A finished match can be changed to a forfeit too, or its forfeit given to the other team (as `correct_score` for what happens to the bracket) |
| `requeue_match(p_match, p_absent_team = null, p_hold = false)` | Staff or court monitors | Off the court and back to its queue spot. It can be called again straight away if a court is free, unless `p_hold` keeps it off courts until released (`hold_match`). `p_absent_team` checks that team out |
| `reopen_match(p_match)` | Staff | Undoes a result (or restores a cancelled pool match): back in the queue, teams out of later matches. Refused once a later match has been played on top of it. A pool result undone after finalizing unseeds the bracket if it hasn't started |
| `cancel_match(p_match)` | Staff | Takes an unplayed pool match off the schedule; `reopen_match` restores it |
| `assign_match_to_court(p_match, p_court)` | Staff | Send a chosen queued match to a chosen free court now (overrides order, holds and check-in; never puts a player on two courts) |
| `move_match_to_court(p_match, p_court)` | Staff | Move a live match; swaps if the other court is busy. Players are texted the change |
| `set_court_out_of_service(p_court, p_paused)` | Staff | Pause a court (its match goes back to the queue) or resume it |

Every court call queues a text per player in `notifications` ("Court 4 now: Davis/Lee vs Park/Cho", "Court change: … now on Court 6"). A sender service (Twilio, later Firebase push) delivers them.

## Scores

Any finished score is accepted (11–10, 15–14 and 14–11 all count, because formats vary: win by 2, hard caps, timed games). Rejected: ties, negative or implausible numbers, too few games for the best-of, and games after the match was already won. Events can set `point_cap`/`playoff_point_cap`. Screens show a confirm step: the winner's row (green) above the loser's, each with their game scores, and the player taps the winner to save; tapping the loser says the scores look swapped and offers to swap them. Scores unusual under the event's rules get a warning (see `web/src/lib/scoring.ts`).

## Registration and payment

Prices live on the tournament: `entry_fee_cents` (the registration fee, once per player), `extra_event_fee_cents` (the event fee, each event), `first_event_included` (the registration fee covers one event whose division has `events.included_in_registration`), `price_schedule` (optional earlier prices, `[{through, registration_cents, event_cents}]`: each applies through the end of its `through` date in the tournament's time zone, the earliest one not yet passed; after the last, the regular fees), and `refund_fee_cents`.

| Function | Who | What it does |
|---|---|---|
| `registration_price(p_tournament, p_event_count)` → int | Anyone | Price in cents now for this many events, in divisions that may be the included one |
| `start_registration(p_tournament, p_player, p_entries)` → jsonb | Signed in as `p_player.email` (a player confirms it with Supabase Auth's email code: `signInWithOtp`, then `verifyOtp` with `type: 'email'`), or tournament staff for anyone; anyone on a practice tournament. While status is `registration` | `p_player`: `{first_name, last_name, email, phone, sms_opt_in, gender, birth_date, dupr_id, dupr_doubles, dupr_singles, self_rating, discount_code, waiver_accepted, terms_accepted, answers}` (`terms_accepted` must be true unless tournament staff register the player); players can register while registration is open (status `registration`, or `live` with `registration_reopened`, until `registration_closes_at`), staff any time until the tournament is complete; `answers`: `[{question_id, answer}]`, a string or (for `choices`) an array. `p_entries`: `[{event_id, partner_name, partner_email, pay_for_partner}]`. Creates a pending registration and returns `{registration_id, amount_cents, status, waitlisted}` (free ones are paid immediately) |
| `partner_paid_events(p_tournament, p_email)` → `[{event_id}]` | Anyone | Events whose entry a partner already paid for this email (the sign-up form shows them as paid) |
| `get_registration(p_registration)` → jsonb | Anyone with the id | Status, amount, and each event's team or who they're waiting for |
| `find_player_account(p_tournament, p_email)` → `{found, complete, first_name, last_name, dupr_doubles, dupr_singles, self_rating, has_gender, has_birth_date}` | Staff | Whether an account with this confirmed email can be added: `{found: false}` with none, `{found: true, complete: false}` with no name on its profile. Never returns contact details or the birth date |
| `add_player_by_email(p_tournament, p_email, p_entries, p_options)` → as `start_registration` | Staff | Registers the account's player from their profile (name, phone, gender, birth date, DUPR ID and ratings). `p_entries` as in `start_registration`; `p_options`: `{waiver_accepted, send_pay_link}`. With an amount due and `send_pay_link` (the default), emails them a link to pay; otherwise the director takes the card through `/api/checkout`. Free entries are paid at once and get the usual confirmation. Refused for an email already entered in one of the divisions |
| `pair_registrations(p_event, p_registration_a, p_registration_b)` → team | Staff | Make a team from two paid players whose partner details didn't match |
| `confirm_registration_payment(p_registration, p_provider, p_payment_ref, p_amount_cents)` | Service role | Marks paid (checks the amount; safe to repeat) and forms teams |
| `attach_checkout_session`, `registration_for_checkout` | Service role | Used by the server's checkout |

A team forms when both partners have paid and each named the other's email. Payment happens on the web (`/api/checkout`), even from the mobile apps.

**Paying for a partner:** `pay_for_partner` on a doubles entry adds the partner's entry (the first-event price) to this registration, on the entry as `partner_paid_cents`, and holds the partner's spot (it counts toward the division and player limits). The partner still registers themselves, with their own details, waiver and answers: an entry their partner paid for costs them nothing (`paid_by_registration_id`, `paid_by_cents`) and takes the held spot even if the division has filled; any other events they enter cost the extra-event fee each. A partner can be paid for once per event, and not once they've registered for it. The payer's confirmation email has the partner's sign-up link. Withdrawals: the partner's paid entry credits the payer; a payer withdrawing before the partner registers gets the partner's fee back. An entry paid together with a partner moves divisions only as a team.

**Questions:** `registration_questions` (`label`, `kind`: `text`, `choice` or `choices`, `options`, `required`, `sort_order`) are the tournament's own questions; anyone reads them, staff edit them directly. Answers are checked at registration (required ones, choices from the options, text up to 500 characters) and kept in `registration_answers` (`answer` is a text array), which staff read. `get_registration` includes them as `answers: [{label, answer}]`.

## Partner list

Players looking for a doubles partner, by division, while registration is open to players and the division hasn't started. Anyone can post, registered or not (most divisions require a partner, so players find one before registering). The list never shows an email or phone: asking to partner (signed in) emails the poster the asker's details. Teams still form the usual way, when both have paid and each named the other's email. A post leaves the list once its poster is on a team in the division or has named a partner there, when the division starts or registration closes, or when it's removed.

| Function | Who | What it does |
|---|---|---|
| `partner_list(p_tournament)` → `[{id, event_id, first_name, last_initial, gender, rating, note, created_at, registered}]` | Anyone | Everyone on the list. `gender` only in mixed divisions; `registered`: paid in the division, without a partner |
| `post_partner_listing(p_event, p_post)` → `{id, updated}` | Anyone | `p_post`: `{first_name, last_name, email, gender, rating, note}` (gender required in mixed; note up to 200 characters), or `{registration_id, note}` to post as that registration's player, who must be entered in the division without a partner. One post per email per division: posting again from the registration changes the note (`updated: true`); otherwise it's refused. Emails the poster a link to their post (`/t/<id>/partners?post=<manage_token>`) |
| `ask_partner(p_post, p_from)` → `{first_name}` | Signed in | `p_from`: `{name, phone, rating, message}` (phone, rating and message optional; message up to 500 characters). The asker's email is their account's, so it's one they've proved is theirs; on practice tournaments an account with no email (a demo guest) can give one as `email`. Emails the poster the asker's details and how to team up: a link to their registration page if they've registered, else the division's sign-up link. Once per asker per post; up to 10 a day from one email in a tournament |
| `get_partner_post(p_token)` → `{id, event_id, event_name, first_name, last_name, rating, note, removed, live, asks}` | Anyone with the link | The poster's own post |
| `remove_partner_post(p_token)` | Anyone with the link | Takes the post off the list |
| `staff_remove_partner_post(p_post)` | Staff | Takes any post off the list |
| `set_entry_partner(p_registration, p_event, p_name, p_email)` → `{team_id, team_name}` | Anyone with the registration id | Names a partner for a doubles entry that has none (not one paid for by or for a partner), until the division starts. Forms the team now if the partner has paid and named this player; otherwise when they do. Takes the player off the division's partner list |

## Texts and score links

Every court call queues one text per player in `notifications`, with the round's game format, e.g. "Your match is ready on COURT 9 versus Park/Cho. One game to 15, win by 2. Promptly report your scores here: {url} when finished." The sender replaces `{url}` with `/s/<match report_code>`. Players with no phone or no opt-in are skipped. Twilio setup and delivery reports: [twilio.md](twilio.md).

| Function | Who | What it does |
|---|---|---|
| `get_match_by_code(p_code)` → jsonb | Anyone with the link | The match, its court and scoring rules |
| `confirm_on_court_by_code(p_code)` | Anyone with the link | "We're on court" |
| `report_score_by_code(p_code, p_games)` | Anyone with the link | Reports once; later fixes go through `correct_score` (staff) |
| `claim_notifications(p_limit)`, `finish_notification(...)` | Service role | The sender's outbox |
| `payments_status(p_tournament)`, `payment_account_for_setup(p_tournament)` | Staff; the second is for owners and admins of the organization | The organization's connected Stripe account (docs/payments.md) |
| `save_payment_account`, `update_payment_account`, `payment_account_for_tournament` | Service role | Onboarding and `account.updated` |
| `tournament_finance(p_tournament)` → jsonb | Staff | The Finance page: `money`, `balances`, `tax_cents`, `courtside` (from cards, paid separately, owed for players not paid by card), `registrations`, `players`, `withdrawals`, `divisions` |
| `card_refund_plan(p_tournament, p_player)` → jsonb | Staff | What they're owed and the card payments it can go back to (`refundable_cents` each). `/api/refunds` refunds on Stripe, then `record_card_refunds` (service role) writes the `refund` rows (`stripe_refund_id`) and any refund `fee` kept |
| `player_fees_for_checkout`, `confirm_player_fees_payment` | Service role | The HyperTournaments fee for players no card payment covered |
| `delete_my_account()` → `{players}` | Signed in (with an email) | Removes the account's details from every player record that's theirs (linked, or under its email): name becomes "Deleted player", contact details, birthday, gender, ratings and DUPR ID cleared. Deletes their registration answers, notifications, alert phones, invites and staff roles, and cancels unfinished checkouts. Keeps registrations, the ledger and results. Refused while they're entered in a tournament that isn't over, have a non-zero balance, or are the only one running a tournament that isn't over. `/api/account/delete` calls it, then deletes the login with the secret key |
| `send_division_message(p_tournament, p_events, p_body, p_via, p_subject = null, p_start_times = false)` → int | Staff | A message to everyone entered in these divisions (`p_events` null: the whole tournament): players on a team still in, and paid players without a partner yet (not the waitlist). With `p_start_times`, each player's message ends with the saved start times of their own divisions among those chosen, in the tournament's time zone. Returns the messages queued |
| `save_push_subscription(p_endpoint, p_p256dh, p_auth)`, `delete_push_subscription(p_endpoint)`, `my_push_subscriptions()` | Signed in | This phone's match alerts for the account (docs/alerts.md) |
| `push_targets(p_player)`, `push_sent(p_sent, p_gone)` | Service role | A player's phones; after sending, notes them and forgets the gone ones. A text sent as an alert has `channel = 'push'` |
| `save_app_push_token(p_token, p_platform)`, `delete_app_push_token(p_token)`, `my_app_push_tokens()` | Signed in | The app's match alerts for this phone: `p_platform` is `android` (a Firebase Cloud Messaging token) or `ios` (an Apple push token). A phone moves to whoever signs in on it; the app removes its token when signing out |
| `app_push_targets(p_player)`, `app_push_sent(p_sent, p_gone)` | Service role | A player's app phones (`[{token, platform}]`), as `push_targets` is for the website's; the sender delivers to both before falling back to a text |
| `my_notification_settings()`, `save_notification_settings(p_settings)` → settings | Signed in | How the account hears about match day: `{calls_alert, calls_email, starts_alert, starts_email, desk_alert, desk_email}` (court calls, division starting, the desk's messages; a phone alert and/or an email). Defaults until saved: alerts for all, email for the desk's. Court calls keep one on (docs/alerts.md) |
| `set_notification_provider_id(p_id, p_provider_id)`, `record_delivery_status(p_provider_id, p_status, p_error)` | Service role | Twilio's message id, then its delivery reports (`notifications.delivery_status`: queued, sent, delivered, undelivered, failed) |

`matches.report_code` is never readable through the API; it only reaches players in their texts.

## Platform fees

Prices are one row in `private.platform_pricing` (default: $15 setup per tournament, $2.50 per player, $0.25 texting per player); change them with SQL, no code. `tournaments.texts_enabled` off means no texts are created at all (and no texting fee); emails still go. `set_tournament_status` refuses `registration` or `live` until the setup fee is paid (`setup_paid_at`), except for practice tournaments.

| Function | Who | What it does |
|---|---|---|
| `platform_pricing()` → jsonb | Anyone | Current prices |
| `tournament_fees(p_tournament)` → jsonb | Admin | Setup fee due or paid, players, per-player and texting fees so far |
| `setup_fee_for_checkout`, `confirm_setup_payment` | Service role | The setup-fee checkout (`/api/checkout/setup`; Stripe webhook metadata `setup_tournament_id`) |

Player and texting fees are tallied, not yet collected: collecting them automatically needs Stripe Connect (each director's own Stripe account, with the platform fee taken from each registration).

## Sharing, registration controls and the waitlist

**Self check-in.** `set_self_checkin(p_tournament, p_on)` → code and `get_self_checkin(p_tournament)` (staff or court monitors) manage a link at `/k/<code>`. `my_teams(p_tournament)` → team ids: the logged-in account's teams in the tournament (the team page shows them score entry). Anyone with the code can call `self_checkin_info(p_code)` (the tournament's name, and `staff`: whether the caller is a director or court monitor) and `my_self_checkin(p_code)` (the logged-in account's entries, by user or email). Checking in needs an account: `self_check_in(p_code, p_player, p_checked_in = true)` takes a player of the caller's own (theirs, or with their login's email), or anyone for staff; `self_checkin_search(p_code, p_query)` (2+ letters, no contact details) is staff only. All of it works only while the tournament is in registration or live.

**Accounts.** One kind of account plays and runs tournaments. `new_tournament(null)` gives an account with no organization its own, and whoever creates a tournament owns it. `get_my_profile()` and `save_my_profile(p_profile)` read and write the account's own player details (its email is always its login's). `my_tournaments()` lists what it runs, with `role` `owner`, `admin` (a manager) or `monitor`, and `refunds_due`: how many players a cancelled one still owes. Practice tournaments are no longer open to everyone signed in: staff are their organization's members and those added to them, as for any tournament.

**Roles.** Admins: organization members, and people added to `tournament_staff` with role `admin`. Court monitors (`role = 'monitor'`): the court desk without admin controls, score entry, check-in, and sending a no-show back (`report_score`, `check_in_player`, `check_in_team`, `requeue_match`).

| Function | Who | What it does |
|---|---|---|
| `my_tournament_role(p_tournament)` → text | Anyone | `admin`, `monitor` or null |
| `add_tournament_staff(p_tournament, p_email, p_role)` → text | Admin | `added`, or `invited` when there's no account with that email yet |
| `remove_tournament_staff(p_tournament, p_email)` | Admin | Removes access or the invite |
| `tournament_team(p_tournament)` → rows | Admin | Everyone with access: organization members, people added here, open invites |
| `claim_staff_invites()` → int | Signed in | Invites to your email become access (the screens call it after sign-in) |
| `registration_availability(p_tournament)` → rows | Anyone | Per division: spots left and whether new entries join the waitlist |
| `check_discount_code(p_tournament, p_code, p_amount_cents)` → jsonb | Anyone | `{code, cents, problem}` |
| `offer_waitlist_spot(p_registration, p_event)` → jsonb | Admin | Takes the entry off the waitlist and texts and emails a pay link (free entries go straight in) |
| `remove_waitlist_entry(p_registration, p_event)` | Admin | Drops a waitlisted entry |

Tournaments add `max_players`, `registration_closes_at`, `waiver_text` (players must agree), `image_data` (one image, a data URL) and `times_published_at` (division start times show to players only once set). `start_registration` takes `discount_code` and `waiver_accepted` in `p_player`; entries into a full division or a full tournament are waitlisted (`registration_entries.waitlisted`) and cost nothing, and a registration that's only waitlisted has status `waitlisted`. Discount codes live in `discount_codes` (admins manage them directly): percent or amount off, optional max uses and expiry.

## Demo tournaments and planning

Tournaments have `details` (up to 10,000 characters, shown on the tournament page) and `announcement` (up to 500, a yellow notice at the top of every tournament page; blank takes it down; `announcement_at` is set when it changes). `tournaments.is_demo` marks a practice tournament. Events have `pool_match_minutes` and `bracket_match_minutes` (expected minutes per match, court time included); the queue orders matches by division start + rounds × that length. `gold_match_minutes` and `bronze_match_minutes` (null = the bracket length) are the Planner's estimate for the gold match (the final, or the grand final in double elimination) and the bronze match.

| Function | Who | What it does |
|---|---|---|
| `create_demo_tournament(p_arrived = true)` → uuid | Any signed-in user | A live 11-court practice tournament with four divisions and staggered start times; `p_arrived` false starts at check-in with nobody here |
| `advance_demo(p_tournament, p_minutes)` → timestamptz | Staff of a demo tournament | Plays it forward 1–60 minutes: shifts its timestamps back a minute at a time while players arrive, called teams reach their courts and matches finish with random scores |
| `demo_inbox(p_team)` → rows | Anyone, demo tournaments only | The texts the team's players got, with score links as `/s/<code>` |

Demo texts are marked as logged by a pg_cron job, and a daily pg_cron job (`private.clean_up_demo_tournaments`) deletes practice tournaments after 14 days and abandoned tournaments (never started, date passed, nothing changed in 30 days, nothing on record; logged in `private.deleted_tournaments`), and archives Basic tournaments abandoned during play. It never deletes an archived tournament. With `private.site.demo = true` (a demo database), every new tournament is a practice tournament. The Planner (`web/src/lib/planner.ts`) runs in the browser; it reads events and writes `not_before` and the match lengths.

## DUPR

See [dupr.md](dupr.md). Players have `dupr_id`, `dupr_doubles`, `dupr_singles` and `rating_checked_at` (a director confirmed the ratings). Division rules on events: `rating_tolerance`, `play_up_limit`, `team_rating_max`, `team_age_min`. `require_dupr_id` is always true: every registering player needs a DUPR ID. Tournaments: `location`, `dupr_score_type` (`SIDEOUT` or `RALLY`).

| Function | Who | What it does |
|---|---|---|
| `division_eligibility(p_tournament)` → rows | Staff | Every team checked against its division with current player details: `problems` (empty when fine) and `unchecked_ratings` |
| `import_dupr_ratings(p_tournament, p_rows)` → jsonb | Staff | `p_rows`: `[{dupr_id or player_id, doubles, singles}]`. Sets ratings for players in this tournament and marks them checked, and notes `tournaments.ratings_refreshed_at`. Returns `{updated, unknown, changes: [{player_id, name, doubles_from, doubles_to, singles_from, singles_to}]}` |
| `dupr_results(p_tournament)` → rows | Staff | Played matches of final divisions (no forfeits or byes) with match type, event, date, names, DUPR IDs, games, location, score type, `missing_ids` and `exported_at` |
| `mark_dupr_exported(p_tournament, p_matches, p_exported = true)` → int | Staff | Marks matches as sent to DUPR (or clears it) |

## Money, withdrawals and moving divisions

Each player's money in a tournament is a ledger (`ledger_entries`); its sum is their balance (`player_balances.balance_cents`): above zero the player owes the tournament, below zero the tournament owes them. Amounts are signed: positive adds to what the player owes.

- **Written for you:** when a registration is paid (checkout, a free entry, a free waitlist spot): `entry_fees`, `discount` (note = code) and `payment` (method `stripe` or `test`, `payment_ref` = the Checkout session), and the player gets an email with their registration link. A withdrawal writes `withdrawal`.
- **Recorded by admins:** `payment` at the desk, `refund`, `fee` (kept or charged) and `credit`.

| Function | Who | What it does |
|---|---|---|
| `withdraw_registration(p_registration, p_event = null)` → `{credit_cents, withdrawn}` | Anyone with the registration id (the player's link) until the division has started, or an admin at any time | Withdraws from one event, or every event (null). A paid entry is credited what it cost: the extra-event fee, or all that's left of the registration for its last event, so credits never add up to more than was paid. Waitlisted entries are credited nothing. The entry's team is dissolved if it has no matches yet (the partner waits for a new partner), otherwise dropped with its remaining matches forfeited. Withdrawn from everything: the registration is `cancelled` and stops counting toward the player limit. Not once the tournament is `complete`. Never refunds: see `record_ledger_entry` |
| `move_registration_entry(p_registration, p_from_event, p_to_event)` | Admin | Moves an entry to another division; its team moves whole (partner too, see `move_team`) while it has no matches. A player waiting for a partner may be paired in the new division. Price, limits and eligibility don't change or apply |
| `move_team(p_team, p_to_event)` → `{problems, cleared}` | Admin | Moves a team, partner included, with or without a registration. Clears seed and pool, keeps check-ins and the price, emails the players (`division_moved`). A schedule built ahead of time in either division is cleared (`cleared` names them). Refused once either division has started, or if a player is already in the new division. Rules and limits don't stop it; `problems` says what's wrong there |
| `team_move_options(p_team)` → rows | Admin | Each other division: `problems`, `blocked` (why it can't move there), `teams`, `max_teams`, `clears_schedule` |
| `entry_eligibility(p_tournament)` → rows | Admin | Players without a team yet who don't meet their division's rules (`division_eligibility` covers teams) |
| `dupr_refresh_list(p_tournament)` → rows | Admin | Everyone in the tournament with their DUPR ID and ratings |
| `record_ledger_entry(p_tournament, p_player, p_kind, p_amount_cents, p_method = null, p_note = null)` → ledger entry | Admin | `p_kind`: `payment`, `refund` (both need `p_method`: `stripe`, `cash`, `check`, `other`), `fee` or `credit`. `p_amount_cents` is positive. Refunds can't exceed what the player is owed, nor payments what they owe. Stripe refunds are made in the Stripe dashboard and recorded here |

Withdrawn entries move from `registration_entries` to `registration_withdrawals` (with `credit_cents` and `withdrawn_by`: `player` or `director`); `withdrawal_details` adds the player. `get_registration` also returns `tournament_status`, `refund_policy`, `withdrawals`, the player's `balance` and `extra_event_fee_cents`, so the player's page can show what withdrawing credits.

`tournaments.state` (two-letter code, to find it by state) and `tournaments.ball` are shown to players; staff edit them directly. `tournament_listings.price_cents` is the optional all-in price for one event, as the poster gives it.

`tournaments.refund_policy` (and `tournament_listings.refund_policy`) is text players see before registering and withdrawing; staff edit it directly. `refund_fee_cents` is what the screens suggest keeping from a refund.

## Tournament listings

Tournaments that take sign-ups on another site (PickleballTournaments.com, a club's own page), listed so players can find them. Players sign up at `signup_url`; nothing about a listing runs through the court engine. Plain table reads and writes on `tournament_listings`, no functions:

- **Read** (anyone): filter `last_day >= <today>` to hide finished ones (`last_day` is `ends_on`, or `starts_on` for a one-day tournament), and by `state` for an area. The website orders by `starts_on` for the directory and by `created_at desc` for "recently listed".
- **Post** (any signed-in user): insert `name`, `starts_on`, `ends_on` (null = one day), `venue` (optional), `city`, `state` (two-letter code), `signup_url` (must start with `http://` or `https://`), `image_data` (optional data URL; the website sends a JPEG at most 800 px wide). `created_by` is always the caller.
- **Edit and delete**: only the poster. Anyone else's update or delete matches no rows.

## Reading data

| Table / view | Public | Notes |
|---|---|---|
| `organizations` | Yes | |
| `tournament_listings` | Yes | The poster edits and deletes their own (see Tournament listings) |
| `tournaments`, `events`, `teams`, `team_players`, `courts`, `matches` | Non-draft | Staff edit events, teams and court names directly; everything else goes through functions |
| `court_board` (view) | Yes | One row per active court with its live match, `no_show_deadline`, the match's format, the court's `stream_url` and `championship_rank` |
| `match_details` (view) | Yes | Matches with names and format filled in; unknown bracket slots read "Seed 3", "Winner of Quarterfinal 2", "Loser of Winners R1 #2" or "BYE" |

Streams: `tournaments.stream_url` and `courts.stream_url` hold YouTube links (staff edit them directly). Screens embed video links with youtube-nocookie.com and link out for anything else (e.g. a channel page).
| `standings` (view) | Yes | Per pool: wins, losses, `win_pct`, points, `pool_rank` (win percentage, the same as wins when everyone has played the same number of matches; then head-to-head among the tied teams; then point differential; points scored and seed only settle what's still level) |
| `tournament_live` | Yes | One row per tournament whose `revision` goes up on every change |
| `players` | No | Own row, players you added, or (staff) players in your tournaments or registrations |
| `registrations`, `registration_entries`, `registration_details` (view) | No | Staff of the tournament |
| `ledger_entries`, `player_balances` (view), `registration_withdrawals`, `withdrawal_details` (view) | No | Staff of the tournament; writes go through the functions above |
| `registration_questions` | Yes | Staff add, change and delete them |
| `registration_answers` | No | Staff of the tournament; written at registration |
| `notifications`, `notification_log` (view) | No | Staff of the tournament can read; only the service role writes |

**Live updates:** subscribe over Realtime to your tournament's `tournament_live` row and re-read what the screen shows when it changes. One subscription per screen, however many tables change. (The website keeps one per tournament for the whole page, and its components share the reads that follow; see `web/src/lib/live.ts`.)
