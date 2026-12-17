'use client';

// The live motions on made-up data: a pool's standings (numbers roll, teams
// slide to their new place), a live score (digits roll like a scoreboard) and
// a bracket (the loser is struck through, the winner glows, the line to the
// next round draws in and the winner's name rolls into their next match;
// at the end, the medal matches and the champion's celebration).
// Results come in on a timer, or one at a time with Next result.
import { useEffect, useState } from 'react';
import { Bracket } from '@/components/Bracket';
import { ChampionsTakeover } from '@/components/ChampionsTakeover';
import { Rolling } from '@/components/Motion';
import { StandingsTable } from '@/components/StandingsTable';
import { Button } from '@/components/ui';
import type { MatchDetails, StandingRow } from '@/lib/types';

const POOL = ['Dink Dynasty', 'Kitchen Crew', 'Net Results', 'Third Shot Drop'];
// Pool A's six matches, in the order they finish: [team, team, score, score].
const POOL_RESULTS: [number, number, number, number][] = [
  [3, 0, 11, 6],
  [2, 1, 11, 9],
  [1, 3, 11, 4],
  [2, 0, 11, 8],
  [0, 1, 11, 7],
  [3, 2, 11, 5],
];

const SEEDS = ['Lob City', 'Erne Express', 'Paddle Battle', 'Spin Doctors', 'Volley Llamas', 'Drop Zone', 'Smash Bros.', 'Banger Brigade'];
// Who wins each bracket match, in play order (quarterfinals 1–4, semifinals 1–2, bronze, the final): team 1 or 2, and the score.
const BRACKET_RESULTS: [1 | 2, [number, number]][] = [
  [1, [11, 7]],
  [2, [9, 11]],
  [1, [11, 4]],
  [2, [10, 12]],
  [1, [11, 8]],
  [2, [6, 11]],
  [2, [8, 11]],
  [1, [11, 9]],
];

function standings(played: number): StandingRow[] {
  const rows = POOL.map((name, i) => ({ i, name, wins: 0, losses: 0, pf: 0, pa: 0 }));
  for (const [a, b, sa, sb] of POOL_RESULTS.slice(0, played)) {
    rows[a].wins++;
    rows[b].losses++;
    rows[a].pf += sa;
    rows[a].pa += sb;
    rows[b].pf += sb;
    rows[b].pa += sa;
  }
  const ranked = [...rows].sort((x, y) => y.wins - x.wins || y.pf - y.pa - (x.pf - x.pa) || x.i - y.i);
  return ranked.map((r, rank) => ({
    tournament_id: 'preview',
    event_id: 'preview',
    pool: 1,
    pool_letter: 'A',
    team_id: `pool-${r.i}`,
    team_name: r.name,
    seed: r.i + 1,
    played: r.wins + r.losses,
    wins: r.wins,
    losses: r.losses,
    win_pct: r.wins + r.losses ? r.wins / (r.wins + r.losses) : 0,
    points_for: r.pf,
    points_against: r.pa,
    point_diff: r.pf - r.pa,
    wins_vs_tied: 0,
    pool_rank: rank + 1,
    games_won: 0,
    games_lost: 0,
  }));
}

const match = (m: Partial<MatchDetails>): MatchDetails => ({
  id: '',
  tournament_id: 'preview',
  event_id: 'preview',
  event_name: 'Mixed doubles',
  event_format: 'single_elim',
  stage: 'bracket',
  side: 'main',
  round_key: 'quarterfinal',
  is_bye: false,
  team1_bye: false,
  team2_bye: false,
  pool: 0,
  pool_letter: null,
  round: 1,
  position: 1,
  label: '',
  wave: 0,
  queue_seq: '',
  on_hold: false,
  status: 'waiting',
  team1_id: null,
  team1_name: 'TBD',
  team2_id: null,
  team2_name: 'TBD',
  team1_seed: null,
  team2_seed: null,
  court_id: null,
  court_name: null,
  queued_at: null,
  assigned_at: null,
  started_at: null,
  completed_at: null,
  games: null,
  winner_team_id: null,
  forfeit: false,
  winner_to_match_id: null,
  loser_to_match_id: null,
  court_stream_url: null,
  games_to: 11,
  best_of: 1,
  point_cap: null,
  format_text: 'one game to 11, win by 2',
  team_games: [],
  tiebreaker_to: null,
  lineups: null,
  ...m,
});

/** The eight-team bracket after `played` results, with the next match on court. */
function bracket(played: number): MatchDetails[] {
  const ms: MatchDetails[] = [
    ...[0, 1, 2, 3].map((p) =>
      match({ id: `qf${p}`, round: 1, position: p, round_key: 'quarterfinal', label: `Quarterfinal ${p + 1}`, winner_to_match_id: `sf${p >> 1}` }),
    ),
    ...[0, 1].map((p) =>
      match({ id: `sf${p}`, round: 2, position: p, round_key: 'semifinal', label: `Semifinal ${p + 1}`, winner_to_match_id: 'f', loser_to_match_id: 'b' }),
    ),
    match({ id: 'b', side: 'final', round: 3, position: 0, round_key: 'bronze', label: 'Bronze' }),
    match({ id: 'f', round: 3, position: 0, round_key: 'final', label: 'Final' }),
  ];
  const byId = new Map(ms.map((m) => [m.id, m]));
  // Seeds 1 v 8, 4 v 5, 3 v 6, 2 v 7.
  [[1, 8], [4, 5], [3, 6], [2, 7]].forEach(([a, b], p) => {
    Object.assign(ms[p], {
      team1_id: `seed-${a}`,
      team1_name: SEEDS[a - 1],
      team1_seed: a,
      team2_id: `seed-${b}`,
      team2_name: SEEDS[b - 1],
      team2_seed: b,
      status: 'queued',
    });
  });
  // The later rounds wait (TBD) until results fill them, in play order.
  BRACKET_RESULTS.slice(0, played).forEach(([winner, games], i) => {
    const m = ms[i];
    const [id, name, seed] = winner === 1 ? [m.team1_id, m.team1_name, m.team1_seed] : [m.team2_id, m.team2_name, m.team2_seed];
    const [lid, lname, lseed] = winner === 1 ? [m.team2_id, m.team2_name, m.team2_seed] : [m.team1_id, m.team1_name, m.team1_seed];
    Object.assign(m, { status: 'completed', games: [games], winner_team_id: id, court_name: null });
    // The winner moves on; a semifinal's loser goes to the bronze match.
    for (const [to, t] of [
      [m.winner_to_match_id, { id, name, seed }],
      [m.loser_to_match_id, { id: lid, name: lname, seed: lseed }],
    ] as const) {
      const next = to ? byId.get(to) : undefined;
      if (!next) continue;
      const slot = m.position % 2 === 0 ? 1 : 2;
      Object.assign(next, slot === 1 ? { team1_id: t.id, team1_name: t.name, team1_seed: t.seed } : { team2_id: t.id, team2_name: t.name, team2_seed: t.seed });
      if (next.team1_id && next.team2_id) next.status = 'queued';
    }
  });
  const onCourt = ms[played];
  if (onCourt && onCourt.team1_id && onCourt.team2_id) Object.assign(onCourt, { status: 'in_progress', court_name: `Court ${(played % 4) + 1}` });
  return ms;
}

/** A game to 11 played a point at a time: the next score from this one. */
function nextPoint([a, b]: [number, number], step: number): [number, number] {
  const done = (a >= 11 || b >= 11) && Math.abs(a - b) >= 2;
  if (done) return [0, 0];
  // A steady but uneven pattern, so both sides score and the lead changes.
  return [3, 5, 6, 9, 12].some((n) => step % 13 === n) ? [a, b + 1] : step % 3 === 0 ? [a, b + 1] : [a + 1, b];
}

export function MotionPreview() {
  const [step, setStep] = useState(0);
  const [auto, setAuto] = useState(true);
  const [score, setScore] = useState<[number, number]>([0, 0]);
  const [point, setPoint] = useState(0);
  const [champions, setChampions] = useState(false);
  // A result every few seconds; after the final, a pause, then from the top.
  const last = Math.max(POOL_RESULTS.length, BRACKET_RESULTS.length);
  useEffect(() => {
    if (!auto) return;
    // A long pause after the final, for the champion's moment.
    const t = setTimeout(() => setStep((s) => (s >= last ? 0 : s + 1)), step >= last ? 9000 : 3000);
    return () => clearTimeout(t);
  }, [auto, step, last]);
  // The live score: a point every second or so.
  useEffect(() => {
    const t = setTimeout(() => {
      setScore((s) => nextPoint(s, point));
      setPoint((p) => p + 1);
    }, 1100);
    return () => clearTimeout(t);
  }, [point]);

  const pool = standings(Math.min(step, POOL_RESULTS.length));
  const matches = bracket(Math.min(step, BRACKET_RESULTS.length));

  return (
    <div className="flex flex-col gap-10">
      {/* What a player sees after saving their win in the final (team page or score link). */}
      {champions && (
        <ChampionsTakeover
          moment={{ division: 'Mixed doubles 4.5', tournament: 'Fall Classic', detail: 'Won the final 11–9 over Drop Zone' }}
          onClose={() => setChampions(false)}
        />
      )}
      <section>
        <h1 className="text-4xl">Motion preview</h1>
        <p className="mt-2 max-w-2xl text-muted">
          Made-up teams and scores, to watch the live motions without running a tournament. Results come in every few seconds.
          This page is only on this computer, not on the live site.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="primary" onClick={() => setStep((s) => Math.min(s + 1, last))} disabled={step >= last}>
            Next result
          </Button>
          <Button onClick={() => setAuto((a) => !a)}>{auto ? 'Pause' : 'Play'}</Button>
          <Button onClick={() => setStep(0)}>Start over</Button>
          <Button onClick={() => setChampions(true)}>Show the champions’ screen</Button>
        </div>
        <p className="mt-2 text-sm text-muted">
          {step} of {last} results in. Nothing moves? Your computer may be set to reduce motion (macOS: System Settings →
          Accessibility → Display).
        </p>
      </section>

      <section>
        <h2 className="mb-1 text-3xl">Standings</h2>
        <p className="mb-3 text-muted">Numbers roll to their new values; a team that moves slides to its new place, with a green glow when it moves up.</p>
        <div className="max-w-3xl">
          <StandingsTable rows={pool} tournamentId="preview" advance={2} />
        </div>
      </section>

      <section>
        <h2 className="mb-1 text-3xl">Live score</h2>
        <p className="mb-3 text-muted">Changed digits roll like a scoreboard, the last digit first.</p>
        <div className="inline-flex items-center gap-6 rounded-2xl bg-surface-2 px-6 py-4">
          <span className="font-medium">Court 2</span>
          <span className="tnum font-display text-5xl font-extrabold">
            <Rolling value={`${score[0]}–${score[1]}`} />
          </span>
        </div>
      </section>

      <section>
        <h2 className="mb-1 text-3xl">Bracket</h2>
        <p className="mb-3 text-muted">
          When a result comes in, the loser is struck through, the winner glows, the line to the next round draws in, and the winner’s
          name rolls into their next match. Once only the medal matches are left, the earlier rounds step back and the final comes
          forward. Medal places turn bronze, silver and gold, and the champion’s win glows, shines and sparks.
        </p>
        <Bracket matches={matches} />
      </section>
    </div>
  );
}
