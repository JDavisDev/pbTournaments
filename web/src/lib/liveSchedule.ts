// The live schedule: the day as it's actually going, played forward to the
// end. Matches already played sit where and when they were played, matches
// on court now run to their expected end, and every match still to come is
// laid onto the courts the way the engine will call it (lib/waitTime's rules,
// for the whole day): whenever a court frees up it takes the first match in
// queue order that may use it (court sections) and is ready, meaning its
// division has started, its teams are off court, and the matches that feed it
// (bracket rounds, the end of pool play for a seeded bracket) are done.
//
// Match lengths are the division's planned minutes until a few of its
// matches have finished, then how long they've actually taken, so the
// schedule shifts as the day runs fast or slow. Held and not-checked-in
// matches are counted as if they'll be played in their turn.
//
// The result is a Plan, the Planner's shape, so the Planner's timeline draws it.
import type { DivisionPlan, Plan, PlannedMatch } from './planner';
import type { CourtBoardRow, MatchDetails, TournamentEvent } from './types';
import { expectedMinutes } from './waitTime';

const MIN = 60_000;

export interface LiveScheduleInput {
  now: number;
  /** The tournament's default minutes per match. */
  slotMinutes: number;
  events: TournamentEvent[];
  /** court_board, in order: the timeline's rows. */
  courts: CourtBoardRow[];
  matches: MatchDetails[];
}

export interface LiveDivision extends DivisionPlan {
  /** Matches still to play (not counting a final that may not be needed). */
  left: number;
  /** On a court now. */
  playing: number;
}

export interface LiveSchedule extends Plan {
  matches: PlannedMatch[];
  divisions: LiveDivision[];
  /** Matches that couldn't be placed (rounds not drawn yet, say). */
  unplaced: number;
}

const time = (iso: string | null) => (iso ? Date.parse(iso) : null);
const isBye = (m: MatchDetails) => m.is_bye || m.team1_bye || m.team2_bye;
const optional = (m: MatchDetails) => /\(if needed\)/i.test(m.label);

export function liveSchedule(input: LiveScheduleInput): LiveSchedule {
  const { now, events, matches } = input;
  const eventOf = new Map(events.map((e) => [e.id, e]));
  const byId = new Map(matches.map((m) => [m.id, m]));
  const row = new Map(input.courts.map((c, i) => [c.court_id, i + 1]));
  const courts = input.courts.filter((c) => !c.out_of_service).map((c) => c.court_id);

  const planned = new Map<string, number>();
  const length = (m: MatchDetails) => {
    const e = eventOf.get(m.event_id);
    // The medal matches' own lengths, when the director set them.
    if (m.round_key === 'final' || m.round_key === 'grand_final') if (e?.gold_match_minutes) return e.gold_match_minutes * MIN;
    if (m.round_key === 'bronze' && e?.bronze_match_minutes) return e.bronze_match_minutes * MIN;
    const key = `${m.event_id}:${m.stage}`;
    if (!planned.has(key)) planned.set(key, expectedMinutes(input, m.event_id, m.stage) * MIN);
    return planned.get(key)!;
  };

  // Which matches feed each one (bracket rounds).
  const feeders = new Map<string, string[]>();
  for (const m of matches)
    for (const to of [m.winner_to_match_id, m.loser_to_match_id])
      if (to) feeders.set(to, [...(feeders.get(to) ?? []), m.id]);
  // The grand final reset (played only if needed) isn't linked: it follows the grand final.
  for (const m of matches)
    if (m.side === 'final' && m.round > 1)
      for (const f of matches)
        if (f.event_id === m.event_id && f.side === 'final' && f.round_key === m.round_key && f.round < m.round)
          feeders.set(m.id, [...(feeders.get(m.id) ?? []), f.id]);
  const poolMatches = new Map<string, string[]>();
  for (const m of matches) if (m.stage === 'pool') poolMatches.set(m.event_id, [...(poolMatches.get(m.event_id) ?? []), m.id]);

  const out: PlannedMatch[] = [];
  /** When each match ended or is expected to (resolved matches only). */
  const ends = new Map<string, number>();
  const courtFree = new Map(courts.map((c) => [c, now]));
  const teamFree = new Map<string, number>();
  const block = (m: MatchDetails, start: number, end: number, live?: 'done' | 'playing') => {
    const court = m.court_id ? row.get(m.court_id) : undefined;
    if (court === undefined) return;
    out.push({
      id: m.id,
      divisionId: m.event_id,
      label: m.label,
      stage: m.stage,
      optional: optional(m),
      court,
      start,
      end,
      live,
      detail: [m.team1_name, m.team2_name].filter(Boolean).join(' vs '),
    });
  };

  // Played, and on court now.
  const pending: MatchDetails[] = [];
  for (const m of matches) {
    if (m.status === 'cancelled') ends.set(m.id, now);
    else if (m.status === 'completed') {
      const start = time(m.assigned_at);
      const end = time(m.completed_at) ?? now;
      ends.set(m.id, end);
      if (start !== null && !isBye(m)) block(m, start, end, 'done');
    } else if (m.status === 'assigned' || m.status === 'in_progress') {
      const start = time(m.assigned_at) ?? now;
      // A match running long is about to finish.
      const end = Math.max(start + length(m), now + 2 * MIN);
      ends.set(m.id, end);
      if (m.court_id && courtFree.has(m.court_id)) courtFree.set(m.court_id, end);
      for (const t of [m.team1_id, m.team2_id]) if (t) teamFree.set(t, end);
      block(m, start, end, 'playing');
    } else pending.push(m);
  }

  // Court sections in force: divisions with matches still to play hold their courts.
  const left = new Map<string, number>();
  for (const m of matches)
    if (['waiting', 'queued', 'assigned', 'in_progress'].includes(m.status)) left.set(m.event_id, (left.get(m.event_id) ?? 0) + 1);
  const held = new Set(events.filter((e) => (left.get(e.id) ?? 0) > 0).flatMap((e) => e.court_ids));
  const mayUse = (eventId: string, court: string) => {
    const own = eventOf.get(eventId)?.court_ids ?? [];
    return own.length > 0 ? own.includes(court) : !held.has(court);
  };

  /** When a match can go on: Infinity while something it waits for isn't placed yet. */
  const ready = (m: MatchDetails): number => {
    let at = Math.max(now, time(eventOf.get(m.event_id)?.not_before ?? null) ?? now);
    for (const f of feeders.get(m.id) ?? []) at = Math.max(at, endOf(f));
    // A bracket seeded from the pools starts once pool play is over.
    const e = eventOf.get(m.event_id);
    if (m.stage === 'bracket' && (m.team1_seed !== null || m.team2_seed !== null) && e?.format === 'pools_to_bracket' && !e.playoffs_seeded_at)
      for (const p of poolMatches.get(m.event_id) ?? []) at = Math.max(at, endOf(p));
    for (const t of [m.team1_id, m.team2_id]) if (t) at = Math.max(at, teamFree.get(t) ?? now);
    return at;
  };
  /** A match's end; a bye ends the moment it's ready (no court). */
  const endOf = (id: string): number => {
    const known = ends.get(id);
    if (known !== undefined) return known;
    const m = byId.get(id);
    if (!m) return now;
    if (!isBye(m)) return Infinity;
    const at = ready(m);
    if (Number.isFinite(at)) ends.set(id, at);
    return at;
  };

  // Play the rest of the day forward.
  const queue = pending
    .filter((m) => !isBye(m))
    .sort((a, b) => Number(a.queue_seq) - Number(b.queue_seq) || (a.id < b.id ? -1 : 1));
  for (let guard = queue.length * (courts.length + 2) + 50; guard > 0 && queue.length > 0 && courts.length > 0; guard--) {
    let court = courts[0];
    for (const c of courts) if (courtFree.get(c)! < courtFree.get(court)!) court = c;
    const at = courtFree.get(court)!;
    if (!Number.isFinite(at)) break;

    const i = queue.findIndex((m) => mayUse(m.event_id, court) && ready(m) <= at);
    if (i === -1) {
      // Nothing for this court yet: wait for a match it may take, or another court.
      const next = Math.min(
        ...queue.filter((m) => mayUse(m.event_id, court)).map(ready),
        ...courts.filter((c) => c !== court && courtFree.get(c)! > at).map((c) => courtFree.get(c)!),
      );
      courtFree.set(court, next > at ? next : Infinity);
      continue;
    }
    const [m] = queue.splice(i, 1);
    const end = at + length(m);
    ends.set(m.id, end);
    courtFree.set(court, end);
    for (const t of [m.team1_id, m.team2_id]) if (t) teamFree.set(t, end);
    block({ ...m, court_id: court }, at, end);
    left.set(m.event_id, (left.get(m.event_id) ?? 1) - 1);
    // A sectioned division that's done gives its courts back.
    if (left.get(m.event_id) === 0 && eventOf.get(m.event_id)?.court_ids.length) {
      held.clear();
      for (const e of events) if ((left.get(e.id) ?? 0) > 0) for (const c of e.court_ids) held.add(c);
    }
  }

  const divisions: LiveDivision[] = events.map((e) => {
    const mine = out.filter((m) => m.divisionId === e.id && !m.optional);
    const pools = mine.filter((m) => m.stage === 'pool');
    const max = (ms: PlannedMatch[]) => (ms.length ? Math.max(...ms.map((m) => m.end)) : null);
    const first = mine.length ? Math.min(...mine.map((m) => m.start)) : null;
    return {
      id: e.id,
      matches: mine.length,
      firstStart: first,
      startDelayMinutes: 0,
      poolsEnd: max(pools),
      end: max(mine),
      left: mine.filter((m) => !m.live).length,
      playing: mine.filter((m) => m.live === 'playing').length,
    };
  });
  const real = out.filter((m) => !m.optional);
  return {
    matches: out,
    divisions,
    start: real.length ? Math.min(...real.map((m) => m.start)) : now,
    end: real.length ? Math.max(...real.map((m) => m.end)) : now,
    unplaced: queue.length,
  };
}
