import { signedInUser } from '@/server/caller';
import { duprConnected, duprEntitlements, duprIdForToken, fetchDuprRating } from '@/server/dupr';
import { followRating } from '@/server/duprAccount';
import { serverRpc } from '@/server/serverRpc';
import type { DuprLink } from '@/lib/types';

/**
 * Signed in: connects the DUPR account the player just logged in to (DUPR's
 * login iframe hands the page their tokens). The DUPR ID comes from DUPR, by
 * the token, never from the page; then the official ratings and entitlements.
 */
export async function POST(request: Request) {
  if (!duprConnected()) return Response.json({ error: 'DUPR isn’t set up on this site' }, { status: 503 });
  const user = await signedInUser(request);
  if (!user) return Response.json({ error: 'Log in first' }, { status: 401 });
  const { userToken, refreshToken } = (await request.json().catch(() => ({}))) as { userToken?: unknown; refreshToken?: unknown };
  if (typeof userToken !== 'string' || !userToken) return Response.json({ error: 'DUPR didn’t send a login' }, { status: 400 });

  try {
    const duprId = await duprIdForToken(userToken);
    const [entitlements, ratings] = await Promise.all([duprEntitlements(userToken), fetchDuprRating(duprId)]);
    const link = await serverRpc<DuprLink>('dupr_save_link', {
      p_user: user,
      p_dupr_id: duprId,
      p_doubles: ratings.doubles,
      p_singles: ratings.singles,
      p_entitlements: entitlements,
      p_access_token: userToken,
      p_refresh_token: typeof refreshToken === 'string' && refreshToken ? refreshToken : null,
    });
    await followRating(user, link.dupr_id);
    console.info(`DUPR connected for account ${user}`);
    return Response.json({ link });
  } catch (err) {
    console.error(`DUPR connect failed for account ${user}: ${(err as Error).message}`);
    return Response.json({ error: (err as Error).message }, { status: 502 });
  }
}
