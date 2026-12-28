'use client';

// Score entry for a team match: a row per game (women's, men's, mixed...),
// then the singles tiebreaker once the games are tied. Games can be saved as
// they finish ("Save games so far"); once the games decide the match, tap the
// winner to confirm, as for any match (ScoreEntry).
import { useState } from 'react';
import { errorText } from '@/lib/connection';
import { checkTeamScore, describeRules, winnerScoreline, type ScoringRules } from '@/lib/scoring';
import { teamGameLabel } from '@/lib/teamPlay';
import { Icon } from './Icon';
import { Button, ErrorText } from './ui';

export function TeamScoreEntry({
  team1,
  team2,
  rules,
  initial,
  lineups,
  confirmLabel = 'Confirm score',
  onCancel,
  onSubmit,
  onSaveProgress,
}: {
  team1: string;
  team2: string;
  rules: ScoringRules;
  initial?: [number, number][] | null;
  /** Who plays each game, per team ("Pat D. & Jo P."), shown under the game. */
  lineups?: [string | null, string | null][];
  confirmLabel?: string;
  onCancel?: () => void;
  onSubmit: (games: [number, number][]) => Promise<unknown>;
  /** Saves the games so far while the match is on court. Without it, only a finished score can be saved. */
  onSaveProgress?: (games: [number, number][]) => Promise<unknown>;
}) {
  const team = rules.team!;
  const rowCount = team.games.length + (team.tiebreakerTo ? 1 : 0);
  // scores[game][team]
  const [scores, setScores] = useState<[string, string][]>(() =>
    Array.from({ length: rowCount }, (_, g) => (initial?.[g] ? [String(initial[g][0]), String(initial[g][1])] : ['', ''])),
  );
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState(false);

  const check = checkTeamScore(scores, rules, true);
  const teams = [team1, team2];
  const regularDone = check.games.length >= team.games.length;
  const tied = check.wins[0] === check.wins[1];
  // The tiebreaker shows once it's needed (or when it already has a score).
  const showTiebreaker = !!team.tiebreakerTo && ((regularDone && tied) || scores[team.games.length]?.some((v) => v !== ''));
  const decided = !check.error && check.winner !== null;

  const set = (game: number, side: number, value: string) =>
    setScores((s) => s.map((row, g) => (g === game ? (row.map((v, t) => (t === side ? value.replace(/\D/g, '').slice(0, 2) : v)) as [string, string]) : row)));

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setSaveError(null);
    try {
      await fn();
    } catch (e) {
      setSaveError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const label = (g: number) => (g === team.games.length ? `Tiebreaker · singles to ${team.tiebreakerTo}` : teamGameLabel(team.games, g));

  if (step === 'confirm' && decided) {
    const w = check.winner! - 1;
    const winner = teams[w];
    const loser = teams[1 - w];
    const row = (t: number, won: boolean) => (
      <button
        type="button"
        disabled={busy}
        aria-label={won ? `${confirmLabel}: ${winner} won ${winnerScoreline(check, rules)}` : `${loser} won?`}
        onClick={() => (won ? run(() => onSubmit(check.games)) : setMismatch(true))}
        className={`flex w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left transition active:scale-[0.99] disabled:opacity-70 ${
          won ? 'border-live bg-live-soft' : 'border-border bg-surface hover:border-muted'
        }`}
      >
        <span className="min-w-0 flex-1">
          <span
            className={`mb-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold tracking-widest uppercase ${
              won ? 'bg-live text-white' : 'bg-surface-2 text-muted'
            }`}
          >
            {won && <Icon name="check" className="h-3.5 w-3.5" />}
            {won ? (busy ? 'Saving…' : 'Won') : 'Lost'}
          </span>
          <span className="block font-display text-xl leading-tight font-bold break-words uppercase">{teams[t]}</span>
        </span>
        <span className={`tnum shrink-0 text-right font-display leading-none font-extrabold ${won ? 'text-5xl text-live' : 'text-4xl text-muted'}`}>
          {check.wins[t]}
          <span className="block text-xs font-medium tracking-wide text-muted uppercase">games</span>
        </span>
      </button>
    );
    return (
      <div className="flex flex-col gap-4">
        <p className="text-center font-display text-2xl font-bold uppercase">Tap the winner to confirm</p>
        {check.warnings.length > 0 && (
          <div role="alert" className="rounded-xl border border-called/50 bg-called-soft px-4 py-3 text-sm">
            <p className="font-semibold text-called">Is this score correct?</p>
            <ul className="mt-1 list-disc pl-5">
              {check.warnings.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
            <p className="mt-1 text-muted">{describeRules(rules)}.</p>
          </div>
        )}
        <div className="flex flex-col gap-2">
          {row(w, true)}
          {row(1 - w, false)}
        </div>
        <GameTable teams={teams} games={check.games} label={label} />
        {mismatch && (
          <div role="alert" className="flex flex-col gap-3 rounded-xl border border-called/50 bg-called-soft px-4 py-3">
            <p>
              <span className="font-semibold text-called">The scores say {winner} won.</span> If {loser} won, the scores are in the wrong
              columns.
            </p>
            <Button
              type="button"
              className="self-start"
              onClick={() => {
                setScores((s) => s.map(([a, b]) => [b, a]));
                setMismatch(false);
              }}
            >
              Swap the columns
            </Button>
          </div>
        )}
        <ErrorText>{saveError}</ErrorText>
        <Button type="button" className="h-12" disabled={busy} onClick={() => (setMismatch(false), setStep('enter'))}>
          Go back and edit
        </Button>
      </div>
    );
  }

  const leader = check.wins[0] === check.wins[1] ? null : check.wins[0] > check.wins[1] ? 0 : 1;
  return (
    <form
      className="flex flex-col gap-4"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (check.error) return;
        if (decided) setStep('confirm');
        else if (onSaveProgress) run(() => onSaveProgress(check.games));
      }}
    >
      <p className="text-sm text-muted">{describeRules(rules)}.</p>
      <div className="grid items-center gap-x-2 gap-y-2" style={{ gridTemplateColumns: 'minmax(0, 1fr) 3.75rem 3.75rem' }}>
        <span />
        {teams.map((name, t) => (
          <span key={t} className="truncate text-center text-xs font-semibold uppercase" title={name}>
            {name}
          </span>
        ))}
        {scores.map((row, g) =>
          g === team.games.length && !showTiebreaker ? null : (
            <div key={g} className="contents">
              <span className="min-w-0">
                <span className="block leading-tight font-semibold">{label(g)}</span>
                {lineups?.[g] && (lineups[g][0] || lineups[g][1]) && (
                  <span className="block truncate text-xs text-muted">
                    {lineups[g][0] ?? '—'} v {lineups[g][1] ?? '—'}
                  </span>
                )}
              </span>
              {row.map((v, t) => (
                <input
                  key={t}
                  aria-label={`${teams[t]}, ${label(g)}`}
                  className="tnum h-14 w-full rounded-lg border border-border bg-surface text-center font-display text-3xl font-bold outline-none transition focus:border-text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  onFocus={(e) => e.currentTarget.select()}
                  enterKeyHint="next"
                  autoFocus={g === Math.min(check.games.length, rowCount - 1) && t === 0}
                  value={v}
                  onChange={(e) => set(g, t, e.target.value)}
                />
              ))}
            </div>
          ),
        )}
      </div>
      {check.games.length > 0 && !check.error && (
        <p className="text-center font-semibold" role="status">
          {check.winner
            ? `${teams[check.winner - 1]} win ${winnerScoreline(check, rules)}`
            : leader === null
              ? `Tied ${check.wins[0]}–${check.wins[1]} on games${regularDone && team.tiebreakerTo ? ': play the tiebreaker' : ''}`
              : `${teams[leader]} lead ${check.wins[leader]}–${check.wins[1 - leader]}`}
        </p>
      )}
      {tried && <ErrorText>{check.error}</ErrorText>}
      <ErrorText>{saveError}</ErrorText>
      <div className={`grid gap-2 ${onCancel ? 'grid-cols-2' : ''}`}>
        {onCancel && (
          <Button type="button" className="h-12" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="primary" className="h-12" disabled={busy || (!decided && !onSaveProgress)}>
          {busy ? 'Saving…' : decided ? 'Submit' : 'Save games so far'}
        </Button>
      </div>
      {!decided && !onSaveProgress && <p className="text-sm text-muted">Enter every game to submit the score.</p>}
    </form>
  );
}

/** The games, one line each: who won it in bold. */
function GameTable({ teams, games, label }: { teams: string[]; games: [number, number][]; label: (game: number) => string }) {
  return (
    <table className="tnum w-full text-sm">
      <thead>
        <tr className="text-xs text-muted">
          <th className="py-1 text-left font-medium">Game</th>
          {teams.map((t) => (
            <th key={t} className="max-w-24 truncate px-2 py-1 text-right font-medium">
              {t}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {games.map((g, i) => (
          <tr key={i} className="border-t border-border">
            <td className="py-1.5">{label(i)}</td>
            {g.map((p, t) => (
              <td key={t} className={`px-2 py-1.5 text-right ${p > g[1 - t] ? 'font-bold' : 'text-muted'}`}>
                {p}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
