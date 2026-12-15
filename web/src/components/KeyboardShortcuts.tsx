'use client';

// The website's keyboard shortcuts, on every page of the site:
//   /        the page's own search box (Players, Check-in, Messages…), else Quick find
//   ⌘K       Quick find, in a tournament
//   g then…  a tournament's pages: g c Check-in, g d Court desk, g p Players…
//   ?        this list
// Keys typed into a field, or while a dialog is open, are left alone.
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react';
import { isTyping, modKey, openShortcutHelp, type ShortcutPage, useTournamentShortcuts } from '@/lib/shortcuts';
import { QuickFind } from './QuickFind';
import { Kbd, Modal } from './ui';

/** The page's own search box, when it has one on screen. */
function pageSearch() {
  const boxes = document.querySelectorAll<HTMLInputElement>('[data-shortcut-search]');
  return [...boxes].find((b) => b.checkVisibility());
}

export function KeyboardShortcuts() {
  const router = useRouter();
  const tournament = useTournamentShortcuts();
  const [finding, setFinding] = useState(false);
  const [help, setHelp] = useState(false);
  // After g: waiting for the page's key.
  const [going, setGoing] = useState(false);
  const goTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const stopGoing = () => {
    clearTimeout(goTimer.current);
    setGoing(false);
  };
  const go = (page: ShortcutPage) => {
    if (page.newTab) window.open(page.href, '_blank');
    else router.push(page.href);
  };

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
      // Outside a tournament the browser keeps it.
      if (!tournament) return;
      e.preventDefault();
      setFinding((f) => !f);
      return;
    }
    // Esc leaves a search box that / went to.
    if (e.key === 'Escape' && e.target instanceof HTMLInputElement && e.target.hasAttribute('data-shortcut-search')) {
      e.target.blur();
      return;
    }
    if (mod || e.altKey || isTyping(e.target) || document.querySelector('dialog[open]')) return;
    if (going) {
      stopGoing();
      const page = tournament?.pages.find((p) => p.key === e.key.toLowerCase());
      if (page) {
        e.preventDefault();
        go(page);
      }
      return;
    }
    if (e.key === '/') {
      const box = pageSearch();
      if (box) {
        e.preventDefault();
        box.focus();
        box.select();
      } else if (tournament) {
        e.preventDefault();
        setFinding(true);
      }
    } else if (e.key === '?') {
      e.preventDefault();
      setHelp(true);
    } else if (e.key === 'g' && tournament?.pages.length) {
      setGoing(true);
      clearTimeout(goTimer.current);
      goTimer.current = setTimeout(() => setGoing(false), 1500);
    }
  });

  useEffect(() => {
    const keydown = (e: KeyboardEvent) => onKey(e);
    const find = () => setFinding(true);
    const showHelp = () => setHelp(true);
    window.addEventListener('keydown', keydown);
    window.addEventListener('shortcuts:find', find);
    window.addEventListener('shortcuts:help', showHelp);
    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('shortcuts:find', find);
      window.removeEventListener('shortcuts:help', showHelp);
    };
  }, []);

  return (
    <>
      {tournament && (
        <QuickFind
          open={finding}
          onClose={() => setFinding(false)}
          tournamentId={tournament.tournamentId}
          staff={tournament.staff}
          pages={tournament.pages}
        />
      )}
      <Modal open={help} onClose={() => setHelp(false)} title="Keyboard shortcuts">
        <ShortcutList pages={tournament?.pages ?? []} staff={!!tournament?.staff} />
      </Modal>
      {going && tournament && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border bg-surface px-4 py-3 text-sm shadow-lg"
        >
          <span className="font-semibold">Go to</span>
          {tournament.pages.map((p) => (
            <span key={p.href} className="inline-flex items-center gap-1.5 text-muted">
              <Kbd>{p.key}</Kbd> {p.label}
            </span>
          ))}
        </div>
      )}
    </>
  );
}

function ShortcutList({ pages, staff }: { pages: ShortcutPage[]; staff: boolean }) {
  const row = (keys: ReactNode, what: ReactNode) => (
    <div key={String(what)} className="flex items-center justify-between gap-4 py-2">
      <dt className="text-muted">{what}</dt>
      <dd className="flex shrink-0 items-center gap-1">{keys}</dd>
    </div>
  );
  return (
    <div className="flex flex-col gap-5">
      <dl className="divide-y divide-border">
        {row(<Kbd>/</Kbd>, 'Search this page, or Quick find')}
        {pages.length > 0 &&
          row(
            <>
              <Kbd>{modKey()}</Kbd> <Kbd>K</Kbd>
            </>,
            staff ? 'Quick find: players, teams, courts, divisions' : 'Quick find: teams, courts, divisions',
          )}
        {row(<Kbd>?</Kbd>, 'Show these shortcuts')}
        {row(<Kbd>Esc</Kbd>, 'Close a dialog, or leave a search box')}
      </dl>
      {pages.length > 0 ? (
        <section>
          <h3 className="mb-1 text-lg">In this tournament</h3>
          <dl className="divide-y divide-border">
            {pages.map((p) =>
              row(
                <>
                  <Kbd>g</Kbd> <Kbd>{p.key}</Kbd>
                </>,
                p.label,
              ),
            )}
          </dl>
        </section>
      ) : (
        <p className="text-sm text-muted">In a tournament, more shortcuts open its pages and find players.</p>
      )}
    </div>
  );
}

/** For the footer: where mouse users find the shortcuts. */
export function ShortcutsLink() {
  return (
    <button type="button" onClick={openShortcutHelp} className="hidden hover:text-text hover:underline pointer-fine:inline">
      Keyboard shortcuts
    </button>
  );
}
