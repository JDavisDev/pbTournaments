// A connected player's DUPR account, kept up to date: ratings, entitlements
// and DUPR's rating webhook. Server only.
import type { DuprLink } from '@/lib/types';
import {
  duprEntitlements,
  fetchDuprRating,
  isExpiredLogin,
  refreshDuprToken,
  subscribeToRating,
  unsubscribeFromRating,
} from './dupr';
import { appUrl, serverRpc } from './serverRpc';

interface Tokens {
  dupr_id: string;
  access_token: string;
  refresh_token: string | null;
  subscribed: boolean;
}

/** DUPR's rating updates for this player. Not a reason to fail: the next sync tries again. */
export async function followRating(user: string, duprId: string) {
  const site = appUrl();
  // DUPR only posts to a public https address, so not from a development machine.
  if (!site.startsWith('https://')) return;
  try {
    await subscribeToRating(duprId, site);
    await serverRpc('dupr_set_subscribed', { p_user: user, p_on: true });
  } catch (err) {
    console.error(`DUPR rating updates not on for account ${user}: ${(err as Error).message}`);
  }
}

/** Stops DUPR's rating updates for this player (they're disconnecting). */
export async function unfollowRating(user: string) {
  const tokens = await serverRpc<Tokens | null>('dupr_tokens_for', { p_user: user });
  if (!tokens?.subscribed) return;
  await unsubscribeFromRating(tokens.dupr_id);
  await serverRpc('dupr_set_subscribed', { p_user: user, p_on: false });
}

/**
 * Fetches a player's ratings and entitlements from DUPR again. Null when
 * they aren't connected or DUPR's login has expired: they connect again.
 */
export async function syncDuprAccount(user: string): Promise<DuprLink | null> {
  const tokens = await serverRpc<Tokens | null>('dupr_tokens_for', { p_user: user });
  if (!tokens) return null;
  let access = tokens.access_token;
  let refresh = tokens.refresh_token;
  let entitlements: string[];
  try {
    try {
      entitlements = await duprEntitlements(access);
    } catch (err) {
      if (!isExpiredLogin(err) || !refresh) throw err;
      ({ accessToken: access, refreshToken: refresh } = await refreshDuprToken(refresh));
      entitlements = await duprEntitlements(access);
    }
  } catch (err) {
    if (!isExpiredLogin(err)) throw err;
    console.error(`DUPR login expired for account ${user}`);
    return null;
  }
  const ratings = await fetchDuprRating(tokens.dupr_id);
  const link = await serverRpc<DuprLink>('dupr_save_link', {
    p_user: user,
    p_dupr_id: tokens.dupr_id,
    p_doubles: ratings.doubles,
    p_singles: ratings.singles,
    p_entitlements: entitlements,
    p_access_token: access === tokens.access_token ? null : access,
    p_refresh_token: refresh === tokens.refresh_token ? null : refresh,
  });
  if (!tokens.subscribed) await followRating(user, tokens.dupr_id);
  return link;
}

/** Fetches these accounts again, a few at a time. One that fails keeps what it had. */
export async function syncDuprAccounts(users: string[]) {
  const queue = [...users];
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      for (let user = queue.shift(); user; user = queue.shift()) {
        await syncDuprAccount(user).catch((err) => console.error(`DUPR sync failed for account ${user}: ${(err as Error).message}`));
      }
    }),
  );
}
