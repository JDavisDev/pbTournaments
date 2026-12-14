// A division as the Planner edits it: text fields straight from the inputs,
// turned into the engine's PlanDivision (lib/planner) and into the columns
// Setup saves. Shared by the tournament Planner and the public one.
import { bracketSeeds, fromZonedInput, toZonedInput } from '@/lib/format';
import { type Plan, type PlanDivision, planDay, suggestMinutes } from '@/lib/planner';
import type { BracketType, CourtBoardRow, EventFormat, PoolPlay, RoundKey, Team, Tournament, TournamentEvent } from '@/lib/types';

export const MIN = 60_000;
// Dark enough for white text in light and dark themes.
export const COLORS = ['#1d6b44', '#2450c4', '#b25a00', '#7b3fc4', '#b0175a', '#00727d', '#6d4c41', '#4b5563', '#8a6d00', '#3949ab'];

export interface Draft {
  /** datetime-local value, in the plan's time zone. */
  start: string;
  teams: string;
  poolMinutes: string;
  bracketMinutes: string;
  goldMinutes: string;
  bronzeMinutes: string;
  format: EventFormat;
  poolPlay: PoolPlay;
  pools: string;
  maxRounds: string;
  roundRobinTimes: number;
  bracketSize: string;
  bracketType: BracketType;
  thirdPlace: boolean;
  gfReset: boolean;
  /** Court numbers (1 = first court) the division plays on; empty or missing = any court. */
  courts?: number[];
}

/** The format fields of a division, as Setup saves them. */
export function formatOf(d: Draft) {
  const hasPools = d.format !== 'single_elim';
  const swiss = hasPools && d.poolPlay === 'swiss';
  // Swiss rounds play as one group. Pools are lettered A–Z.
  const pools = hasPools && !swiss ? Math.min(26, Math.max(1, Math.floor(Number(d.pools)) || 1)) : 1;
  // Sizes a division can save (and a typo can't overflow).
  const size = Math.min(512, Math.max(2, Math.floor(Number(d.bracketSize)) || 2));
  const rounds = Math.min(99, Math.floor(Number(d.maxRounds)));
  return {
    format: d.format,
    pool_play: hasPools ? d.poolPlay : ('round_robin' as PoolPlay),
    pool_count: pools,
    advance_per_pool: Math.max(1, Math.floor(size / pools)),
    bracket_size: d.format === 'pools_to_bracket' ? size : null,
    max_rounds: hasPools && rounds > 0 ? rounds : null,
    round_robin_times: hasPools && !swiss ? d.roundRobinTimes : 1,
    bracket_type: d.bracketType,
    third_place_match: d.bracketType === 'single' && d.thirdPlace,
    grand_final_reset: d.bracketType === 'double' && d.gfReset,
  };
}
export type Format = ReturnType<typeof formatOf>;

/** Whether a division has a gold match (a final) and a bronze match. */
export function medalMatches(f: Format) {
  const bracket = f.format !== 'round_robin';
  return {
    gold: bracket,
    bronze: bracket && (f.bracket_type === 'medal' || f.third_place_match),
  };
}

export const teamsOf = (d: Draft) => Math.min(9999, Math.max(0, Math.floor(Number(d.teams)) || 0));

/** Whole minutes from 5 to 180 (what a division can save), with a default for blanks. */
const matchMinutes = (value: string, fallback: number) => Math.min(180, Math.max(5, Math.round(Number(value)) || fallback));

/** Match lengths as saved and planned. */
export function minutesOf(d: Draft) {
  return {
    pool: matchMinutes(d.poolMinutes, 15),
    bracket: matchMinutes(d.bracketMinutes, 20),
    gold: matchMinutes(d.goldMinutes, 20),
    bronze: matchMinutes(d.bronzeMinutes, 20),
  };
}

/**
 * The engine's view of a division. `fallbackStart` is used while the start
 * time is half-typed; `courts` is its court section (1 = first court).
 */
export function toPlanDivision(
  id: string,
  name: string,
  d: Draft,
  timeZone: string,
  fallbackStart: string,
  courts: number[] = [],
): PlanDivision {
  const f = formatOf(d);
  const teams = teamsOf(d);
  const minutes = minutesOf(d);
  return {
    id,
    name,
    start: fromZonedInput(d.start, timeZone) || fromZonedInput(fallbackStart, timeZone),
    teams,
    format: f.format,
    poolCount: f.pool_count,
    advancePerPool: f.advance_per_pool,
    // A bracket can't hold more teams than the division has.
    bracketSize: f.bracket_size === null ? null : Math.min(f.bracket_size, teams),
    swiss: f.pool_play === 'swiss',
    maxRounds: f.max_rounds,
    roundRobinTimes: f.round_robin_times,
    bracketType: f.bracket_type,
    thirdPlace: f.third_place_match,
    gfReset: f.grand_final_reset,
    poolMinutes: minutes.pool,
    bracketMinutes: minutes.bracket,
    goldMinutes: minutes.gold,
    bronzeMinutes: minutes.bronze,
    courts,
  };
}

/** A start ("2026-12-05T08:00", in the plan's time zone) moved by some minutes; unchanged if it isn't a time yet. */
export function shiftStart(start: string, minutes: number, timeZone: string) {
  const at = fromZonedInput(start, timeZone);
  return Number.isNaN(at) ? start : toZonedInput(at + minutes * MIN, timeZone);
}

/** courtNumbers: the division's courts as the planner counts them (1 = first court in use). */
export function initialDraft(e: TournamentEvent, t: Tournament, teamCount: number, courtNumbers: number[]): Draft {
  return {
    start: e.not_before ? toZonedInput(e.not_before, t.time_zone) : `${t.starts_on}T08:00`,
    teams: String(teamCount || e.max_teams || 8),
    poolMinutes: String(e.pool_match_minutes ?? suggestMinutes(e.games_to, e.best_of)),
    bracketMinutes: String(
      e.bracket_match_minutes ?? suggestMinutes(e.playoff_games_to ?? e.games_to, e.playoff_best_of ?? e.best_of),
    ),
    // From the medal rounds' own formats when they have one (e.g. gold best of 3).
    goldMinutes: String(e.gold_match_minutes ?? roundMinutes(e, e.bracket_type === 'double' ? 'grand_final' : 'final')),
    bronzeMinutes: String(e.bronze_match_minutes ?? roundMinutes(e, 'bronze')),
    format: e.format,
    poolPlay: e.pool_play,
    pools: String(e.pool_count),
    maxRounds: e.max_rounds?.toString() ?? '',
    roundRobinTimes: e.round_robin_times ?? 1,
    bracketSize: String(bracketSeeds(e)),
    bracketType: e.bracket_type,
    thirdPlace: e.third_place_match,
    gfReset: e.grand_final_reset,
    courts: courtNumbers,
  };
}

/** Suggested minutes for a bracket round: its own format, else the bracket's. */
function roundMinutes(e: TournamentEvent, key: RoundKey) {
  const f = e.round_formats.find((r) => r.key === key);
  return suggestMinutes(f?.games_to ?? e.playoff_games_to ?? e.games_to, f?.best_of ?? e.playoff_best_of ?? e.best_of);
}

/**
 * The day as planned with the saved settings: what the Planner shows before
 * any edits. The live schedule compares against it.
 */
export function savedPlan(t: Tournament, events: TournamentEvent[], teams: Team[], courts: CourtBoardRow[]): Plan {
  const active = courts.filter((c) => !c.out_of_service);
  const courtNumber = new Map(active.map((c, i) => [c.court_id, i + 1]));
  return planDay(
    events.map((e) => {
      const numbers = e.court_ids.flatMap((id) => courtNumber.get(id) ?? []);
      const count = teams.filter((x) => x.event_id === e.id && !x.withdrawn_at).length;
      return toPlanDivision(e.id, e.name, initialDraft(e, t, count, numbers), t.time_zone, `${t.starts_on}T08:00`, numbers);
    }),
    { courts: Math.max(1, active.length) },
  );
}
