import { signedInUser } from '@/server/caller';
import { duprConnected, duprEntitlements, fetchDuprRating, isExpiredLogin, refreshDuprToken } from '@/server/dupr';
import { serverRpc } from '@/server/serverRpc';
import type { DuprLink } from '@/lib/types';

/**
 * Signed in and connected: fetches the player's current DUPR ratings and
 * entitlements again. {reconnect: true} when DUPR's login has expired, so
 * they connect again.
 */
export async function POST(request: Request) {
  if (!duprConnected()) return Response.json({ error: 'DUPR isn’t set up on this site' }, { status: 503 });
  const user = await signedInUser(request);
  if (!user) return Response.json({ error: 'Log in first' }, { status: 401 });

  try {
    const tokens = await serverRpc<{ dupr_id: string; access_token: string; refresh_token: string | null } | null>(
      'dupr_tokens_for',
      { p_user: user },
    );
    if (!tokens) return Response.json({ reconnect: true });
    let access = tokens.access_token;
    let refresh = tokens.refresh_token;
    let entitlements: string[];
    try {
      entitlements = await duprEntitlements(access);
    } catch (err) {
      if (!isExpiredLogin(err) || !refresh) throw err;
      ({ accessToken: access, refreshToken: refresh } = await refreshDuprToken(refresh));
      entitlements = await duprEntitlements(access);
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
    return Response.json({ link });
  } catch (err) {
    console.error(`DUPR sync failed for account ${user}: ${(err as Error).message}`);
    if (isExpiredLogin(err)) return Response.json({ reconnect: true });
    return Response.json({ error: (err as Error).message }, { status: 502 });
  }
}
