'use client';

import { use, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bracket } from '@/components/Bracket';
import { ConnectNotice } from '@/components/ConnectNotice';
import { courtState, type CourtState } from '@/components/desk/CourtCard';
import { MatchTags } from '@/components/MatchTag';
import { Rolling, useReorder } from '@/components/Motion';
import { LiveDot } from '@/components/StreamEmbed';
import { getCourtBoard, getEvents, getMatches, getStandings, getTournament } from '@/lib/api';
import { courtTeamLine } from '@/lib/teamPlay';
import { bracketSeeds, formatScore, formatTime, isPlayable, minutesSince } from '@/lib/format';
import { useLiveTournament, useNow } from '@/lib/hooks';
import { tvSettings } from '@/lib/tv';
import type { CourtBoardRow, MatchDetails, StandingRow, TournamentEvent } from '@/lib/types';

async function load(id: string) {
  const [tournament, courts, matches, events, standings] = await Promise.all([
    getTournament(id),
    getCourtBoard(id),
    getMatches(id),
    getEvents(id),
    getStandings(id),
  ]);
  return { tournament, courts, matches, events, standings };
}

type Data = Awaited<ReturnType<typeof load>>;

/** One screen in the rotation. */
type Slide = { key: string; kind: 'courts' } | { key: string; kind: 'standings' | 'bracket' | 'schedule'; event: TournamentEvent };

/**
 * The screens the director chose (tournaments.tv_settings), in order: the
 * court board, then standings and schedule one division at a time. A
 * division shows once it has started and has something to show. Its standings
 * screen is the pool standings until pool play is finalized, then the live
 * bracket (a bracket-only division: the bracket from the start).
 */
function slidesOf({ tournament, events, standings, matches }: Data): Slide[] {
  const settings = tvSettings(tournament.tv_settings);
  const chosen = events.filter(
    (e) => e.started_at && (settings.event_ids.length === 0 || settings.event_ids.includes(e.id)),
  );
  const slides: Slide[] = [];
  for (const screen of settings.screens) {
    if (screen === 'courts') slides.push({ key: 'courts', kind: 'courts' });
    if (screen === 'standings') {
      for (const e of chosen) {
        const mine = matches.filter((m) => m.event_id === e.id);
        const poolsDone = !!e.pools_finalized_at || !mine.some((m) => m.stage === 'pool');
        if (poolsDone && mine.some((m) => m.stage === 'bracket')) slides.push({ key: `bracket-${e.id}`, kind: 'bracket', event: e });
        else if (standings.some((r) => r.event_id === e.id)) slides.push({ key: `standings-${e.id}`, kind: 'standings', event: e });
      }
    }
    if (screen === 'schedule') {
      for (const e of chosen) {
        if (matches.some((m) => m.event_id === e.id && isPlayable(m))) slides.push({ key: `schedule-${e.id}`, kind: 'schedule', event: e });
      }
    }
  }
  // Nothing to show yet (e.g. standings before any division starts): the court board.
  return slides.length ? slides : [{ key: 'courts', kind: 'courts' }];
}

const tile: Record<CourtState, string> = {
  paused: 'border-border opacity-50',
  open: 'border-border',
  playing: 'border-live bg-live-soft',
};

const caption: Record<CourtState, string> = {
  paused: 'Closed',
  open: 'Open',
  playing: 'On court',
};

const fits = (el: HTMLElement) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1;

/** The `tv` variant in globals.css: a landscape screen tall enough to lay out as a board. */
const TV_MEDIA = '(orientation: landscape) and (min-height: 500px)';

/** The largest text scale (--fit on el) between lo and hi at which ok() holds; left set on el. */
function largestScale(el: HTMLElement, ok: () => boolean, lo: number, hi: number) {
  const at = (scale: number) => {
    el.style.setProperty('--fit', String(scale));
    return ok();
  };
  if (at(hi)) return hi;
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid)) lo = mid;
    else hi = mid;
  }
  at(lo);
  return lo;
}

type FitGrid = { maxCols: number; fillRows: boolean; ok: (grid: HTMLElement) => boolean; lo: number; hi: number };

/**
 * TVs differ in size and names in length, so a board's text is sized to the
 * screen (--fit, one scale for the whole grid so it stays even) and, on a TV,
 * so is its number of columns: each column count is tried and the one that
 * allows the largest text wins (4 courts fill the screen 2 by 2, 10 courts 4
 * by 3 or 5 by 2, whichever reads bigger), ties going to fewer empty cells.
 * fillRows stretches the rows to the screen's height (the court tiles).
 */
function useFitGrid(count: number, { maxCols, fillRows, ok, lo, hi }: FitGrid, deps: unknown[]) {
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const layout = (cols: number) => {
      el.style.gridTemplateColumns = cols ? `repeat(${cols}, minmax(0, 1fr))` : '';
      el.style.gridTemplateRows = cols && fillRows ? `repeat(${Math.ceil(count / cols)}, minmax(0, 1fr))` : '';
    };
    const fit = () => {
      if (!window.matchMedia(TV_MEDIA).matches || count === 0) {
        // A phone or a portrait screen: the page scrolls and the classes lay it out.
        layout(0);
        largestScale(el, () => ok(el), lo, hi);
        return;
      }
      let best = { cols: 1, scale: -1, empty: 0 };
      for (let cols = 1; cols <= Math.min(count, maxCols); cols++) {
        const rows = Math.ceil(count / cols);
        // As many rows as with a column fewer: only narrower, never better.
        if (cols > 1 && rows === Math.ceil(count / (cols - 1))) continue;
        layout(cols);
        const scale = largestScale(el, () => ok(el), lo, hi);
        const empty = rows * cols - count;
        if (scale > best.scale + 0.01 || (scale > best.scale - 0.01 && empty < best.empty)) best = { cols, scale, empty };
      }
      layout(best.cols);
      el.style.setProperty('--fit', String(best.scale));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return grid;
}

/** The largest text scale (--fit) at which everything in the box fits without overflowing it. */
function useFitBox(deps: unknown[]) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => largestScale(el, () => fits(el), 0.3, 2);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return box;
}

const allTilesFit = (grid: HTMLElement) => ([...grid.children] as HTMLElement[]).every(fits);

export function TvBoard({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error } = useLiveTournament(id, () => load(id), 10_000);
  const now = useNow(5_000);
  const [tick, setTick] = useState(0);
  const seconds = tvSettings(data?.tournament.tv_settings).seconds;
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), seconds * 1000);
    return () => clearInterval(timer);
  }, [seconds]);

  if (error === 'not-configured') return <ConnectNotice />;
  if (error) return <p className="p-10 text-2xl text-muted">{error}</p>;
  if (!data) return <p className="p-10 text-2xl text-muted">Loading court board…</p>;
  const { tournament: t } = data;
  const slides = slidesOf(data);
  const slide = slides[tick % slides.length];

  return (
    <div className="flex min-h-screen flex-col gap-4 p-4 tv:h-screen tv:p-5">
      <header className="flex items-baseline justify-between gap-6">
        <div className="min-w-0">
          <h1 className="truncate text-5xl">{slide.kind === 'courts' ? t.name : slide.event.name}</h1>
          {slide.kind !== 'courts' && (
            <p className="text-2xl text-muted">
              {slide.kind === 'standings' ? 'Standings' : slide.kind === 'bracket' ? 'Bracket' : 'Schedule'} · {t.name}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-5">
          {slides.length > 1 && (
            <div className="flex gap-1.5" aria-label={`Screen ${(tick % slides.length) + 1} of ${slides.length}`}>
              {slides.map((x) => (
                <span key={x.key} className={`h-2.5 w-2.5 rounded-full ${x.key === slide.key ? 'bg-text' : 'bg-border'}`} />
              ))}
            </div>
          )}
          <div className="tnum font-display text-5xl font-bold text-muted">{formatTime(new Date(now).toISOString(), t.time_zone)}</div>
        </div>
      </header>

      {slide.kind === 'courts' ? (
        <CourtsScreen courts={data.courts} now={now} />
      ) : slide.kind === 'bracket' ? (
        <BracketScreen key={slide.key} matches={data.matches.filter((m) => m.event_id === slide.event.id && m.stage === 'bracket')} />
      ) : slide.kind === 'standings' ? (
        <StandingsScreen key={slide.key} event={slide.event} rows={data.standings.filter((r) => r.event_id === slide.event.id)} />
      ) : (
        <ScheduleScreen key={slide.key} matches={data.matches.filter((m) => m.event_id === slide.event.id && isPlayable(m))} />
      )}
    </div>
  );
}

/**
 * Every court, filling the screen. The queue isn't on the TV: it's on the
 * website and in the app, where players look up their own match.
 */
function CourtsScreen({ courts, now }: { courts: CourtBoardRow[]; now: number }) {
  const grid = useFitGrid(courts.length, { maxCols: 6, fillRows: true, ok: allTilesFit, lo: 0.35, hi: 3 }, [courts]);
  if (courts.length === 0) return <p className="text-2xl text-muted">No courts set up yet.</p>;

  return (
    <div ref={grid} className="grid min-h-0 flex-1 gap-3 sm:grid-cols-2" style={{ fontSize: 'calc(var(--fit, 1) * 1rem)' }}>
      {courts.map((c) => {
        const state = courtState(c);
        return (
          <div key={c.court_id} className={`flex min-h-0 flex-col overflow-hidden rounded-2xl border-2 p-4 ${tile[state]}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="flex items-center gap-2 font-display text-[2.25em] leading-none font-extrabold whitespace-nowrap uppercase">
                {c.court_name}
                {c.stream_url && (
                  <span className="flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[0.33em] tracking-wide text-white" title="Streaming on YouTube">
                    <LiveDot className="h-2 w-2" /> LIVE
                  </span>
                )}
              </span>
              <span
                className={`text-[0.75em] font-semibold tracking-wide whitespace-nowrap uppercase ${
                  state === 'playing' ? 'text-live' : 'text-muted'
                }`}
              >
                {caption[state]}
                {state === 'playing' && ` · ${minutesSince(c.started_at, now)}m`}
              </span>
            </div>
            {c.match_id && (
              <div className="mt-1 flex min-h-0 flex-1 flex-col justify-center">
                <p className="font-display text-[1.875em] leading-tight font-bold whitespace-nowrap uppercase">{c.team1_name}</p>
                <p className="text-[0.75em] text-muted">vs</p>
                <p className="font-display text-[1.875em] leading-tight font-bold whitespace-nowrap uppercase">{c.team2_name}</p>
                {courtTeamLine(c) && (
                  <p className="text-[0.9em] font-semibold text-live">
                    <Rolling value={courtTeamLine(c)!} />
                  </p>
                )}
                <div className="mt-1 flex items-center gap-1.5 text-[0.75em]">
                  <MatchTags stage={c.stage} roundKey={c.round_key} />
                  <p className="truncate text-muted">
                    {c.event_name} · {c.label}
                    {c.format_text ? ` · ${c.format_text}` : ''}
                  </p>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** A division's standings, a table per pool; the places that go to the bracket are marked. */
function StandingsScreen({ event, rows }: { event: TournamentEvent; rows: StandingRow[] }) {
  const pools = [...new Set(rows.map((r) => r.pool))].sort((a, b) => a - b);
  const box = useFitGrid(pools.length, { maxCols: 4, fillRows: false, ok: fits, lo: 0.3, hi: 2.5 }, [rows]);
  const advance = event.format === 'pools_to_bracket' ? Math.floor(bracketSeeds(event) / Math.max(1, pools.length)) : 0;
  return (
    <div ref={box} className="grid min-h-0 flex-1 content-start gap-5 overflow-hidden" style={{ fontSize: 'calc(var(--fit, 1) * 1rem)' }}>
      {pools.map((pool) => {
        const table = rows.filter((r) => r.pool === pool).sort((a, b) => a.pool_rank - b.pool_rank);
        return (
          <section key={pool} className="rounded-2xl border-2 border-border p-[1em]">
            {pools.length > 1 && <h2 className="mb-[0.4em] text-[2em]">Pool {table[0]?.pool_letter}</h2>}
            <PoolTable table={table} advance={advance} teamGames={event.team_games.length > 0} />
          </section>
        );
      })}
      {advance > 0 && <p className="text-[1.25em] text-muted tv:col-span-full">Highlighted: the top {advance} in each pool go to the bracket.</p>}
    </div>
  );
}

/** One pool's table: a team that moves slides to its new place, and the numbers roll. */
function PoolTable({ table, advance, teamGames }: { table: StandingRow[]; advance: number; teamGames: boolean }) {
  const body = useReorder<HTMLTableSectionElement>();
  return (
    <table className="tnum w-full text-[1.5em]">
      <thead>
        <tr className="text-left text-[0.6em] tracking-widest text-muted uppercase">
          <th className="w-[2em] pb-[0.4em] font-semibold">#</th>
          <th className="pb-[0.4em] font-semibold">Team</th>
          <th className="pb-[0.4em] text-right font-semibold">W–L</th>
          {teamGames && <th className="pb-[0.4em] text-right font-semibold">Games</th>}
          <th className="pb-[0.4em] text-right font-semibold">+/−</th>
        </tr>
      </thead>
      <tbody ref={body}>
        {table.map((r) => (
          <tr key={r.team_id} data-flip={r.team_id} className={`border-t border-border ${r.pool_rank <= advance ? 'bg-accent-soft' : ''}`}>
            <td className="py-[0.3em] pl-[0.2em] font-display font-bold text-muted">
              <Rolling value={r.pool_rank} />
            </td>
            <td className="py-[0.3em] font-display font-bold whitespace-nowrap uppercase">{r.team_name}</td>
            <td className="py-[0.3em] pl-[0.75em] text-right font-semibold whitespace-nowrap">
              <Rolling value={`${r.wins}–${r.losses}`} />
            </td>
            {teamGames && (
              <td className="py-[0.3em] pl-[0.75em] text-right whitespace-nowrap">
                <Rolling value={`${r.games_won}–${r.games_lost}`} />
              </td>
            )}
            <td className="py-[0.3em] pr-[0.2em] pl-[0.75em] text-right whitespace-nowrap text-muted">
              <Rolling value={r.point_diff > 0 ? `+${r.point_diff}` : r.point_diff} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * A division's bracket, the same one as on its page, scaled to fill the
 * screen: shrunk to fit a big draw, enlarged (up to a limit) for a small one.
 * Matches on court are outlined in green with their court.
 */
function BracketScreen({ matches }: { matches: MatchDetails[] }) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const outer = box.current;
    const el = inner.current;
    if (!outer || !el) return;
    const fit = () => {
      el.style.transform = 'none';
      const scale = Math.min(outer.clientWidth / el.offsetWidth, outer.clientHeight / el.offsetHeight, 2.5);
      el.style.transform = `scale(${scale})`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(outer);
    observer.observe(el);
    return () => observer.disconnect();
  }, [matches]);
  return (
    <div ref={box} className="flex min-h-0 flex-1 justify-center overflow-hidden">
      <div ref={inner} className="w-max shrink-0 origin-top self-start">
        <Bracket matches={matches} />
      </div>
    </div>
  );
}

/** A division's matches by round: scores for the played ones, the court for those on now. */
function ScheduleScreen({ matches }: { matches: MatchDetails[] }) {
  const box = useFitBox([matches]);
  const pools = new Set(matches.filter((m) => m.stage === 'pool').map((m) => m.pool));
  const groups: { title: string; matches: MatchDetails[] }[] = [];
  const poolRounds = [...new Set(matches.filter((m) => m.stage === 'pool').map((m) => m.round))].sort((a, b) => a - b);
  for (const round of poolRounds) {
    groups.push({
      title: `Round ${round}`,
      matches: matches.filter((m) => m.stage === 'pool' && m.round === round).sort((a, b) => a.pool - b.pool || a.position - b.position),
    });
  }
  const bracket = matches.filter((m) => m.stage === 'bracket').sort((a, b) => Number(a.queue_seq) - Number(b.queue_seq));
  if (bracket.length) groups.push({ title: 'Bracket', matches: bracket });

  return (
    <div
      ref={box}
      className="min-h-0 flex-1 gap-[1.5em] overflow-hidden [column-fill:auto] [column-width:22em]"
      style={{ fontSize: 'calc(var(--fit, 1) * 1rem)' }}
    >
      {groups.map((g) => (
        <section key={g.title} className="mb-[1em] break-inside-avoid">
          <h2 className="mb-[0.3em] text-[1.6em] text-muted">{g.title}</h2>
          <ul className="flex flex-col gap-[0.25em]">
            {g.matches.map((m) => {
              const playing = m.status === 'assigned' || m.status === 'in_progress';
              const done = m.status === 'completed';
              return (
                <li
                  key={m.id}
                  className={`flex items-baseline gap-[0.5em] rounded-lg px-[0.5em] py-[0.25em] text-[1.15em] ${playing ? 'bg-live-soft' : ''}`}
                >
                  {(pools.size > 1 || m.stage === 'bracket') && (
                    <span className="shrink-0 text-[0.75em] text-muted">{m.stage === 'bracket' ? m.label : m.pool_letter}</span>
                  )}
                  <span className="min-w-0 flex-1 whitespace-nowrap">
                    <span className={done && m.winner_team_id !== m.team1_id ? 'text-muted' : 'font-semibold'}>{m.team1_name ?? 'TBD'}</span>
                    <span className="text-muted"> v </span>
                    <span className={done && m.winner_team_id !== m.team2_id ? 'text-muted' : 'font-semibold'}>{m.team2_name ?? 'TBD'}</span>
                  </span>
                  <span className={`tnum shrink-0 text-[0.85em] whitespace-nowrap ${playing ? 'font-semibold text-live' : 'text-muted'}`}>
                    {done ? formatScore(m) : playing ? (m.court_name ?? 'On court') : ''}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
