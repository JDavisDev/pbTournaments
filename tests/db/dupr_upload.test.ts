import { beforeEach, describe, expect, it } from 'vitest';
import { type Db, addEvent, addPair, createDb, createLiveTournament, generate, one, rows } from './harness';

let db: Db;
beforeEach(async () => {
  db = await createDb();
});

async function finishedDivision() {
  const { tournamentId } = await createLiveTournament(db, { courts: 1, start: new Date('2026-11-07T13:00:00Z') });
  const eventId = await addEvent(db, tournamentId, 'Mixed 3.5');
  await addPair(db, eventId, ['Able', 'Baker']);
  await addPair(db, eventId, ['Cole', 'Dunn']);
  await db.query(`update public.players set dupr_id = 'ID' || left(md5(id::text), 4)`);
  await generate(db, eventId);
  const m = await one(
    db,
    `update public.matches set status = 'completed', games = '[[11, 7], [11, 9]]', completed_at = now(), winner_team_id = team1_id
     where id = (select id from public.matches where event_id = $1 and team1_id is not null and team2_id is not null limit 1)
     returning id`,
    [eventId],
  );
  return { tournamentId, eventId, matchId: m.id as string };
}

const list = async (t: string, e: string) => (await one(db, 'select public.dupr_upload_list($1, $2) as l', [t, e])).l;

describe('Send to DUPR', () => {
  it('lists a final division’s matches, and only once it’s final', async () => {
    const { tournamentId, eventId, matchId } = await finishedDivision();
    await expect(list(tournamentId, eventId)).rejects.toThrow(/Finalize Mixed 3.5 first/);
    await db.query('update public.events set finalized_at = now() where id = $1', [eventId]);
    const l = await list(tournamentId, eventId);
    expect(l).toMatchObject({ format: 'DOUBLES', matches: [{ match_id: matchId, games: [[11, 7], [11, 9]], match_code: null }] });
    expect(l.matches[0].a_ids.every((id: string) => /^ID/.test(id))).toBe(true);
  });

  it('records what DUPR took, and forgets a copy it deleted', async () => {
    const { tournamentId, matchId } = await finishedDivision();
    await db.query('select public.dupr_record_sent($1, $2::jsonb)', [
      tournamentId,
      JSON.stringify([{ match_id: matchId, ok: true, identifier: 'x.1', match_code: 'CODE1', games: [[11, 7], [11, 9]] }]),
    ]);
    expect(await one(db, 'select dupr_match_code, dupr_exported_at is not null as sent from public.matches where id = $1', [matchId])).toEqual({
      dupr_match_code: 'CODE1',
      sent: true,
    });
    await db.query('select public.dupr_record_sent($1, $2::jsonb)', [
      tournamentId,
      JSON.stringify([{ match_id: matchId, ok: false, error: 'Nope', deleted: true }]),
    ]);
    expect(await rows(db, 'select dupr_match_code, dupr_exported_at, dupr_error from public.matches where id = $1', [matchId])).toEqual([
      { dupr_match_code: null, dupr_exported_at: null, dupr_error: 'Nope' },
    ]);
  });
});
