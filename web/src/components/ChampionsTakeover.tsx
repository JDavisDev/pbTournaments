'use client';

// The champions' moment, like the app's (mobile Celebrate.kt): when a player
// saves their own win in the final, the whole screen goes black for a few
// seconds: a trophy, "You are the Men's 4.5 champions of the Fall Classic"
// line by line, and confetti bursting out and raining over everything.
// Closes after 5 seconds, or with a click, a tap or Escape.
import { useEffect, useEffectEvent, useRef } from 'react';
import { checkScore, rulesOf, winnerScoreline } from '@/lib/scoring';
import type { MatchDetails } from '@/lib/types';
import { Icon } from './Icon';

export interface ChampionsMoment {
  division: string;
  tournament: string;
  /** "Won the final 11–7 over Okafor/Lind". */
  detail: string;
}

const SHOWN_MS = 5000;

/** The match that crowns the champions: the final, or the grand final's reset. */
export function decidesChampions(m: MatchDetails) {
  return m.stage === 'bracket' && (m.round_key === 'final' || (m.round_key === 'grand_final' && m.round === 2));
}

/**
 * The champions' moment for a score just saved, when `teamId` (the player's
 * team) won the final with it; else null.
 */
export function championsFor(
  m: MatchDetails,
  games: [number, number][],
  teamId: string | null | undefined,
  names: { division: string; tournament: string },
): ChampionsMoment | null {
  if (!teamId || !decidesChampions(m)) return null;
  const rules = rulesOf(m);
  const check = checkScore(
    games.map(([a, b]) => [String(a), String(b)]),
    rules,
  );
  const winnerId = check.winner === 1 ? m.team1_id : check.winner === 2 ? m.team2_id : null;
  if (winnerId !== teamId) return null;
  const opponent = winnerId === m.team1_id ? m.team2_name : m.team1_name;
  return { ...names, detail: `Won the final ${winnerScoreline(check, rules)} over ${opponent}` };
}

export function ChampionsTakeover({ moment, onClose }: { moment: ChampionsMoment; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  // The timer starts once, however often the page behind re-renders.
  const close = useEffectEvent(() => onClose());
  useEffect(() => {
    const t = setTimeout(() => close(), SHOWN_MS);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    const el = canvas.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    return confettiStorm(el);
  }, []);

  const said = `You are the ${moment.division} champions${moment.tournament ? ` of the ${moment.tournament}` : ''}`;
  // Each line comes in a little after the one before.
  const delay = (i: number) => ({ animationDelay: `${150 + i * 170}ms` });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${said}. ${moment.detail}`}
      onClick={onClose}
      className="champ-in fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center bg-[#111111] px-7 text-center text-white"
    >
      <canvas ref={canvas} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />
      <div className="relative flex flex-col items-center">
        <span className="champ-line inline-block" style={delay(0)}>
          <Icon name="trophy" className="h-24 w-24 text-gold sm:h-28 sm:w-28" strokeWidth={1.75} />
        </span>
        <p className="champ-line mt-5 text-sm font-semibold tracking-[0.3em] text-white/75 uppercase" style={delay(1)}>
          You are the
        </p>
        <p className="champ-line mt-1 font-display text-4xl font-extrabold text-gold sm:text-6xl" style={delay(2)}>
          {moment.division}
        </p>
        <p className="champ-line font-display text-6xl leading-none font-black uppercase sm:text-9xl" style={delay(3)}>
          Champions
        </p>
        {moment.tournament && (
          <p className="champ-line mt-3 text-xl text-white/90 sm:text-2xl" style={delay(4)}>
            of the {moment.tournament}
          </p>
        )}
        <p className="champ-line mt-8 text-white/60" style={delay(5)}>
          {moment.detail}
        </p>
      </div>
      <p className="absolute bottom-6 text-sm text-white/45">Tap anywhere to close</p>
    </div>
  );
}

const COLORS = ['#d4a72c', '#f0d27a', '#c48d1a', '#43b97a', '#a7dfc0', '#ffffff'];

/** Confetti on a full-screen canvas: a burst from the middle, then rain across the whole width. Returns a stop function. */
function confettiStorm(el: HTMLCanvasElement) {
  const ctx = el.getContext('2d');
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const resize = () => {
    el.width = el.clientWidth * dpr;
    el.height = el.clientHeight * dpr;
  };
  resize();
  window.addEventListener('resize', resize);

  // A fixed seed, so it looks the same every time.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const burst = Array.from({ length: 90 }, (_, i) => ({
    angle: rand() * Math.PI * 2,
    speed: 0.6 + rand() * 0.9,
    spin: (rand() - 0.5) * 900,
    color: COLORS[i % COLORS.length],
    w: 6 + rand() * 5,
    h: 10 + rand() * 8,
  }));
  const rain = Array.from({ length: 160 }, (_, i) => ({
    x: rand(),
    start: rand() * 3.4,
    fall: 0.28 + rand() * 0.3,
    sway: 8 + rand() * 22,
    phase: rand() * 6.28,
    spin: (rand() - 0.5) * 600,
    color: COLORS[i % COLORS.length],
    w: 5 + rand() * 5,
    h: 9 + rand() * 8,
  }));

  const piece = (x: number, y: number, w: number, h: number, deg: number, color: string, alpha: number) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x * dpr, y * dpr);
    ctx.rotate((deg * Math.PI) / 180);
    ctx.fillStyle = color;
    ctx.fillRect((-w / 2) * dpr, (-h / 2) * dpr, w * dpr, h * dpr);
    ctx.restore();
  };

  const started = performance.now();
  let frame = 0;
  const draw = (at: number) => {
    const now = (at - started) / 1000;
    const width = el.clientWidth;
    const height = el.clientHeight;
    ctx.clearRect(0, 0, el.width, el.height);
    // The burst: out from behind the words, then falling, gone within 2 seconds.
    const ox = width / 2;
    const oy = height * 0.42;
    const t = Math.max(0, now - 0.1);
    if (t > 0 && t < 2) {
      for (const p of burst) {
        const v = p.speed * 700;
        const x = ox + Math.cos(p.angle) * v * t * 0.6;
        const y = oy + Math.sin(p.angle) * v * t * 0.6 + 0.5 * 1100 * t * t;
        piece(x, y, p.w, p.h, p.spin * t, p.color, Math.min(1, Math.max(0, 1 - (t - 1.3) / 0.7)));
      }
    }
    // The rain, swaying as it falls; everything fades in the last half second.
    const fade = Math.min(1, Math.max(0, (SHOWN_MS / 1000 - now) / 0.5));
    for (const f of rain) {
      const rt = now - f.start;
      if (rt <= 0) continue;
      const y = -20 + rt * f.fall * height;
      if (y > height + 20) continue;
      const x = f.x * width + Math.sin(rt * 3 + f.phase) * f.sway;
      piece(x, y, f.w, f.h, f.spin * rt, f.color, fade);
    }
    if (now < SHOWN_MS / 1000) frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
  };
}
