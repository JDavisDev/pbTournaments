import { beforeEach, describe, expect, it } from 'vitest';
import {
  type Db,
  actAs,
  addEvent,
  addPair,
  asRole,
  checkIn,
  createDb,
  createLiveTournament,
  createOrganization,
  createUser,
  generate,
  liveMatches,
  one,
  reportScore,
  rows,
  tick,
} from './harness';

const START = new Date('2026-11-07T13:00:00Z');

let db: Db;
beforeEach(async () => {
  db = await createDb();
});

const asUser = <T>(fn: () => Promise<T>) => asRole(db, 'authenticated', fn);
const asAnon = <T>(fn: () => Promise<T>) => asRole(db, 'anon', fn);
const exists = (id: string) => one(db, 'select count(*)::int as n from public.tournaments where id = $1', [id]).then((r) => r.n === 1);
const count = (sql: string, params: unknown[]) => one(db, `select count(*)::int as n from (${sql}) x`, params).then((r) => r.n as number);
const archive = (id: string, on = true) => asUser(() => db.query('select public.admin_archive_tournament($1, $2)', [id, on]));
const remove = (id: string, name: string) => asUser(() => db.query('select public.admin_delete_tournament($1, $2)', [id, name]));

async function platformAdmin() {
  const admin = (await one(db, `insert into auth.users (email) values ('admin@courtside.test') returning id`)).id as string;
  await db.query('insert into private.platform_admins (user_id) values ($1)', [admin]);
  return admin;
}

async function registration(tournamentId: string, status: 'pending' | 'paid', createdAt = new Date()) {
  const player = (await one(db, `insert into public.players (first_name, last_name) values ('Jo', 'Smith') returning id`)).id;
  return (
    await one(
      db,
      `insert into public.registrations (tournament_id, player_id, status, amount_cents, created_at) values ($1, $2, $3, 4000, $4) returning id`,
      [tournamentId, player, status, createdAt],
    )
  ).id as string;
}

/** A tournament in play: 6 teams on 2 courts (2 matches on court), a paid registration and a checkout in progress. */
async function tournamentInPlay() {
  const { director, tournamentId } = await createLiveTournament(db, { courts: 2, start: START });
  await db.query(`update auth.users set email = 'director@club.test' where id = $1`, [director]);
  const eventId = await addEvent(db, tournamentId, 'Open');
  for (const n of ['A', 'B', 'C', 'D', 'E', 'F']) await checkIn(db, await addPair(db, eventId, [`${n}1`, `${n}2`]));
  await generate(db, eventId);
  const paid = await registration(tournamentId, 'paid');
  await db.query(`insert into public.ledger_entries (tournament_id, player_id, kind, amount_cents)
                  select tournament_id, player_id, 'payment', -4000 from public.registrations where id = $1`, [paid]);
  const pending = await registration(tournamentId, 'pending');
  return { director, tournamentId, eventId, paid, pending };
}

/** A draft that never started: dated `startsOn`, last changed `daysAgo` days ago. */
async function draft(startsOn: string, daysAgo: number) {
  const { owner, organizationId } = await createOrganization(db);
  const t = await asUser(() => one(db, 'select * from public.new_tournament($1)', [organizationId]));
  await db.query(`update public.tournaments set name = 'Spring Fling', starts_on = $2, created_at = now() - make_interval(days => $3) where id = $1`, [
    t.id,
    startsOn,
    daysAgo,
  ]);
  // Last, since changing the tournament stamps it as changed now.
  await db.query(`update public.tournament_live set updated_at = now() - make_interval(days => $2) where tournament_id = $1`, [t.id, daysAgo]);
  return { owner, tournamentId: t.id as string };
}

describe('platform admins', () => {
  it('only platform admins can list, archive or delete any tournament', async () => {
    const { director, tournamentId } = await tournamentInPlay();
    const stranger = await createUser(db);
    for (const user of [director, stranger]) {
      await actAs(db, user);
      expect(await asUser(() => one(db, 'select public.is_platform_admin() as v'))).toEqual({ v: false });
      await expect(asUser(() => rows(db, 'select * from public.admin_tournaments(null)'))).rejects.toThrow(/platform admins/);
      await expect(archive(tournamentId)).rejects.toThrow(/platform admins/);
      await expect(remove(tournamentId, 'Test Open')).rejects.toThrow(/platform admins/);
    }
    // Directors can't archive or restore through the table either.
    await actAs(db, director);
    await expect(asUser(() => db.query('update public.tournaments set archived_at = now() where id = $1', [tournamentId]))).rejects.toThrow(
      /permission denied/,
    );
    await actAs(db, null);
    await expect(asAnon(() => db.query('select public.admin_archive_tournament($1)', [tournamentId]))).rejects.toThrow(/permission denied/);
    expect(await exists(tournamentId)).toBe(true);
  });

  it('finds tournaments by name, owner email, or a link with the id in it', async () => {
    const { tournamentId } = await tournamentInPlay();
    await actAs(db, await platformAdmin());
    expect(await asUser(() => one(db, 'select public.is_platform_admin() as v'))).toEqual({ v: true });

    const find = (q: string | null) => asUser(() => rows(db, 'select * from public.admin_tournaments($1)', [q]));
    const [found] = await find('test op');
    expect(found).toMatchObject({
      id: tournamentId,
      name: 'Test Open',
      owner_email: 'director@club.test',
      teams: 6,
      paid_registrations: 1,
      paid_cents: 4000,
      archived_at: null,
      delete_problem: 'it has started',
    });
    expect((await find('director@club')).map((t) => t.id)).toEqual([tournamentId]);
    expect((await find(`https://courtside.test/t/${tournamentId}/setup`)).map((t) => t.id)).toEqual([tournamentId]);
    expect(await find('nothing like it')).toEqual([]);
    // LIKE wildcards in the query are just characters.
    expect(await find('%')).toEqual([]);
    expect((await find(null)).length).toBe(1);
  });

  it('archives a tournament: hidden from the public, kept whole for its directors, closed to registration and play', async () => {
    const { director, tournamentId, eventId, paid, pending } = await tournamentInPlay();
    const onCourt = await liveMatches(db, tournamentId);
    expect(onCourt).toHaveLength(2);
    const books = await count('select 1 from public.ledger_entries where tournament_id = $1', [tournamentId]);
    expect(books).toBeGreaterThan(0);
    const stranger = await createUser(db);
    const admin = await platformAdmin();
    await actAs(db, admin);
    await archive(tournamentId);

    // Hidden: the tournament and everything in it, for players and the public.
    for (const user of [null, stranger]) {
      await actAs(db, user);
      const role = user ? asUser : asAnon;
      expect(await role(() => count('select 1 from public.tournaments where id = $1', [tournamentId]))).toBe(0);
      expect(await role(() => count('select 1 from public.events where tournament_id = $1', [tournamentId]))).toBe(0);
      expect(await role(() => count('select 1 from public.matches where tournament_id = $1', [tournamentId]))).toBe(0);
      expect(await role(() => count('select 1 from public.teams where tournament_id = $1', [tournamentId]))).toBe(0);
      await expect(role(() => rows(db, 'select * from public.up_next($1)', [tournamentId]))).rejects.toThrow(/not found/);
      // Its link says it's archived.
      expect(await role(() => one(db, 'select public.archived_tournament($1) as t', [tournamentId]))).toMatchObject({ t: { name: 'Test Open' } });
    }

    // Kept: its directors still see it and its books; nothing paid is touched.
    await actAs(db, director);
    expect(await asUser(() => count('select 1 from public.tournaments where id = $1 and archived_at is not null', [tournamentId]))).toBe(1);
    expect(await asUser(() => rows(db, 'select id, archived from public.my_tournaments()'))).toEqual([{ id: tournamentId, archived: true }]);
    expect(await asUser(() => count('select 1 from public.ledger_entries where tournament_id = $1', [tournamentId]))).toBe(books);
    expect(await one(db, 'select status from public.registrations where id = $1', [paid])).toEqual({ status: 'paid' });
    // A checkout never finished is cancelled, so a late payment becomes a Stripe notice to refund.
    expect(await one(db, 'select status from public.registrations where id = $1', [pending])).toEqual({ status: 'cancelled' });

    // Closed: no registrations, no reopening, and nothing new goes on court.
    await expect(registration(tournamentId, 'pending')).rejects.toThrow(/archived/);
    await expect(asUser(() => db.query(`select public.set_tournament_status($1, 'registration')`, [tournamentId]))).rejects.toThrow(/archived/);
    await asUser(() => reportScore(db, onCourt[0].id, [[11, 5]]));
    await tick(db);
    expect(await liveMatches(db, tournamentId)).toHaveLength(1);

    // Restored: public again, and play picks up where it left off.
    await actAs(db, admin);
    await archive(tournamentId, false);
    await actAs(db, null);
    expect(await asAnon(() => count('select 1 from public.matches where event_id = $1', [eventId]))).toBeGreaterThan(0);
    await tick(db);
    expect(await liveMatches(db, tournamentId)).toHaveLength(2);
    expect(await rows(db, 'select archived, by_user from private.archive_log where tournament_id = $1 order by id', [tournamentId])).toEqual([
      { archived: true, by_user: admin },
      { archived: false, by_user: admin },
    ]);
  });

  it('deletes only an abandoned tournament: never started, its date passed, untouched for 30 days, nothing paid', async () => {
    const { live, upcoming, recent, paid, abandoned } = await oneOfEach();
    await actAs(db, await platformAdmin());

    const problems = new Map(
      (await asUser(() => rows(db, 'select id, delete_problem from public.admin_tournaments(null)'))).map((t) => [t.id, t.delete_problem]),
    );
    expect(problems.get(live.tournamentId)).toBe('it has started');
    expect(problems.get(upcoming.tournamentId)).toBe('its date hasn’t passed');
    expect(problems.get(recent.tournamentId)).toBe('it was changed in the last 30 days');
    expect(problems.get(paid.tournamentId)).toBe('it has registrations or payments on record');
    expect(problems.get(abandoned.tournamentId)).toBeNull();

    await expect(remove(live.tournamentId, 'Test Open')).rejects.toThrow(/can’t be deleted: it has started\. Archive it instead/);
    await expect(remove(paid.tournamentId, 'Spring Fling')).rejects.toThrow(/registrations or payments/);
    for (const t of [live, upcoming, recent, paid]) expect(await exists(t.tournamentId)).toBe(true);

    await expect(remove(abandoned.tournamentId, 'Spring')).rejects.toThrow(/name exactly/);
    await remove(abandoned.tournamentId, ' Spring Fling ');
    expect(await exists(abandoned.tournamentId)).toBe(false);
    expect(await one(db, 'select name, paid_registrations from private.deleted_tournaments where tournament_id = $1', [abandoned.tournamentId])).toEqual({
      name: 'Spring Fling',
      paid_registrations: 0,
    });
  });

  it('the daily clean-up deletes abandoned tournaments, logged, and keeps the rest and the archive', async () => {
    const { live, upcoming, recent, paid, abandoned } = await oneOfEach();
    // Abandoned too, but archived: the archive is the admin's call.
    const archivedAbandoned = await draft('2025-01-01', 60);
    await actAs(db, await platformAdmin());
    await archive(archivedAbandoned.tournamentId);
    await db.query(`update public.tournament_live set updated_at = now() - interval '31 days' where tournament_id = $1`, [
      archivedAbandoned.tournamentId,
    ]);
    await actAs(db, null);

    expect(await one(db, 'select private.clean_up_demo_tournaments() as n')).toEqual({ n: 1 });
    for (const t of [live, upcoming, recent, paid, archivedAbandoned]) expect(await exists(t.tournamentId)).toBe(true);
    expect(await exists(abandoned.tournamentId)).toBe(false);
    expect(await rows(db, 'select tournament_id, deleted_by from private.deleted_tournaments')).toEqual([
      { tournament_id: abandoned.tournamentId, deleted_by: null },
    ]);
    // Nothing more the next day.
    expect(await one(db, 'select private.clean_up_demo_tournaments() as n')).toEqual({ n: 0 });
  });

  it('lists the archive, and deletes from it whenever the admin chooses, unless payments are on record', async () => {
    // Started, so it could only be archived; nothing paid.
    const { tournamentId: started } = await createLiveTournament(db, { courts: 1, start: START });
    await db.query(`update public.events set started_at = now() where tournament_id = $1`, [started]);
    await db.query(`update public.tournaments set name = 'Fall Classic' where id = $1`, [started]);
    const { tournamentId: withPayments } = await tournamentInPlay();
    const { tournamentId: notArchived } = await createLiveTournament(db, { courts: 1, start: START });
    const admin = await platformAdmin();
    await actAs(db, admin);
    await expect(remove(started, 'Fall Classic')).rejects.toThrow(/it has started\. Archive it instead; you can delete it from the archive later/);
    await archive(started);
    await archive(withPayments);

    const list = (archived: boolean | null) =>
      asUser(() => rows(db, 'select id, archived_by, delete_problem from public.admin_tournaments(null, $1)', [archived]));
    expect(await list(true)).toEqual([
      { id: withPayments, archived_by: 'admin@courtside.test', delete_problem: 'it has registrations or payments on record' },
      { id: started, archived_by: 'admin@courtside.test', delete_problem: null },
    ]);
    expect((await list(false)).map((t) => t.id)).toEqual([notArchived]);
    expect(await list(null)).toHaveLength(3);

    await expect(remove(withPayments, 'Test Open')).rejects.toThrow(/registrations or payments on record\. It stays archived, for the records/);
    await remove(started, 'Fall Classic');
    expect(await exists(started)).toBe(false);
    expect(await exists(withPayments)).toBe(true);
  });
});

/** One tournament for each reason it can't be deleted, and one abandoned. */
async function oneOfEach() {
  const live = await tournamentInPlay();
  const upcoming = await draft('2099-06-01', 60);
  const recent = await draft('2025-01-01', 3);
  const paid = await draft('2025-01-01', 60);
  await registration(paid.tournamentId, 'paid', new Date('2025-01-01T12:00:00Z'));
  const abandoned = await draft('2025-01-01', 60);
  return { live, upcoming, recent, paid, abandoned };
}
