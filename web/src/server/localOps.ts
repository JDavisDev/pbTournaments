// Server side of local mode: one handler per function in src/lib/remoteApi.ts,
// running the same SQL against the local database as the signed-in user, plus
// local sign-in and demo tools.
import type { Transaction } from '@electric-sql/pglite';
import { randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { mapProfile } from '@/lib/profileTypes';
import { pastedTeams } from '@/lib/teamText';
import type { RegistrationForm } from '@/lib/types';
import { runAs } from './localDb';
import type { PushTarget } from './push';
import type { RefundPlan } from './refunds';

type Row = Record<string, unknown>;
type Op = (tx: Transaction, ...args: never[]) => Promise<unknown>;

async function all<T = Row>(tx: Transaction, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await tx.query<T>(sql, params)).rows;
}

async function one<T = Row>(tx: Transaction, sql: string, params: unknown[] = []): Promise<T> {
  const rows = await all<T>(tx, sql, params);
  if (rows.length === 0) throw new Error('Not found');
  return rows[0];
}

/** `update table set a = $2, b = $3 where id = $1` for the allowed columns present in changes. */
async function updateColumns(tx: Transaction, table: string, id: string, changes: Row, allowed: string[]) {
  const columns = allowed.filter((c) => c in changes);
  if (columns.length === 0) return one(tx, `select * from public.${table} where id = $1`, [id]);
  const sets = columns.map((c, i) => `${c} = $${i + 2}`).join(', ');
  return one(tx, `update public.${table} set ${sets} where id = $1 returning *`, [id, ...columns.map((c) => changes[c])]);
}

const EVENT_COLUMNS = [
  'name',
  'kind',
  'format',
  'pool_count',
  'advance_per_pool',
  'games_to',
  'best_of',
  'point_cap',
  'playoff_games_to',
  'playoff_best_of',
  'playoff_point_cap',
  'gender',
  'min_age',
  'max_age',
  'age_basis',
  'skill_rule',
  'skill_level',
  'skill_level_to',
  'rating_source',
  'allow_play_up',
  'max_teams',
  'partner_required',
  'pool_match_minutes',
  'bracket_match_minutes',
  'gold_match_minutes',
  'bronze_match_minutes',
  'court_ids',
  'rating_tolerance',
  'play_up_limit',
  'require_dupr_id',
  'dupr_plus',
  'dupr_rated',
  'included_in_registration',
  'player_notes',
  'timeouts_per_game',
  'timeout_minutes',
  'team_rating_max',
  'team_age_min',
  'max_rounds',
  'round_robin_times',
  'round_robin_back_to_back',
  'pool_play',
  'bracket_size',
  'bracket_type',
  'third_place_match',
  'grand_final_reset',
  'confirm_seeds',
  'round_formats',
  'not_before',
  'sort_order',
  'team_games',
  'tiebreaker_to',
];

const LISTING_COLUMNS = ['name', 'starts_on', 'ends_on', 'venue', 'city', 'state', 'signup_url', 'refund_policy', 'price_cents'];

const games = (g: unknown) => JSON.stringify(g);

/** jsonb columns go to the database as JSON text. */
const jsonColumns = (changes: Row, keys: string[]) =>
  Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, keys.includes(k) ? JSON.stringify(v) : v]));

/** Same names and results as src/lib/remoteApi.ts. */
const ops: Record<string, Op> = {
  getTournament: (tx, id: string) => one(tx, 'select * from public.tournaments where id = $1', [id]),
  getEvents: (tx, id: string) => all(tx, 'select * from public.events where tournament_id = $1 order by sort_order', [id]),
  getTeams: (tx, id: string) => all(tx, 'select * from public.teams where tournament_id = $1 order by seed, name', [id]),
  getCourtBoard: (tx, id: string) =>
    all(tx, 'select * from public.court_board where tournament_id = $1 order by sort_order, court_name', [id]),
  getQueue: (tx, id: string) => all(tx, 'select * from public.up_next($1)', [id]),
  getChampionshipHolds: (tx, id: string) => all(tx, 'select * from public.championship_holds($1)', [id]),
  getMatches: (tx, id: string, since?: string | null) =>
    all(
      tx,
      `select * from public.match_details where tournament_id = $1 and ($2::timestamptz is null or updated_at > $2)
       order by queue_seq, id`,
      [id, since ?? null],
    ),
  getStandings: (tx, id: string) =>
    all(tx, 'select * from public.standings where tournament_id = $1 order by pool, pool_rank', [id]),
  isStaff: async (tx, id: string) => (await one<{ v: boolean }>(tx, 'select public.is_tournament_staff($1) as v', [id])).v,
  getMyOrganizations: (tx) =>
    all(
      tx,
      `select o.* from public.organization_members m join public.organizations o on o.id = m.organization_id
       where m.user_id = auth.uid() order by o.name`,
    ),
  getOrganizationBySlug: (tx, slug: string) => one(tx, 'select * from public.organizations where slug = $1', [slug]),
  getOrganizationTournaments: (tx, id: string) =>
    all(tx, 'select * from public.tournaments where organization_id = $1 order by starts_on desc', [id]),
  getLiveTournaments: (tx) =>
    all(tx, `select * from public.tournaments where status in ('registration', 'live') and archived_at is null order by starts_on limit 50`),

  createOrganization: (tx, name: string, slug: string) =>
    one(tx, 'select * from public.create_organization($1, $2)', [name, slug]),
  addOrganizationMember: (tx, org: string, email: string, role = 'director') =>
    tx.query('select public.add_organization_member($1, $2, $3)', [org, email, role]).then(() => null),
  createTournament: (tx, org: string, name: string, startsOn: string, courts: number) =>
    one(tx, 'select * from public.create_tournament($1, $2, $3, $4)', [org, name, startsOn, courts]),
  newTournament: (tx, org: string | null, simple = false) =>
    one(tx, `select * from public.${simple ? 'new_simple_tournament' : 'new_tournament'}($1)`, [org]),
  newTeamEvent: (tx, org: string | null) => one(tx, 'select * from public.new_team_event($1)', [org]),
  copyEvent: (tx, id: string) => one(tx, 'select * from public.copy_event($1)', [id]),
  addMockRosters: async (tx, id: string, count = 4) =>
    (await one<{ n: number }>(tx, 'select public.add_mock_rosters($1, $2) as n', [id, count])).n,
  addTeamRosters: async (tx, eventId: string, teams: unknown, firstSeed: number) =>
    (await one<{ n: number }>(tx, 'select public.add_team_rosters($1, $2::jsonb, $3) as n', [eventId, JSON.stringify(teams), firstSeed])).n,
  saveTeamRoster: (tx, teamId: string, name: string, players: unknown) =>
    tx.query('select public.save_team_roster($1, $2, $3::jsonb)', [teamId, name, JSON.stringify(players)]).then(() => null),
  getTeamRosters: (tx, id: string) => all(tx, 'select * from public.team_rosters($1)', [id]),
  saveGameScores: (tx, id: string, g: unknown) => one(tx, 'select * from public.save_game_scores($1, $2::jsonb)', [id, games(g)]),
  setLineup: (tx, id: string, team: string, lineup: unknown) =>
    one(tx, 'select * from public.set_lineup($1, $2, $3::jsonb)', [id, team, lineup === null ? null : JSON.stringify(lineup)]),
  addMockTeams: async (tx, id: string, count = 4) =>
    (await one<{ n: number }>(tx, 'select public.add_mock_teams($1, $2) as n', [id, count])).n,
  setTournamentStatus: (tx, id: string, status: string) =>
    one(tx, 'select * from public.set_tournament_status($1, $2::public.tournament_status)', [id, status]),
  cancelTournament: (tx, id: string, announcement: string) =>
    one(tx, 'select * from public.cancel_tournament($1, $2)', [id, announcement]),
  deleteTournament: (tx, id: string) => tx.query('select public.delete_tournament($1)', [id]).then(() => null),
  getTournamentRemoval: async (tx, id: string) => (await one<{ r: unknown }>(tx, 'select public.tournament_removal($1) as r', [id])).r,
  isPlatformAdmin: async (tx) => (await one<{ v: boolean }>(tx, 'select public.is_platform_admin() as v')).v,
  getAdminTournaments: (tx, query: string, archived: boolean | null = null) =>
    all(tx, 'select * from public.admin_tournaments($1, $2)', [query.trim() || null, archived]),
  adminArchiveTournament: (tx, id: string, archive: boolean) =>
    tx.query('select public.admin_archive_tournament($1, $2)', [id, archive]).then(() => null),
  adminDeleteTournament: (tx, id: string, name: string) =>
    tx.query('select public.admin_delete_tournament($1, $2)', [id, name]).then(() => null),
  getArchivedTournament: async (tx, id: string) =>
    (await one<{ t: unknown }>(tx, 'select public.archived_tournament($1) as t', [id])).t,
  getRefundsDue: (tx, id: string) => all(tx, 'select * from public.refunds_due($1)', [id]),
  getCancelledTournament: async (tx, id: string) =>
    (await one<{ r: unknown }>(tx, 'select public.cancelled_tournament($1) as r', [id])).r,
  setAutoAssign: (tx, id: string, on: boolean) => one(tx, 'select * from public.set_auto_assign($1, $2)', [id, on]),
  setCourtCount: async (tx, id: string, count: number) =>
    (await one<{ n: number }>(tx, 'select public.set_court_count($1, $2) as n', [id, count])).n,
  setTournamentImage: async (tx, id: string, data: string | null) =>
    (await one<{ v: string | null }>(tx, 'select public.set_tournament_image($1, $2) as v', [id, data])).v,
  updateTournament: (tx, id: string, changes: Row) =>
    updateColumns(tx, 'tournaments', id, jsonColumns(changes, ['price_schedule', 'tv_settings']), [
      'name',
      'starts_on',
      'time_zone',
      'no_show_minutes',
      'checkin_grace_minutes',
      'overdue_after_minutes',
      'match_slot_minutes',
      'entry_fee_cents',
      'extra_event_fee_cents',
      'first_event_included',
      'price_schedule',
      'tv_settings',
      'registration_reopened',
      'contact_email',
      'refund_fee_cents',
      'stream_url',
      'location',
      'state',
      'ball',
      'dupr_score_type',
      'max_players',
      'registration_closes_at',
      'waiver_text',
      'refund_policy',
      'details',
      'announcement',
      'times_published_at',
      'championship_mode',
      'championship_rounds',
      'championship_wait_minutes',
      'final_wait_minutes',
      'score_entry',
    ]).then(() => null),

  saveEvent: async (tx, event: Row) => {
    if ('round_formats' in event) event = { ...event, round_formats: JSON.stringify(event.round_formats ?? []) };
    if (event.id) return updateColumns(tx, 'events', event.id as string, event, EVENT_COLUMNS);
    const columns = ['tournament_id', ...EVENT_COLUMNS.filter((c) => c in event)];
    const params = columns.map((_, i) => `$${i + 1}`).join(', ');
    return one(tx, `insert into public.events (${columns.join(', ')}) values (${params}) returning *`, columns.map((c) => event[c]));
  },
  deleteEvent: (tx, id: string) => tx.query('delete from public.events where id = $1', [id]).then(() => null),
  addTeamsFromText: async (tx, eventId: string, text: string, firstSeed: number) =>
    (await one<{ n: number }>(tx, 'select public.add_teams($1, $2::jsonb, $3) as n', [eventId, JSON.stringify(pastedTeams(text)), firstSeed])).n,
  deleteTeam: (tx, id: string) => tx.query('delete from public.teams where id = $1', [id]).then(() => null),
  generateMatches: async (tx, id: string) => (await one<{ n: number }>(tx, 'select public.generate_matches($1) as n', [id])).n,
  clearMatches: (tx, id: string) => tx.query('select public.clear_matches($1)', [id]).then(() => null),
  endPoolPlay: async (tx, id: string) => (await one<{ n: number }>(tx, 'select public.end_pool_play($1) as n', [id])).n,
  setAdvancePerPool: async (tx, id: string, advance: number) =>
    (await one<{ n: number }>(tx, 'select public.set_advance_per_pool($1, $2) as n', [id, advance])).n,
  setBracketSize: async (tx, id: string, size: number) =>
    (await one<{ n: number }>(tx, 'select public.set_bracket_size($1, $2) as n', [id, size])).n,
  startEvent: (tx, id: string) => one(tx, 'select public.start_event($1) as r', [id]).then((x) => x.r),
  finalizeEvent: (tx, id: string) => one(tx, 'select * from public.finalize_event($1)', [id]),
  reopenEvent: (tx, id: string) => one(tx, 'select * from public.reopen_event($1)', [id]),
  startBracket: (tx, id: string) => tx.query('select public.start_bracket($1)', [id]).then(() => null),
  finalizePoolPlay: (tx, id: string) => tx.query('select public.finalize_pool_play($1)', [id]).then(() => null),
  resetBracket: async (tx, id: string) => (await one<{ n: number }>(tx, 'select public.reset_bracket($1) as n', [id])).n,
  resumePoolPlay: async (tx, id: string) => (await one<{ n: number }>(tx, 'select public.resume_pool_play($1) as n', [id])).n,
  placeTeamInPool: async (tx, id: string, pool: number) =>
    (await one<{ n: number }>(tx, 'select public.place_team_in_pool($1, $2) as n', [id, pool])).n,
  swapPoolTeams: (tx, eventId: string, a: string, b: string) =>
    tx.query('select public.swap_pool_teams($1, $2, $3)', [eventId, a, b]).then(() => null),
  setTeamSeed: (tx, id: string, seed: number) => tx.query('select public.set_team_seed($1, $2)', [id, seed]).then(() => null),
  swapBracketTeams: (tx, eventId: string, a: string, b: string) =>
    tx.query('select public.swap_bracket_teams($1, $2, $3)', [eventId, a, b]).then(() => null),
  checkInTeam: (tx, id: string, checkedIn = true) => one(tx, 'select * from public.check_in_team($1, $2)', [id, checkedIn]),

  confirmOnCourt: (tx, id: string) => one(tx, 'select * from public.confirm_on_court($1)', [id]),
  reportScore: (tx, id: string, g: unknown) => one(tx, 'select * from public.report_score($1, $2::jsonb)', [id, games(g)]),
  correctScore: (tx, id: string, g: unknown) => one(tx, 'select * from public.correct_score($1, $2::jsonb)', [id, games(g)]),
  forfeitMatch: (tx, id: string, winner: string) => one(tx, 'select * from public.forfeit_match($1, $2)', [id, winner]),
  requeueMatch: (tx, id: string, absent: string | null, hold = false) =>
    one(tx, 'select * from public.requeue_match($1, $2, $3)', [id, absent, hold]),
  reopenMatch: (tx, id: string) => one(tx, 'select * from public.reopen_match($1)', [id]),
  cancelMatch: (tx, id: string) => one(tx, 'select * from public.cancel_match($1)', [id]),
  setCourtPaused: (tx, id: string, paused: boolean) =>
    one(tx, 'select * from public.set_court_out_of_service($1, $2)', [id, paused]),
  assignMatchToCourt: (tx, id: string, court: string) =>
    one(tx, 'select * from public.assign_match_to_court($1, $2)', [id, court]),
  moveMatchToCourt: (tx, id: string, court: string) => one(tx, 'select * from public.move_match_to_court($1, $2)', [id, court]),
  moveInQueue: (tx, id: string, before: string | null) => one(tx, 'select * from public.move_in_queue($1, $2)', [id, before]),
  holdMatch: (tx, id: string, hold: boolean) => one(tx, 'select * from public.hold_match($1, $2)', [id, hold]),
  rebuildQueue: (tx, id: string) => tx.query('select public.rebuild_queue($1)', [id]).then(() => null),
  assignCourtsNow: async (tx, id: string) => (await one<{ n: number }>(tx, 'select public.assign_courts($1) as n', [id])).n,
  setCourts: async (tx, id: string, courts: { id: string | null; name: string }[]) =>
    (await one<{ n: number }>(tx, 'select public.set_courts($1, $2::jsonb) as n', [id, JSON.stringify(courts)])).n,
  renameCourt: (tx, id: string, name: string) =>
    tx.query('update public.courts set name = $2 where id = $1', [id, name]).then(() => null),
  setCourtStream: (tx, id: string, url: string | null) =>
    tx.query('update public.courts set stream_url = $2 where id = $1', [id, url || null]).then(() => null),
  setCourtChampionshipRank: (tx, id: string, rank: number | null) =>
    tx.query('update public.courts set championship_rank = $2 where id = $1', [id, rank]).then(() => null),

  startRegistration: async (tx, tournamentId: string, f: RegistrationForm) =>
    (
      await one<{ r: unknown }>(tx, 'select public.start_registration($1, $2::jsonb, $3::jsonb) as r', [
        tournamentId,
        JSON.stringify(f.player),
        JSON.stringify(f.entries),
      ])
    ).r,
  getRegistration: async (tx, id: string) => (await one<{ r: unknown }>(tx, 'select public.get_registration($1) as r', [id])).r,
  getRegistrations: (tx, id: string) =>
    all(tx, 'select * from public.registration_details where tournament_id = $1 order by created_at desc', [id]),
  pairRegistrations: (tx, eventId: string, a: string, b: string) =>
    one(tx, 'select * from public.pair_registrations($1, $2, $3)', [eventId, a, b]),
  findPlayerAccount: async (tx, id: string, email: string) =>
    (await one<{ r: unknown }>(tx, 'select public.find_player_account($1, $2) as r', [id, email])).r,
  addPlayerByEmail: async (tx, id: string, email: string, entries: unknown, options: unknown) =>
    (
      await one<{ r: unknown }>(tx, 'select public.add_player_by_email($1, $2, $3::jsonb, $4::jsonb) as r', [
        id,
        email,
        JSON.stringify(entries),
        JSON.stringify(options),
      ])
    ).r,
  sendDivisionMessage: async (tx, id: string, events: string[] | null, body: string, via: string[], subject: string | undefined, startTimes: boolean) =>
    (
      await one<{ n: number }>(tx, 'select public.send_division_message($1, $2, $3, $4, $5, $6) as n', [
        id,
        events,
        body,
        via,
        subject ?? null,
        startTimes,
      ])
    ).n,
  sendDivisionAlert: async (tx, id: string, events: string[], body: string) =>
    (await one<{ n: number }>(tx, 'select public.send_division_alert($1, $2, $3) as n', [id, events, body])).n,
  clearDivisionAlert: async (tx, eventId: string) => {
    await one(tx, 'select public.clear_division_alert($1)', [eventId]);
    return null;
  },
  getPartnerList: async (tx, id: string) => (await one<{ r: unknown }>(tx, 'select public.partner_list($1) as r', [id])).r,
  postPartnerListing: async (tx, eventId: string, post: unknown) =>
    (await one<{ r: unknown }>(tx, 'select public.post_partner_listing($1, $2::jsonb) as r', [eventId, JSON.stringify(post)])).r,
  askPartner: async (tx, postId: string, from: unknown) =>
    (await one<{ r: unknown }>(tx, 'select public.ask_partner($1, $2::jsonb) as r', [postId, JSON.stringify(from)])).r,
  getPartnerPost: async (tx, token: string) => (await one<{ r: unknown }>(tx, 'select public.get_partner_post($1) as r', [token])).r,
  removePartnerPost: async (tx, token: string) => {
    await tx.query('select public.remove_partner_post($1)', [token]);
  },
  staffRemovePartnerPost: async (tx, postId: string) => {
    await tx.query('select public.staff_remove_partner_post($1)', [postId]);
  },
  setEntryPartner: async (tx, reg: string, eventId: string, name: string, email: string) =>
    (await one<{ r: unknown }>(tx, 'select public.set_entry_partner($1, $2, $3, $4) as r', [reg, eventId, name, email])).r,
  getMatchByCode: async (tx, code: string) => (await one<{ m: unknown }>(tx, 'select public.get_match_by_code($1) as m', [code])).m,
  confirmOnCourtByCode: (tx, code: string) => one(tx, 'select public.confirm_on_court_by_code($1) as r', [code]),
  reportScoreByCode: (tx, code: string, g: unknown) =>
    one(tx, 'select public.report_score_by_code($1, $2::jsonb) as r', [code, games(g)]),
  getTextLog: (tx, id: string) =>
    all(tx, 'select * from public.notification_log where tournament_id = $1 order by id desc limit 300', [id]),

  getCheckinRoster: (tx, id: string) =>
    all(tx, 'select * from public.checkin_roster where tournament_id = $1 order by last_name, first_name', [id]),
  getDivisionCheckin: (tx, id: string) =>
    all(tx, 'select * from public.division_checkin where tournament_id = $1 order by sort_order', [id]),
  getTeamRoster: (tx, id: string) =>
    all(tx, 'select * from public.team_roster where tournament_id = $1 order by event_sort_order, seed, name', [id]),
  checkInPlayer: (tx, tournamentId: string, playerId: string, checkedIn = true) =>
    tx.query('select public.check_in_player($1, $2, $3)', [tournamentId, playerId, checkedIn]).then(() => null),
  setBasicCheckin: (tx, tournamentId: string, on: boolean) =>
    tx.query('select public.set_basic_checkin($1, $2)', [tournamentId, on]).then(() => null),
  withdrawTeam: async (tx, id: string) => (await one<{ n: number }>(tx, 'select public.withdraw_team($1) as n', [id])).n,
  reinstateTeam: async (tx, id: string) => (await one<{ n: number }>(tx, 'select public.reinstate_team($1) as n', [id])).n,
  substitutePlayer: (tx, teamId: string, oldPlayer: string, p: { first_name: string; last_name: string; phone?: string; email?: string }) =>
    one(tx, 'select * from public.substitute_player($1, $2, $3, $4, $5, $6)', [
      teamId,
      oldPlayer,
      p.first_name,
      p.last_name,
      p.phone ?? null,
      p.email ?? null,
    ]),
  replaceTeam: (tx, oldTeam: string, newTeam: string) => one(tx, 'select * from public.replace_team($1, $2)', [oldTeam, newTeam]),
  renameTeam: (tx, id: string, name: string) =>
    tx.query('update public.teams set name = $2 where id = $1', [id, name]).then(() => null),
  updatePlayer: (tx, id: string, changes: Row) =>
    updateColumns(tx, 'players', id, changes, [
      'first_name',
      'last_name',
      'phone',
      'email',
      'sms_opt_in',
      'self_rating',
    ]).then(() => null),
  offerWaitlistSpot: async (tx, reg: string, event: string) =>
    (await one<{ r: unknown }>(tx, 'select public.offer_waitlist_spot($1, $2) as r', [reg, event])).r,
  removeWaitlistEntry: (tx, reg: string, event: string) =>
    tx.query('select public.remove_waitlist_entry($1, $2)', [reg, event]).then(() => null),
  getMoney: async (tx, id: string) => ({
    balances: await all(tx, 'select * from public.player_balances where tournament_id = $1 order by player_id', [id]),
    ledger: await all(tx, 'select * from public.ledger_entries where tournament_id = $1 order by id', [id]),
    withdrawals: await all(tx, 'select * from public.withdrawal_details where tournament_id = $1 order by id', [id]),
    notices: await all(tx, `select n.*, p.first_name || ' ' || p.last_name as player_name
       from public.stripe_notices n left join public.players p on p.id = n.player_id
       where n.tournament_id = $1 order by n.created_at desc limit 200`, [id]),
  }),
  getStripeNotices: (tx, id: string) => all(tx, `select n.*, p.first_name || ' ' || p.last_name as player_name
       from public.stripe_notices n left join public.players p on p.id = n.player_id
       where n.tournament_id = $1 order by n.created_at desc limit 200`, [id]),
  resolveStripeNotice: (tx, id: number) => tx.query('select public.resolve_stripe_notice($1)', [id]).then(() => null),
  getMyRegistrations: (tx) => all(tx, 'select * from public.my_registrations()'),
  withdrawRegistration: async (tx, reg: string, event: string | null) =>
    (await one<{ r: unknown }>(tx, 'select public.withdraw_registration($1, $2) as r', [reg, event])).r,
  moveRegistrationEntry: (tx, reg: string, from: string, to: string) =>
    tx.query('select public.move_registration_entry($1, $2, $3)', [reg, from, to]).then(() => null),
  recordLedgerEntry: (tx, tournamentId: string, playerId: string, kind: string, cents: number, method: string | null, note: string | null) =>
    one(tx, 'select * from public.record_ledger_entry($1, $2, $3, $4, $5, $6)', [tournamentId, playerId, kind, cents, method, note]),
  getRegistrationAvailability: (tx, id: string) => all(tx, 'select * from public.registration_availability($1)', [id]),
  checkDiscountCode: async (tx, id: string, code: string, amount: number) =>
    (await one<{ r: unknown }>(tx, 'select public.check_discount_code($1, $2, $3) as r', [id, code, amount])).r,
  getRegistrationQuestions: (tx, id: string) =>
    all(tx, 'select * from public.registration_questions where tournament_id = $1 order by sort_order, created_at', [id]),
  saveRegistrationQuestion: (tx, q: Row) =>
    q.id
      ? updateColumns(tx, 'registration_questions', q.id as string, q, ['label', 'kind', 'options', 'required', 'sort_order'])
      : one(
          tx,
          `insert into public.registration_questions (tournament_id, label, kind, options, required, sort_order)
           values ($1, $2, $3, $4, $5, $6) returning *`,
          [q.tournament_id, q.label, q.kind, q.options, q.required, q.sort_order],
        ),
  deleteRegistrationQuestion: (tx, id: string) =>
    tx.query('delete from public.registration_questions where id = $1', [id]).then(() => null),
  getRegistrationAnswers: (tx, id: string) =>
    all(
      tx,
      `select a.registration_id, a.question_id, a.answer from public.registration_answers a
       join public.registrations r on r.id = a.registration_id where r.tournament_id = $1 order by a.registration_id`,
      [id],
    ),
  getPartnerPaidEvents: async (tx, id: string, email: string) =>
    (await all<{ event_id: string }>(tx, 'select * from public.partner_paid_events($1, $2)', [id, email])).map((r) => r.event_id),
  getDiscountCodes: (tx, id: string) => all(tx, 'select * from public.discount_codes where tournament_id = $1 order by code', [id]),
  addDiscountCode: (tx, c: Row) =>
    tx
      .query(
        `insert into public.discount_codes (tournament_id, code, percent_off, amount_off_cents, max_uses, expires_at)
         values ($1, $2, $3, $4, $5, $6)`,
        [c.tournament_id, c.code, c.percent_off ?? null, c.amount_off_cents ?? null, c.max_uses ?? null, c.expires_at ?? null],
      )
      .then(() => null),
  deleteDiscountCode: (tx, id: string) => tx.query('delete from public.discount_codes where id = $1', [id]).then(() => null),
  getListings: (tx, state: string | null, today: string, limit = 200) =>
    all(
      tx,
      `select * from public.tournament_listings where last_day >= $2 and ($1::text is null or state = $1)
       order by starts_on, name limit $3`,
      [state, today, limit],
    ),
  getListing: (tx, id: string) => one(tx, 'select * from public.tournament_listings where id = $1', [id]),
  saveListing: async (tx, id: string | null, fields: Row) => {
    if (id) return updateColumns(tx, 'tournament_listings', id, fields, LISTING_COLUMNS);
    const columns = LISTING_COLUMNS.filter((c) => c in fields);
    const params = columns.map((_, i) => `$${i + 1}`).join(', ');
    return one(
      tx,
      `insert into public.tournament_listings (${columns.join(', ')}) values (${params}) returning *`,
      columns.map((c) => fields[c]),
    );
  },
  setListingImage: async (tx, id: string, data: string | null) =>
    (await one<{ v: string | null }>(tx, 'select public.set_listing_image($1, $2) as v', [id, data])).v,
  deleteListing: (tx, id: string) => tx.query('delete from public.tournament_listings where id = $1', [id]).then(() => null),
  getPlatformPricing: async (tx) => (await one<{ r: unknown }>(tx, 'select public.platform_pricing() as r')).r,
  getTournamentFees: async (tx, id: string) => (await one<{ r: unknown }>(tx, 'select public.tournament_fees($1) as r', [id])).r,
  getTournamentFinance: async (tx, id: string) => (await one<{ r: unknown }>(tx, 'select public.tournament_finance($1) as r', [id])).r,
  getCardRefundPlan: async (tx, id: string, player: string) =>
    (await one<{ r: unknown }>(tx, 'select public.card_refund_plan($1, $2) as r', [id, player])).r,
  getPaymentsStatus: async (tx, id: string) => (await one<{ r: unknown }>(tx, 'select public.payments_status($1) as r', [id])).r,
  getMyRole: async (tx, id: string) => (await one<{ r: string | null }>(tx, 'select public.my_tournament_role($1) as r', [id])).r,
  getSelfCheckin: async (tx, id: string) => (await one<{ c: string | null }>(tx, 'select public.get_self_checkin($1) as c', [id])).c,
  setSelfCheckin: async (tx, id: string, on: boolean) =>
    (await one<{ c: string | null }>(tx, 'select public.set_self_checkin($1, $2) as c', [id, on])).c,
  getSelfCheckinInfo: async (tx, code: string) => (await one<{ i: unknown }>(tx, 'select public.self_checkin_info($1) as i', [code])).i,
  searchSelfCheckin: (tx, code: string, query: string) => all(tx, 'select * from public.self_checkin_search($1, $2)', [code, query]),
  getMyTeams: async (tx, id: string) =>
    (await all<{ id: string }>(tx, 'select public.my_teams($1) as id', [id])).map((r) => r.id),
  getMySelfCheckin: (tx, code: string) => all(tx, 'select * from public.my_self_checkin($1)', [code]),
  selfCheckIn: (tx, code: string, player: string, checkedIn = true) =>
    tx.query('select public.self_check_in($1, $2, $3)', [code, player, checkedIn]).then(() => null),
  mergeEvents: async (tx, from: string, into: string) => (await one<{ n: number }>(tx, 'select public.merge_events($1, $2) as n', [from, into])).n,
  unmergeEvent: (tx, source: string) => tx.query('select public.unmerge_event($1)', [source]).then(() => null),
  getEventMerges: (tx, ids: string[]) =>
    all(tx, 'select source_event_id, into_event_id, source_name from public.event_merges where into_event_id = any($1::uuid[])', [ids]),
  getMyProfile: async (tx) => mapProfile((await one<{ p: Row | null }>(tx, 'select public.get_my_profile() as p')).p),
  saveMyProfile: async (tx, profile: unknown) =>
    mapProfile((await one<{ p: Row | null }>(tx, 'select public.save_my_profile($1::jsonb) as p', [JSON.stringify(profile)])).p),
  getMyDupr: async (tx) => (await one<{ d: unknown }>(tx, 'select public.get_my_dupr() as d')).d,
  disconnectMyDupr: (tx) => tx.query('select public.disconnect_my_dupr()').then(() => null),
  getMyTournaments: (tx) => all(tx, 'select * from public.my_tournaments()'),
  getNotificationSettings: async (tx) => (await one<{ s: unknown }>(tx, 'select public.my_notification_settings() as s')).s,
  saveNotificationSettings: async (tx, settings: unknown) =>
    (await one<{ s: unknown }>(tx, 'select public.save_notification_settings($1::jsonb) as s', [JSON.stringify(settings)])).s,
  getTournamentTeam: (tx, id: string) => all(tx, 'select * from public.tournament_team($1)', [id]),
  addTournamentStaff: async (tx, id: string, email: string, role: string) =>
    (await one<{ r: string }>(tx, 'select public.add_tournament_staff($1, $2, $3) as r', [id, email, role])).r,
  removeTournamentStaff: (tx, id: string, email: string) =>
    tx.query('select public.remove_tournament_staff($1, $2)', [id, email]).then(() => null),
  claimStaffInvites: async (tx) => (await one<{ n: number }>(tx, 'select public.claim_staff_invites() as n')).n,
  getDemoInbox: (tx, id: string) => all(tx, 'select * from public.demo_inbox($1)', [id]),
  getDivisionEligibility: (tx, id: string) => all(tx, 'select * from public.division_eligibility($1)', [id]),
  importDuprRatings: async (tx, id: string, list: unknown) =>
    (await one<{ r: unknown }>(tx, 'select public.import_dupr_ratings($1, $2::jsonb) as r', [id, JSON.stringify(list)])).r,
  savePushSubscription: (tx, endpoint: string, p256dh: string, auth: string) =>
    tx.query('select public.save_push_subscription($1, $2, $3)', [endpoint, p256dh, auth]).then(() => null),
  deletePushSubscription: (tx, endpoint: string) =>
    tx.query('select public.delete_push_subscription($1)', [endpoint]).then(() => null),
  sendTestPush: async (tx) => {
    const { pushConfigured, sendPush } = await import('./push');
    const { testAlert } = await import('./pushTest');
    if (!pushConfigured()) throw new Error('Alerts aren’t set up: add the VAPID keys to web/.env.local');
    const targets = (await one<{ r: PushTarget[] }>(tx, 'select public.my_push_subscriptions() as r')).r;
    const { sent, gone } = await sendPush(targets, testAlert);
    for (const endpoint of gone) await tx.query('select public.delete_push_subscription($1)', [endpoint]);
    return sent.length;
  },
  getDuprRefreshList: (tx, id: string) => all(tx, 'select * from public.dupr_refresh_list($1)', [id]),
  getEntryEligibility: (tx, id: string) => all(tx, 'select * from public.entry_eligibility($1)', [id]),
  getTeamMoveOptions: (tx, team: string) => all(tx, 'select * from public.team_move_options($1)', [team]),
  moveTeam: async (tx, team: string, to: string) =>
    (await one<{ r: unknown }>(tx, 'select public.move_team($1, $2) as r', [team, to])).r,
  getDuprResults: (tx, id: string) => all(tx, 'select * from public.dupr_results($1)', [id]),
  reportWrongScore: (tx, id: string, reason: string) =>
    tx.query('select public.report_wrong_score($1, $2)', [id, reason]).then(() => null),
  getMyScoreReports: async (tx, id: string) => (await one<{ r: unknown }>(tx, 'select public.my_score_reports($1) as r', [id])).r,
  getOpenDisputes: (tx, id: string) => all(tx, 'select * from public.open_disputes($1)', [id]),
  closeDispute: (tx, id: string, note: string) =>
    tx.query('select public.close_dispute($1, $2)', [id, note || null]).then(() => null),
  markDuprExported: async (tx, id: string, matchIds: string[], exported = true) =>
    (await one<{ n: number }>(tx, 'select public.mark_dupr_exported($1, $2::uuid[], $3) as n', [id, matchIds, exported])).n,
  sendMessage: async (tx, tournamentId: string, scope: string, target: string | null, body: string, via: string[], subject?: string) =>
    (
      await one<{ n: number }>(tx, 'select public.send_message($1, $2, $3, $4, $5, $6) as n', [
        tournamentId,
        scope,
        target,
        body,
        via,
        subject ?? null,
      ])
    ).n,
};

// ---------------------------------------------------------------------------
// Local sign-in (stands in for Supabase Auth)
// ---------------------------------------------------------------------------

const hashPassword = (password: string, salt: string) => scryptSync(password, salt, 32).toString('hex');

// Emailed sign-in codes (Supabase's email OTP stands-in): no email in local
// mode, so the code goes back to the screen. Kept across dev-server reloads.
const emailCodes: Map<string, { code: string; expires: number; tries: number }> = ((
  globalThis as { localEmailCodes?: Map<string, { code: string; expires: number; tries: number }> }
).localEmailCodes ??= new Map());

const authOps: Record<string, Op> = {
  signUp: async (tx, email: string, password: string) => {
    const address = email.trim().toLowerCase();
    if (password.length < 6) throw new Error('Use at least 6 characters for the password');
    // The same check Supabase Auth runs before it makes an account.
    const { r } = await one<{ r: { error?: { message: string } } }>(
      tx,
      `select public.before_user_created(jsonb_build_object('user', jsonb_build_object('email', $1::text))) as r`,
      [address],
    );
    if (r.error) throw new Error(r.error.message);
    if ((await all(tx, 'select 1 from auth.users where email = $1', [address])).length) {
      throw new Error('An account with this email already exists. Log in instead.');
    }
    const user = await one<{ id: string; email: string }>(tx, 'insert into auth.users (email) values ($1) returning id, email', [address]);
    const salt = randomBytes(16).toString('hex');
    await tx.query('insert into local_meta.passwords (user_id, salt, hash) values ($1, $2, $3)', [
      user.id,
      salt,
      hashPassword(password, salt),
    ]);
    return user;
  },
  signIn: async (tx, email: string, password: string) => {
    const rows = await all<{ id: string; email: string; salt: string; hash: string }>(
      tx,
      `select u.id, u.email, p.salt, p.hash from auth.users u join local_meta.passwords p on p.user_id = u.id
       where u.email = $1`,
      [email.trim().toLowerCase()],
    );
    const user = rows[0];
    if (!user || !timingSafeEqual(Buffer.from(hashPassword(password, user.salt), 'hex'), Buffer.from(user.hash, 'hex'))) {
      throw new Error('Wrong email or password');
    }
    return { id: user.id, email: user.email };
  },
  sendEmailCode: async (_tx, email: string) => {
    const address = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) throw new Error('Enter a valid email address');
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    emailCodes.set(address, { code, expires: Date.now() + 60 * 60_000, tries: 0 });
    return { localCode: code };
  },
  // Signs in to the email's account, making one (with no password) if there's none.
  verifyEmailCode: async (tx, email: string, code: string) => {
    const address = email.trim().toLowerCase();
    const sent = emailCodes.get(address);
    if (!sent || sent.expires < Date.now() || sent.code !== code.trim()) {
      if (sent && ++sent.tries >= 5) emailCodes.delete(address);
      throw new Error('That code is wrong or has expired. Use the newest one, or send a new code.');
    }
    emailCodes.delete(address);
    const existing = await all<{ id: string; email: string }>(tx, 'select id, email from auth.users where email = $1', [address]);
    if (existing[0]) return existing[0];
    const { r } = await one<{ r: { error?: { message: string } } }>(
      tx,
      `select public.before_user_created(jsonb_build_object('user', jsonb_build_object('email', $1::text))) as r`,
      [address],
    );
    if (r.error) throw new Error(r.error.message);
    return one<{ id: string; email: string }>(tx, 'insert into auth.users (email) values ($1) returning id, email', [address]);
  },
  // Demo sites: a session with no email or password. Every visitor shares one
  // guest, like the hosted demo's shared guest account.
  signInGuest: async (tx) =>
    (await all<{ id: string; email: null }>(tx, 'select id, email from auth.users where email is null limit 1'))[0] ??
    one<{ id: string; email: null }>(tx, 'insert into auth.users (email) values (null) returning id, email'),
  // A saved session can outlive the local database (it's rebuilt when migrations change).
  currentUser: async (tx, id: string) => (await all(tx, 'select id, email from auth.users where id = $1', [id]))[0] ?? null,
  // The screens poll this instead of a Realtime subscription.
  getLiveState: async (tx, id: string) =>
    (
      await all(
        tx,
        `select (select revs from public.tournament_live where tournament_id = $1) as revs,
                coalesce(nullif(current_setting('engine.sim_now', true), '')::timestamptz, now()) as now`,
        [id],
      )
    )[0],
};

// ---------------------------------------------------------------------------
// Demo tools (the same database functions the hosted demo uses)
// ---------------------------------------------------------------------------

const demoOps: Record<string, Op> = {
  // Local payments are all test checkouts, so refunds are pretend too.
  refundPlayerToCard: async (tx, id: string, player: string, amountCents: number, keepCents: number) => {
    const plan = (await one<{ r: RefundPlan }>(tx, 'select public.card_refund_plan($1, $2) as r', [id, player])).r;
    const { refundToCard } = await import('./refunds');
    const { refunds, error } = await refundToCard(plan, amountCents, keepCents);
    // Nothing really moved, so nothing is recorded.
    if (error) throw error;
    await tx.query(
      `select public.record_card_refunds($1, $2, $3::jsonb, $4, nullif(current_setting('request.jwt.claim.sub', true), '')::uuid)`,
      [id, player, JSON.stringify(refunds), keepCents],
    );
    return null;
  },
  // Local mode is always test mode: a pretend Stripe account, connected at once.
  connectPayments: async (tx, id: string) => {
    const setup = (await one<{ r: { organization_id: string; stripe_account_id: string | null } }>(
      tx,
      'select public.payment_account_for_setup($1) as r',
      [id],
    )).r;
    const account = setup.stripe_account_id ?? `acct_test_${setup.organization_id.replace(/-/g, '').slice(0, 16)}`;
    await tx.query('select public.save_payment_account($1, $2, true, true)', [setup.organization_id, account]);
    return `/t/${id}/setup?payments=connected`;
  },
  // Local mode is always test mode: no real balance.
  getPayoutBalance: async () => ({ available_cents: 0, pending_cents: 0, held: true, test: true }),
  payOutBalance: async () => {
    throw new Error('Test mode: there’s no real balance to pay out');
  },
  // Not a demo tool, but like them it needs the database's own rights (to remove the login).
  deleteMyAccount: async (tx) => {
    await tx.query('select public.delete_my_account()');
    await tx.query(`delete from auth.users where id = nullif(current_setting('request.jwt.claim.sub', true), '')::uuid`);
    return null;
  },
  createDemoTournament: async (tx, arrived: boolean = true) =>
    (await one<{ id: string }>(tx, 'select public.create_demo_tournament($1) as id', [arrived])).id,
  advanceDemo: async (tx, tournamentId: string, minutes: number) =>
    (await one<{ now: string }>(tx, 'select public.advance_demo($1, $2) as now', [tournamentId, minutes])).now,
};

/** Runs one local-mode operation for the signed-in user (userId from the browser's local session). */
export async function runOp(op: string, args: unknown[], userId: string | null): Promise<unknown> {
  if (op in authOps) {
    return runAs(null, (tx) => authOps[op](tx, ...(args as never[])), { system: true });
  }
  if (op in demoOps) {
    if (!userId) throw new Error('Sign in first');
    return runAs(userId, (tx) => demoOps[op](tx, ...(args as never[])), { system: true });
  }
  const handler = ops[op];
  if (!handler) throw new Error(`Unknown operation: ${op}`);
  return runAs(userId, (tx) => handler(tx, ...(args as never[])));
}
