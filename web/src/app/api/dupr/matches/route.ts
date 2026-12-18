import { randomBytes } from 'node:crypto';
import { createDuprMatches, deleteDuprMatch, duprConnected } from '@/server/dupr';
import { serverRpc } from '@/server/serverRpc';
import { staffOnly } from '@/server/staffCheck';
import { planDuprUpload, type DuprSendResult, type DuprUploadList, type DuprUploadMatch } from '@/lib/duprUpload';

type Recorded =
  | { match_id: string; ok: true; identifier: string; match_code: string; games: unknown }
  | { match_id: string; ok: false; error: string; deleted?: boolean };

/**
 * Staff: Send to DUPR for one final division. New matches are created in
 * DUPR; matches whose final score changed since they were sent are deleted
 * there and created again; the rest are left alone.
 */
export async function POST(request: Request) {
  if (!duprConnected()) return Response.json({ error: 'DUPR isn’t set up on this site' }, { status: 503 });
  const { tournamentId, eventId } = (await request.json().catch(() => ({}))) as { tournamentId?: string; eventId?: string };
  if (!tournamentId || !eventId) return Response.json({ error: 'Missing division' }, { status: 400 });
  const denied = await staffOnly(request, tournamentId);
  if (denied) return denied;

  let list: DuprUploadList;
  try {
    list = await serverRpc<DuprUploadList>('dupr_upload_list', { p_tournament: tournamentId, p_event: eventId });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 409 });
  }
  const plan = planDuprUpload(list, (id) => `${id}.${randomBytes(4).toString('hex')}`);
  const label = (m: DuprUploadMatch) => m.label || `${m.a_names.join(' / ')} vs ${m.b_names.join(' / ')}`;
  const recorded: Recorded[] = [];
  const failed: DuprSendResult['failed'] = [];

  // A changed score: DUPR's copy goes first. If it won't go, the match stays as it was there.
  const replacing = [];
  for (const r of plan.replace) {
    try {
      await deleteDuprMatch(r.match.identifier!, r.match.match_code!);
      replacing.push(r);
    } catch (err) {
      const error = `Couldn’t change it in DUPR: ${(err as Error).message}`;
      recorded.push({ match_id: r.match.match_id, ok: false, error });
      failed.push({ label: label(r.match), error });
    }
  }

  const sending = [...plan.create, ...replacing];
  const answers = await createDuprMatches(sending.map((s) => s.body));
  let sent = 0;
  let updated = 0;
  for (const s of sending) {
    const answer = answers.get(s.body.identifier)!;
    const wasReplaced = replacing.includes(s);
    if (answer.ok) {
      recorded.push({ match_id: s.match.match_id, ok: true, identifier: s.body.identifier, match_code: answer.matchCode, games: s.match.games });
      if (wasReplaced) updated++;
      else sent++;
    } else {
      recorded.push({ match_id: s.match.match_id, ok: false, error: answer.error, deleted: wasReplaced });
      failed.push({ label: label(s.match), error: answer.error });
    }
  }

  try {
    if (recorded.length) await serverRpc('dupr_record_sent', { p_tournament: tournamentId, p_results: recorded });
  } catch (err) {
    // DUPR has them, but we couldn't note it: sending again would make copies.
    return Response.json(
      { error: `Sent to DUPR, but saving that here failed: ${(err as Error).message}. Don’t send again; tell support.` },
      { status: 500 },
    );
  }
  const result: DuprSendResult = {
    sent,
    updated,
    unchanged: plan.unchanged.length,
    failed,
    skipped: plan.skipped.map((s) => ({ label: label(s.match), reason: s.reason })),
  };
  return Response.json(result);
}
