import { beforeEach, describe, expect, it } from 'vitest';
import { type Db, actAs, addEvent, asRole, createDb, createLiveTournament, one, rows, signInAs } from './harness';

const START = new Date('2026-11-07T13:00:00Z');

let db: Db;
beforeEach(async () => {
  db = await createDb();
});

async function openTournament() {
  const setup = await createLiveTournament(db, { courts: 2, start: START });
  await db.query(`update public.tournaments set status = 'registration', entry_fee_cents = 4000 where id = $1`, [setup.tournamentId]);
  // Partner required, as most divisions are.
  const mens = await addEvent(db, setup.tournamentId, "Men's 3.5");
  const mixed = await addEvent(db, setup.tournamentId, 'Mixed 3.5');
  await db.query(`update public.events set gender = 'mixed' where id = $1`, [mixed]);
  return { ...setup, mens, mixed };
}

/** Runs SQL as an anonymous visitor. */
const anon = async <T>(fn: () => Promise<T>) => {
  await actAs(db, null);
  return asRole(db, 'anon', fn);
};

const post = (eventId: string, p: Record<string, unknown>) =>
  anon(async () => (await one(db, 'select public.post_partner_listing($1, $2::jsonb) as r', [eventId, JSON.stringify(p)])).r);

const list = (tournamentId: string) => anon(async () => (await one(db, 'select public.partner_list($1) as r', [tournamentId])).r);

/** Signed in to an account with this email: the email the poster gets. */
const ask = async (postId: string, from: Record<string, unknown> & { email: string }) => {
  const { email, ...rest } = from;
  let user = (await rows(db, 'select id from auth.users where email = $1', [email]))[0]?.id;
  user ??= (await one(db, 'insert into auth.users (email) values ($1) returning id', [email])).id;
  await actAs(db, user);
  return asRole(db, 'authenticated', async () => (await one(db, 'select public.ask_partner($1, $2::jsonb) as r', [postId, JSON.stringify(rest)])).r);
};

async function register(tournamentId: string, email: string, eventId: string, partnerEmail?: string) {
  const player = {
    first_name: email.split('@')[0],
    last_name: 'Player',
    email,
    gender: 'male',
    terms_accepted: true,
  };
  await signInAs(db, email);
  const reg = await asRole(
    db,
    'authenticated',
    async () =>
      (
        await one(db, 'select public.start_registration($1, $2::jsonb, $3::jsonb) as r', [
          tournamentId,
          JSON.stringify(player),
          JSON.stringify([{ event_id: eventId, partner_name: partnerEmail?.split('@')[0] ?? null, partner_email: partnerEmail ?? null }]),
        ])
      ).r,
  );
  await db.query(`select public.confirm_registration_payment($1, 'stripe', $2, $3)`, [
    reg.registration_id,
    `cs_${reg.registration_id}`,
    reg.amount_cents,
  ]);
  return reg.registration_id as string;
}

const pat = { first_name: 'Pat', last_name: 'Lee', email: 'pat@x.test', rating: '3.6', note: 'Lefty, there all day' };

describe('the partner list', () => {
  it('shows first name, last initial, rating and note, never the email; the poster gets a remove link', async () => {
    const { tournamentId, mens } = await openTournament();
    const r = await post(mens, pat);
    expect(r.updated).toBe(false);

    const shown = await list(tournamentId);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ event_id: mens, first_name: 'Pat', last_initial: 'L', rating: 3.6, note: 'Lefty, there all day', registered: false, gender: null });
    expect(JSON.stringify(shown)).not.toContain('pat@x.test');

    const email = await one(db, `select body from public.notifications where kind = 'partner_post'`);
    const token = (await one(db, 'select manage_token from public.partner_posts')).manage_token;
    expect(email.body).toContain(`/partners?post=${token}`);

    // The same email can't post twice in a division, and the tables are private.
    await expect(post(mens, pat)).rejects.toThrow(/already on the partner list/);
    await expect(anon(() => rows(db, 'select * from public.partner_posts'))).rejects.toThrow(/permission denied/);
  });

  it('needs a gender in mixed, and shows it there', async () => {
    const { tournamentId, mixed } = await openTournament();
    await expect(post(mixed, pat)).rejects.toThrow(/gender/);
    await post(mixed, { ...pat, gender: 'female' });
    expect((await list(tournamentId))[0].gender).toBe('female');
  });

  it('emails the poster the asker’s details, once per asker', async () => {
    const { tournamentId, mens } = await openTournament();
    const { id } = await post(mens, pat);
    const r = await ask(id, { name: 'Sam Ortiz', email: 'Sam@x.test', phone: '555-0100', rating: '3.5', message: 'Want to play?' });
    expect(r.first_name).toBe('Pat');

    const email = await one(db, `select subject, body from public.notifications where kind = 'partner_ask'`);
    expect(email.subject).toBe('Sam Ortiz would like to partner with you');
    expect(email.body).toContain('Reach them at sam@x.test or 555-0100');
    expect(email.body).toContain('“Want to play?”');
    // Pat hasn't registered: the link is to the registration form for the division.
    expect(email.body).toContain(`/t/${tournamentId}/register?event=${mens}`);

    await expect(ask(id, { name: 'Sam Ortiz', email: 'sam@x.test' })).rejects.toThrow(/already asked Pat/);
    await expect(ask(id, { name: 'Pat', email: 'pat@x.test' })).rejects.toThrow(/your own post/);
  });

  it('needs an account, and uses its email rather than one typed in', async () => {
    const { mens } = await openTournament();
    const { id } = await post(mens, pat);
    await expect(
      anon(() => db.query('select public.ask_partner($1, $2::jsonb)', [id, JSON.stringify({ name: 'Sam', email: 'sam@x.test' })])),
    ).rejects.toThrow(/permission denied/);

    const sam = (await one(db, `insert into auth.users (email) values ('Sam@x.test') returning id`)).id;
    await actAs(db, sam);
    await asRole(db, 'authenticated', () =>
      db.query('select public.ask_partner($1, $2::jsonb)', [id, JSON.stringify({ name: 'Sam', email: 'someone-else@x.test' })]),
    );
    const email = await one(db, `select body from public.notifications where kind = 'partner_ask'`);
    expect(email.body).toContain('Reach them at sam@x.test');
    expect(email.body).not.toContain('someone-else');
  });

  it('lets an account without an email give one on a practice tournament only', async () => {
    const { tournamentId, mens } = await openTournament();
    const { id } = await post(mens, pat);
    const guest = (await one(db, 'insert into auth.users default values returning id')).id;
    await actAs(db, guest);
    const askAsGuest = () =>
      asRole(db, 'authenticated', () => db.query('select public.ask_partner($1, $2::jsonb)', [id, JSON.stringify({ name: 'Sam', email: 'sam@x.test' })]));
    await expect(askAsGuest()).rejects.toThrow(/needs an email/);
    await db.query('update public.tournaments set is_demo = true where id = $1', [tournamentId]);
    await askAsGuest();
    expect((await one(db, `select body from public.notifications where kind = 'partner_ask'`)).body).toContain('Reach them at sam@x.test');
  });

  it('limits how many asks one email sends in a day', async () => {
    const { mens } = await openTournament();
    const ids: string[] = [];
    for (let i = 0; i < 11; i++) ids.push((await post(mens, { ...pat, email: `p${i}@x.test` })).id);
    for (let i = 0; i < 10; i++) await ask(ids[i], { name: 'Sam', email: 'sam@x.test' });
    await expect(ask(ids[10], { name: 'Sam', email: 'sam@x.test' })).rejects.toThrow(/a lot of requests/);
  });

  it('removes a post with the emailed link, or by a director', async () => {
    const { tournamentId, mens, director } = await openTournament();
    await post(mens, pat);
    const token = (await one(db, 'select manage_token from public.partner_posts')).manage_token;
    expect((await anon(async () => (await one(db, 'select public.get_partner_post($1) as r', [token])).r)).live).toBe(true);
    await anon(() => db.query('select public.remove_partner_post($1)', [token]));
    expect(await list(tournamentId)).toEqual([]);

    const { id } = await post(mens, { ...pat, email: 'kim@x.test' });
    await expect(anon(() => db.query('select public.staff_remove_partner_post($1)', [id]))).rejects.toThrow();
    await actAs(db, director);
    await asRole(db, 'authenticated', () => db.query('select public.staff_remove_partner_post($1)', [id]));
    expect(await list(tournamentId)).toEqual([]);
  });

  it('closes with registration and when the division starts', async () => {
    const { tournamentId, mens } = await openTournament();
    await post(mens, pat);
    await db.query(`update public.events set started_at = now() where id = $1`, [mens]);
    expect(await list(tournamentId)).toEqual([]);
    await db.query(`update public.events set started_at = null where id = $1`, [mens]);
    await db.query(`update public.tournaments set status = 'live' where id = $1`, [tournamentId]);
    expect(await list(tournamentId)).toEqual([]);
    await expect(post(mens, { ...pat, email: 'kim@x.test' })).rejects.toThrow(/not open/);
  });
});

describe('teaming up from the list', () => {
  it('a registered player without a partner posts from their registration, then names the partner they found', async () => {
    const { tournamentId, mens } = await openTournament();
    // A division that lets players register without a partner.
    await db.query('update public.events set partner_required = false where id = $1', [mens]);
    const alex = await register(tournamentId, 'alex@x.test', mens);
    await post(mens, { registration_id: alex, note: 'Need a 3.5 partner' });
    const shown = await list(tournamentId);
    expect(shown[0]).toMatchObject({ first_name: 'alex', registered: true, note: 'Need a 3.5 partner' });

    // Posting again from the registration changes the note.
    expect((await post(mens, { registration_id: alex, note: 'Still looking' })).updated).toBe(true);
    expect((await list(tournamentId))[0].note).toBe('Still looking');

    // Asks link to Alex's registration page, where they add their partner.
    await ask(shown[0].id, { name: 'Ben', email: 'ben@x.test' });
    expect((await one(db, `select body from public.notifications where kind = 'partner_ask'`)).body).toContain(
      `/register/done?r=${alex}`,
    );

    // Alex names Ben: off the list, and no team until Ben registers naming Alex.
    const set = await anon(async () => (await one(db, 'select public.set_entry_partner($1, $2, $3, $4) as r', [alex, mens, 'Ben', 'BEN@x.test'])).r);
    expect(set.team_id).toBeNull();
    expect(await list(tournamentId)).toEqual([]);

    await register(tournamentId, 'ben@x.test', mens, 'alex@x.test');
    const team = await one(db, 'select name from public.teams where event_id = $1', [mens]);
    expect(team.name).toBe('Player/Player');
  });

  it('pairs at once when the partner already registered naming them', async () => {
    const { tournamentId, mens } = await openTournament();
    await db.query('update public.events set partner_required = false where id = $1', [mens]);
    const alex = await register(tournamentId, 'alex@x.test', mens);
    await register(tournamentId, 'ben@x.test', mens, 'alex@x.test');
    expect(await rows(db, 'select id from public.teams')).toHaveLength(0);

    const set = await anon(async () => (await one(db, 'select public.set_entry_partner($1, $2, $3, $4) as r', [alex, mens, 'Ben', 'ben@x.test'])).r);
    expect(set.team_name).toBe('Player/Player');
    await expect(
      anon(() => db.query('select public.set_entry_partner($1, $2, $3, $4)', [alex, mens, 'Cy', 'cy@x.test'])),
    ).rejects.toThrow(/already have a team/);
  });

  it('drops a poster from the list once they register with a partner', async () => {
    const { tournamentId, mens } = await openTournament();
    await post(mens, { ...pat, email: 'alex@x.test' });
    await register(tournamentId, 'alex@x.test', mens, 'ben@x.test');
    expect(await list(tournamentId)).toEqual([]);
  });
});
