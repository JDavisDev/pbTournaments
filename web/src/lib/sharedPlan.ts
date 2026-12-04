// A plan from the public Planner (/planner): no account, nothing saved on the
// server. It lives in the page's link (?p=…, so a director can send it to a
// co-organizer) and in this browser, and becomes a real tournament with
// createTournamentFromPlan.
import { type Draft, formatOf, minutesOf, teamsOf } from './planDraft';
import { copyEvent, deleteTournament, getCourtBoard, getEvents, newTournament, saveEvent, setCourtCount, updateTournament } from './api';
import { fromZonedInput } from './format';
import type { BracketType, EventFormat, PoolPlay, Tournament } from './types';

export interface SharedDivision {
  id: string;
  name: string;
  draft: Draft;
}

export interface SharedPlan {
  courts: string;
  /** Closing time, "18:00". */
  closes: string;
  divisions: SharedDivision[];
}

export const newDivisionId = () => `d${Math.random().toString(36).slice(2, 9)}`;

/** The next Saturday (a week out if today is one), as "2026-12-05". */
function nextSaturday() {
  const d = new Date();
  d.setDate(d.getDate() + (((6 - d.getDay() + 7) % 7) || 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const base: Draft = {
  start: '',
  teams: '8',
  poolMinutes: '15',
  bracketMinutes: '20',
  goldMinutes: '25',
  bronzeMinutes: '20',
  format: 'pools_to_bracket',
  poolPlay: 'round_robin',
  pools: '1',
  maxRounds: '',
  roundRobinTimes: 1,
  bracketSize: '4',
  bracketType: 'single',
  thirdPlace: true,
  gfReset: false,
};

/** Something to start from: a typical Saturday with three divisions. */
export function examplePlan(): SharedPlan {
  const day = nextSaturday();
  return {
    courts: '8',
    closes: '18:00',
    divisions: [
      { id: newDivisionId(), name: 'Mixed Doubles 3.5', draft: { ...base, start: `${day}T08:00`, teams: '16', pools: '4', bracketSize: '8' } },
      { id: newDivisionId(), name: 'Men’s Doubles 4.0', draft: { ...base, start: `${day}T09:00`, teams: '12', pools: '2', bracketSize: '4' } },
      { id: newDivisionId(), name: 'Women’s Doubles 3.0', draft: { ...base, start: `${day}T12:00`, teams: '8', bracketType: 'medal' } },
    ],
  };
}

/** Another division like the last one. */
export function newDivision(plan: SharedPlan): SharedDivision {
  const last = plan.divisions.at(-1);
  return { id: newDivisionId(), name: `Division ${plan.divisions.length + 1}`, draft: { ...(last?.draft ?? { ...base, start: `${nextSaturday()}T08:00` }) } };
}

/** Most divisions a plan holds (and a link carries). */
export const MAX_DIVISIONS = 30;
/** The free planner's limits, so a typo (or a link) can't stall the page: 64 teams makes 2,000 matches in one pool. */
export const MAX_PLAN_TEAMS = 64;
const MAX_SWISS_ROUNDS = 20;

export const planCourts = (plan: SharedPlan) => Math.min(64, Math.max(1, Math.floor(Number(plan.courts)) || 1));

/** A division as the free planner schedules it: within its limits. `capped` when that changed it. */
export function withinLimits(d: Draft): { draft: Draft; capped: boolean } {
  const teams = teamsOf(d) > MAX_PLAN_TEAMS;
  const rounds = Number(d.maxRounds) > MAX_SWISS_ROUNDS;
  const pools = Number(d.pools) > 26;
  if (!teams && !rounds && !pools) return { draft: d, capped: false };
  return {
    draft: {
      ...d,
      teams: teams ? String(MAX_PLAN_TEAMS) : d.teams,
      maxRounds: rounds ? String(MAX_SWISS_ROUNDS) : d.maxRounds,
      pools: pools ? '26' : d.pools,
    },
    capped: true,
  };
}

// The link form: short, so it fits in a text message. One array per division.
const FORMATS: EventFormat[] = ['pools_to_bracket', 'round_robin', 'single_elim'];
const POOL_PLAY: PoolPlay[] = ['round_robin', 'swiss'];
const BRACKETS: BracketType[] = ['single', 'double', 'medal'];

export function encodePlan(plan: SharedPlan): string {
  const packed = {
    v: 1,
    c: plan.courts,
    x: plan.closes,
    d: plan.divisions.map(({ name, draft: d }) => [
      name,
      d.start,
      d.teams,
      d.poolMinutes,
      d.bracketMinutes,
      d.goldMinutes,
      d.bronzeMinutes,
      FORMATS.indexOf(d.format),
      POOL_PLAY.indexOf(d.poolPlay),
      d.pools,
      d.maxRounds,
      d.roundRobinTimes,
      d.bracketSize,
      BRACKETS.indexOf(d.bracketType),
      d.thirdPlace ? 1 : 0,
      d.gfReset ? 1 : 0,
      d.courts ?? [],
    ]),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(packed));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** null when the link is damaged or from somewhere else. */
export function decodePlan(code: string): SharedPlan | null {
  try {
    const bin = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
    const json = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    const p = JSON.parse(json);
    if (p?.v !== 1 || !Array.isArray(p.d) || p.d.length === 0 || p.d.length > MAX_DIVISIONS) return null;
    const str = (v: unknown, fallback: string) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, 80) : fallback);
    const pick = <T,>(list: T[], i: unknown) => list[typeof i === 'number' && list[i] !== undefined ? i : 0];
    return {
      courts: str(p.c, '4'),
      closes: /^\d\d:\d\d$/.test(p.x) ? p.x : '18:00',
      divisions: p.d.map((r: unknown[]) => {
        if (!Array.isArray(r)) throw new Error('bad division');
        return {
          id: newDivisionId(),
          name: str(r[0], 'Division'),
          draft: {
            start: /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(String(r[1])) ? String(r[1]) : `${nextSaturday()}T08:00`,
            teams: str(r[2], '8'),
            poolMinutes: str(r[3], '15'),
            bracketMinutes: str(r[4], '20'),
            goldMinutes: str(r[5], '20'),
            bronzeMinutes: str(r[6], '20'),
            format: pick(FORMATS, r[7]),
            poolPlay: pick(POOL_PLAY, r[8]),
            pools: str(r[9], '1'),
            maxRounds: str(r[10], ''),
            roundRobinTimes: [1, 2, 3].includes(r[11] as number) ? (r[11] as number) : 1,
            bracketSize: str(r[12], '4'),
            bracketType: pick(BRACKETS, r[13]),
            thirdPlace: r[14] === 1,
            gfReset: r[15] === 1,
            courts: Array.isArray(r[16]) ? (r[16] as unknown[]).filter((n): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 64) : [],
          },
        };
      }),
    };
  } catch {
    return null;
  }
}

// This browser's copy, so a plan survives closing the tab (and signing in to make it real).
const KEY = 'courtside-plan';

export function savePlanLocally(plan: SharedPlan) {
  try {
    localStorage.setItem(KEY, encodePlan(plan));
  } catch {}
}

export function loadLocalPlan(): SharedPlan | null {
  try {
    const code = localStorage.getItem(KEY);
    return code ? decodePlan(code) : null;
  } catch {
    return null;
  }
}

// The time zones Setup offers.
const ZONES = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'Pacific/Honolulu'];

/**
 * A draft tournament with the plan's divisions, courts and start times, ready
 * for Setup. Needs a signed-in account. The divisions keep the new
 * tournament's default kind and skill level (Setup sets them).
 *
 * Several steps, not one: if a step fails after the tournament is made, the
 * half-made draft is deleted and the error thrown, so trying again doesn't
 * leave an extra tournament behind. If it can't be deleted, it comes back with
 * `problem` so the director finishes that one in Setup instead.
 */
export async function createTournamentFromPlan(
  plan: SharedPlan,
  organizationId: string | null,
  simple: boolean,
): Promise<{ tournament: Tournament; problem: string | null }> {
  const t = await newTournament(organizationId, simple);
  try {
    const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const timeZone = ZONES.includes(browserZone) ? browserZone : t.time_zone;
    const firstDay = plan.divisions.map((d) => d.draft.start.slice(0, 10)).sort()[0];
    await updateTournament(t.id, { starts_on: firstDay || t.starts_on, time_zone: timeZone });
    await setCourtCount(t.id, planCourts(plan));
    // Court numbers in the plan are the new tournament's courts, in order.
    const courtIds = (await getCourtBoard(t.id)).map((c) => c.court_id);

    // The new tournament comes with one division: the first one takes it, the rest are copies.
    const [first] = await getEvents(t.id);
    for (const [i, { name, draft: d }] of plan.divisions.entries()) {
      const eventId = i === 0 ? first.id : (await copyEvent(first.id)).id;
      const minutes = minutesOf(d);
      const start = fromZonedInput(d.start, timeZone);
      await saveEvent({
        ...formatOf(d),
        id: eventId,
        tournament_id: t.id,
        name: name.trim() || `Division ${i + 1}`,
        sort_order: i,
        max_teams: teamsOf(d) || null,
        not_before: Number.isNaN(start) ? null : new Date(start).toISOString(),
        pool_match_minutes: minutes.pool,
        bracket_match_minutes: minutes.bracket,
        gold_match_minutes: minutes.gold,
        bronze_match_minutes: minutes.bronze,
        court_ids: (d.courts ?? []).flatMap((n) => courtIds[n - 1] ?? []),
      });
    }
    return { tournament: t, problem: null };
  } catch (e) {
    const problem = (e as Error).message;
    try {
      await deleteTournament(t.id);
    } catch {
      return { tournament: t, problem };
    }
    throw new Error(`The tournament couldn’t be made: ${problem}`);
  }
}

/**
 * "Create" clicked while signed out: remembered in this browser (not the link,
 * so nobody can send a link that makes a tournament for whoever opens it), and
 * finished when the director comes back from signing in within the hour.
 */
const PENDING_KEY = 'courtside-plan-create';

export function markCreatePending(kind: 'full' | 'basic') {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify({ kind, at: Date.now() }));
  } catch {}
}

/** Read only: React may run the reader twice, so clearPendingCreate is separate. */
export function pendingCreate(): 'full' | 'basic' | null {
  try {
    const { kind, at } = JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null') ?? {};
    return (kind === 'full' || kind === 'basic') && Date.now() - at < 60 * 60_000 ? kind : null;
  } catch {
    return null;
  }
}

export function clearPendingCreate() {
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {}
}
