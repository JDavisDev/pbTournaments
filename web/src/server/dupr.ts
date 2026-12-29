// DUPR. Two APIs: the Partner API (our client key and secret: ratings by DUPR
// ID) and the user API (a player's own token from DUPR login: who they are,
// and their entitlements). DUPR only answers for players who connected their
// account through its login (the SSO iframe).
// https://dupr.gitbook.io/dupr-raas
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { DuprMatchBody } from '@/lib/duprUpload';

const clientKey = () => process.env.DUPR_CLIENT_KEY;
const clientSecret = () => process.env.DUPR_CLIENT_SECRET;

/** DUPR_ENV=uat for DUPR's test environment (its own test accounts); production otherwise. */
const hosts = () =>
  process.env.DUPR_ENV === 'uat'
    ? { partner: 'https://uat.mydupr.com/api', user: 'https://api.uat.dupr.gg', login: 'https://uat.dupr.gg/login-external-app/' }
    : { partner: 'https://prod.mydupr.com/api', user: 'https://api.dupr.gg', login: 'https://dashboard.dupr.com/login-external-app/' };

export const duprConnected = () => !!clientKey() && !!clientSecret();

/** DUPR's login page for the iframe, and the origin its message comes from. Only the client key: never the secret. */
export function duprLogin() {
  const url = `${hosts().login}${Buffer.from(clientKey()!).toString('base64')}`;
  return { url, origin: new URL(url).origin };
}

type Body<T> = { status?: string; message?: string; result?: T } | null;

class DuprError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  const body = (await res.json().catch(() => null)) as T | null;
  if (!res.ok || body === null) {
    const message = (body as { message?: string } | null)?.message;
    throw new DuprError(`DUPR: ${message ?? `request failed (${res.status})`}`, res.status);
  }
  return body;
}

/** The Partner API wraps answers as {status, result}. */
async function call<T>(path: string, init: RequestInit): Promise<T> {
  const body = await request<Body<T>>(`${hosts().partner}${path}`, init);
  if (body?.status !== 'SUCCESS' || !body.result) throw new DuprError(`DUPR: ${body?.message ?? 'request failed'}`, 502);
  return body.result;
}

let partnerToken: { token: string; until: number } | null = null;

/** Tokens last an hour; this one is replaced a little early. */
async function token() {
  if (partnerToken && partnerToken.until > Date.now()) return partnerToken.token;
  const encoded = Buffer.from(`${clientKey()}:${clientSecret()}`).toString('base64');
  const { token: value } = await call<{ token: string }>('/auth/v1.0/token', {
    method: 'POST',
    headers: { 'x-authorization': encoded },
  });
  partnerToken = { token: value, until: Date.now() + 50 * 60_000 };
  return value;
}

/** A number, or null for a player with no rating ("NR"). */
function rating(value: unknown) {
  const n = Number(value);
  return value !== null && value !== '' && Number.isFinite(n) && n > 0 && n < 10 ? n : null;
}

export interface DuprRating {
  dupr_id: string;
  doubles: number | null;
  singles: number | null;
}

/** Current ratings, and the IDs DUPR wouldn't return. DUPR takes up to 100 per request. */
export async function fetchDuprRatings(duprIds: string[]) {
  const found: DuprRating[] = [];
  const notFound: string[] = [];
  for (let i = 0; i < duprIds.length; i += 100) {
    const ids = duprIds.slice(i, i + 100);
    const body = await request<
      Body<{
        users?: { id: string; ratings?: { doubles?: unknown; singles?: unknown } }[];
        notFound?: string[];
      }>
    >(`${hosts().partner}/user/v1.0/batch`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' },
      body: JSON.stringify({ duprIds: ids }),
    });
    if (body?.status !== 'SUCCESS') throw new DuprError(`DUPR: ${body?.message ?? 'request failed'}`, 502);
    // When none of the IDs are players who connected, DUPR answers
    // {status: SUCCESS, results: []} with no `result`: all of them not found.
    const users = body.result?.users ?? [];
    for (const u of users) {
      found.push({ dupr_id: u.id.toUpperCase(), doubles: rating(u.ratings?.doubles), singles: rating(u.ratings?.singles) });
    }
    if (body.result?.notFound) notFound.push(...body.result.notFound);
    else {
      const seen = new Set(users.map((u) => u.id.toUpperCase()));
      notFound.push(...ids.filter((id) => !seen.has(id.toUpperCase())));
    }
  }
  return { found, notFound };
}

/** One connected player's current ratings. */
export async function fetchDuprRating(duprId: string): Promise<DuprRating> {
  const u = await call<{ id: string; ratings?: { doubles?: unknown; singles?: unknown } }>(
    `/user/v1.0/${encodeURIComponent(duprId)}`,
    { headers: { authorization: `Bearer ${await token()}` } },
  );
  return { dupr_id: (u.id || duprId).toUpperCase(), doubles: rating(u.ratings?.doubles), singles: rating(u.ratings?.singles) };
}

// A player's own token -------------------------------------------------------

const asUser = (userToken: string) => ({ authorization: `Bearer ${userToken}` });

/** Whose token this is, from DUPR itself: the DUPR ID the login belongs to. */
export async function duprIdForToken(userToken: string): Promise<string> {
  const body = await request<{ status?: string; results?: { duprId?: string }[] }>(`${hosts().user}/public/user/info`, {
    headers: asUser(userToken),
  });
  const id = body.results?.[0]?.duprId;
  if (!id) throw new DuprError('DUPR didn’t confirm the login. Try connecting again.', 502);
  return id.toUpperCase();
}

/**
 * The player's entitlements for organized play ("tournaments"), e.g.
 * BASIC_L1 (may play rated events), PREMIUM_L1 (DUPR+), VERIFIED_L1.
 */
export async function duprEntitlements(userToken: string): Promise<string[]> {
  const body = await request<{ subscriptions?: { entitlements?: { tournaments?: string[] } }[] }>(
    `${hosts().user}/subscription/active`,
    { method: 'POST', headers: asUser(userToken) },
  );
  return [...new Set((body.subscriptions ?? []).flatMap((s) => s.entitlements?.tournaments ?? []))];
}

/** New tokens for an expired access token. The refresh token changes each time: keep the new one. */
export async function refreshDuprToken(refreshToken: string) {
  const body = await request<Body<{ accessToken?: string; refreshToken?: string }>>(`${hosts().user}/auth/v2.0/refresh`, {
    headers: { 'x-refresh-token': refreshToken },
  });
  const accessToken = body?.result?.accessToken;
  if (!accessToken) throw new DuprError('DUPR login expired', 401);
  return { accessToken, refreshToken: body?.result?.refreshToken ?? refreshToken };
}

/** True when DUPR turned a player's token down (expired or revoked). */
export const isExpiredLogin = (err: unknown) => err instanceof DuprError && (err.status === 401 || err.status === 403);

// Matches ----------------------------------------------------------------------

/** What DUPR said about each match: its code, or why it turned it down. By our identifier. */
export type DuprMatchResult = { ok: true; matchCode: string } | { ok: false; error: string };

/**
 * Creates matches in DUPR, in batches. A batch can partly succeed: DUPR
 * answers PARTIAL with the codes it made and the errors for the rest.
 */
export async function createDuprMatches(matches: DuprMatchBody[]): Promise<Map<string, DuprMatchResult>> {
  const results = new Map<string, DuprMatchResult>();
  for (let i = 0; i < matches.length; i += 50) {
    const batch = matches.slice(i, i + 50);
    try {
      const body = await request<
        Body<{
          matchCodes?: { identifier: string; matchCode: string }[];
          errors?: { identifier?: string; error?: string; errors?: Record<string, string[]> }[];
        }>
      >(`${hosts().partner}/match/v1.0/batch`, {
        method: 'POST',
        headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' },
        body: JSON.stringify(batch),
      });
      for (const c of body?.result?.matchCodes ?? []) results.set(c.identifier, { ok: true, matchCode: c.matchCode });
      for (const e of body?.result?.errors ?? []) {
        if (!e.identifier) continue;
        const details = Object.entries(e.errors ?? {}).map(([field, list]) => `${field}: ${list.join(', ')}`);
        results.set(e.identifier, { ok: false, error: [e.error, ...details].filter(Boolean).join('; ') || 'DUPR turned it down' });
      }
      const fallback = body?.message || 'DUPR didn’t say whether it took this match';
      for (const m of batch) if (!results.has(m.identifier)) results.set(m.identifier, { ok: false, error: fallback });
    } catch (err) {
      for (const m of batch) results.set(m.identifier, { ok: false, error: (err as Error).message });
    }
  }
  return results;
}

/**
 * Changes a match we created in DUPR (a corrected score), keeping its
 * identifier. DUPR's update wants the match code as a number.
 */
export async function updateDuprMatch(matchCode: string, body: DuprMatchBody) {
  const matchId = Number(matchCode);
  if (!/^\d+$/.test(matchCode) || !Number.isSafeInteger(matchId)) throw new DuprError(`DUPR: can’t change match ${matchCode}`, 400);
  await acknowledge('/match/v1.0/update', 'POST', { ...body, matchId });
}

/** Deletes a match we created in DUPR. */
export async function deleteDuprMatch(identifier: string, matchCode: string) {
  await acknowledge('/match/v1.0/delete', 'DELETE', { identifier, matchCode });
}

// Rating webhook -----------------------------------------------------------------

// DUPR doesn't sign its webhook, so its address carries a key only we could
// have made, and a rating is fetched from DUPR rather than read off the message.
const webhookKey = () => createHmac('sha256', clientSecret()!).update('dupr-rating-webhook').digest('hex').slice(0, 40);

export function isWebhookKey(key: string) {
  const ours = Buffer.from(webhookKey());
  const theirs = Buffer.from(key);
  return theirs.length === ours.length && timingSafeEqual(theirs, ours);
}

/** For calls whose answer can come without a result: only the status counts. */
async function acknowledge(path: string, method: 'POST' | 'DELETE', body: unknown) {
  const answer = await request<Body<unknown>>(`${hosts().partner}${path}`, {
    method,
    headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (answer?.status !== 'SUCCESS') throw new DuprError(`DUPR: ${answer?.message ?? 'request failed'}`, 502);
}

let registered: Promise<void> | null = null;

/** Tells DUPR where to send rating changes. Once per server start: DUPR keeps one address per partner. */
function registerWebhook(siteUrl: string) {
  registered ??= acknowledge('/v1.0/webhook', 'POST', {
    webhookUrl: `${siteUrl}/api/dupr/webhook/${webhookKey()}`,
    topics: ['RATING'],
  }).catch((err) => {
    registered = null;
    throw err;
  });
  return registered;
}

/** Turns on rating updates for a connected player. DUPR answers with their rating now, and again when it changes. */
export async function subscribeToRating(duprId: string, siteUrl: string) {
  const subscribe = () => acknowledge('/user/v1.0/subscribe/webhook-event', 'POST', { duprIds: [duprId], topic: 'RATING' });
  await registerWebhook(siteUrl);
  try {
    await subscribe();
  } catch {
    // DUPR may have dropped our address since: give it again, once.
    registered = null;
    await registerWebhook(siteUrl);
    await subscribe();
  }
}

export const unsubscribeFromRating = (duprId: string) =>
  acknowledge('/user/v1.0/subscribe/webhook-event', 'DELETE', { duprIds: [duprId], topic: 'RATING' });
