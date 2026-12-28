// A dropped connection (venue Wi-Fi): telling it apart from other errors,
// saying so in plain words, and whether any live screen is behind because of
// one (components/ConnectionNotice.tsx).

/** The browser's own words for "no answer", which differ: Chrome, Safari, Firefox, and our time limit. */
const NO_ANSWER = /failed to fetch|load failed|networkerror|network request failed|network connection was lost|internet connection appears|timed? ?out|signal is aborted/i;

export const isConnectionError = (e: unknown) => NO_ANSWER.test((e as Error | null)?.message ?? '');

/** What to show for an error: the database's messages are written to be read; the browser's aren't. */
export const errorText = (e: unknown) =>
  isConnectionError(e) ? 'Can’t reach the server. Check your connection and try again.' : (e as Error).message;

const LIMIT_MS = 30_000;

/** fetch that gives up after a while: on bad Wi-Fi a request can hang for minutes, and the screen with it. */
export const fetchWithLimit: typeof fetch = (input, init) =>
  init?.signal || typeof AbortSignal.timeout !== 'function'
    ? fetch(input, init)
    : fetch(input, { ...init, signal: AbortSignal.timeout(LIMIT_MS) });

// Live screens showing older data because their last refresh failed.
const behind = new Set<object>();
const listeners = new Set<() => void>();

export function setBehind(screen: object, isBehind: boolean) {
  if (behind.has(screen) === isBehind) return;
  if (isBehind) behind.add(screen);
  else behind.delete(screen);
  listeners.forEach((l) => l());
}
export const anyBehind = () => behind.size > 0;
export function onBehindChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
