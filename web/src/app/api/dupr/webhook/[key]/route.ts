import { after } from 'next/server';
import { duprConnected, fetchDuprRating, isWebhookKey, unsubscribeFromRating } from '@/server/dupr';
import { serverRpc } from '@/server/serverRpc';

/**
 * DUPR says a connected player's rating changed (RATING), or sends it once
 * after we subscribe them (RATING_SEED). REGISTRATION is DUPR checking the
 * address. DUPR wants a quick 200, so the work happens after answering. The
 * message isn't signed: it only says whose rating to fetch from DUPR.
 */
export async function POST(request: Request, { params }: { params: Promise<{ key: string }> }) {
  if (!duprConnected()) return Response.json({ error: 'DUPR isn’t set up on this site' }, { status: 503 });
  if (!isWebhookKey((await params).key)) return Response.json({ error: 'Not found' }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { event?: string; message?: { duprId?: unknown } } | null;
  const duprId = body?.message?.duprId;
  if ((body?.event === 'RATING' || body?.event === 'RATING_SEED') && typeof duprId === 'string' && /^[A-Z0-9]{4,12}$/i.test(duprId)) {
    after(async () => {
      try {
        const now = await fetchDuprRating(duprId);
        const known = await serverRpc<boolean>('dupr_save_rating', {
          p_dupr_id: duprId,
          p_doubles: now.doubles,
          p_singles: now.singles,
        });
        // They disconnected, or deleted their account here.
        if (!known) await unsubscribeFromRating(duprId);
        else console.info(`DUPR rating updated for ${duprId}`);
      } catch (err) {
        console.error(`DUPR rating update failed for ${duprId}: ${(err as Error).message}`);
      }
    });
  }
  return Response.json({ received: true });
}
