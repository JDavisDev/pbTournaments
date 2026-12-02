import { describe, expect, it } from 'vitest';
import { checkScore, winnerScoreline } from '../../web/src/lib/scoring';

const to11 = { gamesTo: 11, bestOf: 1, cap: null };
const bestOf3 = { gamesTo: 11, bestOf: 3, cap: null };

describe('checking a score before it’s saved', () => {
  it('accepts a normal game and names the winner', () => {
    const check = checkScore([['9', '11']], to11);
    expect(check).toMatchObject({ winner: 2, error: null, warnings: [] });
    expect(winnerScoreline(check)).toBe('11–9');
  });

  it('refuses ties, half-entered games and too few game wins', () => {
    expect(checkScore([['11', '11']], to11).error).toMatch(/tied/);
    expect(checkScore([['11', '']], to11).error).toMatch(/both scores/);
    expect(checkScore([['11', '5'], ['', ''], ['', '']], bestOf3).error).toMatch(/needs 2 game wins/);
    expect(checkScore([['11', '5'], ['11', '7'], ['11', '9']], bestOf3).error).toMatch(/already won before game 3/);
  });

  it('asks for a second look at scores the rules wouldn’t produce', () => {
    expect(checkScore([['11', '10']], to11).warnings).toEqual(['The game was won by 1 point (11–10).']);
    expect(checkScore([['9', '7']], to11).warnings).toEqual(['The game ended at 9–7, before reaching 11.']);
    // Past 11, the game ends once a side leads by 2.
    expect(checkScore([['13', '9']], to11).warnings).toEqual(['The game would have ended at 11–9, not 13–9.']);
    expect(checkScore([['15', '11']], to11).warnings).toEqual(['The game would have ended at 13–11, not 15–11.']);
    expect(checkScore([['13', '11']], to11).warnings).toEqual([]);
  });

  it('a cap ends the game, and a cap equal to the target is win by 1', () => {
    expect(checkScore([['15', '14']], { gamesTo: 11, bestOf: 1, cap: 15 }).warnings).toEqual([]);
    expect(checkScore([['16', '14']], { gamesTo: 11, bestOf: 1, cap: 15 }).warnings).toEqual(['The game went past the cap of 15 (16–14).']);
    expect(checkScore([['11', '10']], { gamesTo: 11, bestOf: 1, cap: 11 }).warnings).toEqual([]);
  });

  it('reads best of 3 from the winner’s side', () => {
    const check = checkScore([['11', '8'], ['6', '11'], ['11', '4']], bestOf3);
    expect(check.winner).toBe(1);
    expect(winnerScoreline(check)).toBe('2–1 (11–8, 6–11, 11–4)');
  });
});
