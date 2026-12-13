// Team events: teams with rosters play matches made of several doubles games
// (by default women's, men's and two mixed), with a singles tiebreaker when
// the games are tied. The rules live in the database (team_events migration);
// these are the words and summaries the screens show.
import type { Lineups, MatchDetails, RosterEntry, TeamGame } from './types';

export const TEAM_GAME_KINDS: TeamGame[] = ['womens', 'mens', 'mixed', 'open'];

const kindName: Record<TeamGame, string> = {
  womens: 'Women’s doubles',
  mens: 'Men’s doubles',
  mixed: 'Mixed doubles',
  open: 'Doubles',
};
const kindShort: Record<TeamGame, string> = { womens: 'WD', mens: 'MD', mixed: 'MX', open: 'D' };

export const teamGameKindName = (kind: TeamGame) => kindName[kind];

/** "Mixed doubles 2" when a kind repeats, else "Women's doubles". */
export function teamGameLabel(games: TeamGame[], index: number) {
  const kind = games[index];
  if (games.filter((g) => g === kind).length < 2) return kindName[kind];
  return `${kindName[kind]} ${games.slice(0, index + 1).filter((g) => g === kind).length}`;
}

/** "MX2" when a kind repeats, else "WD". */
export function teamGameShort(games: TeamGame[], index: number) {
  const kind = games[index];
  if (games.filter((g) => g === kind).length < 2) return kindShort[kind];
  return `${kindShort[kind]}${games.slice(0, index + 1).filter((g) => g === kind).length}`;
}

/** Ready-made formats for the division form. */
export const TEAM_FORMATS: { key: string; label: string; games: TeamGame[]; tiebreaker: number | null }[] = [
  { key: 'pro', label: 'Women’s, men’s and 2 mixed, singles tiebreaker if 2–2', games: ['womens', 'mens', 'mixed', 'mixed'], tiebreaker: 21 },
  { key: 'three', label: 'Women’s, men’s and mixed (3 games)', games: ['womens', 'mens', 'mixed'], tiebreaker: null },
  { key: 'mixed', label: '4 mixed doubles, singles tiebreaker if 2–2', games: ['mixed', 'mixed', 'mixed', 'mixed'], tiebreaker: 21 },
  { key: 'open', label: '4 doubles (anyone), singles tiebreaker if 2–2', games: ['open', 'open', 'open', 'open'], tiebreaker: 21 },
];

/** The ready-made format these games match, or 'custom'. */
export function teamFormatKey(games: TeamGame[], tiebreaker: number | null) {
  return (
    TEAM_FORMATS.find((f) => f.games.join() === games.join() && (f.tiebreaker === null) === (tiebreaker === null))?.key ?? 'custom'
  );
}

export const isTeamMatch = (m: { team_games?: TeamGame[] | null }) => (m.team_games?.length ?? 0) > 0;

export interface TeamTally {
  /** Games won by each team, team 1 first (the team games alone). */
  wins: [number, number];
  /** Games scored so far (not counting the tiebreaker). */
  played: number;
  /** The tiebreaker's score, when it's been played. */
  tiebreaker: [number, number] | null;
}

export function teamTally(m: { games: [number, number][] | null; team_games: TeamGame[] }): TeamTally {
  const games = m.games ?? [];
  const regular = games.slice(0, m.team_games.length);
  const wins: [number, number] = [0, 0];
  for (const [a, b] of regular) wins[a > b ? 0 : 1] += 1;
  return { wins, played: regular.length, tiebreaker: games[m.team_games.length] ?? null };
}

/** "3–1", or "2–2 · tiebreaker 21–18", team 1 first. */
export function teamScoreline(m: { games: [number, number][] | null; team_games: TeamGame[] }) {
  const { wins, tiebreaker } = teamTally(m);
  return `${wins[0]}–${wins[1]}${tiebreaker ? ` · tiebreaker ${tiebreaker[0]}–${tiebreaker[1]}` : ''}`;
}

/** The game being played now (index into team_games, or team_games.length for the tiebreaker), or null once decided. */
export function currentTeamGame(m: Pick<MatchDetails, 'games' | 'team_games' | 'tiebreaker_to' | 'status'>): number | null {
  if (m.status === 'completed' || m.status === 'cancelled') return null;
  const { wins, played, tiebreaker } = teamTally(m);
  if (played < m.team_games.length) return played;
  if (wins[0] === wins[1] && m.tiebreaker_to && !tiebreaker) return m.team_games.length;
  return null;
}

/** A player's name by id, from team_rosters. */
export function rosterNames(roster: RosterEntry[]) {
  return new Map(roster.map((r) => [r.player_id, r.name]));
}

/** "Pat D. & Jo P." for one team in one game (the tiebreaker: its order, "Pat D., Jo P., …"); null when not set. */
export function lineupText(lineups: Lineups | null, slot: 1 | 2, game: number, names: Map<string, string>, separator = ' & ') {
  const ids = lineups?.[slot === 1 ? '1' : '2']?.[game];
  if (!ids?.length) return null;
  return ids.map((id) => names.get(id) ?? '?').join(separator);
}

/**
 * A team's usual lineup from its roster, when that's clear: two women and two
 * men play the women's and men's games, and the mixed games pair them up
 * (first man with first woman, then second with second). Null for any other
 * roster; the director picks then.
 */
export function suggestedLineup(games: TeamGame[], tiebreaker: boolean, roster: RosterEntry[]): string[][] | null {
  const women = roster.filter((r) => r.gender === 'female').map((r) => r.player_id);
  const men = roster.filter((r) => r.gender === 'male').map((r) => r.player_id);
  if (women.length !== 2 || men.length !== 2 || roster.length !== 4) return null;
  let mixed = 0;
  const lineup = games.map((g) => {
    if (g === 'womens') return [...women];
    if (g === 'mens') return [...men];
    if (g === 'mixed') {
      const i = mixed++ % 2;
      return [men[i], women[i]];
    }
    return [];
  });
  if (tiebreaker) lineup.push([men[0], women[0], men[1], women[1]]);
  return lineup;
}

/**
 * A team match on court in a line: "Games 2–1 · now Mixed doubles 1", or
 * "Games 2–2 · now the tiebreaker". Null for other matches.
 */
export function courtTeamLine(c: { games: [number, number][] | null; team_games: TeamGame[] | null; tiebreaker_to: number | null }) {
  if (!c.team_games?.length) return null;
  const m = { games: c.games, team_games: c.team_games, tiebreaker_to: c.tiebreaker_to, status: 'in_progress' as const };
  const { wins } = teamTally(m);
  const now = currentTeamGame(m);
  const playing = now === null ? '' : now === c.team_games.length ? ' · now the tiebreaker' : ` · now ${teamGameLabel(c.team_games, now)}`;
  return `Games ${wins[0]}–${wins[1]}${playing}`;
}
