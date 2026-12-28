'use client';

// Score entry in two steps: type the games, then tap the winner to confirm
// (winner's row green, loser's below). Tapping the loser points out the scores
// are likely in the wrong boxes. Unusual scores get a warning on the confirm step.
import { useState } from 'react';
import { errorText } from '@/lib/connection';
import { checkScore, describeRules, winnerScoreline, type ScoringRules } from '@/lib/scoring';
import { Icon } from './Icon';
import { TeamScoreEntry } from './TeamScoreEntry';
import { Button, ErrorText } from './ui';

type ScoreEntryProps = {
  team1: string;
  team2: string;
  rules: ScoringRules;
  initial?: [number, number][] | null;
  confirmLabel?: string;
  /** 'confirm': open on the tap-the-winner step with `initial` filled in (the score preview page). */
  initialStep?: 'enter' | 'confirm';
  onCancel?: () => void;
  onSubmit: (games: [number, number][]) => Promise<unknown>;
  /** Team matches: save the games so far while it's on court. */
  onSaveProgress?: (games: [number, number][]) => Promise<unknown>;
  /** Team matches: who plays each game, per team. */
  lineups?: [string | null, string | null][];
};

export function ScoreEntry(props: ScoreEntryProps) {
  // A team match has a row per game instead of a column.
  if (props.rules.team) return <TeamScoreEntry {...props} />;
  return <GamesScoreEntry {...props} />;
}

function GamesScoreEntry({
  team1,
  team2,
  rules,
  initial,
  confirmLabel = 'Confirm score',
  initialStep = 'enter',
  onCancel,
  onSubmit,
}: ScoreEntryProps) {
  // scores[team][game]
  const [scores, setScores] = useState<string[][]>(() =>
    [0, 1].map((t) => Array.from({ length: rules.bestOf }, (_, g) => (initial?.[g] ? String(initial[g][t]) : ''))),
  );
  const [step, setStep] = useState<'enter' | 'confirm'>(initialStep);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // They tapped the losing team on the confirm step.
  const [mismatch, setMismatch] = useState(false);

  const rows = scores[0].map((a, g) => [a, scores[1][g]] as [string, string]);
  const check = checkScore(rows, rules);
  const teams = [team1, team2];

  const set = (team: number, game: number, value: string) =>
    setScores((s) => s.map((row, t) => (t === team ? row.map((v, g) => (g === game ? value.replace(/\D/g, '').slice(0, 2) : v)) : row)));

  if (step === 'confirm' && check.winner) {
    const w = check.winner - 1;
    const winner = teams[w];
    const loser = teams[1 - w];
    const save = async () => {
      setBusy(true);
      setSaveError(null);
      try {
        await onSubmit(check.games);
      } catch (e) {
        setSaveError(errorText(e));
      } finally {
        setBusy(false);
      }
    };
    // One row per team, winner first: their own score in each game.
    const row = (t: number, won: boolean) => (
      <button
        type="button"
        disabled={busy}
        aria-label={won ? `${confirmLabel}: ${winner} won ${winnerScoreline(check)}` : `${loser} won?`}
        onClick={() => (won ? save() : setMismatch(true))}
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
        {check.games.map((g, i) => (
          <span
            key={i}
            className={`tnum w-12 shrink-0 text-center font-display leading-none font-extrabold ${
              won ? 'text-5xl text-live' : 'text-4xl text-muted'
            } ${g[t] > g[1 - t] ? '' : 'opacity-60'}`}
          >
            {g[t]}
          </span>
        ))}
      </button>
    );
    return (
      <div className="flex flex-col gap-4">
        <div className="text-center">
          <p className="font-display text-2xl font-bold uppercase">Tap the winner to confirm</p>
          {check.games.length > 1 && <p className="text-sm text-muted">Games {check.games.map((_, i) => i + 1).join(', ')}, left to right</p>}
        </div>
        {check.warnings.length > 0 && (
          <div role="alert" className="rounded-xl border border-called/50 bg-called-soft px-4 py-3 text-sm">
            <p className="font-semibold text-called">Is this score correct?</p>
            <ul className="mt-1 list-disc pl-5">
              {check.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
            <p className="mt-1 text-muted">{describeRules(rules)}.</p>
          </div>
        )}
        <div className="flex flex-col gap-2">
          {row(w, true)}
          {row(1 - w, false)}
        </div>
        {/* Tapping the other team usually means the scores went in the wrong boxes. */}
        {mismatch && (
          <div role="alert" className="flex flex-col gap-3 rounded-xl border border-called/50 bg-called-soft px-4 py-3">
            <p>
              <span className="font-semibold text-called">The scores say {winner} won.</span> If {loser} won, the scores are in the wrong
              boxes.
            </p>
            <Button
              type="button"
              className="self-start"
              onClick={() => {
                setScores(([a, b]) => [b, a]);
                setMismatch(false);
              }}
            >
              Swap the scores
            </Button>
          </div>
        )}
        <ErrorText>{saveError}</ErrorText>
        <Button
          type="button"
          className="h-12"
          onClick={() => {
            setMismatch(false);
            setStep('enter');
          }}
          disabled={busy}
        >
          Go back and edit
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!check.error) setStep('confirm');
      }}
    >
      <p className="text-sm text-muted">{describeRules(rules)}.</p>
      <div
        className="grid items-center gap-x-2 gap-y-2"
        style={{ gridTemplateColumns: `minmax(0, 1fr) repeat(${rules.bestOf}, 3.75rem)` }}
      >
        <span />
        {scores[0].map((_, g) => (
          <span key={g} className="text-center text-xs font-medium text-muted">
            {rules.bestOf === 1 ? 'Score' : `Game ${g + 1}`}
          </span>
        ))}
        {teams.map((name, t) => (
          <div key={t} className="contents">
            <span className="font-display text-xl leading-tight font-bold break-words uppercase">{name}</span>
            {scores[t].map((v, g) => (
              <input
                key={g}
                aria-label={`${name}, ${rules.bestOf === 1 ? 'score' : `game ${g + 1}`}`}
                className="tnum h-14 w-full rounded-lg border border-border bg-surface text-center font-display text-3xl font-bold outline-none transition focus:border-text"
                inputMode="numeric"
                pattern="[0-9]*"
                // The browser's list of past entries covers the boxes with old scores.
                autoComplete="off"
                // Typing replaces a score already there (a correction) instead of
                // running into the two-digit limit and appearing to do nothing.
                onFocus={(e) => e.currentTarget.select()}
                enterKeyHint={t === 1 && g === rules.bestOf - 1 ? 'done' : 'next'}
                autoFocus={t === 0 && g === 0}
                value={v}
                onChange={(e) => set(t, g, e.target.value)}
              />
            ))}
          </div>
        ))}
      </div>
      {tried && <ErrorText>{check.error}</ErrorText>}
      <div className={`grid gap-2 ${onCancel ? 'grid-cols-2' : ''}`}>
        {onCancel && (
          <Button type="button" className="h-12" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="primary" className="h-12">
          Submit
        </Button>
      </div>
    </form>
  );
}
