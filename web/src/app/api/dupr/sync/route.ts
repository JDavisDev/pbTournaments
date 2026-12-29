import { signedInUser } from '@/server/caller';
import { duprConnected } from '@/server/dupr';
import { syncDuprAccount } from '@/server/duprAccount';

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
    const link = await syncDuprAccount(user);
    return Response.json(link ? { link } : { reconnect: true });
  } catch (err) {
    console.error(`DUPR sync failed for account ${user}: ${(err as Error).message}`);
    return Response.json({ error: (err as Error).message }, { status: 502 });
  }
}
