import { signedInUser } from '@/server/caller';
import { duprConnected } from '@/server/dupr';
import { unfollowRating } from '@/server/duprAccount';

/**
 * Signed in: turns off DUPR's rating updates before the player disconnects
 * (the page then calls disconnect_my_dupr). A problem here doesn't stop them:
 * the webhook turns off updates for anyone who isn't connected.
 */
export async function POST(request: Request) {
  const user = await signedInUser(request);
  if (!user) return Response.json({ error: 'Log in first' }, { status: 401 });
  if (duprConnected()) {
    await unfollowRating(user).catch((err) =>
      console.error(`DUPR rating updates still on for account ${user}: ${(err as Error).message}`),
    );
  }
  return Response.json({ ok: true });
}
