import { beforeEach, describe, expect, it } from 'vitest';
import { type Db, actAs, addEvent, addPair, asRole, connectDupr, createDb, createLiveTournament, one, rows, signInAs } from './harness';

let db: Db;
beforeEach(async () => {
  db = await createDb();
});

async function setup(event: Record<string, unknown>) {
  const { tournamentId } = await createLiveTournament(db, { courts: 1, start: new Date('2026-11-07T13:00:00Z') });
  const director = (await one(db, 'select auth.uid() as id')).id as string;
  await db.query(`update public.tournaments set status = 'registration', entry_fee_cents = 0 where id = $1`, [tournamentId]);
  const eventId = await addEvent(db, tournamentId, 'Premier');
  for (const [k, v] of Object.entries(event)) await db.query(`update public.events set ${k} = $2 where id = $1`, [eventId, v]);
  const register = async (email: string) => {
    await signInAs(db, email);
    return asRole(db, 'authenticated', () =>
      db.query('select public.start_registration($1, $2::jsonb, $3::jsonb)', [
        tournamentId,
        JSON.stringify({ terms_accepted: true, first_name: 'Pat', last_name: 'Ray', email, self_rating: 3 }),
        JSON.stringify([{ event_id: eventId, partner_name: 'Sam', partner_email: 'sam@x.test' }]),
      ]),
    );
  };
  return { tournamentId, eventId, director, register };
}

describe('DUPR+ divisions', () => {
  it('take only DUPR+ members, and always need a connection', async () => {
    const { eventId, register } = await setup({ dupr_plus: true });
    expect((await one(db, 'select require_dupr_id from public.events where id = $1', [eventId])).require_dupr_id).toBe(true);
    await expect(register('pat@x.test')).rejects.toThrow(/needs a DUPR account/);
    const user = await signInAs(db, 'pat@x.test');
    await connectDupr(db, user, 'PAT001');
    await expect(register('pat@x.test')).rejects.toThrow(/is for DUPR\+ members, and your DUPR account doesn’t have DUPR\+/);
    await connectDupr(db, user, 'PAT001', { entitlements: ['BASIC_L1', 'PREMIUM_L1'] });
    await register('pat@x.test');
  });

  it('are off where results don’t go to DUPR', async () => {
    const { eventId } = await setup({ dupr_plus: true, dupr_rated: false });
    expect((await one(db, 'select dupr_plus from public.events where id = $1', [eventId])).dupr_plus).toBe(false);
  });

  it('don’t start with someone without DUPR+, and don’t take a substitute without it', async () => {
    const { tournamentId, eventId, director } = await setup({ dupr_plus: true });
    const teams = [await addPair(db, eventId, ['Able', 'Baker']), await addPair(db, eventId, ['Cole', 'Dunn'])];
    const players = await rows(db, 'select id, last_name from public.players order by last_name');
    for (const p of players) {
      const email = `${p.last_name.toLowerCase()}@x.test`;
      await db.query('update public.players set email = $2 where id = $1', [p.id, email]);
      await connectDupr(db, await signInAs(db, email), `ID${p.last_name.toUpperCase()}`, {
        entitlements: p.last_name === 'Dunn' ? ['BASIC_L1'] : ['BASIC_L1', 'PREMIUM_L1'],
      });
    }
    await db.query(`update public.tournaments set status = 'live' where id = $1`, [tournamentId]);
    await actAs(db, director);
    const problems = await rows(db, 'select team_id, problems from public.division_eligibility($1)', [tournamentId]);
    expect(problems.find((p) => p.team_id === teams[1])?.problems).toEqual(['Sam Dunn: needs DUPR+']);
    expect(problems.find((p) => p.team_id === teams[0])?.problems).toEqual([]);
    await expect(db.query('select public.start_event($1)', [eventId])).rejects.toThrow(/Premier is for DUPR\+ members: Sam Dunn \(needs DUPR\+\)/);
    await expect(
      db.query('select public.substitute_player($1, $2, $3, $4)', [teams[0], players[0].id, 'New', 'Person']),
    ).rejects.toThrow(/New Person \(needs a connected DUPR account\)/);

    await db.query(`update public.dupr_links set entitlements = '{BASIC_L1,PREMIUM_L1}'`);
    await db.query('select public.start_event($1)', [eventId]);
  });
});

describe('players DUPR has restricted', () => {
  it('can’t enter a division whose results go to DUPR, even when connecting is optional', async () => {
    const rated = await setup({});
    await connectDupr(db, await signInAs(db, 'pat@x.test'), 'PAT001', { entitlements: [] });
    await expect(rated.register('pat@x.test')).rejects.toThrow(/DUPR has restricted your account/);
    const unrated = await setup({ dupr_rated: false });
    await unrated.register('pat@x.test');
  });
});

describe('ratings', () => {
  it('follow DUPR’s webhook on the profile, and only for a connected account', async () => {
    const user = await signInAs(db, 'pat@x.test');
    await db.query(`select public.save_my_profile('{"first_name": "Pat", "last_name": "Ray"}')`);
    await connectDupr(db, user, 'PAT001', { doubles: 3.5 });
    expect((await one(db, `select public.dupr_save_rating('pat001', 3.71, null) as ok`)).ok).toBe(true);
    const saved = await one(db, `select l.doubles, p.dupr_doubles from public.dupr_links l join public.players p on p.user_id = l.user_id`);
    expect([Number(saved.doubles), Number(saved.dupr_doubles)]).toEqual([3.71, 3.71]);
    expect((await one(db, `select public.dupr_save_rating('OTHER1', 4, 4) as ok`)).ok).toBe(false);
    await expect(asRole(db, 'authenticated', () => db.query(`select public.dupr_save_rating('PAT001', 8, 8)`))).rejects.toThrow(/permission denied/);
  });

  it('can’t be typed by a director; Refresh DUPR ratings saves DUPR’s', async () => {
    const { tournamentId, eventId, director } = await setup({});
    await addPair(db, eventId, ['Able', 'Baker']);
    const able = await one(db, `update public.players set email = 'able@x.test' where last_name = 'Able' returning id`);
    await actAs(db, director);
    for (const column of ['dupr_id', 'dupr_doubles', 'rating_checked_at']) {
      await expect(
        asRole(db, 'authenticated', () => db.query(`update public.players set ${column} = null where id = $1`, [able.id])),
      ).rejects.toThrow(/permission denied/);
    }
    await asRole(db, 'authenticated', () => db.query('update public.players set self_rating = 3.5 where id = $1', [able.id]));

    // Connected after the director added them: the tournament picks it up.
    await connectDupr(db, await signInAs(db, 'able@x.test'), 'ABLE01');
    const players = (await one(db, 'select public.dupr_refresh_players($1) as p', [tournamentId])).p;
    expect(players).toMatchObject([{ name: 'Pat Able', dupr_id: 'ABLE01' }, { name: 'Sam Baker', dupr_id: null }]);
    const result = (
      await one(db, 'select public.dupr_save_refresh($1, $2::jsonb) as r', [
        tournamentId,
        JSON.stringify([{ player_id: able.id, dupr_id: 'ABLE01', doubles: 3.9, singles: null }]),
      ])
    ).r;
    expect(result).toMatchObject({ updated: 1, changes: [{ name: 'Pat Able', doubles_from: null, doubles_to: 3.9 }] });
  });
});
