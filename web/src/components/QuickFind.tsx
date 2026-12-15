'use client';

// Quick find (/ or ⌘K in a tournament): jump to a player, team, court,
// division or page by typing a few letters. Directors search every player
// by name, phone, email or DUPR ID; everyone else searches team names.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { getCourtBoard, getEvents, getTeamRoster, getTeamRosters, getTeams, getTournament } from '@/lib/api';
import { useLoad } from '@/lib/hooks';
import type { ShortcutPage } from '@/lib/shortcuts';
import { Icon, type IconName } from './Icon';
import { Kbd } from './ui';

interface Result {
  id: string;
  group: string;
  icon: IconName;
  title: string;
  detail?: string;
  href: string;
  newTab?: boolean;
  /** Shift+Enter: a player's record on the Players page. */
  record?: string;
}

const LIMIT = { Players: 8, Teams: 6, Courts: 6, Divisions: 6, Pages: 14 } as const;

async function load(id: string, staff: boolean) {
  const [tournament, events, teams, courts, roster] = await Promise.all([
    getTournament(id),
    getEvents(id),
    getTeams(id),
    getCourtBoard(id),
    // Directors see full names and contact details; others don't.
    staff ? getTeamRoster(id).catch(() => []) : Promise.resolve([]),
  ]);
  // Team events: the players on each team's roster.
  const members = tournament.team_play ? await getTeamRosters(id).catch(() => []) : [];
  return { events, teams, courts, roster, members };
}

export function QuickFind({
  open,
  onClose,
  ...props
}: {
  open: boolean;
  onClose: () => void;
  tournamentId: string;
  staff: boolean;
  pages: ShortcutPage[];
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-label="Quick find"
      className="mx-auto mt-[10vh] w-[min(38rem,calc(100vw-2rem))] overflow-hidden rounded-3xl bg-surface p-0 text-text backdrop:bg-black/50"
    >
      {/* Mounted while open: each opening starts empty, with fresh courts and check-ins. */}
      {open && <Finder onClose={onClose} {...props} />}
    </dialog>
  );
}

function Finder({
  onClose,
  tournamentId: id,
  staff,
  pages,
}: {
  onClose: () => void;
  tournamentId: string;
  staff: boolean;
  pages: ShortcutPage[];
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const data = useLoad(() => load(id, staff), [id, staff]);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (...fields: (string | null | undefined)[]) => {
    const text = fields.filter(Boolean).join(' ').toLowerCase();
    return words.every((w) => text.includes(w));
  };
  // Names that start with what was typed come first.
  const byStart = (a: Result, b: Result) =>
    Number(!a.title.toLowerCase().startsWith(words[0] ?? '')) - Number(!b.title.toLowerCase().startsWith(words[0] ?? ''));

  const results: Result[] = [];
  const add = (group: keyof typeof LIMIT, rows: Result[]) => results.push(...rows.sort(byStart).slice(0, LIMIT[group]));
  const base = `/t/${id}`;
  const d = data.data;
  if (d && words.length) {
    const eventName = new Map(d.events.map((e) => [e.id, e.name]));
    const teamName = new Map(d.teams.map((t) => [t.id, t.name]));
    const foundTeams = new Set<string>();
    const seen = new Set<string>();
    const players: Result[] = [];
    for (const team of d.roster) {
      for (const p of team.players) {
        if (!matches(p.first_name, p.last_name, p.phone, p.email, p.dupr_id)) continue;
        foundTeams.add(team.team_id);
        seen.add(`${team.team_id}:${p.player_id}`);
        const name = `${p.first_name} ${p.last_name}`;
        players.push({
          id: `p:${team.team_id}:${p.player_id}`,
          group: 'Players',
          icon: 'person',
          title: name,
          detail: `${team.name} · ${team.event_name}${team.withdrawn_at ? ' · withdrawn' : p.checked_in ? ' · checked in' : ''}`,
          href: `${base}/teams/${team.team_id}`,
          record: `${base}/players?q=${encodeURIComponent(name)}`,
        });
      }
    }
    for (const m of d.members) {
      if (seen.has(`${m.team_id}:${m.player_id}`) || !matches(m.name, m.first_name, m.last_name)) continue;
      foundTeams.add(m.team_id);
      players.push({
        id: `m:${m.team_id}:${m.player_id}`,
        group: 'Players',
        icon: 'person',
        title: m.first_name && m.last_name ? `${m.first_name} ${m.last_name}` : m.name,
        detail: teamName.get(m.team_id),
        href: `${base}/teams/${m.team_id}`,
        record: staff ? `${base}/players?q=${encodeURIComponent(`${m.first_name ?? ''} ${m.last_name ?? ''}`.trim())}` : undefined,
      });
    }
    add('Players', players);
    // A team already shown through its player isn't shown twice.
    add(
      'Teams',
      d.teams
        .filter((t) => !foundTeams.has(t.id) && matches(t.name))
        .map((t) => ({
          id: `t:${t.id}`,
          group: 'Teams',
          icon: 'people',
          title: t.name,
          detail: `${eventName.get(t.event_id) ?? ''}${t.withdrawn_at ? ' · withdrawn' : ''}`,
          href: `${base}/teams/${t.id}`,
        })),
    );
    add(
      'Courts',
      d.courts
        .filter((c) => c.match_id && matches(c.court_name, c.team1_name, c.team2_name))
        .map((c) => ({
          id: `c:${c.court_id}`,
          group: 'Courts',
          icon: 'whistle',
          title: c.court_name,
          detail: `${c.team1_name ?? 'TBD'} vs ${c.team2_name ?? 'TBD'}${c.event_name ? ` · ${c.event_name}` : ''}`,
          href: `${base}/matches/${c.match_id}`,
        })),
    );
    add(
      'Divisions',
      d.events
        .filter((e) => matches(e.name))
        .map((e) => ({ id: `e:${e.id}`, group: 'Divisions', icon: 'calendar', title: e.name, href: `${base}/events/${e.id}` })),
    );
  }
  // With nothing typed, the pages: a menu to pick from.
  add(
    'Pages',
    pages
      .filter((p) => !words.length || matches(p.label))
      .map((p) => ({ id: `g:${p.href}`, group: 'Pages', icon: p.newTab ? 'external' : 'arrow', title: p.label, detail: `g ${p.key}`, href: p.href, newTab: p.newTab })),
  );
  const active = Math.min(selected, results.length - 1);

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const go = (r: Result, record = false) => {
    onClose();
    if (r.newTab) window.open(r.href, '_blank');
    else router.push(record && r.record ? r.record : r.href);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setSelected((active + step + results.length) % Math.max(results.length, 1));
    } else if (e.key === 'Enter' && results[active]) {
      e.preventDefault();
      go(results[active], e.shiftKey);
    }
  };

  const loading = words.length > 0 && !d && !data.error;
  return (
    <div onKeyDown={onKeyDown}>
      <div className="flex items-center gap-3 border-b border-border px-5">
        <Icon name="search" className="h-5 w-5 shrink-0 text-muted" />
        <input
          autoFocus
          role="combobox"
          aria-label="Quick find"
          aria-expanded="true"
          aria-controls="quick-find-results"
          aria-activedescendant={results[active] ? `qf-${active}` : undefined}
          className="h-16 min-w-0 flex-1 bg-transparent text-lg placeholder:text-muted"
          // The dialog is the search box: its caret shows the focus, not the site's focus ring.
          style={{ outline: 'none' }}
          placeholder={staff ? 'Find a player, team, court or division…' : 'Find a team, court or division…'}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelected(0);
          }}
        />
        <Kbd>Esc</Kbd>
      </div>
      <ul id="quick-find-results" ref={listRef} role="listbox" className="max-h-[min(28rem,60dvh)] overflow-y-auto p-2">
        {results.map((r, i) => (
          <li key={r.id} role="presentation">
            {(i === 0 || results[i - 1].group !== r.group) && (
              <p className="px-3 pt-3 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">{r.group}</p>
            )}
            <div
              id={`qf-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => i !== active && setSelected(i)}
              className={`flex items-center gap-3 rounded-2xl px-3 ${i === active ? 'bg-surface-2' : ''}`}
            >
              <Link
                href={r.href}
                target={r.newTab ? '_blank' : undefined}
                tabIndex={-1}
                onClick={onClose}
                className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2"
              >
                <Icon name={r.icon} className="h-5 w-5 shrink-0 text-muted" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{r.title}</span>
                  {r.detail && r.group !== 'Pages' && <span className="block truncate text-sm text-muted">{r.detail}</span>}
                </span>
                {r.group === 'Pages' && r.detail && (
                  <span className="flex gap-1 max-sm:hidden">
                    {r.detail.split(' ').map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </span>
                )}
              </Link>
              {r.record && (
                <Link
                  href={r.record}
                  tabIndex={-1}
                  onClick={onClose}
                  title="Open in Players (Shift+Enter)"
                  className="shrink-0 rounded-full px-3 py-1.5 text-sm font-medium text-muted hover:bg-border hover:text-text"
                >
                  Record
                </Link>
              )}
            </div>
          </li>
        ))}
        {loading && <li className="px-3 py-6 text-center text-muted">Searching…</li>}
        {data.error && words.length > 0 && <li className="px-3 py-6 text-center text-late">{data.error}</li>}
        {!loading && !data.error && results.length === 0 && <li className="px-3 py-6 text-center text-muted">Nothing matches “{query.trim()}”.</li>}
      </ul>
      <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border px-5 py-3 text-sm text-muted max-sm:hidden">
        <span>
          <Kbd>↑</Kbd> <Kbd>↓</Kbd> to move
        </span>
        <span>
          <Kbd>Enter</Kbd> to open
        </span>
        {staff && (
          <span>
            <Kbd>Shift</Kbd> <Kbd>Enter</Kbd> player’s record
          </span>
        )}
      </p>
    </div>
  );
}
