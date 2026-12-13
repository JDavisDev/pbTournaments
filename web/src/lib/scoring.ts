// Checks a score before it's saved: what blocks saving (a tie, too few games)
// and what only needs a second look (11-10 without a cap, 14-11). The database
// accepts any finished score, because formats vary.
import { teamGameLabel } from './teamPlay';
import type { TeamGame } from './types';

export interface ScoringRules {
  gamesTo: number;
  bestOf: number;
  /** Hard cap: a game ends at this score even when won by 1. */
  cap: number | null;
  /** A team match: its games in order, and the singles tiebreaker's game score (null = none). */
  team?: { games: TeamGame[]; tiebreakerTo: number | null } | null;
}

/** A match's rules: its round's format, else the event's (see match_details). */
export function rulesOf(m: {
  games_to: number | null;
  best_of: number | null;
  point_cap: number | null;
  team_games?: TeamGame[] | null;
  tiebreaker_to?: number | null;
}): ScoringRules {
  return {
    gamesTo: m.games_to ?? 11,
    bestOf: m.best_of ?? 1,
    cap: m.point_cap ?? null,
    team: m.team_games?.length ? { games: m.team_games, tiebreakerTo: m.tiebreaker_to ?? null } : null,
  };
}

const winBy = (r: Pick<ScoringRules, 'gamesTo' | 'cap'>) =>
  // A cap equal to the game score is win by 1.
  r.cap === r.gamesTo ? 'win by 1' : `win by 2${r.cap ? `, capped at ${r.cap}` : ''}`;

export function describeRules(r: ScoringRules) {
  if (r.team) {
    const tiebreaker = r.team.tiebreakerTo ? `; tied, a singles tiebreaker to ${r.team.tiebreakerTo} (rally scoring)` : '';
    return `${r.team.games.length} games to ${r.gamesTo}, ${winBy(r)}${tiebreaker}`;
  }
  const games = r.bestOf === 1 ? 'One game' : `Best of ${r.bestOf}`;
  return `${games} to ${r.gamesTo}, ${winBy(r)}`;
}

export interface ScoreCheck {
  /** Team 1's score first. */
  games: [number, number][];
  /** Null until the match is decided. */
  winner: 1 | 2 | null;
  /** Games won (team matches: the team games, not the tiebreaker). */
  wins: [number, number];
  /** Can't be saved. */
  error: string | null;
  /** Can be saved after the director confirms. */
  warnings: string[];
}

/** A second look at one finished game against its target score and cap. */
function gameWarning(label: string, g: [number, number], gamesTo: number, cap: number | null): string | null {
  const [hi, lo] = [Math.max(...g), Math.min(...g)];
  const cappedFinish = cap !== null && hi === cap;
  if (cap !== null && hi > cap) return `${label} went past the cap of ${cap} (${hi}–${lo}).`;
  if (hi < gamesTo) return `${label} ended at ${hi}–${lo}, before reaching ${gamesTo}.`;
  if (hi - lo === 1 && !cappedFinish) return `${label} was won by 1 point (${hi}–${lo}).`;
  // Past the target, a game ends as soon as one side leads by 2.
  if (hi > gamesTo && hi - lo > 2 && !cappedFinish) return `${label} would have ended at ${Math.max(gamesTo, lo + 2)}–${lo}, not ${hi}–${lo}.`;
  return null;
}

export function checkScore(rows: [string, string][], rules: ScoringRules): ScoreCheck {
  if (rules.team) return checkTeamScore(rows, rules, false);
  const needed = Math.floor(rules.bestOf / 2) + 1;
  const games: [number, number][] = [];
  const wins: [number, number] = [0, 0];
  const warnings: string[] = [];
  const fail = (error: string): ScoreCheck => ({ games, winner: null, wins, error, warnings });

  for (const [i, [a, b]] of rows.entries()) {
    const n = i + 1;
    if (a === '' && b === '') continue;
    if (a === '' || b === '') return fail(`Enter both scores for game ${n}.`);
    if (wins[0] === needed || wins[1] === needed) return fail(`The match was already won before game ${n}.`);
    const g: [number, number] = [Number(a), Number(b)];
    const [hi, lo] = [Math.max(...g), Math.min(...g)];
    if (hi > 99) return fail(`Game ${n}: ${hi} isn’t a possible score.`);
    if (hi === lo) return fail(`Game ${n} can’t end tied.`);
    games.push(g);
    wins[g[0] > g[1] ? 0 : 1] += 1;
    const warning = gameWarning(rules.bestOf === 1 ? 'The game' : `Game ${n}`, g, rules.gamesTo, rules.cap);
    if (warning) warnings.push(warning);
  }

  if (games.length === 0) return fail('Enter the score.');
  if (wins[0] < needed && wins[1] < needed) {
    return fail(`Best of ${rules.bestOf}: a team needs ${needed} game wins.`);
  }
  return { games, winner: wins[0] === needed ? 1 : 2, wins, error: null, warnings };
}

/**
 * A team match (rows: one per game, then the tiebreaker), as the database
 * checks it (private.team_score_slot): games in order, every game played, and
 * the tiebreaker only when the games are tied. partial: games so far are fine
 * (winner stays null until it's decided).
 */
export function checkTeamScore(rows: [string, string][], rules: ScoringRules, partial: boolean): ScoreCheck {
  const team = rules.team!;
  const count = team.games.length;
  const games: [number, number][] = [];
  const wins: [number, number] = [0, 0];
  const warnings: string[] = [];
  const fail = (error: string): ScoreCheck => ({ games, winner: null, wins, error, warnings });
  let gap: string | null = null;

  for (const [i, [a, b]] of rows.slice(0, count + (team.tiebreakerTo ? 1 : 0)).entries()) {
    const tiebreaker = i === count;
    const label = tiebreaker ? 'The tiebreaker' : teamGameLabel(team.games, i);
    if (a === '' && b === '') {
      gap ??= label;
      continue;
    }
    if (gap) return fail(`Enter ${gap.replace(/^The /, 'the ')} before ${label.replace(/^The /, 'the ')}.`);
    if (a === '' || b === '') return fail(`Enter both scores for ${label.replace(/^The /, 'the ')}.`);
    const g: [number, number] = [Number(a), Number(b)];
    const [hi, lo] = [Math.max(...g), Math.min(...g)];
    if (hi > 99) return fail(`${label}: ${hi} isn’t a possible score.`);
    if (hi === lo) return fail(`${label} can’t end tied.`);
    if (tiebreaker && wins[0] !== wins[1]) return fail(`The tiebreaker is played only when the games are tied, not ${wins[0]}–${wins[1]}.`);
    games.push(g);
    const warning = tiebreaker ? gameWarning(label, g, team.tiebreakerTo!, null) : gameWarning(label, g, rules.gamesTo, rules.cap);
    if (warning) warnings.push(warning);
    if (tiebreaker) return { games, winner: g[0] > g[1] ? 1 : 2, wins, error: null, warnings };
    wins[g[0] > g[1] ? 0 : 1] += 1;
  }

  const done = (winner: 1 | 2 | null): ScoreCheck => ({ games, winner, wins, error: null, warnings });
  if (games.length < count) {
    if (partial) return done(null);
    return fail(games.length === 0 ? 'Enter the score.' : `Enter all ${count} games (${games.length} so far).`);
  }
  if (wins[0] === wins[1]) {
    if (partial) return done(null);
    return fail(`Tied ${wins[0]}–${wins[1]} on games: enter the tiebreaker.`);
  }
  return done(wins[0] > wins[1] ? 1 : 2);
}

/** "11–9" or "2–1 (11–9, 8–11, 11–6)", from the winner's side; team matches "3–1" or "2–2, tiebreaker 21–18". */
export function winnerScoreline(check: ScoreCheck, rules?: ScoringRules) {
  if (!check.winner) return '';
  const w = check.winner - 1;
  const l = 1 - w;
  if (rules?.team) {
    const tb = check.games[rules.team.games.length];
    return `${check.wins[w]}–${check.wins[l]}${tb ? `, tiebreaker ${tb[w]}–${tb[l]}` : ''}`;
  }
  const games = check.games.map((g) => `${g[w]}–${g[l]}`);
  return games.length === 1 ? games[0] : `${check.wins[w]}–${check.wins[l]} (${games.join(', ')})`;
}
