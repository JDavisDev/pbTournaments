'use client';

// A division's bracket: a column per round, with a line from each match to
// the one its winner plays next. When a result comes in while it's open, the
// loser is struck through, the winner's row glows, the line to the next round
// draws in green, and the winner's name rolls into their next match.
import { useEffect, useRef, useState } from 'react';
import { shortFormat } from '@/lib/format';
import type { MatchDetails } from '@/lib/types';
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
      </span>
      <span className="tnum shrink-0 text-sm">
        <Rolling value={score} />
      </span>
    </>
  );
  const cls = `flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left ${won ? 'font-semibold' : ''} ${won && fresh ? 'win-flash' : ''}`;
  if (!pickable) return <div className={cls}>{body}</div>;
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
}: {
  m: MatchDetails;
  highlightTeamId?: string;
  picking?: Picking;
  onOpen?: (m: MatchDetails) => void;
  fresh: Set<string>;
}) {
  const scores = m.games ? [m.games.map((g) => g[0]).join(' '), m.games.map((g) => g[1]).join(' ')] : ['', ''];
  const live = m.status === 'assigned' || m.status === 'in_progress';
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
  const box = (
    <div
      data-match={m.id}
      className={`overflow-hidden rounded-lg border bg-surface text-sm ${notPlayed ? 'opacity-50' : ''} ${
        live ? 'border-live ring-1 ring-live' : mine ? 'border-accent' : 'border-border'
      }`}
    >
      <Slot
        name={m.team1_name}
        teamId={m.team1_id}
        seed={m.team1_seed}
        bye={m.team1_name === 'BYE'}
        won={decided && m.winner_team_id === m.team1_id}
        lost={decided && !!m.team1_id && m.winner_team_id !== m.team1_id}
        fresh={fresh.has(m.id)}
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
        lost={decided && !!m.team2_id && m.winner_team_id !== m.team2_id}
        fresh={fresh.has(m.id)}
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
  if (!opens) return box;
  return (
    <button type="button" title="Score or change this match" className="block w-full rounded-lg text-left transition hover:brightness-95" onClick={() => onOpen(m)}>
      {box}
    </button>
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
}: {
  matches: MatchDetails[];
  highlightTeamId?: string;
  picking?: Picking;
  onOpen?: (m: MatchDetails) => void;
  fresh: Set<string>;
}) {
  const rounds = [...new Set(matches.map((m) => m.round))].sort((a, b) => a - b);
  const inner = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<{ id: string; d: string; done: boolean }[]>([]);
  // Measured once laid out, and again whenever a box changes size (a court strip, a longer name).
  useEffect(() => {
    const box = inner.current;
    if (!box) return;
    const measure = () => {
      const at = new Map([...box.querySelectorAll<HTMLElement>('[data-match]')].map((el) => [el.dataset.match!, offsetIn(el, box)]));
      const next: { id: string; d: string; done: boolean }[] = [];
      for (const m of matches) {
        const a = at.get(m.id);
        const b = m.winner_to_match_id ? at.get(m.winner_to_match_id) : undefined;
        if (!a || !b || b.x <= a.x) continue;
        const [x1, y1, x2, y2] = [a.x + a.w, a.y + a.h / 2, b.x, b.y + b.h / 2];
        const xm = Math.round((x1 + x2) / 2);
        next.push({ id: m.id, d: `M${x1} ${y1}H${xm}V${y2}H${x2}`, done: m.status === 'completed' && !!m.winner_team_id });
      }
      setLines(next);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    box.querySelectorAll('[data-match]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [matches]);
  return (
    <div className="overflow-x-auto pb-2">
      <div ref={inner} className="relative flex w-max gap-8">
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          {lines.map((l) => (
            <path
              key={l.id}
              d={l.d}
              pathLength={1}
              fill="none"
              strokeWidth={1.5}
              // Played: a soft gray path of who went through; still to play: the faint border color.
              style={{ stroke: l.done ? 'color-mix(in srgb, var(--muted) 55%, transparent)' : 'var(--border)' }}
              className={l.done && fresh.has(l.id) ? 'draw-in' : ''}
            />
          ))}
        </svg>
        {rounds.map((round) => {
          const inRound = matches.filter((m) => m.round === round).sort((a, b) => a.position - b.position);
          const first = inRound[0];
          return (
            <div key={round} className="flex min-w-56 flex-col gap-3">
              <div>
                <h4 className="font-display text-lg leading-tight font-bold uppercase">{roundTitle(first.label)}</h4>
                <p className="text-xs text-muted">{shortFormat(first)}</p>
              </div>
              <div className="flex flex-1 flex-col justify-around gap-4">
                {inRound.map((m) => (
                  <MatchBox key={m.id} m={m} highlightTeamId={highlightTeamId} picking={picking} onOpen={onOpen} fresh={fresh} />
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

  if (!double) {
    const bronze = finals.find((m) => m.round_key === 'bronze');
    return (
      <div className="flex flex-col gap-4">
        <Rounds matches={main} highlightTeamId={highlightTeamId} picking={picking} onOpen={onOpen} fresh={fresh} />
        {bronze && (
          <div className="max-w-64">
            <h4 className="font-display text-lg leading-tight font-bold uppercase">Bronze</h4>
            <p className="mb-2 text-xs text-muted">{shortFormat(bronze)}</p>
            <MatchBox m={bronze} highlightTeamId={highlightTeamId} picking={picking} onOpen={onOpen} fresh={fresh} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="mb-2 text-xs font-semibold tracking-widest text-muted uppercase">Winners bracket</p>
        <Rounds matches={main} highlightTeamId={highlightTeamId} picking={picking} onOpen={onOpen} fresh={fresh} />
      </div>
      {losers.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold tracking-widest text-muted uppercase">Losers bracket</p>
          <Rounds matches={losers} highlightTeamId={highlightTeamId} picking={picking} onOpen={onOpen} fresh={fresh} />
        </div>
      )}
      <div>
        <p className="mb-2 text-xs font-semibold tracking-widest text-muted uppercase">Grand final</p>
        <div className="flex flex-wrap gap-5">
          {finals.map((m) => (
            <div key={m.id} className="w-64">
              <h4 className="font-display text-lg leading-tight font-bold uppercase">{m.label}</h4>
              <p className="mb-2 text-xs text-muted">{shortFormat(m)}</p>
              <MatchBox m={m} highlightTeamId={highlightTeamId} picking={picking} onOpen={onOpen} fresh={fresh} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
