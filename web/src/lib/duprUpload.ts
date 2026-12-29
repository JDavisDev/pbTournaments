// Which of a final division's matches go to DUPR on Send to DUPR, and in what
// shape. The server does the sending (src/app/api/dupr/matches); this is the
// deciding, kept free of network calls so it can be tested.

/** dupr_upload_list(): the division and its played matches. */
export interface DuprUploadList {
  event: string;
  format: 'SINGLES' | 'DOUBLES';
  location: string | null;
  score_type: 'SIDEOUT' | 'RALLY';
  /** Accounts whose DUPR entitlements are over a day old: fetch them again before sending. */
  old_users: string[];
  matches: DuprUploadMatch[];
}

/**
 * Whether DUPR takes a player's results: ok, none (no DUPR connected),
 * restricted (no BASIC_L1), old (entitlements over a day old).
 */
export type DuprPlayerState = 'ok' | 'none' | 'restricted' | 'old';

export interface DuprUploadMatch {
  match_id: string;
  label: string | null;
  date: string;
  games: [number, number][] | null;
  a_names: string[];
  a_ids: (string | null)[];
  a_states: DuprPlayerState[];
  b_names: string[];
  b_ids: (string | null)[];
  b_states: DuprPlayerState[];
  exported_at: string | null;
  identifier: string | null;
  match_code: string | null;
  sent_games: [number, number][] | null;
  /** False for a match DUPR has that doesn't count any more (replayed, forfeited, cancelled). */
  played: boolean;
  /** A director took it out of DUPR. */
  hold: boolean;
  /** A player says its score is wrong, and nobody has looked yet. */
  disputed: boolean;
}

type Team = { player1: string; player2?: string } & Partial<Record<`game${1 | 2 | 3 | 4 | 5}`, number>>;

export interface DuprMatchBody {
  identifier: string;
  event: string;
  bracket?: string;
  matchDate: string;
  location?: string;
  format: 'SINGLES' | 'DOUBLES';
  matchType: 'SIDEOUT' | 'RALLY';
  matchSource: 'PARTNER';
  matchPlayType: 'TOURNAMENT';
  matchCompletionType: 'COMPLETED';
  teamA: Team & { game1: number };
  teamB: Team & { game1: number };
}

export interface DuprUploadPlan {
  /** New to DUPR. */
  create: { match: DuprUploadMatch; body: DuprMatchBody }[];
  /** Sent before with other scores: change DUPR's copy, under the identifier it has. */
  update: { match: DuprUploadMatch; body: DuprMatchBody }[];
  /** In DUPR, but doesn't count any more: delete DUPR's copy. */
  remove: DuprUploadMatch[];
  /** In DUPR already, as they are now. */
  unchanged: DuprUploadMatch[];
  /** Can't go: why. */
  skipped: { match: DuprUploadMatch; reason: string }[];
}

const sameGames = (a: [number, number][] | null, b: [number, number][] | null) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);

function team(ids: string[], games: [number, number][], side: 0 | 1): Team & { game1: number } {
  const t: Team & { game1: number } = { player1: ids[0], game1: games[0][side] };
  if (ids[1]) t.player2 = ids[1];
  games.slice(1, 5).forEach((g, i) => (t[`game${(i + 2) as 2 | 3 | 4 | 5}`] = g[side]));
  return t;
}

/**
 * Sorts the matches. `newId` makes the identifier for a match created in
 * DUPR: new each time, since DUPR wants a fresh one for every new match.
 */
export function planDuprUpload(list: DuprUploadList, newId: (matchId: string) => string): DuprUploadPlan {
  const plan: DuprUploadPlan = { create: [], update: [], remove: [], unchanged: [], skipped: [] };
  for (const m of list.matches) {
    const games = m.games ?? [];
    if (!m.played) {
      if (m.match_code) plan.remove.push(m);
      continue;
    }
    if (m.match_code && sameGames(m.sent_games, games)) {
      plan.unchanged.push(m);
      continue;
    }
    // Sent with the club file: DUPR has it, and the API can't change it.
    if (m.exported_at && !m.match_code) {
      plan.unchanged.push(m);
      continue;
    }
    const reason = whyNot(m, games);
    if (reason) {
      plan.skipped.push({ match: m, reason });
      continue;
    }
    const body: DuprMatchBody = {
      identifier: m.match_code ? m.identifier! : newId(m.match_id),
      event: list.event,
      ...(m.label ? { bracket: m.label } : {}),
      matchDate: m.date,
      ...(list.location ? { location: list.location } : {}),
      format: list.format,
      matchType: list.score_type,
      matchSource: 'PARTNER',
      matchPlayType: 'TOURNAMENT',
      matchCompletionType: 'COMPLETED',
      teamA: team(m.a_ids as string[], games, 0),
      teamB: team(m.b_ids as string[], games, 1),
    };
    (m.match_code ? plan.update : plan.create).push({ match: m, body });
  }
  return plan;
}

/** Why DUPR can't have this match (its rules, or ours), or null. */
function whyNot(m: DuprUploadMatch, games: [number, number][]): string | null {
  if (m.hold) return 'Taken out of DUPR by a director';
  if (m.disputed) return 'A player reported this score as wrong. Look at the report first.';
  const names = [...m.a_names, ...m.b_names];
  const states = [...m.a_states, ...m.b_states];
  const who = (state: DuprPlayerState) => names.filter((_, i) => states[i] === state).join(', ');
  if (who('none')) return `No DUPR connected: ${who('none')}`;
  if (who('restricted')) return `Restricted by DUPR from rated play: ${who('restricted')}`;
  if (who('old')) return `DUPR couldn’t confirm rated play for ${who('old')}. They need to connect DUPR again on their profile.`;
  if (games.length === 0) return 'No scores';
  if (games.some(([a, b]) => a === b)) return 'A game is tied, and DUPR needs a winner in every game';
  if (games.some(([a, b]) => Math.max(a, b) < 6)) return 'DUPR only takes games won with at least 6 points';
  const ids = [...m.a_ids, ...m.b_ids];
  if (new Set(ids).size !== ids.length) return 'The same DUPR account is on the court twice';
  return null;
}

/** What Send to DUPR did, for the director. */
export interface DuprSendResult {
  sent: number;
  updated: number;
  removed: number;
  unchanged: number;
  failed: { label: string; error: string }[];
  skipped: { label: string; reason: string }[];
}
