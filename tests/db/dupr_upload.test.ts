import { beforeEach, describe, expect, it } from 'vitest';
import { type Db, actAs, addEvent, addPair, connectDupr, createDb, createLiveTournament, generate, one, rows, signInAs } from './harness';

let db: Db;
beforeEach(async () => {
  db = await createDb();
});

/** One finished singles-style match of two pairs, each player with an email and a connected DUPR account. */
async function finishedDivision() {
  const { tournamentId } = await createLiveTournament(db, { courts: 1, start: new Date('2026-11-07T13:00:00Z') });
  const director = (await one(db, 'select auth.uid() as id')).id as string;
  const eventId = await addEvent(db, tournamentId, 'Mixed 3.5');
  await addPair(db, eventId, ['Able', 'Baker']);
  await addPair(db, eventId, ['Cole', 'Dunn']);
  const users: Record<string, string> = {};
  for (const p of await rows(db, 'select id, last_name from public.players')) {
    const email = `${p.last_name.toLowerCase()}@x.test`;
    await db.query('update public.players set email = $2 where id = $1', [p.id, email]);
    users[p.last_name] = await signInAs(db, email);
    await connectDupr(db, users[p.last_name], `ID${p.last_name.toUpperCase()}`);
  }
  await actAs(db, director);
  await generate(db, eventId);
  const m = await one(
    db,
    `update public.matches set status = 'completed', games = '[[11, 7], [11, 9]]', completed_at = now(), winner_team_id = team1_id
     where id = (select id from public.matches where event_id = $1 and team1_id is not null and team2_id is not null limit 1)
     returning id`,
    [eventId],
  );
  return { tournamentId, eventId, matchId: m.id as string, users, director };
}

const list = async (t: string, e: string) => (await one(db, 'select public.dupr_upload_list($1, $2) as l', [t, e])).l;
const finalize = (e: string) => db.query('update public.events set finalized_at = now() where id = $1', [e]);
const record = (t: string, results: unknown[]) => db.query('select public.dupr_record_sent($1, $2::jsonb)', [t, JSON.stringify(results)]);
const states = (m: { a_names: string[]; a_states: string[]; b_names: string[]; b_states: string[] }) =>
  Object.fromEntries([...m.a_names, ...m.b_names].map((n, i) => [n.split(' ')[1], [...m.a_states, ...m.b_states][i]]));

describe('Send to DUPR', () => {
  it('lists a final division’s matches, and only once it’s final', async () => {
    const { tournamentId, eventId, matchId } = await finishedDivision();
    await expect(list(tournamentId, eventId)).rejects.toThrow(/Finalize Mixed 3.5 first/);
    await finalize(eventId);
    const l = await list(tournamentId, eventId);
    expect(l).toMatchObject({
      format: 'DOUBLES',
      old_users: [],
      matches: [{ match_id: matchId, games: [[11, 7], [11, 9]], match_code: null, played: true, hold: false, disputed: false }],
    });
    expect(l.matches[0].a_ids.every((id: string) => /^ID/.test(id))).toBe(true);
    expect(Object.values(states(l.matches[0]))).toEqual(['ok', 'ok', 'ok', 'ok']);
  });

  it('goes by each player’s connection now: gone, restricted or a day old', async () => {
    const { tournamentId, eventId, users } = await finishedDivision();
    await finalize(eventId);
    // Typed IDs never count, whatever the player row says.
    await db.query(`update public.players set dupr_id = 'TYPED1' where last_name = 'Able'`);
    await db.query('delete from public.dupr_links where user_id = $1', [users.Able]);
    await db.query(`update public.dupr_links set entitlements = '{}' where user_id = $1`, [users.Baker]);
    await db.query(`update public.dupr_links set checked_at = now() - interval '25 hours' where user_id = $1`, [users.Cole]);
    const l = await list(tournamentId, eventId);
    expect(states(l.matches[0])).toEqual({ Able: 'none', Baker: 'restricted', Cole: 'old', Dunn: 'ok' });
    expect(l.old_users).toEqual([users.Cole]);
    expect((await one(db, 'select missing_ids, restricted from public.dupr_results($1)', [tournamentId]))).toEqual({
      missing_ids: ['Pat Able'],
      restricted: ['Sam Baker'],
    });
  });

  it('never sends a practice tournament’s results', async () => {
    const { tournamentId, eventId } = await finishedDivision();
    await finalize(eventId);
    await db.query('update public.tournaments set is_demo = true where id = $1', [tournamentId]);
    await expect(list(tournamentId, eventId)).rejects.toThrow(/practice tournament/);
  });

  it('records what DUPR took, and forgets a copy it deleted', async () => {
    const { tournamentId, matchId } = await finishedDivision();
    await record(tournamentId, [{ match_id: matchId, ok: true, identifier: 'x.1', match_code: '1001', games: [[11, 7], [11, 9]] }]);
    expect(await one(db, 'select dupr_match_code, dupr_exported_at is not null as sent from public.matches where id = $1', [matchId])).toEqual({
      dupr_match_code: '1001',
      sent: true,
    });
    await record(tournamentId, [{ match_id: matchId, ok: false, error: 'Nope', deleted: true }]);
    expect(await rows(db, 'select dupr_match_code, dupr_exported_at, dupr_error from public.matches where id = $1', [matchId])).toEqual([
      { dupr_match_code: null, dupr_exported_at: null, dupr_error: 'Nope' },
    ]);
  });

  it('keeps out a match a director took out, until they let it go again', async () => {
    const { tournamentId, eventId, matchId } = await finishedDivision();
    await finalize(eventId);
    await record(tournamentId, [{ match_id: matchId, ok: true, identifier: 'x.1', match_code: '1001', games: [[11, 7], [11, 9]] }]);
    await record(tournamentId, [{ match_id: matchId, ok: false, deleted: true, hold: true }]);
    expect((await list(tournamentId, eventId)).matches[0]).toMatchObject({ hold: true, match_code: null });
    await record(tournamentId, [{ match_id: matchId, ok: false, hold: false }]);
    expect((await list(tournamentId, eventId)).matches[0]).toMatchObject({ hold: false });
  });

  it('still lists a sent match that turned into a forfeit, to take it out', async () => {
    const { tournamentId, eventId, matchId } = await finishedDivision();
    await db.query('update public.matches set forfeit = true where id = $1', [matchId]);
    await finalize(eventId);
    expect((await list(tournamentId, eventId)).matches).toEqual([]);
    await record(tournamentId, [{ match_id: matchId, ok: true, identifier: 'x.1', match_code: '1001', games: [[11, 7]] }]);
    expect((await list(tournamentId, eventId)).matches).toMatchObject([{ match_id: matchId, played: false, match_code: '1001' }]);
  });
});

describe('scores reported as wrong', () => {
  const report = (matchId: string, reason = 'Game 2 was ours') => db.query('select public.report_wrong_score($1, $2)', [matchId, reason]);
  const open = (t: string) => rows(db, 'select * from public.open_disputes($1)', [t]);

  it('lets only the match’s players report, once at a time, and holds it back from DUPR', async () => {
    const { tournamentId, eventId, matchId, users, director } = await finishedDivision();
    await finalize(eventId);
    await actAs(db, await signInAs(db, 'stranger@x.test'));
    await expect(report(matchId)).rejects.toThrow(/Only players in this match/);
    await expect(open(tournamentId)).rejects.toThrow(/Only tournament staff/);

    await actAs(db, users.Dunn);
    await expect(report(matchId, '  ')).rejects.toThrow(/Say what the score should be/);
    await report(matchId);
    await expect(report(matchId)).rejects.toThrow(/already reported/);
    expect((await one(db, 'select public.my_score_reports($1) as r', [matchId])).r).toMatchObject({ plays: true, reports: [{ outcome: null }] });

    await actAs(db, director);
    expect(await open(tournamentId)).toMatchObject([{ match_id: matchId, player_name: 'Sam Dunn', reason: 'Game 2 was ours', final: true }]);
    expect((await list(tournamentId, eventId)).matches[0].disputed).toBe(true);

    const [d] = await open(tournamentId);
    await db.query('select public.close_dispute($1, $2)', [d.id, 'Checked the sheet']);
    expect(await open(tournamentId)).toEqual([]);
    expect((await list(tournamentId, eventId)).matches[0].disputed).toBe(false);
    await actAs(db, users.Dunn);
    expect((await one(db, 'select public.my_score_reports($1) as r', [matchId])).r.reports).toMatchObject([{ outcome: 'stands', note: 'Checked the sheet' }]);
  });

  it('closes by itself when the score is changed', async () => {
    const { tournamentId, matchId, users, director } = await finishedDivision();
    await actAs(db, users.Dunn);
    await report(matchId);
    await actAs(db, director);
    await db.query('select public.correct_score($1, $2::jsonb)', [matchId, '[[7, 11]]']);
    expect(await open(tournamentId)).toEqual([]);
    await actAs(db, users.Dunn);
    expect((await one(db, 'select public.my_score_reports($1) as r', [matchId])).r.reports).toMatchObject([{ outcome: 'corrected' }]);
  });
});
