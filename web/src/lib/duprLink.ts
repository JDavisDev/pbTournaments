// Connecting a player's DUPR account: DUPR's login runs in an iframe on our
// page and, once they log in, posts their tokens to the page. The server
// checks them with DUPR and saves the connection (src/app/api/dupr).
import { postJson } from './http';
import type { DuprSendResult } from './duprUpload';
import type { DuprLink } from './types';

export interface DuprLogin {
  available: boolean;
  url?: string;
  origin?: string;
}

let login: Promise<DuprLogin> | null = null;

/** DUPR's login page for this site, or {available: false} without DUPR keys. */
export function duprLogin() {
  login ??= postJson<DuprLogin>('/api/dupr/login').catch((err) => {
    login = null;
    throw err;
  });
  return login;
}

/**
 * The tokens in DUPR's message after a login, or null for any other message.
 * DUPR's guide reads userToken and refreshToken off the message; they're
 * looked for on its data too, as an object or JSON text.
 */
export function loginTokens(data: unknown): { userToken: string; refreshToken: string | null } | null {
  let d = data;
  if (typeof d === 'string') {
    try {
      d = JSON.parse(d);
    } catch {
      return null;
    }
  }
  if (!d || typeof d !== 'object') return null;
  const o = d as Record<string, unknown>;
  const inner = o.data && typeof o.data === 'object' ? (o.data as Record<string, unknown>) : o;
  const userToken = inner.userToken ?? inner.accessToken;
  if (typeof userToken !== 'string' || !userToken) return null;
  return { userToken, refreshToken: typeof inner.refreshToken === 'string' ? inner.refreshToken : null };
}

/** Saves the DUPR account these tokens belong to on the signed-in account. */
export async function connectDupr(tokens: { userToken: string; refreshToken: string | null }) {
  return (await postJson<{ link: DuprLink }>('/api/dupr/connect', tokens, { signedIn: true })).link;
}

/** Current ratings and entitlements from DUPR. Null when DUPR's login expired: connect again. */
export async function syncMyDupr() {
  const body = await postJson<{ link?: DuprLink; reconnect?: boolean }>('/api/dupr/sync', undefined, { signedIn: true });
  return body.reconnect ? null : (body.link ?? null);
}

/** DUPR lets partners keep entitlements a day; older than that, fetch them again. */
export const duprStale = (link: DuprLink) => Date.now() - new Date(link.checked_at).getTime() > 23 * 3_600_000;

/** Staff: sends a final division's matches to DUPR (new ones, corrected scores, and any that no longer count). */
export const sendDivisionToDupr = (tournamentId: string, eventId: string) =>
  postJson<DuprSendResult>('/api/dupr/matches', { tournamentId, eventId }, { signedIn: true });

/** Staff: takes one match out of DUPR and keeps it out, or lets it be sent again. */
export const holdFromDupr = (tournamentId: string, matchId: string, out: boolean) =>
  postJson<{ ok: true }>('/api/dupr/matches', { tournamentId, matchId, action: out ? 'remove' : 'allow' }, { signedIn: true });

/** Stops DUPR's rating updates; disconnectMyDupr then forgets the connection. */
export const stopDuprUpdates = () => postJson<{ ok: true }>('/api/dupr/disconnect', undefined, { signedIn: true });
