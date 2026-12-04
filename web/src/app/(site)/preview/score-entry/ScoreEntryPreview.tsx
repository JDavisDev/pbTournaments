'use client';

// The score entry as players and the desk see it, at each step, with sample
// teams: to check how it looks without a match on court. Nothing is saved.
import { useState } from 'react';
import { ScoreEntry } from '@/components/ScoreEntry';
import { Card } from '@/components/ui';

function Example({
  title,
  rules,
  initial,
  step,
}: {
  title: string;
  rules: { gamesTo: number; bestOf: number; cap: number | null };
  initial?: [number, number][];
  step: 'enter' | 'confirm';
}) {
  const [submitted, setSubmitted] = useState<string | null>(null);
  // A new key starts it over.
  const [round, setRound] = useState(0);
  return (
    <Card className="flex flex-col gap-3 p-5">
      <h2 className="text-2xl">{title}</h2>
      {submitted ? (
        <div className="flex flex-col gap-3">
          <p className="text-live">Submitted (preview, nothing saved): {submitted}</p>
          <button type="button" className="min-h-11 self-start font-medium underline" onClick={() => (setSubmitted(null), setRound((n) => n + 1))}>
            Try again
          </button>
        </div>
      ) : (
        <ScoreEntry
          key={round}
          team1="Davis/Lee"
          team2="Park/Cho"
          rules={rules}
          initial={initial}
          initialStep={step}
          onCancel={() => setRound((n) => n + 1)}
          onSubmit={async (games) => setSubmitted(games.map(([a, b]) => `${a}–${b}`).join(', '))}
        />
      )}
    </Card>
  );
}

export function ScoreEntryPreview() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-4xl">Score entry preview</h1>
        <p className="mt-1 text-muted">How entering a score looks, with sample teams. Nothing here is saved.</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Example title="1. Enter the score" rules={{ gamesTo: 11, bestOf: 1, cap: null }} step="enter" />
        <Example title="2. Tap the winner" rules={{ gamesTo: 11, bestOf: 1, cap: null }} initial={[[11, 7]]} step="confirm" />
        <Example title="Best of 3" rules={{ gamesTo: 11, bestOf: 3, cap: null }} initial={[[11, 8], [9, 11], [11, 6]]} step="confirm" />
      </div>
    </div>
  );
}
