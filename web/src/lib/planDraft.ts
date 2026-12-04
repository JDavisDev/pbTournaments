// A division as the Planner edits it: text fields straight from the inputs,
// turned into the engine's PlanDivision (lib/planner) and into the columns
// Setup saves. Shared by the tournament Planner and the public one.
import { fromZonedInput, toZonedInput } from '@/lib/format';
import type { PlanDivision } from '@/lib/planner';
import type { BracketType, EventFormat, PoolPlay } from '@/lib/types';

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
