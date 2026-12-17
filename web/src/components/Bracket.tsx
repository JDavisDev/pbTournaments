'use client';

// A division's bracket: a column per round, with a line from each match to
// the one its winner plays next. When a result comes in while it's open, the
// loser is struck through, the winner's row glows, the line to the next round
// draws in green, and the winner's name rolls into their next match.
//
// The medal places show in their rows: gold for the champion, silver for the
// runner-up, bronze for third. When only the medal matches are left and one is
// on court, the rest of the bracket steps back and the final comes forward;
// when the champion is decided, their row turns gold with a shine, the final
// glows and sparks fly.
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { shortFormat } from '@/lib/format';
import type { MatchDetails } from '@/lib/types';
import { Icon } from './Icon';
import { Rolling } from './Motion';
import { WatchChip } from './StreamEmbed';

/** Matches decided since the bracket was first shown (a fresh result animates once). */
function useFreshResults(matches: MatchDetails[]) {
  const done = matches
    .filter((m) => m.status === 'completed' && m.winner_team_id)
    .map((m) => m.id)
    .sort()
    .join(',');
  const [state, setState] = useState({ done, fresh: new Set<string>() });
  if (state.done !== done) {
    const before = new Set(state.done.split(','));
    setState({ done, fresh: new Set(done.split(',').filter((id) => id && !before.has(id))) });
  }
  return state.fresh;
}

type Medal = 'gold' | 'silver' | 'bronze';

const isLive = (m: MatchDetails) => m.status === 'assigned' || m.status === 'in_progress';
const isMedalMatch = (m: MatchDetails) => m.round_key === 'final' || m.round_key === 'grand_final' || m.round_key === 'bronze';

/**
 * The match that decides the champion: the final, or in double elimination
 * the grand final's reset when it's played, else the grand final.
 */
function decidingMatch(matches: MatchDetails[]) {
  const reset = matches.find((m) => m.round_key === 'grand_final' && m.round === 2 && m.status !== 'cancelled');
  return reset ?? matches.find((m) => m.round_key === 'grand_final' && m.round === 1) ?? matches.find((m) => m.round_key === 'final');
}

/**
 * Medals by row ("matchId:teamId"), each as soon as it's settled: gold and
 * silver from the deciding match; bronze from the bronze match, or else the
 * losers final's loser (double elimination) or both semifinal losers.
 * The same places as podium() in lib/format.ts.
 */
function medalRows(matches: MatchDetails[]) {
  const rows = new Map<string, Medal>();
  const done = (m?: MatchDetails): m is MatchDetails => m?.status === 'completed' && !!m.winner_team_id && !m.is_bye;
  const loser = (m: MatchDetails) => (m.winner_team_id === m.team1_id ? m.team2_id : m.team1_id);
  const final = decidingMatch(matches);
  if (done(final)) {
    rows.set(`${final.id}:${final.winner_team_id}`, 'gold');
    if (loser(final)) rows.set(`${final.id}:${loser(final)}`, 'silver');
  }
  const bronze = matches.find((m) => m.round_key === 'bronze');
  if (bronze) {
    if (done(bronze)) rows.set(`${bronze.id}:${bronze.winner_team_id}`, 'bronze');
  } else if (final?.round_key === 'grand_final') {
    const losersFinal = matches.filter((m) => m.side === 'losers').sort((a, b) => b.round - a.round)[0];
    if (done(losersFinal) && loser(losersFinal)) rows.set(`${losersFinal.id}:${loser(losersFinal)}`, 'bronze');
  } else {
    for (const m of matches) if (m.round_key === 'semifinal' && done(m) && loser(m)) rows.set(`${m.id}:${loser(m)}`, 'bronze');
  }
  return rows;
}

const SPARK_COLORS = ['var(--gold)', '#f0d27a', '#c48d1a'];

/** Sparks flying out from behind the champion's final, in two bursts. */
function Sparks() {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 -z-10">
      {Array.from({ length: 28 }, (_, i) => {
        const burst = i % 2;
        const angle = (i / 28) * Math.PI * 2 + burst * 0.25;
        const reach = 85 + ((i * 37) % 70);
        return (
          <span
            key={i}
            className="spark"
            style={
              {
                '--dx': `${Math.round(Math.cos(angle) * reach * 1.6)}px`,
                '--dy': `${Math.round(Math.sin(angle) * reach)}px`,
                '--delay': `${500 + burst * 1100 + (i % 3) * 60}ms`,
                '--size': `${6 + (i % 3) * 2}px`,
                background: SPARK_COLORS[i % 3],
              } as CSSProperties
            }
          />
        );
      })}
    </span>
  );
}

/** An element's place inside a positioned ancestor, in layout pixels (a scaled TV bracket included). */
function offsetIn(el: HTMLElement, ancestor: HTMLElement) {
  let x = 0;
  let y = 0;
  for (let at: HTMLElement | null = el; at && at !== ancestor; at = at.offsetParent as HTMLElement | null) {
    x += at.offsetLeft;
    y += at.offsetTop;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

interface Picking {
  /** Team chosen first when arranging seeds; click another to swap them. */
  pickedTeamId: string | null;
  onPick: (teamId: string) => void;
}

function Slot({
  name,
  teamId,
  seed,
  won,
  lost,
  fresh,
  medal,
  score,
  bye,
  picking,
  canPick,
}: {
  name: string;
  teamId: string | null;
  seed: number | null;
  won: boolean;
  /** Lost this match: struck through. */
  lost: boolean;
  /** The result just came in: the strike and the winner's glow play. */
  fresh: boolean;
  /** A medal this result settled: the row takes its color (and the champion a trophy). */
  medal?: Medal;
  score: string;
  bye: boolean;
  picking?: Picking;
  canPick: boolean;
}) {
  const pickable = picking && canPick && teamId;
  const picked = pickable && picking.pickedTeamId === teamId;
  const body = (
    <>
      <span className="flex min-w-0 items-center gap-1.5">
        {seed && <span className="tnum w-4 shrink-0 text-right text-xs text-muted">{seed}</span>}
        <span className={`relative truncate ${bye || !teamId || lost ? 'text-muted' : ''}`}>
          {/* A winner arriving from the last round rolls in once the line to here has drawn. */}
          <Rolling value={name} whole delayMs={picking ? 0 : 900} />
          {lost && <span aria-hidden className={`absolute top-1/2 left-0 h-[1.5px] w-full bg-current ${fresh ? 'slash-in' : ''}`} />}
        </span>
        {medal === 'gold' && (
          <span className={`shrink-0 text-gold-ink ${fresh ? 'trophy-pop' : ''}`} title="Champion">
            <Icon name="trophy" className="h-4 w-4" />
          </span>
        )}
        {medal && <span className="sr-only">({medal === 'gold' ? 'champion' : medal})</span>}
      </span>
      <span className="tnum shrink-0 text-sm">
        <Rolling value={score} />
      </span>
    </>
  );
  const flash = !fresh ? '' : medal ? 'medal-in' : won ? 'win-flash' : '';
  const cls = `relative flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left ${won ? 'font-semibold' : ''} ${medal ? `medal-${medal}` : ''} ${flash}`;
  if (!pickable)
    return (
      <div className={cls}>
        {body}
        {medal === 'gold' && fresh && <span aria-hidden className="medal-shine" />}
      </div>
    );
  return (
    <button
      type="button"
      onClick={() => picking.onPick(teamId)}
      className={`${cls} transition ${picked ? 'bg-accent text-accent-text' : 'hover:bg-accent-soft'}`}
    >
      {body}
    </button>
  );
}

function MatchBox({
  m,
  highlightTeamId,
  picking,
  onOpen,
  fresh,
  medals,
  focused,
}: {
  m: MatchDetails;
  highlightTeamId?: string;
  picking?: Picking;
  onOpen?: (m: MatchDetails) => void;
  fresh: Set<string>;
  medals: Map<string, Medal>;
  /** The final while the medal matches are on: it comes forward. */
  focused?: boolean;
}) {
  const scores = m.games ? [m.games.map((g) => g[0]).join(' '), m.games.map((g) => g[1]).join(' ')] : ['', ''];
  const live = isLive(m);
  const mine = highlightTeamId && (m.team1_id === highlightTeamId || m.team2_id === highlightTeamId);
  const notPlayed = m.is_bye || m.status === 'cancelled';
  const canPick = m.status === 'waiting' || m.status === 'queued';
  // Directors open the card as a button, so it can't hold the stream link.
  const opens = !!onOpen && !picking && !m.is_bye && m.status !== 'waiting' && m.status !== 'cancelled';
  const score = (slot: 1 | 2) => {
    if (m.is_bye) return '';
    const teamId = slot === 1 ? m.team1_id : m.team2_id;
    if (m.forfeit) return m.winner_team_id === teamId ? 'W' : 'FF';
    return scores[slot - 1];
  };
  const decided = !m.is_bye && !!m.winner_team_id;
  const medal = (teamId: string | null) => (teamId ? medals.get(`${m.id}:${teamId}`) : undefined);
  const champion = decided && medal(m.winner_team_id) === 'gold';
  const isFresh = fresh.has(m.id);
  // A medal winner isn't struck through: their row shows the medal instead.
  const lost = (teamId: string | null) => decided && !!teamId && m.winner_team_id !== teamId && !medal(teamId);
  const box = (
    <div
      data-match={m.id}
      className={`overflow-hidden rounded-lg border bg-surface text-sm ${notPlayed ? 'opacity-50' : ''} ${
        live ? 'border-live ring-1 ring-live' : champion ? 'champion border-gold' : mine ? 'border-accent' : 'border-border'
      } ${champion && isFresh ? 'champion-glow' : ''}`}
    >
      <Slot
        name={m.team1_name}
        teamId={m.team1_id}
        seed={m.team1_seed}
        bye={m.team1_name === 'BYE'}
        won={decided && m.winner_team_id === m.team1_id}
        lost={lost(m.team1_id)}
        fresh={isFresh}
        medal={medal(m.team1_id)}
        score={score(1)}
        picking={picking}
        canPick={canPick}
      />
      <div className="border-t border-border" />
      <Slot
        name={m.team2_name}
        teamId={m.team2_id}
        seed={m.team2_seed}
        bye={m.team2_name === 'BYE'}
        won={decided && m.winner_team_id === m.team2_id}
        lost={lost(m.team2_id)}
        fresh={isFresh}
        medal={medal(m.team2_id)}
        score={score(2)}
        picking={picking}
        canPick={canPick}
      />
      {live && (
        <div className="flex items-center justify-between gap-2 bg-live-soft px-2.5 py-1 text-xs font-medium text-live">
          <span className="truncate">
            {m.status === 'in_progress' ? 'Playing' : 'Called'} · {m.court_name}
          </span>
          {!opens && m.court_stream_url && <WatchChip url={m.court_stream_url} label="Live" size="sm" />}
        </div>
      )}
      {m.status === 'cancelled' && <div className="px-2.5 py-1 text-xs text-muted">Not needed</div>}
      {m.on_hold && canPick && <div className="bg-called-soft px-2.5 py-1 text-xs font-medium text-called">Held for seeding</div>}
    </div>
  );
  const card = !opens ? (
    box
  ) : (
    <button type="button" title="Score or change this match" className="block w-full rounded-lg text-left transition hover:brightness-95" onClick={() => onOpen(m)}>
      {box}
    </button>
  );
  return (
    <div className={`final-box relative isolate ${focused ? 'focused' : ''}`}>
      {card}
      {champion && isFresh && <Sparks />}
      {/* Under the final, out of the layout so the bracket lines don't move. */}
      {champion && m.round_key !== 'grand_final' && m.side === 'main' && (
        <p className={`absolute top-full left-0 mt-2 flex items-center gap-1.5 text-xs font-semibold tracking-widest text-gold-ink uppercase ${isFresh ? 'champion-caption' : ''}`}>
          <Icon name="trophy" className="h-3.5 w-3.5" />
          Champion
        </p>
      )}
    </div>
  );
}

const roundTitle = (label: string) => label.replace(/ #\d+$/, '').replace(/ \d+$/, '');

/** One column per round, with a line from each match to the next round's. */
function Rounds({
  matches,
  highlightTeamId,
  picking,
  onOpen,
  fresh,
  medals,
  recede,
  focusId,
}: {
  matches: MatchDetails[];
  highlightTeamId?: string;
  picking?: Picking;
  onOpen?: (m: MatchDetails) => void;
  fresh: Set<string>;
  medals: Map<string, Medal>;
  /** While the medal matches are on: every round steps back, or all but the last (the final's). */
  recede?: 'all' | 'early';
  /** The final, brought forward (and scrolled to) while the medal matches are on. */
  focusId?: string;
}) {
  const rounds = [...new Set(matches.map((m) => m.round))].sort((a, b) => a - b);
  const lastRound = rounds[rounds.length - 1];
  const inner = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<{ id: string; to: string | null; d: string; done: boolean }[]>([]);
  // The final comes into view when it's brought forward (on a phone, the bracket scrolls sideways).
  useEffect(() => {
    const el = scroller.current;
    if (!focusId || !el || el.scrollWidth <= el.clientWidth) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: el.scrollWidth, behavior: still ? 'auto' : 'smooth' });
  }, [focusId]);
  // Measured once laid out, and again whenever a box changes size (a court strip, a longer name).
  useEffect(() => {
    const box = inner.current;
    if (!box) return;
    const measure = () => {
      const at = new Map([...box.querySelectorAll<HTMLElement>('[data-match]')].map((el) => [el.dataset.match!, offsetIn(el, box)]));
      const next: { id: string; to: string | null; d: string; done: boolean }[] = [];
      for (const m of matches) {
        const a = at.get(m.id);
        const b = m.winner_to_match_id ? at.get(m.winner_to_match_id) : undefined;
        if (!a || !b || b.x <= a.x) continue;
        const [x1, y1, x2, y2] = [a.x + a.w, a.y + a.h / 2, b.x, b.y + b.h / 2];
        const xm = Math.round((x1 + x2) / 2);
        next.push({ id: m.id, to: m.winner_to_match_id, d: `M${x1} ${y1}H${xm}V${y2}H${x2}`, done: m.status === 'completed' && !!m.winner_team_id });
      }
      setLines(next);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    box.querySelectorAll('[data-match]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [matches]);
  return (
    <div ref={scroller} className="overflow-x-auto pb-2">
      {/* Room at the right for the final when it's brought forward (scaled 1.12 from its left edge). */}
      <div ref={inner} className={`relative flex w-max gap-8 ${focusId ? 'pr-8' : ''}`}>
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          {lines.map((l) => {
            const drawing = l.done && fresh.has(l.id);
            // The paths into the final stay bright while the rest steps back.
            const back = recede === 'all' || (recede === 'early' && l.to !== focusId);
            return (
              <g key={l.id} className={`bracket-step ${back ? 'receded' : ''}`}>
                <path
                  d={l.d}
                  pathLength={1}
                  fill="none"
                  strokeWidth={1.5}
                  // Played: a soft gray path of who went through; still to play: the faint border color.
                  style={{ stroke: l.done ? 'color-mix(in srgb, var(--muted) 55%, transparent)' : 'var(--border)' }}
                  className={drawing ? 'draw-in' : ''}
                />
                {/* A fresh line draws in green over the gray, then the green fades: opacity only, as
                    browsers fade between these two colors through red and yellow. */}
                {drawing && <path d={l.d} pathLength={1} fill="none" strokeWidth={1.5} className="draw-in-glow" />}
              </g>
            );
          })}
        </svg>
        {rounds.map((round) => {
          const inRound = matches.filter((m) => m.round === round).sort((a, b) => a.position - b.position);
          const first = inRound[0];
          return (
            <div
              key={round}
              className={`bracket-step flex min-w-56 flex-col gap-3 ${recede === 'all' || (recede === 'early' && round !== lastRound) ? 'receded' : ''}`}
            >
              <div>
                <h4 className="font-display text-lg leading-tight font-bold uppercase">{roundTitle(first.label)}</h4>
                <p className="text-xs text-muted">{shortFormat(first)}</p>
              </div>
              <div className="flex flex-1 flex-col justify-around gap-4">
                {inRound.map((m) => (
                  <MatchBox
                    key={m.id}
                    m={m}
                    highlightTeamId={highlightTeamId}
                    picking={picking}
                    onOpen={onOpen}
                    fresh={fresh}
                    medals={medals}
                    focused={m.id === focusId}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Single or double elimination. Double elimination shows the winners and
 * losers brackets, then the grand final; a bronze match sits under the
 * single-elimination final. Pass `picking` to let the director swap teams, or
 * `onOpen` to let them open a match to score or change it.
 */
export function Bracket({
  matches,
  highlightTeamId,
  picking,
  onOpen,
}: {
  matches: MatchDetails[];
  highlightTeamId?: string;
  picking?: Picking;
  onOpen?: (m: MatchDetails) => void;
}) {
  const main = matches.filter((m) => m.side === 'main');
  const losers = matches.filter((m) => m.side === 'losers');
  const finals = matches.filter((m) => m.side === 'final').sort((a, b) => a.round - b.round);
  const double = losers.length > 0 || finals.some((m) => m.round_key === 'grand_final');
  const fresh = useFreshResults(matches);
  const medals = medalRows(matches);
  // Finals time: everything but the medal matches is played, and one of them is
  // on court or has just finished. Not while the director is arranging seeds.
  const finalsOn =
    !picking &&
    matches.some(isMedalMatch) &&
    matches.every((m) => isMedalMatch(m) || m.is_bye || m.status === 'completed' || m.status === 'cancelled') &&
    matches.some((m) => isMedalMatch(m) && (isLive(m) || fresh.has(m.id)));
  const deciding = decidingMatch(matches);
  const focusId = finalsOn ? deciding?.id : undefined;
  const shared = { highlightTeamId, picking, onOpen, fresh, medals };

  if (!double) {
    const bronze = finals.find((m) => m.round_key === 'bronze');
    return (
      <div className="flex flex-col gap-4">
        <Rounds matches={main} {...shared} recede={finalsOn ? 'early' : undefined} focusId={focusId} />
        {bronze && (
          <div className="max-w-64">
            <h4 className="font-display text-lg leading-tight font-bold uppercase">Bronze</h4>
            <p className="mb-2 text-xs text-muted">{shortFormat(bronze)}</p>
            <MatchBox m={bronze} {...shared} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className={`bracket-step ${finalsOn ? 'receded' : ''}`}>
        <p className="mb-2 text-xs font-semibold tracking-widest text-muted uppercase">Winners bracket</p>
        <Rounds matches={main} {...shared} />
      </div>
      {losers.length > 0 && (
        <div className={`bracket-step ${finalsOn ? 'receded' : ''}`}>
          <p className="mb-2 text-xs font-semibold tracking-widest text-muted uppercase">Losers bracket</p>
          <Rounds matches={losers} {...shared} />
        </div>
      )}
      <div>
        <p className="mb-2 text-xs font-semibold tracking-widest text-muted uppercase">Grand final</p>
        <div className="flex flex-wrap gap-5">
          {finals.map((m) => (
            <div key={m.id} className="w-64">
              <h4 className="font-display text-lg leading-tight font-bold uppercase">{m.label}</h4>
              <p className="mb-2 text-xs text-muted">{shortFormat(m)}</p>
              <MatchBox m={m} {...shared} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
