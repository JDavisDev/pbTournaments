// Keyboard shortcuts on the website (components/KeyboardShortcuts.tsx).
// A tournament's nav publishes the pages its visitor can open, so the
// shortcuts follow the same tabs: a director gets Check-in, Desk, Players…,
// a player gets Overview, My matches and Register.
import { useEffect, useSyncExternalStore } from 'react';

export interface ShortcutPage {
  href: string;
  label: string;
  /** Pressed after g: g c opens Check-in. */
  key: string;
  newTab?: boolean;
}

export interface TournamentShortcuts {
  tournamentId: string;
  /** Directors also find players by name, phone, email or DUPR ID. */
  staff: boolean;
  pages: ShortcutPage[];
}

// By the page's path after /t/[id]/. Kept the same for everyone, so a key
// never means two pages.
const PAGE_KEYS: Record<string, string> = {
  '': 'o',
  checkin: 'c',
  desk: 'd',
  players: 'p',
  setup: 's',
  messages: 'm',
  finance: 'f',
  schedule: 'l',
  planner: 'n',
  dupr: 'u',
  register: 'r',
  partners: 'a',
  teams: 'y',
};

/** The key after g for one of a tournament's pages, if it has one. */
export function pageKey(href: string, tournamentId: string): string | undefined {
  if (href === `/tv/${tournamentId}`) return 't';
  const base = `/t/${tournamentId}`;
  if (href !== base && !href.startsWith(`${base}/`)) return undefined;
  return PAGE_KEYS[href.slice(base.length + 1).split('/')[0]];
}

let current: TournamentShortcuts | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The tournament being viewed, with the pages its shortcuts open; null elsewhere. */
export function useTournamentShortcuts() {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}

/** Called by the tournament's nav while it is on screen. */
export function usePublishTournamentShortcuts(value: TournamentShortcuts) {
  const key = JSON.stringify(value);
  useEffect(() => {
    current = JSON.parse(key) as TournamentShortcuts;
    listeners.forEach((l) => l());
    return () => {
      current = null;
      listeners.forEach((l) => l());
    };
  }, [key]);
}

/** Keys typed into a field are text, not shortcuts. */
export function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || !!target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
}

/** Opens Quick find, e.g. from the tournament's Find button. */
export const openQuickFind = () => window.dispatchEvent(new Event('shortcuts:find'));
/** Opens the list of shortcuts, e.g. from the footer. */
export const openShortcutHelp = () => window.dispatchEvent(new Event('shortcuts:help'));

/** ⌘ on Apple keyboards, Ctrl elsewhere. Client only. */
export const modKey = () => (/Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl');
