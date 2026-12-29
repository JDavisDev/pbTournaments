import { duprConnected, fetchDuprRatings } from '@/server/dupr';
import { serverRpc } from '@/server/serverRpc';
import { staffOnly } from '@/server/staffCheck';
import type { RatingsImport } from '@/lib/types';

/**
 * Staff: refreshes a tournament's ratings from DUPR, for the players who
 * connected their DUPR account.
 */
export async function POST(request: Request) {
  if (!duprConnected()) return Response.json({ connected: false });
  const { tournamentId } = (await request.json().catch(() => ({}))) as { tournamentId?: string };
  if (!tournamentId) return Response.json({ error: 'Missing tournament' }, { status: 400 });
  const denied = await staffOnly(request, tournamentId);
  if (denied) return denied;

  try {
    const players = await serverRpc<{ player_id: string; name: string; dupr_id: string | null }[]>('dupr_refresh_players', {
      p_tournament: tournamentId,
    });
    const linked = players.filter((p) => p.dupr_id);
    const { found, notFound } = await fetchDuprRatings([...new Set(linked.map((p) => p.dupr_id!))]);
    const byId = new Map(found.map((r) => [r.dupr_id, r]));
    const result = await serverRpc<RatingsImport>('dupr_save_refresh', {
      p_tournament: tournamentId,
      p_rows: linked.flatMap((p) => {
        const r = byId.get(p.dupr_id!);
        return r ? [{ player_id: p.player_id, dupr_id: r.dupr_id, doubles: r.doubles, singles: r.singles }] : [];
      }),
    });
    const named = (ids: string[]) => linked.filter((p) => ids.includes(p.dupr_id!)).map((p) => p.name);
    return Response.json({
      connected: true,
      result,
      noDuprId: players.filter((p) => !p.dupr_id).map((p) => p.name),
      notFound: named(notFound.map((id) => id.toUpperCase())),
      noRating: named(found.filter((r) => r.doubles === null && r.singles === null).map((r) => r.dupr_id)),
    });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 502 });
  }
}
