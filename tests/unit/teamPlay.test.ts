import { describe, expect, it } from 'vitest';
import { checkScore, checkTeamScore, describeRules, winnerScoreline, type ScoringRules } from '../../web/src/lib/scoring';
import { courtTeamLine, suggestedLineup, teamGameLabel, teamGameShort, teamScoreline } from '../../web/src/lib/teamPlay';
import { parsePlayerLines, parseRosterPlayer, parseRosters, rosterNotes, rosterWarnings } from '../../web/src/lib/teamRosters';
import type { RosterEntry, TeamGame } from '../../web/src/lib/types';

const games: TeamGame[] = ['womens', 'mens', 'mixed', 'mixed'];
const rules: ScoringRules = { gamesTo: 11, bestOf: 1, cap: null, team: { games, tiebreakerTo: 21 } };
const rows = (...g: [number, number][]) => g.map(([a, b]) => [String(a), String(b)] as [string, string]);

describe('team match scores', () => {
  it('need every game, and the team with more games wins', () => {
    expect(checkScore(rows([11, 7], [11, 9], [11, 4]), rules).error).toBe('Enter all 4 games (3 so far).');
    const check = checkScore(rows([11, 7], [11, 9], [11, 4], [5, 11]), rules);
    expect(check).toMatchObject({ winner: 1, wins: [3, 1], error: null });
    expect(winnerScoreline(check, rules)).toBe('3–1');
  });

  it('go to the tiebreaker at 2–2, and only then', () => {
    const tied = rows([11, 7], [7, 11], [11, 9], [9, 11]);
    expect(checkScore(tied, rules).error).toBe('Tied 2–2 on games: enter the tiebreaker.');
    const decided = checkScore([...tied, ['18', '21']], rules);
    expect(decided).toMatchObject({ winner: 2, error: null });
    expect(winnerScoreline(decided, rules)).toBe('2–2, tiebreaker 21–18');
    expect(checkScore([...rows([11, 7], [11, 9], [11, 4], [5, 11]), ['21', '3']], rules).error).toMatch(/only when the games are tied, not 3–1/);
  });

  it('can be saved part way, in order', () => {
    expect(checkTeamScore(rows([11, 7]), rules, true)).toMatchObject({ winner: null, error: null, wins: [1, 0] });
    expect(checkTeamScore([['', ''], ['11', '4']], rules, true).error).toBe('Enter Women’s doubles before Men’s doubles.');
  });

  it('warn about the tiebreaker by its own target', () => {
    const check = checkScore([...rows([11, 7], [7, 11], [11, 9], [9, 11]), ['15', '12']], rules);
    expect(check.warnings).toEqual(['The tiebreaker ended at 15–12, before reaching 21.']);
  });

  it('read in plain words', () => {
    expect(describeRules(rules)).toBe('4 games to 11, win by 2; tied, a singles tiebreaker to 21 (rally scoring)');
    expect(teamGameLabel(games, 3)).toBe('Mixed doubles 2');
    expect(teamGameLabel(games, 0)).toBe('Women’s doubles');
    expect(teamGameShort(games, 2)).toBe('MX1');
    expect(teamScoreline({ games: [[11, 7], [7, 11], [11, 9], [9, 11], [21, 18]], team_games: games })).toBe('2–2 · tiebreaker 21–18');
    expect(courtTeamLine({ games: [[11, 7], [7, 11]], team_games: games, tiebreaker_to: 21 })).toBe('Games 1–1 · now Mixed doubles 1');
    expect(courtTeamLine({ games: [[11, 7], [7, 11], [11, 9], [9, 11]], team_games: games, tiebreaker_to: 21 })).toBe('Games 2–2 · now the tiebreaker');
  });
});

describe('pasted rosters', () => {
  it('read a block per team, players with M or F', () => {
    const teams = parseRosters('Kitchen Kings\nPat Davis M\nJo Park (F)\nSam Lee - male\nAna Cho w\n\nDink Dynasty:\nKim Ross F\n');
    expect(teams).toEqual([
      {
        name: 'Kitchen Kings',
        players: [
          { first_name: 'Pat', last_name: 'Davis', gender: 'male' },
          { first_name: 'Jo', last_name: 'Park', gender: 'female' },
          { first_name: 'Sam', last_name: 'Lee', gender: 'male' },
          { first_name: 'Ana', last_name: 'Cho', gender: 'female' },
        ],
      },
      { name: 'Dink Dynasty', players: [{ first_name: 'Kim', last_name: 'Ross', gender: 'female' }] },
    ]);
  });

  it('read a team per line', () => {
    const teams = parseRosters('Aces: Pat Davis (M), Jo Park (F)\nLobsters: Sam Lee M / Ana Cho F');
    expect(teams.map((t) => [t.name, t.players.map((p) => `${p.last_name}:${p.gender}`)])).toEqual([
      ['Aces', ['Davis:male', 'Park:female']],
      ['Lobsters', ['Lee:male', 'Cho:female']],
    ]);
  });

  it('keep names that only look like a marker, and flag missing genders', () => {
    expect(parseRosterPlayer('Mary Kim')).toEqual({ first_name: 'Mary', last_name: 'Kim', gender: null });
    expect(parseRosterPlayer('1. Pat Davis M')).toEqual({ first_name: 'Pat', last_name: 'Davis', gender: 'male' });
    expect(rosterWarnings(parseRosters('Aces\nPat Davis\nJo Park F'), true)).toEqual([
      'Aces: add M or F after each player, for the women’s, men’s and mixed games.',
    ]);
  });

  it('suggest the usual lineup for two women and two men', () => {
    const roster = (id: string, gender: 'male' | 'female'): RosterEntry => ({
      team_id: 't', player_id: id, name: id, first_name: null, last_name: null, gender,
    });
    const lineup = suggestedLineup(games, true, [roster('m1', 'male'), roster('w1', 'female'), roster('m2', 'male'), roster('w2', 'female')]);
    expect(lineup).toEqual([['w1', 'w2'], ['m1', 'm2'], ['m1', 'w1'], ['m2', 'w2'], ['m1', 'w1', 'm2', 'w2']]);
    expect(suggestedLineup(games, true, [roster('m1', 'male')])).toBeNull();
  });
});

describe('one team at a time', () => {
  const pro = ['womens', 'mens', 'mixed', 'mixed'];
  it('reads a player per line', () => {
    expect(parsePlayerLines('Pat Davis M\n\nJo Park (F)\n')).toEqual([
      { first_name: 'Pat', last_name: 'Davis', gender: 'male' },
      { first_name: 'Jo', last_name: 'Park', gender: 'female' },
    ]);
  });
  it('says what the games still need', () => {
    expect(rosterNotes(parsePlayerLines('Pat Davis M\nSam Lee M\nJo Park F\nAna Cho F'), pro)).toEqual([]);
    expect(rosterNotes(parsePlayerLines('Pat Davis M\nSam Lee M\nJo Park F'), pro)).toEqual(['Needs at least 2 women (has 1).']);
    expect(rosterNotes(parsePlayerLines('Pat Davis\nJo Park F'), pro)).toEqual([
      'Add M or F after one player, for the women’s, men’s and mixed games.',
    ]);
    expect(rosterNotes(parsePlayerLines('Pat Davis\nJo Park'), ['open', 'open'])).toEqual([]);
    expect(rosterNotes(parsePlayerLines('Pat Davis M\nJo Park F'), ['mixed', 'mixed', 'mixed'])).toEqual([]);
  });
});
