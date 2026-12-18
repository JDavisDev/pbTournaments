import { beforeEach, describe, expect, it } from 'vitest';
import { type Db, actAs, addEvent, asRole, connectDupr, createDb, createLiveTournament, one, rows, signInAs } from './harness';

let db: Db;
beforeEach(async () => {
  db = await createDb();
});

async function openTournament(entryCents = 4000) {
  const setup = await createLiveTournament(db, { courts: 1, start: new Date('2026-11-07T13:00:00Z') });
  await db.query(`update public.tournaments set status = 'registration', entry_fee_cents = $2 where id = $1`, [setup.tournamentId, entryCents]);
  const singles = await addEvent(db, setup.tournamentId, 'Singles');
  await db.query(`update public.events set kind = 'singles' where id = $1`, [singles]);
  const doubles = await addEvent(db, setup.tournamentId, "Men's 3.5");
  return { ...setup, singles, doubles };
}

/** A player with an account and a profile. */
async function account(email: string, first = 'Pat') {
  await signInAs(db, email);
  await asRole(db, 'authenticated', () =>
    db.query('select public.save_my_profile($1::jsonb)', [
      JSON.stringify({ first_name: first, last_name: 'Lee', phone: '+15550001111', gender: 'male', birth_date: '1960-04-02' }),
    ]),
  );
}

/** A player with a profile who connected DUPR. */
async function connected(email: string, first = 'Pat') {
  await account(email, first);
  await connectDupr(db, await signInAs(db, email), 'PL3600', { doubles: 3.6 });
}

const asDirector = async <T>(director: string, fn: () => Promise<T>) => {
  await actAs(db, director);
  return asRole(db, 'authenticated', fn);
};
const find = (director: string, t: string, email: string) =>
  asDirector(director, async () => (await one(db, 'select public.find_player_account($1, $2) as r', [t, email])).r);
const add = (director: string, t: string, email: string, entries: unknown[], options: unknown = {}) =>
  asDirector(director, async () =>
    (await one(db, 'select public.add_player_by_email($1, $2, $3::jsonb, $4::jsonb) as r', [t, email, JSON.stringify(entries), JSON.stringify(options)])).r,
  );

describe('adding a player by email', () => {
  it('finds an account by email, showing only a name and ratings', async () => {
    const { director, tournamentId } = await openTournament();
    await connected('pat@x.test');
    const found = await find(director, tournamentId, ' PAT@x.test ');
    expect(found).toMatchObject({ found: true, complete: true, first_name: 'Pat', last_name: 'Lee', dupr_doubles: 3.6 });
    expect(JSON.stringify(found)).not.toMatch(/1960|5550001111/);
    expect(await find(director, tournamentId, 'nobody@x.test')).toEqual({ found: false });
  });

  it('needs DUPR connected for a division that requires it', async () => {
    const { director, tournamentId, singles } = await openTournament();
    await db.query('update public.events set require_dupr_id = true where id = $1', [singles]);
    await account('sam@x.test', 'Sam');
    expect(await find(director, tournamentId, 'sam@x.test')).toMatchObject({ dupr_connected: false, dupr_doubles: null });
    await expect(add(director, tournamentId, 'sam@x.test', [{ event_id: singles }])).rejects.toThrow(/hasn’t connected one/);
    await connectDupr(db, await signInAs(db, 'sam@x.test'), 'SA3500');
    await expect(add(director, tournamentId, 'sam@x.test', [{ event_id: singles }])).resolves.toMatchObject({ status: 'pending' });
  });

  it('is for directors only', async () => {
    const { tournamentId } = await openTournament();
    await account('pat@x.test');
    await signInAs(db, 'sam@x.test');
    await expect(asRole(db, 'authenticated', () => db.query('select public.find_player_account($1, $2)', [tournamentId, 'pat@x.test']))).rejects.toThrow(
      /staff/,
    );
    await expect(
      asRole(db, 'authenticated', () =>
        db.query('select public.add_player_by_email($1, $2, $3::jsonb)', [tournamentId, 'pat@x.test', '[]']),
      ),
    ).rejects.toThrow(/staff/);
  });

  it('registers them from their profile and emails a link to pay', async () => {
    const { director, tournamentId, singles } = await openTournament();
    await connected('pat@x.test');
    const r = await add(director, tournamentId, 'pat@x.test', [{ event_id: singles }]);
    expect(r).toMatchObject({ status: 'pending', amount_cents: 4000 });

    const player = await one(
      db,
      `select p.first_name, p.email, p.birth_date::text, p.dupr_doubles::float as dupr from public.registrations r
       join public.players p on p.id = r.player_id where r.id = $1`,
      [r.registration_id],
    );
    expect(player).toEqual({ first_name: 'Pat', email: 'pat@x.test', birth_date: '1960-04-02', dupr: 3.6 });
    const email = await one(db, `select subject, body from public.notifications where kind = 'added_by_director'`);
    expect(email.subject).toBe('You’ve been added to Test Open');
    expect(email.body).toContain('added you to Singles. Pay $40.00');
    expect(email.body).toContain(`/register/done?r=${r.registration_id}`);

    await expect(add(director, tournamentId, 'pat@x.test', [{ event_id: singles }])).rejects.toThrow(/already entered/);
  });

  it('sends no link when the director takes the card at the desk', async () => {
    const { director, tournamentId, singles } = await openTournament();
    await account('pat@x.test');
    await add(director, tournamentId, 'pat@x.test', [{ event_id: singles }], { send_pay_link: false });
    expect(await rows(db, `select 1 from public.notifications where kind = 'added_by_director'`)).toEqual([]);
  });

  it('enters free registrations at once, with a doubles partner', async () => {
    const { director, tournamentId, doubles } = await openTournament(0);
    await account('pat@x.test');
    await account('sam@x.test', 'Sam');
    await add(director, tournamentId, 'pat@x.test', [{ event_id: doubles, partner_name: 'Sam Lee', partner_email: 'sam@x.test' }]);
    const r = await add(director, tournamentId, 'sam@x.test', [{ event_id: doubles, partner_name: 'Pat Lee', partner_email: 'pat@x.test' }]);
    expect(r.status).toBe('paid');
    expect((await one(db, 'select name from public.teams where event_id = $1', [doubles])).name).toBe('Lee/Lee');
    expect(await rows(db, `select 1 from public.notifications where kind = 'registration_confirmed'`)).toHaveLength(2);
  });

  it('refuses an email without an account, or an account with no name', async () => {
    const { director, tournamentId, singles } = await openTournament();
    await expect(add(director, tournamentId, 'nobody@x.test', [{ event_id: singles }])).rejects.toThrow(/No account with that email/);
    await signInAs(db, 'blank@x.test');
    expect(await find(director, tournamentId, 'blank@x.test')).toEqual({ found: true, complete: false });
    await expect(add(director, tournamentId, 'blank@x.test', [{ event_id: singles }])).rejects.toThrow(/no name yet/);
  });

  it('counts only confirmed emails on Supabase', async () => {
    const { director, tournamentId } = await openTournament();
    await account('pat@x.test');
    await db.query('alter table auth.users add column email_confirmed_at timestamptz');
    expect(await find(director, tournamentId, 'pat@x.test')).toEqual({ found: false });
    await db.query(`update auth.users set email_confirmed_at = now() where email = 'pat@x.test'`);
    expect((await find(director, tournamentId, 'pat@x.test')).found).toBe(true);
  });
});
