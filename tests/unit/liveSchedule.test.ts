import { describe, expect, it } from 'vitest';
import { liveSchedule } from '../../web/src/lib/liveSchedule';
import type { CourtBoardRow, MatchDetails, TournamentEvent } from '../../web/src/lib/types';

const NOW = Date.parse('2026-11-07T15:00:00Z');
const MIN = 60_000;
const at = (minutes: number) => new Date(NOW + minutes * MIN).toISOString();

const event = (over: Partial<TournamentEvent> = {}) =>
  ({
    id: 'e1',
    name: 'Mixed 3.5',
    format: 'round_robin',
    not_before: null,
    playoffs_seeded_at: null,
    pool_match_minutes: 20,
    bracket_match_minutes: 30,
    gold_match_minutes: null,
    bronze_match_minutes: null,
    court_ids: [],
    ...over,
  }) as TournamentEvent;

const court = (n: number) => ({ court_id: `c${n}`, court_name: `Court ${n}`, out_of_service: false }) as CourtBoardRow;

let seq = 0;
const match = (id: string, over: Partial<MatchDetails> = {}) =>
  ({
    id,
    event_id: 'e1',
    stage: 'pool',
    round_key: 'pool',
    label: id,
    status: 'queued',
    is_bye: false,
    team1_bye: false,
    team2_bye: false,
    team1_id: `${id}-a`,
    team2_id: `${id}-b`,
    team1_name: 'A',
    team2_name: 'B',
    team1_seed: null,
    team2_seed: null,
    court_id: null,
    assigned_at: null,
    started_at: null,
    completed_at: null,
    forfeit: false,
    winner_to_match_id: null,
    loser_to_match_id: null,
    queue_seq: String(++seq),
    ...over,
  }) as MatchDetails;

const run = (matches: MatchDetails[], events = [event()], courts = [court(1), court(2)]) =>
  liveSchedule({ now: NOW, slotMinutes: 20, events, courts, matches });

describe('liveSchedule', () => {
  it('keeps played matches, runs the ones on court to their end, and lays out the rest', () => {
    const s = run([
      match('done', { status: 'completed', court_id: 'c1', assigned_at: at(-25), completed_at: at(-5) }),
      match('on', { status: 'in_progress', court_id: 'c2', assigned_at: at(-10) }),
      match('q1'),
      match('q2'),
      match('q3'),
    ]);
    const by = new Map(s.matches.map((m) => [m.id, m]));
    expect(by.get('done')).toMatchObject({ live: 'done', court: 1, start: NOW - 25 * MIN, end: NOW - 5 * MIN });
    expect(by.get('on')).toMatchObject({ live: 'playing', court: 2, end: NOW + 10 * MIN });
    // Court 1 is free now; court 2 frees in 10 minutes.
    expect(by.get('q1')).toMatchObject({ court: 1, start: NOW, end: NOW + 20 * MIN });
    expect(by.get('q2')).toMatchObject({ court: 2, start: NOW + 10 * MIN });
    expect(by.get('q3')).toMatchObject({ court: 1, start: NOW + 20 * MIN });
    expect(s.divisions[0]).toMatchObject({ left: 3, playing: 1, end: NOW + 40 * MIN });
    expect(s.unplaced).toBe(0);
  });

  it('starts a bracket round once the matches feeding it are done', () => {
    const s = run([
      match('sf1', { stage: 'bracket', round_key: 'semifinal', winner_to_match_id: 'f' }),
      match('sf2', { stage: 'bracket', round_key: 'semifinal', winner_to_match_id: 'f' }),
      match('sf3x', { stage: 'bracket', round_key: 'semifinal', event_id: 'e2' }),
      match('f', { stage: 'bracket', round_key: 'final', status: 'waiting', team1_id: null, team2_id: null }),
    ], [event({ format: 'single_elim' }), event({ id: 'e2', name: 'Other' })], [court(1), court(2), court(3)]);
    const by = new Map(s.matches.map((m) => [m.id, m]));
    // Semis are 30 minutes; the final waits for both even with a court free.
    expect(by.get('f')!.start).toBe(NOW + 30 * MIN);
  });

  it('plays the grand final reset after the grand final', () => {
    const s = run([
      match('gf', { stage: 'bracket', side: 'final', round: 1, round_key: 'grand_final', label: 'Grand Final' }),
      match('gf2', {
        stage: 'bracket',
        side: 'final',
        round: 2,
        round_key: 'grand_final',
        label: 'Grand Final (if needed)',
        status: 'waiting',
        team1_id: null,
        team2_id: null,
      }),
    ], [event({ format: 'single_elim' })]);
    const by = new Map(s.matches.map((m) => [m.id, m]));
    expect(by.get('gf2')).toMatchObject({ optional: true, start: NOW + 30 * MIN });
    // A final that may not be played doesn't count toward the finish.
    expect(s.divisions[0].end).toBe(NOW + 30 * MIN);
  });

  it('holds a seeded bracket until pool play ends', () => {
    const s = run([
      match('p1'),
      match('p2'),
      match('p3'),
      match('b1', { stage: 'bracket', round_key: 'final', status: 'waiting', team1_id: null, team2_id: null, team1_seed: 1, team2_seed: 2 }),
    ], [event({ format: 'pools_to_bracket' })]);
    const by = new Map(s.matches.map((m) => [m.id, m]));
    // Two courts: p1, p2 at 0–20, p3 at 20–40; the bracket after that.
    expect(by.get('b1')!.start).toBe(NOW + 40 * MIN);
    expect(s.divisions[0].poolsEnd).toBe(NOW + 40 * MIN);
  });

  it('uses how long matches are actually taking once a few have finished', () => {
    const played = [0, 1, 2].map((i) =>
      match(`d${i}`, { status: 'completed', court_id: 'c1', assigned_at: at(-200 + i * 40), completed_at: at(-200 + i * 40 + 30) }),
    );
    const s = run([...played, match('q')], [event()], [court(1)]);
    const q = s.matches.find((m) => m.id === 'q')!;
    expect(q.end - q.start).toBe(30 * MIN);
  });
});
