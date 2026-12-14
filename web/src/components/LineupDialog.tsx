'use client';

// Staff: one team's lineup for a team match, who plays each game and the
// tiebreaker's order. Starts from the team's usual lineup when its roster makes
// that clear (two women, two men); the database checks players fit each game.
import { useState } from 'react';
import { setLineup } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { suggestedLineup, teamGameLabel } from '@/lib/teamPlay';
import type { MatchDetails, RosterEntry } from '@/lib/types';
import { Button, ErrorText, Field, Modal, Select } from './ui';

export function LineupDialog({
  match: m,
  slot,
  roster,
  onClose,
  onDone,
}: {
  match: MatchDetails;
  /** Which team: team 1 or team 2 of the match. */
  slot: 1 | 2 | null;
  roster: RosterEntry[];
  onClose: () => void;
  onDone: () => void;
}) {
  const teamId = slot === 1 ? m.team1_id : m.team2_id;
  const teamName = slot === 1 ? m.team1_name : m.team2_name;
  return (
    <Modal open={slot !== null} onClose={onClose} title={`${teamName} lineup`}>
      {slot && teamId && (
        <LineupForm key={`${m.id}-${slot}`} match={m} slot={slot} teamId={teamId} roster={roster.filter((r) => r.team_id === teamId)} onClose={onClose} onDone={onDone} />
      )}
    </Modal>
  );
}

const genderTag = (g: RosterEntry['gender']) => (g === 'male' ? ' (M)' : g === 'female' ? ' (F)' : '');

function LineupForm({
  match: m,
  slot,
  teamId,
  roster,
  onClose,
  onDone,
}: {
  match: MatchDetails;
  slot: 1 | 2;
  teamId: string;
  roster: RosterEntry[];
  onClose: () => void;
  onDone: () => void;
}) {
  const tiebreaker = !!m.tiebreaker_to;
  const saved = m.lineups?.[slot === 1 ? '1' : '2'];
  const suggested = suggestedLineup(m.team_games, tiebreaker, roster);
  const size = m.team_games.length + (tiebreaker ? 1 : 0);
  // picks[game][place]: player ids ('' = not picked). Doubles games have 2 places; the tiebreaker up to 4 (a team's players in it).
  const [picks, setPicks] = useState<string[][]>(() =>
    Array.from({ length: size }, (_, g) => {
      const places = g < m.team_games.length ? 2 : Math.min(roster.length, 4);
      const from = saved?.[g]?.length ? saved[g] : (suggested?.[g] ?? []);
      return Array.from({ length: places }, (_, i) => from[i] ?? '');
    }),
  );
  const { busy, error, run } = useAction();
  const set = (g: number, i: number, id: string) => setPicks((p) => p.map((row, x) => (x === g ? row.map((v, y) => (y === i ? id : v)) : row)));

  const fits = (g: number, r: RosterEntry) => {
    const kind = m.team_games[g];
    return !r.gender || kind === 'open' || kind === 'mixed' || (kind === 'womens' ? r.gender === 'female' : r.gender === 'male');
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            setLineup(
              m.id,
              teamId,
              picks.map((row) => row.filter(Boolean)),
            ),
          () => (onDone(), onClose()),
        );
      }}
    >
      {roster.length === 0 && <p className="text-muted">This team has no players on its roster yet. Add them in Setup.</p>}
      {suggested && !saved && <p className="rounded-lg bg-info-soft px-3 py-2 text-sm text-info">Filled in from the roster: check it, then save.</p>}
      {picks.map((row, g) => (
        <fieldset key={g} className="flex flex-col gap-2">
          <legend className="mb-1 font-semibold">
            {g < m.team_games.length ? teamGameLabel(m.team_games, g) : `Tiebreaker order (singles to ${m.tiebreaker_to}, a new player every 4 points)`}
          </legend>
          <div className={`grid gap-2 ${g < m.team_games.length ? 'grid-cols-2' : 'sm:grid-cols-2'}`}>
            {row.map((v, i) => (
              <Field key={i} label={g < m.team_games.length ? `Player ${i + 1}` : `${i + 1}${['st', 'nd', 'rd'][i] ?? 'th'}`}>
                <Select value={v} onChange={(e) => set(g, i, e.target.value)}>
                  <option value="">—</option>
                  {roster
                    .filter((r) => g >= m.team_games.length || fits(g, r) || r.player_id === v)
                    .map((r) => (
                      <option key={r.player_id} value={r.player_id} disabled={row.includes(r.player_id) && v !== r.player_id}>
                        {r.name}
                        {genderTag(r.gender)}
                      </option>
                    ))}
                </Select>
              </Field>
            ))}
          </div>
        </fieldset>
      ))}
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap justify-between gap-2">
        {saved && (
          <Button type="button" variant="ghost" disabled={busy} onClick={() => run(() => setLineup(m.id, teamId, null), () => (onDone(), onClose()))}>
            Clear lineup
          </Button>
        )}
        <div className="ml-auto flex gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy || roster.length === 0}>
            {busy ? 'Saving…' : 'Save lineup'}
          </Button>
        </div>
      </div>
    </form>
  );
}
