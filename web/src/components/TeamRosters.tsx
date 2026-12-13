'use client';

// Team events' rosters: the list (each team and its players), a director's
// roster editor, and the box rosters are pasted into in Setup.
import Link from 'next/link';
import { useState } from 'react';
import { addMockRosters, addTeamRosters, deleteTeam, saveTeamRoster } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { parseRosters, rosterWarnings, type RosterPlayer } from '@/lib/teamRosters';
import type { RosterEntry, Team, TeamGame } from '@/lib/types';
import { Badge, Button, ErrorText, Input, Modal, Select, Textarea } from './ui';

const genderShort = (g: RosterEntry['gender']) => (g === 'male' ? 'M' : g === 'female' ? 'F' : null);

/** Teams with their players, best seed first. Directors can edit each roster. */
export function RosterList({
  tournamentId,
  teams,
  roster,
  director,
  locked = false,
  onChanged,
}: {
  tournamentId: string;
  teams: Team[];
  roster: RosterEntry[];
  director: boolean;
  /** The schedule is built: teams can't be removed (rosters can still change). */
  locked?: boolean;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState<Team | null>(null);
  const remove = useAction();
  if (teams.length === 0) return <p className="text-sm text-muted">No teams yet.</p>;
  const sorted = [...teams].sort((a, b) => (a.seed ?? 999) - (b.seed ?? 999) || a.name.localeCompare(b.name));
  return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2">
        {sorted.map((t) => {
          const players = roster.filter((r) => r.team_id === t.id);
          return (
            <li key={t.id} className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link href={`/t/${tournamentId}/teams/${t.id}`} className="text-lg leading-tight font-semibold underline-offset-4 hover:underline">
                    {t.name}
                  </Link>
                  <p className="text-xs text-muted">
                    {[t.seed ? `Seed ${t.seed}` : '', `${players.length} player${players.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
                  </p>
                </div>
                {t.withdrawn_at && <Badge tone="late">Withdrawn</Badge>}
              </div>
              {players.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {players.map((p) => (
                    <li key={p.player_id} className="rounded-full bg-surface-2 px-2.5 py-1 text-sm">
                      {p.name}
                      {director && genderShort(p.gender) && <span className="ml-1 text-xs text-muted">{genderShort(p.gender)}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {director && (
                <div className="mt-auto flex gap-2">
                  <Button size="sm" onClick={() => setEditing(t)}>
                    Edit roster
                  </Button>
                  {!locked && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={remove.busy}
                      onClick={() => confirm(`Remove ${t.name}?`) && remove.run(() => deleteTeam(t.id), onChanged)}
                    >
                      Remove
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <ErrorText>{remove.error}</ErrorText>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing ? `${editing.name} roster` : 'Roster'}>
        {editing && (
          <RosterForm
            key={editing.id}
            team={editing}
            players={roster.filter((r) => r.team_id === editing.id)}
            onClose={() => setEditing(null)}
            onDone={onChanged}
          />
        )}
      </Modal>
    </>
  );
}

type Row = RosterPlayer & { id?: string; key: number };

function RosterForm({ team, players, onClose, onDone }: { team: Team; players: RosterEntry[]; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(team.name);
  const [rows, setRows] = useState<Row[]>(() =>
    players.map((p, i) => ({ id: p.player_id, key: i, first_name: p.first_name ?? '', last_name: p.last_name ?? '', gender: p.gender })),
  );
  const [nextKey, setNextKey] = useState(players.length);
  const { busy, error, run } = useAction();
  const set = (key: number, change: Partial<Row>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...change } : x)));
  const add = () => (setRows((r) => [...r, { key: nextKey, first_name: '', last_name: '', gender: null }]), setNextKey((k) => k + 1));

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const list = rows
          .filter((r) => r.first_name.trim() || r.last_name.trim())
          .map(({ id, first_name, last_name, gender }) => ({ id, first_name, last_name, gender }));
        run(() => saveTeamRoster(team.id, name, list), () => (onDone(), onClose()));
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Team name</span>
        <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} />
      </label>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Players</span>
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[1fr_1fr_5.5rem_auto] items-center gap-2">
            <Input aria-label="First name" placeholder="First" value={r.first_name} onChange={(e) => set(r.key, { first_name: e.target.value })} />
            <Input aria-label="Last name" placeholder="Last" value={r.last_name} onChange={(e) => set(r.key, { last_name: e.target.value })} />
            <Select
              aria-label="Gender"
              value={r.gender ?? ''}
              onChange={(e) => set(r.key, { gender: (e.target.value || null) as Row['gender'] })}
            >
              <option value="">—</option>
              <option value="female">F</option>
              <option value="male">M</option>
            </Select>
            <button
              type="button"
              className="h-10 px-2 text-sm text-muted hover:text-late"
              aria-label={`Remove ${r.first_name} ${r.last_name}`}
              onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))}
            >
              Remove
            </button>
          </div>
        ))}
        <Button type="button" size="sm" className="self-start" onClick={add} disabled={rows.length >= 16}>
          + Add player
        </Button>
        <p className="text-xs text-muted">Removing a player takes them out of lineups for matches not played yet.</p>
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="flex justify-end gap-2">
        <Button type="button" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save roster'}
        </Button>
      </div>
    </form>
  );
}

/** Setup: paste rosters (a block per team), check them, add them all. Practice tournaments can fill mock teams. */
export function RosterPaste({
  eventId,
  teamGames,
  nextSeed,
  scheduled,
  isDemo,
  onCancel,
  onDone,
}: {
  eventId: string;
  teamGames: TeamGame[];
  nextSeed: number;
  scheduled: boolean;
  isDemo: boolean;
  onCancel?: () => void;
  onDone: () => void;
}) {
  const [text, setText] = useState('');
  const { busy, error, run } = useAction();
  const parsed = parseRosters(text);
  const needsGender = teamGames.some((g) => g !== 'open');
  const warnings = rosterWarnings(parsed, needsGender);
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-sm font-medium">{scheduled ? 'Add teams (not in the schedule)' : 'Add teams'}</h4>
      <Textarea
        rows={8}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'A team per block: its name, then a player per line with M or F.\n\nKitchen Kings\nPat Davis M\nSam Lee M\nJo Park F\nAna Cho F\n\nDink Dynasty\n…'}
      />
      {parsed.length > 0 && (
        <p className="text-sm text-muted">
          {parsed.length} team{parsed.length === 1 ? '' : 's'}: {parsed.map((t) => `${t.name} (${t.players.length})`).join(', ')}
        </p>
      )}
      {warnings.length > 0 && (
        <ul className="list-disc rounded-lg bg-called-soft py-2 pr-3 pl-7 text-sm text-called">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy || parsed.length === 0 || parsed.some((t) => !t.name || t.players.length === 0)}
          onClick={() => run(() => addTeamRosters(eventId, parsed, nextSeed), () => (setText(''), onDone()))}
        >
          Add {parsed.length || ''} team{parsed.length === 1 ? '' : 's'}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        {isDemo && !scheduled && (
          <Button variant="primary" disabled={busy} onClick={() => run(() => addMockRosters(eventId, 4), onDone)}>
            Fill with 4 mock teams
          </Button>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
