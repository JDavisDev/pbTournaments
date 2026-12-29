// Typed wrappers for the engine's database functions (docs/api.md), talking to
// Supabase. Each one throws an Error with the database's message, which is
// written to be shown to the director as-is. Local mode has a matching
// handler for every function here in src/server/localOps.ts.
import { postJson } from './http';
import { mapProfile } from './profileTypes';
import { supabase } from './supabase';
import { pastedTeams } from './teamText';
import type { RosterPlayer } from './teamRosters';
import type {
  AdminTournament,
  ArchivedTournament,
  CancelledTournament,
  CardRefundPlan,
  ChampionshipHold,
  CheckinPlayer,
  CodeMatch,
  CourtBoardRow,
  DemoText,
  DiscountCode,
  DivisionCheckin,
  DuprLink,
  DuprRefreshPlayer,
  DuprResultRow,
  EligibilityRow,
  EntryEligibilityRow,
  EventMerge,
  LedgerEntry,
  Lineups,
  ListingFields,
  MatchDetails,
  MessageScope,
  MyRegistration,
  MyScoreReports,
  MyTournament,
  NotificationSettings,
  OpenDispute,
  Organization,
  PartnerAskForm,
  PartnerPost,
  PartnerPostForm,
  PartnerPostManage,
  PaymentMethod,
  PaymentsStatus,
  PayoutBalance,
  PlatformPricing,
  PlayerAccountMatch,
  PlayerBalance,
  PlayerProfile,
  QueueRow,
  RatingsImport,
  RefundDue,
  RegistrationAnswer,
  RegistrationForm,
  RegistrationQuestion,
  RegistrationRow,
  RegistrationView,
  RosterEntry,
  SelfCheckinPlayer,
  StaffMember,
  StaffRole,
  StandingRow,
  StartedEvent,
  StripeNotice,
  Team,
  TeamMoveOption,
  TeamRosterRow,
  TextLogRow,
  Tournament,
  TournamentEvent,
  TournamentFees,
  TournamentFinance,
  TournamentListing,
  TournamentRemoval,
  TournamentStatus,
  WithdrawalRow,
} from './types';

function toError(error: { message: string }) {
  // PostgREST's "not in the schema cache" means the migrations haven't been pushed.
  if (/schema cache/.test(error.message)) {
    return new Error('The database isn’t set up yet. Run `npx supabase db push` in the project folder.');
  }
  return new Error(error.message);
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().rpc(fn, args);
  if (error) throw toError(error);
  return data as T;
}

type Query = PromiseLike<{ data: unknown; error: { message: string } | null }>;

async function select<T>(query: Query): Promise<T> {
  const { data, error } = await query;
  if (error) throw toError(error);
  return data as T;
}

// Supabase returns at most max_rows (1000) rows per request and silently drops
// the rest. Lists that grow with the field (matches, players, the queue) read
// page by page so a big tournament comes back whole. Keep this equal to
// max_rows in supabase/config.toml and the hosted project's API settings.
const PAGE_ROWS = 1000;

async function selectAll<T>(page: (from: number, to: number) => Query): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_ROWS) {
    const rows = await select<T[]>(page(from, from + PAGE_ROWS - 1));
    all.push(...rows);
    if (rows.length < PAGE_ROWS) return all;
  }
}

// Set-returning functions keep their own order (ORDER BY inside the function).
function rpcAll<T>(fn: string, args: Record<string, unknown>): Promise<T[]> {
  return selectAll<T>((from, to) => supabase().rpc(fn, args).range(from, to));
}

// Reads -----------------------------------------------------------------

export const getTournament = (id: string) =>
  select<Tournament>(supabase().from('tournaments').select('*').eq('id', id).single());

export const getEvents = (tournamentId: string) =>
  select<TournamentEvent[]>(supabase().from('events').select('*').eq('tournament_id', tournamentId).order('sort_order'));

export const getTeams = (tournamentId: string) =>
  selectAll<Team>((from, to) =>
    supabase().from('teams').select('*').eq('tournament_id', tournamentId).order('seed').order('name').order('id').range(from, to),
  );

export const getCourtBoard = (tournamentId: string) =>
  select<CourtBoardRow[]>(
    supabase().from('court_board').select('*').eq('tournament_id', tournamentId).order('sort_order').order('court_name'),
  );

export const getQueue = (tournamentId: string) => rpcAll<QueueRow>('up_next', { p_tournament: tournamentId });
export const getChampionshipHolds = (tournamentId: string) =>
  rpcAll<ChampionshipHold>('championship_holds', { p_tournament: tournamentId });

/** `since`: only the matches that changed after then (lib/live.ts merges them in). */
export const getMatches = (tournamentId: string, since?: string | null) =>
  selectAll<MatchDetails>((from, to) => {
    let query = supabase().from('match_details').select('*').eq('tournament_id', tournamentId);
    if (since) query = query.gt('updated_at', since);
    return query.order('queue_seq').order('id').range(from, to);
  });

export const getStandings = (tournamentId: string) =>
  selectAll<StandingRow>((from, to) =>
    supabase()
      .from('standings')
      .select('*')
      .eq('tournament_id', tournamentId)
      .order('pool')
      .order('pool_rank')
      .order('team_id')
      .range(from, to),
  );

export const isStaff = (tournamentId: string) => rpc<boolean>('is_tournament_staff', { p_tournament: tournamentId });

export async function getMyOrganizations(): Promise<Organization[]> {
  const { data: auth } = await supabase().auth.getUser();
  if (!auth.user) return [];
  const rows = await select<{ organizations: Organization }[]>(
    supabase().from('organization_members').select('organizations(*)').eq('user_id', auth.user.id),
  );
  return rows.map((r) => r.organizations);
}

export const getOrganizationBySlug = (slug: string) =>
  select<Organization>(supabase().from('organizations').select('*').eq('slug', slug).single());

export const getOrganizationTournaments = (organizationId: string) =>
  select<Tournament[]>(
    supabase().from('tournaments').select('*').eq('organization_id', organizationId).order('starts_on', { ascending: false }),
  );

// Not archived ones: their own directors can read them, but they aren't on offer.
export const getLiveTournaments = () =>
  select<Tournament[]>(
    supabase().from('tournaments').select('*').in('status', ['registration', 'live']).is('archived_at', null).order('starts_on').limit(50),
  );

// Organizations and tournaments ------------------------------------------

export const createOrganization = (name: string, slug: string) =>
  rpc<Organization>('create_organization', { p_name: name, p_slug: slug });

export const addOrganizationMember = (organizationId: string, email: string, role = 'director') =>
  rpc<void>('add_organization_member', { p_organization: organizationId, p_email: email, p_role: role });

export const createTournament = (organizationId: string, name: string, startsOn: string, courts: number) =>
  rpc<Tournament>('create_tournament', {
    p_organization: organizationId,
    p_name: name,
    p_starts_on: startsOn,
    p_court_count: courts,
  });

/**
 * A draft with everything filled in and one division, ready for Setup. On demo
 * sites organizationId may be null. Simple: free, no registration or texts.
 */
export const newTournament = (organizationId: string | null, simple = false) =>
  rpc<Tournament>(simple ? 'new_simple_tournament' : 'new_tournament', { p_organization: organizationId });

/** A team event: a free draft (no registration or payments) with one team division, ready for Setup. */
export const newTeamEvent = (organizationId: string | null) =>
  rpc<Tournament>('new_team_event', { p_organization: organizationId });

/** A new division with every setting of this one (not its teams). */
export const copyEvent = (eventId: string) => rpc<TournamentEvent>('copy_event', { p_event: eventId });

/** Practice tournaments: made-up teams who fit the division. */
export const addMockTeams = (eventId: string, count = 4) => rpc<number>('add_mock_teams', { p_event: eventId, p_count: count });

/** Practice team events: teams of two men and two women with made-up names. */
export const addMockRosters = (eventId: string, count = 4) =>
  rpc<number>('add_mock_rosters', { p_event: eventId, p_count: count });

export const setTournamentStatus = (tournamentId: string, status: TournamentStatus) =>
  rpc<Tournament>('set_tournament_status', { p_tournament: tournamentId, p_status: status });

export const setAutoAssign = (tournamentId: string, on: boolean) =>
  rpc<Tournament>('set_auto_assign', { p_tournament: tournamentId, p_on: on });

export const setCourtCount = (tournamentId: string, count: number) =>
  rpc<number>('set_court_count', { p_tournament: tournamentId, p_count: count });

/** Staff: sets (a data URL from shrinkImage) or removes (null) the tournament's image. Returns its new id. */
export const setTournamentImage = (tournamentId: string, dataUrl: string | null) =>
  rpc<string | null>('set_tournament_image', { p_tournament: tournamentId, p_data: dataUrl });

/** Staff: cancels it, posting `announcement` (and emailing it to its players). Refunds are left to send. */
export const cancelTournament = (tournamentId: string, announcement: string) =>
  rpc<Tournament>('cancel_tournament', { p_tournament: tournamentId, p_announcement: announcement });
/** The owner: deletes it for good. Only when nothing is on record (tournament_removal). */
export const deleteTournament = (tournamentId: string) => rpc<void>('delete_tournament', { p_tournament: tournamentId });
export const getTournamentRemoval = (tournamentId: string) =>
  rpc<TournamentRemoval>('tournament_removal', { p_tournament: tournamentId });
/** Whether the signed-in account is one of HyperTournaments' platform admins. */
export const isPlatformAdmin = () => rpc<boolean>('is_platform_admin', {});
/**
 * Platform admins: any tournament by name, organization, owner email, or id (or a link with one). Newest first.
 * `archived`: only the archive (newest archived first), or only the rest; all when omitted.
 */
export const getAdminTournaments = (query: string, archived: boolean | null = null) =>
  rpc<AdminTournament[]>('admin_tournaments', { p_query: query.trim() || null, p_archived: archived });
/** Platform admins: archive (hidden, kept whole) or restore any tournament. */
export const adminArchiveTournament = (tournamentId: string, archive: boolean) =>
  rpc<void>('admin_archive_tournament', { p_tournament: tournamentId, p_archive: archive });
/** Platform admins: deletes an abandoned tournament for good (`delete_problem` null). `name` must be its name, as a check. */
export const adminDeleteTournament = (tournamentId: string, name: string) =>
  rpc<void>('admin_delete_tournament', { p_tournament: tournamentId, p_name: name });
/** Anyone: an archived tournament's name, for its link, or null. */
export const getArchivedTournament = (tournamentId: string) =>
  rpc<ArchivedTournament | null>('archived_tournament', { p_tournament: tournamentId });
/** Staff: players the tournament owes money, by name. */
export const getRefundsDue = (tournamentId: string) => rpcAll<RefundDue>('refunds_due', { p_tournament: tournamentId });
/** Anyone: a cancelled tournament's name and announcement, or null. */
export const getCancelledTournament = (tournamentId: string) =>
  rpc<CancelledTournament | null>('cancelled_tournament', { p_tournament: tournamentId });

export async function updateTournament(id: string, changes: Partial<Tournament>) {
  await select(supabase().from('tournaments').update(changes).eq('id', id).select('id'));
}

// Events and teams ---------------------------------------------------------

export async function saveEvent(event: Partial<TournamentEvent> & { tournament_id: string }) {
  const { id, ...fields } = event;
  if (id) {
    // Only columns directors may update (see the access migration).
    const editable = Object.fromEntries(
      Object.entries(fields).filter(([key]) => key !== 'tournament_id' && key !== 'playoffs_seeded_at'),
    );
    return select<TournamentEvent>(supabase().from('events').update(editable).eq('id', id).select().single());
  }
  return select<TournamentEvent>(supabase().from('events').insert(fields).select().single());
}

export async function deleteEvent(id: string) {
  await select(supabase().from('events').delete().eq('id', id).select('id'));
}

/** Adds teams from lines like "Pat Davis / Sam Lee" or "Davis/Lee"; line order = seed order. All or none. */
export const addTeamsFromText = (eventId: string, text: string, firstSeed: number) =>
  rpc<number>('add_teams', { p_event: eventId, p_teams: pastedTeams(text), p_first_seed: firstSeed });

/** Team events: teams with their rosters (parsed from the pasted text by lib/teamRosters.ts), all or none. */
export const addTeamRosters = (eventId: string, teams: { name: string; players: RosterPlayer[] }[], firstSeed: number) =>
  rpc<number>('add_team_rosters', { p_event: eventId, p_teams: teams, p_first_seed: firstSeed });

/** Team events: a team's name and full roster (players left out come off the team). */
export const saveTeamRoster = (teamId: string, name: string, players: (RosterPlayer & { id?: string })[]) =>
  rpc<void>('save_team_roster', { p_team: teamId, p_name: name, p_players: players });

/** Team events: every team's players (the public sees "Pat D."; staff full names and genders). */
export const getTeamRosters = (tournamentId: string) => rpcAll<RosterEntry>('team_rosters', { p_tournament: tournamentId });

export async function deleteTeam(id: string) {
  await select(supabase().from('teams').delete().eq('id', id).select('id'));
}

export const generateMatches = (eventId: string) => rpc<number>('generate_matches', { p_event: eventId });
export const clearMatches = (eventId: string) => rpc<void>('clear_matches', { p_event: eventId });
/** Cancels pool matches not yet on court; the bracket seeds once the rest finish. */
export const endPoolPlay = (eventId: string) => rpc<number>('end_pool_play', { p_event: eventId });
/** Before seeding: change how many advance per pool; the bracket is rebuilt to match. */
export const setAdvancePerPool = (eventId: string, advance: number) =>
  rpc<number>('set_advance_per_pool', { p_event: eventId, p_advance: advance });
/** Before seeding: change how many teams go to the bracket; it's rebuilt to match. */
export const setBracketSize = (eventId: string, size: number) =>
  rpc<number>('set_bracket_size', { p_event: eventId, p_size: size });
/** Officially starts a division: its matches go on court, and teams not checked in get a text and a deadline. */
export const startEvent = (eventId: string) => rpc<StartedEvent>('start_event', { p_event: eventId });
/** Marks a finished division's results final: scores lock and it can go to DUPR. */
export const finalizeEvent = (eventId: string) => rpc<TournamentEvent>('finalize_event', { p_event: eventId });
/** Unlocks a final division so a result can be fixed. */
export const reopenEvent = (eventId: string) => rpc<TournamentEvent>('reopen_event', { p_event: eventId });
export const startBracket = (eventId: string) => rpc<void>('start_bracket', { p_event: eventId });
/** Pool play reviewed and final: seeds the bracket, held until startBracket. */
export const finalizePoolPlay = (eventId: string) => rpc<void>('finalize_pool_play', { p_event: eventId });
export const resetBracket = (eventId: string) => rpc<number>('reset_bracket', { p_event: eventId });
export const resumePoolPlay = (eventId: string) => rpc<number>('resume_pool_play', { p_event: eventId });
export const placeTeamInPool = (teamId: string, pool: number) =>
  rpc<number>('place_team_in_pool', { p_team: teamId, p_pool: pool });
export const swapPoolTeams = (eventId: string, teamA: string, teamB: string) =>
  rpc<void>('swap_pool_teams', { p_event: eventId, p_team_a: teamA, p_team_b: teamB });
export const setTeamSeed = (teamId: string, seed: number) => rpc<void>('set_team_seed', { p_team: teamId, p_seed: seed });
export const swapBracketTeams = (eventId: string, teamA: string, teamB: string) =>
  rpc<void>('swap_bracket_teams', { p_event: eventId, p_team_a: teamA, p_team_b: teamB });
export const checkInTeam = (teamId: string, checkedIn = true) =>
  rpc<Team>('check_in_team', { p_team: teamId, p_checked_in: checkedIn });

// Courts and matches -------------------------------------------------------

export const confirmOnCourt = (matchId: string) => rpc('confirm_on_court', { p_match: matchId });
export const reportScore = (matchId: string, games: [number, number][]) =>
  rpc('report_score', { p_match: matchId, p_games: games });
export const correctScore = (matchId: string, games: [number, number][]) =>
  rpc('correct_score', { p_match: matchId, p_games: games });
/** A team match's games so far; finishes the match once they decide it. */
export const saveGameScores = (matchId: string, games: [number, number][]) =>
  rpc('save_game_scores', { p_match: matchId, p_games: games });
/** Staff: who plays each game for one team in a team match (null clears it). */
export const setLineup = (matchId: string, teamId: string, lineup: string[][] | null) =>
  rpc<{ lineups: Lineups | null }>('set_lineup', { p_match: matchId, p_team: teamId, p_lineup: lineup });
export const forfeitMatch = (matchId: string, winnerTeamId: string) =>
  rpc('forfeit_match', { p_match: matchId, p_winner_team: winnerTeamId });
export const requeueMatch = (matchId: string, absentTeamId: string | null, hold = false) =>
  rpc('requeue_match', { p_match: matchId, p_absent_team: absentTeamId, p_hold: hold });
export const reopenMatch = (matchId: string) => rpc('reopen_match', { p_match: matchId });
export const cancelMatch = (matchId: string) => rpc('cancel_match', { p_match: matchId });
export const setCourtPaused = (courtId: string, paused: boolean) =>
  rpc('set_court_out_of_service', { p_court: courtId, p_out_of_service: paused });
export const assignMatchToCourt = (matchId: string, courtId: string) =>
  rpc('assign_match_to_court', { p_match: matchId, p_court: courtId });
export const moveMatchToCourt = (matchId: string, courtId: string) =>
  rpc('move_match_to_court', { p_match: matchId, p_court: courtId });
export const moveInQueue = (matchId: string, beforeMatchId: string | null) =>
  rpc('move_in_queue', { p_match: matchId, p_before_match: beforeMatchId });
export const holdMatch = (matchId: string, hold: boolean) => rpc('hold_match', { p_match: matchId, p_hold: hold });
export const rebuildQueue = (tournamentId: string) => rpc('rebuild_queue', { p_tournament: tournamentId });
export const assignCourtsNow = (tournamentId: string) => rpc<number>('assign_courts', { p_tournament: tournamentId });

// Registration ---------------------------------------------------------------

export const startRegistration = (tournamentId: string, f: RegistrationForm) =>
  rpc<{ registration_id: string; amount_cents: number; status: 'pending' | 'paid' | 'waitlisted'; waitlisted: string[] }>('start_registration', {
    p_tournament: tournamentId,
    p_player: f.player,
    p_entries: f.entries,
  });

export const getRegistration = (id: string) => rpc<RegistrationView | null>('get_registration', { p_registration: id });

export const getRegistrations = (tournamentId: string) =>
  selectAll<RegistrationRow>((from, to) =>
    supabase()
      .from('registration_details')
      .select('*')
      .eq('tournament_id', tournamentId)
      .order('created_at', { ascending: false })
      .order('registration_id')
      .range(from, to),
  );

export const pairRegistrations = (eventId: string, a: string, b: string) =>
  rpc('pair_registrations', { p_event: eventId, p_registration_a: a, p_registration_b: b });
/** Staff: whether this email has an account to add, with a name and ratings to recognize them. */
export const findPlayerAccount = (tournamentId: string, email: string) =>
  rpc<PlayerAccountMatch>('find_player_account', { p_tournament: tournamentId, p_email: email });
/** Staff: register an account's player from their profile. */
export const addPlayerByEmail = (
  tournamentId: string,
  email: string,
  entries: { event_id: string; partner_name: string; partner_email: string }[],
  options: { waiver_accepted: boolean; send_pay_link: boolean },
) =>
  rpc<{ registration_id: string; amount_cents: number; status: 'pending' | 'paid' | 'waitlisted' }>('add_player_by_email', {
    p_tournament: tournamentId,
    p_email: email,
    p_entries: entries,
    p_options: options,
  });

// Partner list ------------------------------------------------------------------

export const getPartnerList = (tournamentId: string) => rpc<PartnerPost[]>('partner_list', { p_tournament: tournamentId });
export const postPartnerListing = (eventId: string, post: PartnerPostForm) =>
  rpc<{ id: string; updated: boolean }>('post_partner_listing', { p_event: eventId, p_post: post });
export const askPartner = (postId: string, from: PartnerAskForm) =>
  rpc<{ first_name: string }>('ask_partner', { p_post: postId, p_from: from });
export const getPartnerPost = (token: string) => rpc<PartnerPostManage | null>('get_partner_post', { p_token: token });
export const removePartnerPost = (token: string) => rpc<void>('remove_partner_post', { p_token: token });
/** Directors: take a post off the list. */
export const staffRemovePartnerPost = (postId: string) => rpc<void>('staff_remove_partner_post', { p_post: postId });
/** A player names a partner for an entry that has none; the team forms once both have named each other. */
export const setEntryPartner = (registrationId: string, eventId: string, name: string, email: string) =>
  rpc<{ team_id: string | null; team_name: string | null }>('set_entry_partner', {
    p_registration: registrationId,
    p_event: eventId,
    p_name: name,
    p_email: email,
  });

/** Admin: give a waitlisted player the spot; they get a text and email with a pay link. */
export const offerWaitlistSpot = (registrationId: string, eventId: string) =>
  rpc<{ registration_id: string; amount_cents: number; status: string }>('offer_waitlist_spot', {
    p_registration: registrationId,
    p_event: eventId,
  });
export const removeWaitlistEntry = (registrationId: string, eventId: string) =>
  rpc<void>('remove_waitlist_entry', { p_registration: registrationId, p_event: eventId });

// Money and withdrawals ---------------------------------------------------------

/** Admin: each registrant's ledger, balance and withdrawals. */
/** What Stripe reported about the tournament's payments (staff), newest first. */
export async function getStripeNotices(tournamentId: string): Promise<StripeNotice[]> {
  const rows = await select<(Omit<StripeNotice, 'player_name'> & { players: { first_name: string; last_name: string } | null })[]>(
    supabase()
      .from('stripe_notices')
      .select('*, players(first_name, last_name)')
      .eq('tournament_id', tournamentId)
      .order('created_at', { ascending: false })
      .limit(200),
  );
  return rows.map(({ players, ...n }) => ({ ...n, player_name: players ? `${players.first_name} ${players.last_name}` : null }));
}

/** Staff: dismiss a payment or refund notice once it's dealt with. */
export const resolveStripeNotice = (id: number) => rpc<void>('resolve_stripe_notice', { p_notice: id });

/** The signed-in player's registrations, with what they've paid and are owed. */
export const getMyRegistrations = () => rpc<MyRegistration[]>('my_registrations', {});

export async function getMoney(tournamentId: string) {
  const [balances, ledger, withdrawals] = await Promise.all([
    selectAll<PlayerBalance>((from, to) =>
      supabase().from('player_balances').select('*').eq('tournament_id', tournamentId).order('player_id').range(from, to),
    ),
    selectAll<LedgerEntry>((from, to) =>
      supabase().from('ledger_entries').select('*').eq('tournament_id', tournamentId).order('id').range(from, to),
    ),
    selectAll<WithdrawalRow>((from, to) =>
      supabase().from('withdrawal_details').select('*').eq('tournament_id', tournamentId).order('id').range(from, to),
    ),
  ]);
  return { balances, ledger, withdrawals, notices: await getStripeNotices(tournamentId) };
}

/** Withdraw from one event, or all of them (null). The player (with their registration link) or an admin. */
export const withdrawRegistration = (registrationId: string, eventId: string | null) =>
  rpc<{ credit_cents: number; withdrawn: string[] }>('withdraw_registration', {
    p_registration: registrationId,
    p_event: eventId,
  });

/** Admin: move an entry (and its team) to another division. */
export const moveRegistrationEntry = (registrationId: string, fromEventId: string, toEventId: string) =>
  rpc<void>('move_registration_entry', { p_registration: registrationId, p_from_event: fromEventId, p_to_event: toEventId });

/** Admin: a payment at the desk, a refund, a fee kept, or a credit. `cents` is positive. */
export const recordLedgerEntry = (
  tournamentId: string,
  playerId: string,
  kind: 'payment' | 'refund' | 'fee' | 'credit',
  cents: number,
  method: PaymentMethod | null,
  note: string | null,
) =>
  rpc<LedgerEntry>('record_ledger_entry', {
    p_tournament: tournamentId,
    p_player: playerId,
    p_kind: kind,
    p_amount_cents: cents,
    p_method: method,
    p_note: note,
  });

/** Per division: spots left (null = no limit) and whether new entries join the waitlist. */
export const getRegistrationAvailability = (tournamentId: string) =>
  rpc<{ event_id: string; spots_left: number | null; full: boolean }[]>('registration_availability', { p_tournament: tournamentId });
/** How much a discount code takes off an amount; `problem` says why it can't be used. */
export const checkDiscountCode = (tournamentId: string, code: string, amountCents: number) =>
  rpc<{ code: string | null; cents: number; problem: string | null }>('check_discount_code', {
    p_tournament: tournamentId,
    p_code: code,
    p_amount_cents: amountCents,
  });
// Registration questions -------------------------------------------------------

export const getRegistrationQuestions = (tournamentId: string) =>
  select<RegistrationQuestion[]>(
    supabase().from('registration_questions').select('*').eq('tournament_id', tournamentId).order('sort_order').order('created_at'),
  );

/** Admin: add a question (no id) or change one. */
export function saveRegistrationQuestion(q: Omit<RegistrationQuestion, 'id'> & { id?: string }) {
  const { id, tournament_id, ...fields } = q;
  const table = supabase().from('registration_questions');
  return select<RegistrationQuestion>(
    (id ? table.update(fields).eq('id', id) : table.insert({ tournament_id, ...fields })).select().single(),
  );
}

export async function deleteRegistrationQuestion(id: string) {
  await select(supabase().from('registration_questions').delete().eq('id', id).select('id'));
}

/** Admin: every registration's answers in a tournament. */
export async function getRegistrationAnswers(tournamentId: string) {
  const rows = await selectAll<RegistrationAnswer & { registrations: unknown }>((from, to) =>
    supabase()
      .from('registration_answers')
      .select('registration_id, question_id, answer, registrations!inner(tournament_id)')
      .eq('registrations.tournament_id', tournamentId)
      .order('registration_id')
      .range(from, to),
  );
  return rows.map(({ registration_id, question_id, answer }) => ({ registration_id, question_id, answer }));
}

/** The events where a partner already paid this email's entry. */
export const getPartnerPaidEvents = async (tournamentId: string, email: string) =>
  (await rpc<{ event_id: string }[]>('partner_paid_events', { p_tournament: tournamentId, p_email: email })).map((r) => r.event_id);

export const getDiscountCodes = (tournamentId: string) =>
  select<DiscountCode[]>(supabase().from('discount_codes').select('*').eq('tournament_id', tournamentId).order('code'));
export async function addDiscountCode(code: Omit<DiscountCode, 'id'>) {
  await select(supabase().from('discount_codes').insert(code).select('id'));
}
export async function deleteDiscountCode(id: string) {
  await select(supabase().from('discount_codes').delete().eq('id', id).select('id'));
}

// Tournament listings (sign-ups on other sites) --------------------------------

/** Listings that haven't ended by `today` (the viewer's date), in one state or all of them. */
export function getListings(state: string | null, today: string, limit = 200) {
  let query = supabase().from('tournament_listings').select('*').gte('last_day', today);
  if (state) query = query.eq('state', state);
  return select<TournamentListing[]>(query.order('starts_on').order('name').limit(limit));
}

export const getListing = (id: string) =>
  select<TournamentListing>(supabase().from('tournament_listings').select('*').eq('id', id).single());

/** Posts a new listing (the caller becomes its poster) or updates one of theirs. */
export function saveListing(id: string | null, fields: ListingFields) {
  const table = supabase().from('tournament_listings');
  return select<TournamentListing>((id ? table.update(fields).eq('id', id) : table.insert(fields)).select().single());
}

/** The poster: sets (a data URL from shrinkImage) or removes (null) the listing's image. Returns its new id. */
export const setListingImage = (listingId: string, dataUrl: string | null) =>
  rpc<string | null>('set_listing_image', { p_listing: listingId, p_data: dataUrl });

export async function deleteListing(id: string) {
  await select(supabase().from('tournament_listings').delete().eq('id', id).select('id'));
}

// Platform fees ----------------------------------------------------------------

export const getPlatformPricing = () => rpc<PlatformPricing>('platform_pricing', {});
export const getTournamentFees = (tournamentId: string) => rpc<TournamentFees>('tournament_fees', { p_tournament: tournamentId });
export const getTournamentFinance = (tournamentId: string) =>
  rpc<TournamentFinance>('tournament_finance', { p_tournament: tournamentId });
export const getCardRefundPlan = (tournamentId: string, playerId: string) =>
  rpc<CardRefundPlan>('card_refund_plan', { p_tournament: tournamentId, p_player: playerId });
/** Refunds to the player's card (newest payments first), keeping keepCents as the refund fee. */
export async function refundPlayerToCard(tournamentId: string, playerId: string, amountCents: number, keepCents: number) {
  await postJson('/api/refunds', { tournamentId, playerId, amountCents, keepCents }, { signedIn: true });
}
export const getPaymentsStatus = (tournamentId: string) => rpc<PaymentsStatus>('payments_status', { p_tournament: tournamentId });
/** The owner: where to go to connect (or finish connecting) their Stripe account. */
export async function connectPayments(tournamentId: string) {
  const { url } = await postJson<{ url?: string }>('/api/connect/onboard', { tournamentId }, { signedIn: true });
  if (!url) throw new Error('Could not connect Stripe');
  return url;
}

/** Owner or admin: the organization's Stripe balance, held until they pay it out. */
export const getPayoutBalance = (tournamentId: string) =>
  postJson<PayoutBalance>('/api/connect/payout', { tournamentId }, { signedIn: true });
/** Owner or admin: pay the whole available balance out to their bank. Returns the amount. */
export async function payOutBalance(tournamentId: string) {
  const { paid_cents } = await postJson<{ paid_cents: number }>('/api/connect/payout', { tournamentId, payout: true }, { signedIn: true });
  return paid_cents;
}

// Sharing with other admins and court monitors -------------------------------

/** 'admin', 'monitor' or null for the signed-in user. */
export const getMyRole = (tournamentId: string) =>
  rpc<StaffRole | null>('my_tournament_role', { p_tournament: tournamentId });
export const getSelfCheckin = (tournamentId: string) => rpc<string | null>('get_self_checkin', { p_tournament: tournamentId });
export const setSelfCheckin = (tournamentId: string, on: boolean) =>
  rpc<string | null>('set_self_checkin', { p_tournament: tournamentId, p_on: on });
/** The link's tournament (null when it's off); `staff`: the caller can find and check in anyone. */
export const getSelfCheckinInfo = (code: string) =>
  rpc<{ tournament_id: string; tournament_name: string; staff: boolean } | null>('self_checkin_info', { p_code: code });
export const searchSelfCheckin = (code: string, query: string) =>
  rpc<SelfCheckinPlayer[]>('self_checkin_search', { p_code: code, p_query: query });
/** Signed in: the caller's teams in this tournament (their players, or under their email). */
export const getMyTeams = async (tournamentId: string) =>
  (await rpc<string[] | null>('my_teams', { p_tournament: tournamentId })) ?? [];
export const getMySelfCheckin = (code: string) => rpc<SelfCheckinPlayer[]>('my_self_checkin', { p_code: code });
export const selfCheckIn = (code: string, playerId: string, checkedIn = true) =>
  rpc<void>('self_check_in', { p_code: code, p_player: playerId, p_checked_in: checkedIn });
export const mergeEvents = (fromEventId: string, intoEventId: string) =>
  rpc<number>('merge_events', { p_from: fromEventId, p_into: intoEventId });
export const unmergeEvent = (sourceEventId: string) => rpc<void>('unmerge_event', { p_source: sourceEventId });
export const getEventMerges = (eventIds: string[]) =>
  select<EventMerge[]>(
    supabase().from('event_merges').select('source_event_id, into_event_id, source_name').in('into_event_id', eventIds),
  );
export const getMyProfile = async () => mapProfile(await rpc<Record<string, unknown> | null>('get_my_profile', {}));
export const saveMyProfile = async (profile: PlayerProfile) =>
  mapProfile(await rpc<Record<string, unknown> | null>('save_my_profile', { p_profile: profile }));
export const getMyDupr = () => rpc<DuprLink | null>('get_my_dupr', {});
export const disconnectMyDupr = () => rpc<null>('disconnect_my_dupr', {});
export const getMyTournaments = () => rpc<MyTournament[]>('my_tournaments', {});
export const getNotificationSettings = () => rpc<NotificationSettings | null>('my_notification_settings', {});
export const saveNotificationSettings = (settings: NotificationSettings) =>
  rpc<NotificationSettings>('save_notification_settings', { p_settings: settings });
export const getTournamentTeam = (tournamentId: string) =>
  rpc<StaffMember[]>('tournament_team', { p_tournament: tournamentId });
/** Returns 'added', or 'invited' when they don't have an account yet. */
export const addTournamentStaff = (tournamentId: string, email: string, role: StaffRole) =>
  rpc<'added' | 'invited'>('add_tournament_staff', { p_tournament: tournamentId, p_email: email, p_role: role });
export const removeTournamentStaff = (tournamentId: string, email: string) =>
  rpc<void>('remove_tournament_staff', { p_tournament: tournamentId, p_email: email });
/** After sign-in: invites sent to this email become access. */
export const claimStaffInvites = () => rpc<number>('claim_staff_invites', {});

// Score links and texts ------------------------------------------------------

export const getMatchByCode = (code: string) => rpc<CodeMatch | null>('get_match_by_code', { p_code: code });
export const confirmOnCourtByCode = (code: string) => rpc('confirm_on_court_by_code', { p_code: code });
export const reportScoreByCode = (code: string, games: [number, number][]) =>
  rpc('report_score_by_code', { p_code: code, p_games: games });

export const getTextLog = (tournamentId: string) =>
  select<TextLogRow[]>(
    supabase()
      .from('notification_log')
      .select('*')
      .eq('tournament_id', tournamentId)
      .order('id', { ascending: false })
      .limit(300),
  );

// Check-in desk, rosters, swaps and messages ---------------------------------

export const getCheckinRoster = (tournamentId: string) =>
  selectAll<CheckinPlayer>((from, to) =>
    supabase()
      .from('checkin_roster')
      .select('*')
      .eq('tournament_id', tournamentId)
      .order('last_name')
      .order('first_name')
      .order('player_id')
      .range(from, to),
  );

export const getDivisionCheckin = (tournamentId: string) =>
  select<DivisionCheckin[]>(supabase().from('division_checkin').select('*').eq('tournament_id', tournamentId).order('sort_order'));

export const getTeamRoster = (tournamentId: string) =>
  selectAll<TeamRosterRow>((from, to) =>
    supabase()
      .from('team_roster')
      .select('*')
      .eq('tournament_id', tournamentId)
      .order('event_sort_order')
      .order('seed')
      .order('name')
      .order('team_id')
      .range(from, to),
  );

export const checkInPlayer = (tournamentId: string, playerId: string, checkedIn = true) =>
  rpc('check_in_player', { p_tournament: tournamentId, p_player: playerId, p_checked_in: checkedIn });

/** Basic tournaments: turn check-in on (before play starts) or off (everyone is checked in). */
export const setBasicCheckin = (tournamentId: string, on: boolean) =>
  rpc('set_basic_checkin', { p_tournament: tournamentId, p_on: on });

export const withdrawTeam = (teamId: string) => rpc<number>('withdraw_team', { p_team: teamId });
export const reinstateTeam = (teamId: string) => rpc<number>('reinstate_team', { p_team: teamId });

export const substitutePlayer = (teamId: string, oldPlayerId: string, p: { first_name: string; last_name: string; phone?: string; email?: string }) =>
  rpc('substitute_player', {
    p_team: teamId,
    p_old_player: oldPlayerId,
    p_first_name: p.first_name,
    p_last_name: p.last_name,
    p_phone: p.phone ?? null,
    p_email: p.email ?? null,
  });

export const replaceTeam = (oldTeamId: string, newTeamId: string) =>
  rpc('replace_team', { p_old_team: oldTeamId, p_new_team: newTeamId });

export async function renameTeam(teamId: string, name: string) {
  await select(supabase().from('teams').update({ name }).eq('id', teamId).select('id'));
}

export async function updatePlayer(
  playerId: string,
  changes: {
    first_name?: string;
    last_name?: string;
    phone?: string | null;
    email?: string | null;
    sms_opt_in?: boolean;
    self_rating?: number | null;
  },
) {
  await select(supabase().from('players').update(changes).eq('id', playerId).select('id'));
}

// Demo ------------------------------------------------------------------------

/** A practice tournament with four divisions; returns its id. */
export const createDemoTournament = (arrived = true) => rpc<string>('create_demo_tournament', { p_arrived: arrived });
/** Plays a demo tournament forward; returns its new "now". */
export const advanceDemo = (tournamentId: string, minutes: number) =>
  rpc<string>('advance_demo', { p_tournament: tournamentId, p_minutes: minutes });
export const getDemoInbox = (teamId: string) => rpc<DemoText[]>('demo_inbox', { p_team: teamId });

// DUPR -----------------------------------------------------------------------

export const getDivisionEligibility = (tournamentId: string) =>
  rpcAll<EligibilityRow>('division_eligibility', { p_tournament: tournamentId });
/** Made-up ratings, for practice tournaments. Real ones come from DUPR (refreshDuprRatings). */
export const importDuprRatings = (
  tournamentId: string,
  list: { dupr_id?: string; player_id?: string; doubles?: number; singles?: number }[],
) => rpc<RatingsImport>('import_dupr_ratings', { p_tournament: tournamentId, p_rows: list });
export const getDuprRefreshList = (tournamentId: string) =>
  rpcAll<DuprRefreshPlayer>('dupr_refresh_list', { p_tournament: tournamentId });
export const getEntryEligibility = (tournamentId: string) =>
  rpcAll<EntryEligibilityRow>('entry_eligibility', { p_tournament: tournamentId });
export const getTeamMoveOptions = (teamId: string) => rpcAll<TeamMoveOption>('team_move_options', { p_team: teamId });
/** Moves a team to another division; returns what's wrong with it there and any schedules cleared. */
export const moveTeam = (teamId: string, toEventId: string) =>
  rpc<{ problems: string[]; cleared: string[] }>('move_team', { p_team: teamId, p_to_event: toEventId });
export const getDuprResults = (tournamentId: string) => rpcAll<DuprResultRow>('dupr_results', { p_tournament: tournamentId });
/** Players: this finished match's score is wrong. The directors look at it. */
export const reportWrongScore = (matchId: string, reason: string) =>
  rpc<null>('report_wrong_score', { p_match: matchId, p_reason: reason });
export const getMyScoreReports = (matchId: string) => rpc<MyScoreReports>('my_score_reports', { p_match: matchId });
/** Staff: scores players reported as wrong, still to look at. */
export const getOpenDisputes = (tournamentId: string) => rpcAll<OpenDispute>('open_disputes', { p_tournament: tournamentId });
/** Staff: the score was right. Changing the score closes its reports by itself. */
export const closeDispute = (disputeId: string, note: string) =>
  rpc<null>('close_dispute', { p_dispute: disputeId, p_note: note || null });
export const markDuprExported = (tournamentId: string, matchIds: string[], exported = true) =>
  rpc<number>('mark_dupr_exported', { p_tournament: tournamentId, p_matches: matchIds, p_exported: exported });

/** Staff: a message to every player entered in these divisions (null: the whole tournament), optionally with their start times. */
export const sendDivisionMessage = (
  tournamentId: string,
  eventIds: string[] | null,
  body: string,
  via: ('sms' | 'email')[],
  subject: string | undefined,
  startTimes: boolean,
) =>
  rpc<number>('send_division_message', {
    p_tournament: tournamentId,
    p_events: eventIds,
    p_body: body,
    p_via: via,
    p_subject: subject ?? null,
    p_start_times: startTimes,
  });

/** Staff: a short alert to everyone in these divisions, on their phones and the division's pages. Returns the players alerted. */
export const sendDivisionAlert = (tournamentId: string, eventIds: string[], body: string) =>
  rpc<number>('send_division_alert', { p_tournament: tournamentId, p_events: eventIds, p_body: body });
export const clearDivisionAlert = (eventId: string) => rpc<null>('clear_division_alert', { p_event: eventId });

export const sendMessage = (
  tournamentId: string,
  scope: MessageScope,
  target: string | null,
  body: string,
  via: ('sms' | 'email')[],
  subject?: string,
) =>
  rpc<number>('send_message', {
    p_tournament: tournamentId,
    p_scope: scope,
    p_target: target,
    p_body: body,
    p_via: via,
    p_subject: subject ?? null,
  });

/**
 * Setup's court list, top to bottom: an id renames that court, no id adds one.
 * Courts left out are removed. Names can trade places. Returns the court count.
 */
export const setCourts = (tournamentId: string, courts: { id: string | null; name: string }[]) =>
  rpc<number>('set_courts', { p_tournament: tournamentId, p_courts: courts });

export async function renameCourt(courtId: string, name: string) {
  await select(supabase().from('courts').update({ name }).eq('id', courtId).select('id'));
}

export async function setCourtStream(courtId: string, url: string | null) {
  await select(supabase().from('courts').update({ stream_url: url || null }).eq('id', courtId).select('id'));
}

/** 1 = the Main championship court, 2 = the next, ...; null = an ordinary court. */
export async function setCourtChampionshipRank(courtId: string, rank: number | null) {
  await select(supabase().from('courts').update({ championship_rank: rank }).eq('id', courtId).select('id'));
}

// Match alerts --------------------------------------------------------------------

export const savePushSubscription = (endpoint: string, p256dh: string, auth: string) =>
  rpc<void>('save_push_subscription', { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth });
export const deletePushSubscription = (endpoint: string) => rpc<void>('delete_push_subscription', { p_endpoint: endpoint });
/** A test alert to the signed-in account's phones; returns how many got it. */
export async function sendTestPush() {
  const { sent } = await postJson<{ sent?: number }>('/api/push/test', undefined, { signedIn: true });
  return sent ?? 0;
}

// Account ---------------------------------------------------------------------

/** Deletes the signed-in account (see public.delete_my_account), then signs out. */
export async function deleteMyAccount() {
  await postJson('/api/account/delete', undefined, { signedIn: true });
  await supabase().auth.signOut();
}
