'use client';

// Team events' rosters: the list (each team and its players), a director's
// roster editor, and Setup's teams: a tab per team and one to add the next.
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { addMockRosters, addTeamRosters, deleteTeam, saveTeamRoster } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { parsePlayerLines, rosterNotes, type RosterPlayer } from '@/lib/teamRosters';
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

function RosterForm({
  team,
  players,
  onClose,
  onDone,
  actions,
}: {
  team: Team;
  players: RosterEntry[];
  /** In a modal: Cancel, and close after saving. */
  onClose?: () => void;
  onDone: () => void;
  /** More buttons beside Save, such as Remove team. */
  actions?: ReactNode;
}) {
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
        run(() => saveTeamRoster(team.id, name, list), () => (onDone(), onClose?.()));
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
      <div className={`flex gap-2 ${onClose ? 'justify-end' : 'flex-wrap'}`}>
        {onClose && (
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save team'}
        </Button>
        {actions}
      </div>
    </form>
  );
}

/**
 * Setup's teams for a team division: a tab per team (best seed first) to edit
 * its roster, and a New team tab: its name, its players a line each, Save team.
 * Saving clears the form for the next team. Practice tournaments can fill mock teams.
 */
export function TeamRosterTabs({
  eventId,
  teamGames,
  teams,
  roster,
  nextSeed,
  scheduled,
  isDemo,
  onChanged,
}: {
  eventId: string;
  teamGames: TeamGame[];
  teams: Team[];
  roster: RosterEntry[];
  nextSeed: number;
  /** The schedule is built: new teams aren't in it, and teams can't be removed. */
  scheduled: boolean;
  isDemo: boolean;
  onChanged: () => void;
}) {
  const [tab, setTab] = useState<string>('new');
  const sorted = [...teams].sort((a, b) => (a.seed ?? 999) - (b.seed ?? 999) || a.name.localeCompare(b.name));
  const open = sorted.find((t) => t.id === tab);
  const count = (id: string) => roster.filter((r) => r.team_id === id).length;
  const tabClass = (on: boolean) =>
    `inline-flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition ${
      on ? 'bg-accent text-accent-text' : 'bg-surface-2 hover:bg-border'
    }`;

  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" aria-label="Teams" className="flex flex-wrap gap-2">
        {sorted.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tabClass(tab === t.id)} onClick={() => setTab(t.id)}>
            {t.seed != null && <span className="tnum text-xs opacity-70">{t.seed}</span>}
            <span className="max-w-48 truncate">{t.name}</span>
            <span className="tnum text-xs opacity-70">· {count(t.id)}</span>
          </button>
        ))}
        <button type="button" role="tab" aria-selected={tab === 'new'} className={tabClass(tab === 'new')} onClick={() => setTab('new')}>
          + New team
        </button>
      </div>

      <div role="tabpanel" className="rounded-2xl border border-border bg-surface p-4">
        {open ? (
          <TeamTab key={open.id} team={open} players={roster.filter((r) => r.team_id === open.id)} locked={scheduled} onChanged={onChanged} onRemoved={() => setTab('new')} />
        ) : (
          <NewTeam eventId={eventId} teamGames={teamGames} nextSeed={nextSeed} scheduled={scheduled} isDemo={isDemo && !scheduled} onSaved={onChanged} />
        )}
      </div>
    </div>
  );
}

function TeamTab({
  team,
  players,
  locked,
  onChanged,
  onRemoved,
}: {
  team: Team;
  players: RosterEntry[];
  locked: boolean;
  onChanged: () => void;
  onRemoved: () => void;
}) {
  const remove = useAction();
  return (
    <div className="flex flex-col gap-2">
      <RosterForm
        // Start over from the saved roster once it reloads, so players just added carry their ids.
        key={`${team.name}|${players.map((p) => p.player_id).join()}`}
        team={team}
        players={players}
        onDone={onChanged}
        actions={
          !locked && (
            <Button
              type="button"
              variant="ghost"
              disabled={remove.busy}
              onClick={() => confirm(`Remove ${team.name}?`) && remove.run(() => deleteTeam(team.id), () => (onRemoved(), onChanged()))}
            >
              Remove team
            </Button>
          )
        }
      />
      <ErrorText>{remove.error}</ErrorText>
    </div>
  );
}

function NewTeam({
  eventId,
  teamGames,
  nextSeed,
  scheduled,
  isDemo,
  onSaved,
}: {
  eventId: string;
  teamGames: TeamGame[];
  nextSeed: number;
  scheduled: boolean;
  /** Offer mock teams (a practice tournament, before the schedule). */
  isDemo: boolean;
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  // The seed of the team saved last: the next one follows it even before the list reloads.
  const [lastSeed, setLastSeed] = useState(0);
  const { busy, error, run } = useAction();
  const players = parsePlayerLines(text);
  const notes = rosterNotes(players, teamGames);
  const women = players.filter((p) => p.gender === 'female').length;
  const men = players.filter((p) => p.gender === 'male').length;
  const ready = name.trim() !== '' && players.length > 0 && players.length <= 16;

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        const seed = Math.max(nextSeed, lastSeed + 1);
        run(
          () => addTeamRosters(eventId, [{ name: name.trim(), players }], seed),
          () => (setLastSeed(seed), setName(''), setText(''), onSaved()),
        );
      }}
    >
      {scheduled && <p className="text-sm text-muted">The schedule is built, so a new team isn’t in it.</p>}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Team name</span>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Kitchen Kings" maxLength={200} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Players</span>
        <span className="text-xs text-muted">One per line, with M or F after the name.</span>
        <Textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Pat Davis M\nSam Lee M\nJo Park F\nAna Cho F'} />
      </label>
      {players.length > 0 && (
        <p className="text-sm text-muted">
          {players.length} player{players.length === 1 ? '' : 's'}
          {women + men > 0 && `: ${[women && `${women} ${women === 1 ? 'woman' : 'women'}`, men && `${men} ${men === 1 ? 'man' : 'men'}`].filter(Boolean).join(', ')}`}
        </p>
      )}
      {notes.length > 0 && (
        <ul className="list-disc rounded-lg bg-called-soft py-2 pr-3 pl-7 text-sm text-called">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={busy || !ready}>
          {busy ? 'Saving…' : 'Save team'}
        </Button>
        {isDemo && (
          <Button type="button" disabled={busy} onClick={() => run(() => addMockRosters(eventId, 4), onSaved)}>
            Fill with 4 mock teams
          </Button>
        )}
      </div>
    </form>
  );
}
