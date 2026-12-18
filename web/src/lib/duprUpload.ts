// Which of a final division's matches go to DUPR on Send to DUPR, and in what
// shape. The server does the sending (src/app/api/dupr/matches); this is the
// deciding, kept free of network calls so it can be tested.

/** dupr_upload_list(): the division and its played matches. */
export interface DuprUploadList {
  event: string;
  format: 'SINGLES' | 'DOUBLES';
  location: string | null;
  score_type: 'SIDEOUT' | 'RALLY';
  matches: DuprUploadMatch[];
}

export interface DuprUploadMatch {
  match_id: string;
  label: string | null;
  date: string;
  games: [number, number][] | null;
  a_names: string[];
  a_ids: (string | null)[];
  b_names: string[];
  b_ids: (string | null)[];
  exported_at: string | null;
  identifier: string | null;
  match_code: string | null;
  sent_games: [number, number][] | null;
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
  /** Sent before with other scores: delete DUPR's copy, then create it again. */
  replace: { match: DuprUploadMatch; body: DuprMatchBody }[];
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
  const plan: DuprUploadPlan = { create: [], replace: [], unchanged: [], skipped: [] };
  for (const m of list.matches) {
    const games = m.games ?? [];
    if (m.match_code && sameGames(m.sent_games, games)) {
      plan.unchanged.push(m);
      continue;
    }
    // Sent with the club file: DUPR has it, and the API can't change it.
    if (m.exported_at && !m.match_code) {
      plan.unchanged.push(m);
      continue;
    }
    const missing = [...m.a_names.filter((_, i) => !m.a_ids[i]), ...m.b_names.filter((_, i) => !m.b_ids[i])];
    if (missing.length) {
      plan.skipped.push({ match: m, reason: `No DUPR ID: ${missing.join(', ')}` });
      continue;
    }
    if (games.length === 0) {
      plan.skipped.push({ match: m, reason: 'No scores' });
      continue;
    }
    if (games.some(([a, b]) => a === b)) {
      plan.skipped.push({ match: m, reason: 'A game is tied, and DUPR needs a winner in every game' });
      continue;
    }
    const ids = [...m.a_ids, ...m.b_ids] as string[];
    if (new Set(ids).size !== ids.length) {
      plan.skipped.push({ match: m, reason: 'The same DUPR ID is on the court twice' });
      continue;
    }
    const body: DuprMatchBody = {
      identifier: newId(m.match_id),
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
    (m.match_code ? plan.replace : plan.create).push({ match: m, body });
  }
  return plan;
}

/** What Send to DUPR did, for the director. */
export interface DuprSendResult {
  sent: number;
  updated: number;
  unchanged: number;
  failed: { label: string; error: string }[];
  skipped: { label: string; reason: string }[];
}
