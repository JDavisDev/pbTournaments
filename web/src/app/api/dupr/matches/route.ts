import { randomBytes } from 'node:crypto';
import { createDuprMatches, deleteDuprMatch, duprConnected, updateDuprMatch } from '@/server/dupr';
import { syncDuprAccounts } from '@/server/duprAccount';
import { serverRpc } from '@/server/serverRpc';
import { staffOnly } from '@/server/staffCheck';
import { planDuprUpload, type DuprSendResult, type DuprUploadList, type DuprUploadMatch } from '@/lib/duprUpload';

// A big division checks many players with DUPR first.
export const maxDuration = 300;

type Recorded =
  | { match_id: string; ok: true; identifier: string; match_code: string; games: unknown }
  | { match_id: string; ok: false; error?: string | null; deleted?: boolean; hold?: boolean };

interface Asked {
  tournamentId?: string;
  /** Send to DUPR: this division. */
  eventId?: string;
  /** Or one match: take it out of DUPR, or let it be sent again. */
  matchId?: string;
  action?: 'send' | 'remove' | 'allow';
}

/** Staff: sends a final division's matches to DUPR, or takes one match out. */
export async function POST(request: Request) {
  if (!duprConnected()) return Response.json({ error: 'DUPR isn’t set up on this site' }, { status: 503 });
  const { tournamentId, eventId, matchId, action = 'send' } = (await request.json().catch(() => ({}))) as Asked;
  if (!tournamentId || !(action === 'send' ? eventId : matchId)) return Response.json({ error: 'Missing division' }, { status: 400 });
  const denied = await staffOnly(request, tournamentId);
  if (denied) return denied;
  return action === 'send' ? send(tournamentId, eventId!) : hold(tournamentId, matchId!, action === 'remove');
}

/**
 * New matches are created in DUPR, changed scores are updated there, and
 * matches that no longer count are deleted; the rest are left alone.
 */
async function send(tournamentId: string, eventId: string) {
  const read = () => serverRpc<DuprUploadList>('dupr_upload_list', { p_tournament: tournamentId, p_event: eventId });
  let list: DuprUploadList;
  try {
    list = await read();
    // DUPR lets us keep who may play rated for a day.
    if (list.old_users.length) {
      await syncDuprAccounts(list.old_users);
      list = await read();
    }
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 409 });
  }
  const plan = planDuprUpload(list, (id) => `${id}.${randomBytes(4).toString('hex')}`);
  const label = (m: DuprUploadMatch) => m.label || `${m.a_names.join(' / ')} vs ${m.b_names.join(' / ')}`;
  const recorded: Recorded[] = [];
  const failed: DuprSendResult['failed'] = [];
  const refuse = (m: DuprUploadMatch, error: string) => {
    recorded.push({ match_id: m.match_id, ok: false, error });
    failed.push({ label: label(m), error });
  };

  let updated = 0;
  for (const { match, body } of plan.update) {
    try {
      await updateDuprMatch(match.match_code!, body);
      recorded.push({ match_id: match.match_id, ok: true, identifier: body.identifier, match_code: match.match_code!, games: match.games });
      updated++;
    } catch (err) {
      refuse(match, `Couldn’t change it in DUPR: ${(err as Error).message}`);
    }
  }

  let removed = 0;
  for (const match of plan.remove) {
    try {
      await deleteDuprMatch(match.identifier!, match.match_code!);
      recorded.push({ match_id: match.match_id, ok: false, deleted: true });
      removed++;
    } catch (err) {
      refuse(match, `Couldn’t take it out of DUPR: ${(err as Error).message}`);
    }
  }

  const answers = await createDuprMatches(plan.create.map((s) => s.body));
  let sent = 0;
  for (const { match, body } of plan.create) {
    const answer = answers.get(body.identifier)!;
    if (answer.ok) {
      recorded.push({ match_id: match.match_id, ok: true, identifier: body.identifier, match_code: answer.matchCode, games: match.games });
      sent++;
    } else refuse(match, answer.error);
  }

  const lost = await record(tournamentId, recorded);
  if (lost) return lost;
  const result: DuprSendResult = {
    sent,
    updated,
    removed,
    unchanged: plan.unchanged.length,
    failed,
    skipped: plan.skipped.map((s) => ({ label: label(s.match), reason: s.reason })),
  };
  return Response.json(result);
}

/** Takes one match out of DUPR and keeps it out, or lets Send to DUPR send it again. */
async function hold(tournamentId: string, matchId: string, out: boolean) {
  try {
    const copy = await serverRpc<{ identifier: string | null; match_code: string | null } | null>('dupr_sent_match', {
      p_tournament: tournamentId,
      p_match: matchId,
    });
    if (!copy) return Response.json({ error: 'Match not found' }, { status: 404 });
    if (out && copy.match_code) await deleteDuprMatch(copy.identifier!, copy.match_code);
    const lost = await record(tournamentId, [{ match_id: matchId, ok: false, deleted: out && !!copy.match_code, hold: out }]);
    return lost ?? Response.json({ ok: true });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 502 });
  }
}

/** Notes what DUPR did. DUPR has it already, so if this fails, doing it again would make copies. */
async function record(tournamentId: string, results: Recorded[]) {
  if (!results.length) return null;
  try {
    await serverRpc('dupr_record_sent', { p_tournament: tournamentId, p_results: results });
    return null;
  } catch (err) {
    console.error(`DUPR results not saved for tournament ${tournamentId}: ${(err as Error).message}`, JSON.stringify(results));
    return Response.json(
      { error: `DUPR has the changes, but saving that here failed: ${(err as Error).message}. Don’t send again; tell support.` },
      { status: 500 },
    );
  }
}
