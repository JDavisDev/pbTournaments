'use client';

// Short messages about something that just finished, at the bottom of the
// screen: toast('DUPR connected'), toast('Couldn’t…', 'error'). They outlive
// the part of the page that sent them. Good news leaves on its own; an error
// stays until it's closed.
import { useEffect, useSyncExternalStore } from 'react';
import { Icon } from './Icon';

type Tone = 'success' | 'error';
interface Toast {
  id: number;
  text: string;
  tone: Tone;
}

const SUCCESS_MS = 7_000;
const NONE: Toast[] = [];
let toasts = NONE;
let nextId = 1;
const listeners = new Set<() => void>();

const set = (next: Toast[]) => {
  toasts = next;
  listeners.forEach((l) => l());
};
const close = (id: number) => set(toasts.filter((t) => t.id !== id));
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Shows a message. The same words again replace the ones already up. */
export function toast(text: string, tone: Tone = 'success') {
  set([...toasts.filter((t) => t.text !== text), { id: nextId++, text, tone }].slice(-3));
}

export function Toaster() {
  const shown = useSyncExternalStore(subscribe, () => toasts, () => NONE);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      {shown.map((t) => (
        <ToastCard key={t.id} toast={t} />
      ))}
    </div>
  );
}

function ToastCard({ toast: t }: { toast: Toast }) {
  useEffect(() => {
    if (t.tone === 'error') return;
    const timer = setTimeout(() => close(t.id), SUCCESS_MS);
    return () => clearTimeout(timer);
  }, [t]);
  return (
    <div
      role={t.tone === 'error' ? 'alert' : 'status'}
      className={`pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl py-2 pr-2 pl-4 shadow-lg ${
        t.tone === 'error' ? 'bg-late-soft text-late' : 'bg-live-soft text-live'
      }`}
    >
      {t.tone === 'success' && <Icon name="check" className="h-5 w-5 shrink-0" />}
      <p className="min-w-0 flex-1 font-medium break-words">{t.text}</p>
      <button type="button" onClick={() => close(t.id)} className="h-11 shrink-0 rounded-full px-3 text-sm font-medium hover:underline">
        Close
      </button>
    </div>
  );
}
