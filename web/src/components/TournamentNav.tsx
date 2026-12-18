'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { use, useState } from 'react';
import { getEvents, getMyTeams, getTournament } from '@/lib/api';
import { formatDate, registrationOpen, tournamentStatusText, tournamentStatusTone, venueLine } from '@/lib/format';
import { auth } from '@/lib/auth';
import { useAction, useLiveTournament, useLoad, useNow, useSession, useStaffAccess } from '@/lib/hooks';
import { isBackendConfigured, isDemoMode } from '@/lib/config';
import { setViewMode, type ViewMode } from '@/lib/viewMode';
import { AnnounceButton, Announcement } from './Announcement';
import { AlertButton, DivisionAlerts } from './DivisionAlert';
import { DemoClock } from './DemoTools';
import { useMyTeam } from './MatchDay';
import { ShareDialog } from './ShareDialog';
import { Icon, type IconName } from './Icon';
import { WatchChip } from './StreamEmbed';
import { Badge, Button, Modal } from './ui';
import { usesCheckin } from '@/lib/types';
import { openQuickFind, pageKey, usePublishTournamentShortcuts, type ShortcutPage, type TournamentShortcuts } from '@/lib/shortcuts';


type Tab = { href: string; label: string };
/** A page in the More sheet: used less often than the tabs. */
type MoreItem = Tab & { icon: IconName; hint: string; newTab?: boolean };

export function TournamentNav({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const pathname = usePathname();
  // Live: the tabs change as the tournament moves along (a division starting shows the court desk).
  const tournament = useLiveTournament(id, () => Promise.all([getTournament(id), getEvents(id)]), undefined, [
    'tournament',
    'events',
  ]);
  const [sharing, setSharing] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const staff = useStaffAccess(id);
  const [savedTeam] = useMyTeam(id);
  const router = useRouter();
  const now = useNow(15_000);
  const session = useSession();
  // The team saved on this phone, else the logged-in player's own team.
  const accountTeams = useLoad(
    () => (session && !savedTeam ? getMyTeams(id) : Promise.resolve([])),
    [id, session?.id, savedTeam],
  );
  const myTeam = savedTeam ?? accountTeams.data?.[0] ?? null;
  const switching = useAction();

  if (!isBackendConfigured || !tournament.data) return null;
  const [t, events] = tournament.data;
  const base = `/t/${id}`;
  const draft = t.status === 'draft';
  // Cancelled, or archived by HyperTournaments: closed to registration and play, hidden from the public.
  // Managers see the players (and refunds), settings, messages and money.
  const archived = !!t.archived_at;
  const cancelled = t.status === 'cancelled' || archived;
  // The court desk is for play: it shows once a director starts a division.
  const playing = events.some((e) => e.started_at) && t.status !== 'complete' && !cancelled;
  const desk = playing ? [{ href: `${base}/desk`, label: 'Court desk' }] : [];
  const register = registrationOpen(t, now) ? [{ href: `${base}/register`, label: 'Register' }] : [];
  // The partner list: while registration is open and a doubles division hasn't started.
  const partnersOpen = registrationOpen(t, now) && !archived && events.some((e) => e.kind === 'doubles' && !e.started_at);
  // On the day: the Planner's timeline, live, with when each division should finish.
  const schedule: MoreItem[] = playing
    ? [{ href: `${base}/schedule`, label: 'Live schedule', icon: 'clock', hint: 'Where the day stands and when divisions finish' }]
    : [];
  const tv: MoreItem = { href: `/tv/${id}`, label: 'TV board', icon: 'tv', hint: 'Courts and results for a big screen', newTab: true };
  let tabs: Tab[];
  let more: MoreItem[] = [];
  if (staff.data && t.simple) {
    // Basic: no players, money, texts or DUPR; check-in only if turned on. Teams are added in Setup, so it stays a tab.
    const setup = { href: `${base}/setup`, label: 'Setup' };
    const checkin = t.basic_checkin && !cancelled ? [{ href: `${base}/checkin`, label: 'Check-in' }] : [];
    tabs = draft ? [setup, { href: base, label: 'Overview' }] : [{ href: base, label: 'Overview' }, ...checkin, ...desk, setup];
    more = [...schedule, { href: `${base}/planner`, label: 'Planner', icon: 'calendar', hint: 'Plan the day’s divisions and courts' }, tv];
  } else if (staff.data && cancelled) {
    tabs = [{ href: base, label: 'Overview' }, { href: `${base}/players`, label: 'Players' }];
    more = [
      { href: `${base}/setup`, label: 'Settings', icon: 'sliders', hint: 'Details, divisions, prices and registration' },
      { href: `${base}/messages`, label: 'Messages', icon: 'message', hint: 'Text and email players' },
      { href: `${base}/finance`, label: 'Finance', icon: 'money', hint: 'Money in and out, and player numbers' },
    ];
  } else if (staff.data) {
    // A draft is set up first; the other tabs come once registration opens.
    tabs = draft
      ? [{ href: `${base}/setup`, label: 'Setup' }, { href: base, label: 'Overview' }]
      : [{ href: base, label: 'Overview' }, { href: `${base}/checkin`, label: 'Check-in' }, ...desk, { href: `${base}/players`, label: 'Players' }];
    more = [
      draft
        ? { href: `${base}/players`, label: 'Players', icon: 'people', hint: 'Everyone entered so far' }
        : { href: `${base}/setup`, label: 'Settings', icon: 'sliders', hint: 'Details, divisions, prices and registration' },
      ...schedule,
      { href: `${base}/planner`, label: 'Planner', icon: 'calendar', hint: 'Plan the day’s divisions and courts' },
      { href: `${base}/messages`, label: 'Messages', icon: 'message', hint: 'Text and email players' },
      { href: `${base}/finance`, label: 'Finance', icon: 'money', hint: 'Money in and out, and player numbers' },
      ...(draft ? [] : [{ href: `${base}/dupr`, label: 'DUPR', icon: 'upload', hint: 'Send final results to DUPR' } as MoreItem]),
      // Directors can register someone even when registration is closed to players.
      ...(t.status === 'registration' || t.status === 'live'
        ? [{ href: `${base}/register`, label: 'Register a player', icon: 'pen', hint: 'The registration form' } as MoreItem]
        : []),
      ...(partnersOpen
        ? [{ href: `${base}/partners`, label: 'Partner list', icon: 'people', hint: 'Players looking for a doubles partner' } as MoreItem]
        : []),
      tv,
    ];
  } else if (staff.monitor) {
    tabs = [{ href: base, label: 'Overview' }, ...(usesCheckin(t) ? [{ href: `${base}/checkin`, label: 'Check-in' }] : []), ...desk];
    more = [tv];
  } else {
    tabs = [
      { href: base, label: 'Overview' },
      ...(myTeam ? [{ href: `${base}/teams/${myTeam}`, label: 'My matches' }] : []),
      ...register,
      ...(partnersOpen ? [{ href: `${base}/partners`, label: 'Partners' }] : []),
    ];
  }
  // The keyboard shortcuts open the same pages as the tabs (g c: Check-in).
  const shortcutPages: ShortcutPage[] = [];
  for (const p of [...tabs, ...more, ...(more.length ? [] : [tv])]) {
    const key = pageKey(p.href, id);
    if (key && !shortcutPages.some((s) => s.key === key))
      shortcutPages.push({ href: p.href, label: p.label, key, ...('newTab' in p && p.newTab ? { newTab: true } : {}) });
  }
  const isActive = (href: string) => (href === base ? pathname === base : pathname.startsWith(href));
  const moreActive = more.find((m) => !m.newTab && isActive(m.href));

  // Director view needs a session: on a practice tournament anyone signed in
  // (a guest too, which demo sites make automatically) is a director.
  const view: ViewMode = staff.data ? 'admin' : 'player';
  const switchTo = (mode: ViewMode) =>
    switching.run(async () => {
      if (mode === 'admin' && !session) await auth.signInAsGuest();
      setViewMode(mode);
      router.push(
        mode === 'player'
          ? myTeam
            ? `${base}/teams/${myTeam}`
            : base
          : draft
            ? `${base}/setup`
            : playing
              ? `${base}/desk`
              : usesCheckin(t)
                ? `${base}/checkin`
                : base,
      );
    });
  const showDemoBar = isDemoMode && (staff.account || t.is_demo);
  // Past the Overview, phones get a one-line header so standings, scores and tools show without scrolling.
  const compact = pathname !== base;
  const label = compact ? 'max-sm:sr-only' : '';

  return (
    <div className={compact ? 'mb-4 sm:mb-8' : 'mb-8'}>
      {showDemoBar && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-called-soft px-4 py-2.5">
          <p className="text-sm">
            <span className="font-semibold">Demo: </span>
            {view === 'player'
              ? 'you’re seeing what a player sees: their own matches, the schedule and results. No director tools.'
              : 'you’re seeing the director’s tools. Switch to see what a player sees.'}
          </p>
          <div className="flex gap-1 rounded-full bg-surface p-1" role="radiogroup" aria-label="View as">
            {(
              [
                ['admin', 'View as director'],
                ['player', 'View as player'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                role="radio"
                aria-checked={view === mode}
                disabled={switching.busy}
                onClick={() => view !== mode && switchTo(mode)}
                className={`h-10 rounded-full px-4 text-sm font-semibold whitespace-nowrap ${
                  view === mode ? 'bg-accent text-accent-text' : 'text-muted hover:text-text'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {switching.error && <p className="w-full text-sm text-late">{switching.error}</p>}
          {view === 'player' && staff.account && t.is_demo && (
            <div className="w-full">
              <DemoClock tournamentId={id} now={now} timeZone={t.time_zone} onChanged={() => {}} />
            </div>
          )}
        </div>
      )}
      {/* Only its managers can see an archived tournament at all. */}
      {archived && (
        <p role="status" className="mb-6 rounded-2xl bg-surface-2 px-4 py-3 text-sm">
          <span className="font-semibold">Archived by HyperTournaments.</span> Hidden from players and the public, and closed to registration
          and play. Everything is kept for your records, and you can still send refunds. Ask us if you need it restored.
        </p>
      )}
      {/* On every page of the tournament; directors post one with Announce. */}
      {t.announcement && (
        <div className="mb-6">
          <Announcement tournament={t} editable={!!staff.data} onChanged={tournament.reload} />
        </div>
      )}
      {/* The desk's alerts to divisions, for half an hour (components/DivisionAlert). */}
      {!cancelled && (
        <div className="mb-6 empty:hidden">
          <DivisionAlerts events={events} now={now} timeZone={t.time_zone} editable={!!staff.data} onChanged={tournament.reload} />
        </div>
      )}
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${compact ? 'max-sm:hidden' : ''}`}>
        <Badge tone={tournamentStatusTone[t.status]}>
          {t.simple && t.status === 'registration' ? 'Upcoming' : tournamentStatusText[t.status]}
        </Badge>
        {archived && <Badge>Archived</Badge>}
        {t.status === 'live' && !t.auto_assign && !archived && <Badge tone="called">Paused</Badge>}
        <span className="text-muted">
          {formatDate(t.starts_on)}
          {venueLine(t) && ` · ${venueLine(t)}`}
        </span>
        {t.stream_url && <WatchChip url={t.stream_url} label="Watch live" />}
      </div>
      <div
        className={`flex justify-between gap-3 ${
          compact ? 'items-center max-sm:flex-nowrap sm:mt-2 sm:flex-wrap sm:items-end' : 'mt-2 flex-wrap items-end'
        }`}
      >
        <h1 className={compact ? 'min-w-0 text-2xl max-sm:truncate sm:text-6xl' : 'text-5xl sm:text-6xl'}>{t.name}</h1>
        <div className="flex shrink-0 gap-2">
          {staff.data && !t.announcement && <AnnounceButton tournament={t} onChanged={tournament.reload} labelClass={label} />}
          {staff.data && t.status === 'live' && <AlertButton tournament={t} events={events} onSent={tournament.reload} labelClass={label} />}
          {!staff.data && t.contact_email && !t.is_demo && (
            <a
              href={`mailto:${t.contact_email}?subject=${encodeURIComponent(`Question about ${t.name}`)}`}
              title="Contact"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-border px-4 text-sm font-medium transition hover:border-text"
            >
              <Icon name="message" /> <span className={label}>Contact</span>
            </a>
          )}
          <Button size="sm" onClick={openQuickFind} title={staff.data ? 'Find a player, team or court (/)' : 'Find a team or court (/)'}>
            <Icon name="search" /> <span className={label}>Find</span>
          </Button>
          <Button size="sm" onClick={() => setSharing(true)} title="Share">
            <Icon name="share" /> <span className={label}>Share</span>
          </Button>
        </div>
      </div>
      <PublishShortcuts tournamentId={id} staff={!!staff.data} pages={shortcutPages} />
      <ShareDialog open={sharing} onClose={() => setSharing(false)} tournament={t} events={events} />
      <nav className={`${compact ? 'mt-2 sm:mt-6' : 'mt-6'} flex gap-6 overflow-x-auto overflow-y-hidden border-b border-border [scrollbar-width:none]`}>
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            className={`-mb-px border-b-2 py-3 font-medium whitespace-nowrap ${
              isActive(tab.href) ? 'border-text text-text' : 'border-transparent text-muted hover:text-text'
            }`}
          >
            {tab.label}
          </Link>
        ))}
        {more.length > 0 ? (
          <button
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            className={`-mb-px inline-flex items-center gap-1 border-b-2 py-3 font-medium whitespace-nowrap ${
              moreActive ? 'border-text text-text' : 'border-transparent text-muted hover:text-text'
            }`}
          >
            {moreActive ? moreActive.label : 'More'}
            <Icon name="chevron" className="h-4 w-4" />
          </button>
        ) : (
          <a
            href={`/tv/${id}`}
            target="_blank"
            className="-mb-px border-b-2 border-transparent py-3 font-medium whitespace-nowrap text-muted hover:text-text"
          >
            <span className="inline-flex items-center gap-1">
              TV board <Icon name="external" className="h-4 w-4" />
            </span>
          </a>
        )}
      </nav>
      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <ul className="flex flex-col gap-2">
          {more.map((m) => (
            <li key={m.href}>
              <Link
                href={m.href}
                target={m.newTab ? '_blank' : undefined}
                onClick={() => setMoreOpen(false)}
                className={`flex min-h-16 items-center gap-4 rounded-2xl px-4 py-3 ${
                  moreActive === m ? 'bg-accent-soft' : 'bg-surface-2 hover:bg-border'
                }`}
              >
                <Icon name={m.icon} className="h-6 w-6" />
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold">{m.label}</span>
                  <span className="block text-sm text-muted">{m.hint}</span>
                </span>
                <Icon name={m.newTab ? 'external' : 'arrow'} className="h-5 w-5 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
        <Button className="mt-4 w-full" onClick={() => setMoreOpen(false)}>
          Cancel
        </Button>
      </Modal>
    </div>
  );
}

function PublishShortcuts(props: TournamentShortcuts) {
  usePublishTournamentShortcuts(props);
  return null;
}
