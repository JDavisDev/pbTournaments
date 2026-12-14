'use client';

// Small motions for live numbers and standings: a score's changed digits roll
// like a scoreboard, and a team that moves up or down a table slides to its
// new place (a soft green glow when it moves up). Nothing moves on the first
// showing, only on a change while the page is open, and nothing moves at all
// for people who've asked their device for less motion.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const reducedMotion = () => typeof window !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The number in a value ("+12" → 12, "3–1" → 31), to tell up from down. */
const numberIn = (text: string) => Number(text.replace(/[^\d-]/g, '').replace(/(?!^)-/g, '')) || 0;

/** Clips a rolling character to its own line without moving the baseline. */
const clip = { clipPath: 'inset(0 -0.2em)' };

/**
 * A number (or a short score like "3–1") whose changed characters roll when
 * it changes. Characters line up from the right, so 9 → 10 rolls the last
 * digit and the 1 appears. Longer text that changes length rolls as a whole,
 * and so does any text with `whole` (a team's name). `delayMs` holds the
 * motion back, to follow another one.
 */
export function Rolling({
  value,
  className,
  whole = false,
  delayMs = 0,
}: {
  value: string | number;
  className?: string;
  whole?: boolean;
  delayMs?: number;
}) {
  const text = String(value);
  // The value before the last change, and which change this is (to restart the motion).
  const [state, setState] = useState({ shown: text, from: null as string | null, change: 0 });
  if (state.shown !== text) setState({ shown: text, from: state.shown, change: state.change + 1 });
  const from = state.shown === text ? state.from : null;
  // Once it has rolled, back to plain text: the old digits leave the page (copying, find in page).
  const settleAfter = from === null ? 0 : delayMs + 520 + Math.max(text.length, from.length) * 40;
  useEffect(() => {
    if (!settleAfter) return;
    const t = setTimeout(() => setState((s) => (s.change === state.change ? { ...s, from: null } : s)), settleAfter);
    return () => clearTimeout(t);
  }, [state.change, settleAfter]);
  if (from === null) return <span className={className}>{text}</span>;

  const dir = numberIn(text) >= numberIn(from) ? 'up' : 'down';
  // Longer text that changed length ("now Mixed doubles 1" → "now the tiebreaker"): the whole line rolls.
  if (whole || (text.length !== from.length && Math.max(text.length, from.length) > 8))
    return (
      <span className={className} aria-label={text}>
        <span key={state.change} aria-hidden className="relative inline-block" style={clip}>
          <span className={`roll-in-${dir}`} style={{ animationDelay: `${delayMs}ms` }}>
            {text}
          </span>
          <span className={`roll-out-${dir} absolute inset-0 whitespace-nowrap`} style={{ animationDelay: `${delayMs}ms` }}>
            {from}
          </span>
        </span>
      </span>
    );

  const width = Math.max(text.length, from.length);
  const [a, b] = [from.padStart(width, ' '), text.padStart(width, ' ')];
  return (
    <span className={className} aria-label={text}>
      {[...b].map((ch, i) => {
        if (ch === a[i])
          return (
            <span key={i} aria-hidden>
              {ch === ' ' ? '' : ch}
            </span>
          );
        // The rightmost digit first, then the next, like a scoreboard.
        const delay = { animationDelay: `${delayMs + (width - 1 - i) * 40}ms` };
        return (
          <span key={`${state.change}-${i}`} aria-hidden className="relative inline-block" style={clip}>
            <span className={`roll-in-${dir}`} style={delay}>
              {ch === ' ' ? '' : ch}
            </span>
            {a[i] !== ' ' && (
              <span className={`roll-out-${dir} absolute inset-0`} style={delay}>
                {a[i]}
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

/**
 * Slides rows to their new places when a list reorders (a team jumping from
 * 3rd to 1st). Put the ref on the container and data-flip="<stable key>" on
 * each row; rows that moved up glow green for a moment.
 */
export function useReorder<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const tops = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const rows = [...box.querySelectorAll<HTMLElement>('[data-flip]')];
    const before = tops.current;
    tops.current = new Map(rows.map((r) => [r.dataset.flip!, r.offsetTop]));
    if (before.size === 0 || reducedMotion()) return;
    const glow = getComputedStyle(document.documentElement).getPropertyValue('--live-soft').trim();
    for (const row of rows) {
      const was = before.get(row.dataset.flip!);
      const dy = was === undefined ? 0 : was - row.offsetTop;
      if (Math.abs(dy) < 1) continue;
      row.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 600, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
      if (dy > 0 && glow)
        row.animate([{ backgroundColor: glow }, { backgroundColor: glow, offset: 0.4 }, {}], { duration: 1800, easing: 'ease-out' });
    }
  });
  return ref;
}
