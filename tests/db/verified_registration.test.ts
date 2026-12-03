import { beforeEach, describe, expect, it } from 'vitest';
import { type Db, actAs, addEvent, asRole, createDb, createLiveTournament, one, signInAs } from './harness';

let db: Db;
beforeEach(async () => {
  db = await createDb();
});

async function openTournament() {
  const setup = await createLiveTournament(db, { courts: 1, start: new Date('2026-11-07T13:00:00Z') });
  await db.query(`update public.tournaments set status = 'registration' where id = $1`, [setup.tournamentId]);
  const eventId = await addEvent(db, setup.tournamentId, 'Open');
  await db.query(`update public.events set kind = 'singles' where id = $1`, [eventId]);
  return { ...setup, eventId };
}

const register = (tournamentId: string, eventId: string, email: string) =>
  db.query('select public.start_registration($1, $2::jsonb, $3::jsonb)', [
    tournamentId,
    JSON.stringify({ first_name: 'Pat', last_name: 'Lee', email, terms_accepted: true }),
    JSON.stringify([{ event_id: eventId }]),
  ]);

describe('a verified email to register', () => {
  it('refuses a visitor who hasn’t verified, and an account registering another email', async () => {
    const { tournamentId, eventId } = await openTournament();
    await actAs(db, null);
    await expect(asRole(db, 'anon', () => register(tournamentId, eventId, 'pat@x.test'))).rejects.toThrow(/Verify your email/);

    await signInAs(db, 'sam@x.test');
    await expect(asRole(db, 'authenticated', () => register(tournamentId, eventId, 'pat@x.test'))).rejects.toThrow(
      /verified as sam@x.test/,
    );
  });

  it('registers the account’s own email, in any case', async () => {
    const { tournamentId, eventId } = await openTournament();
    await signInAs(db, 'pat@x.test');
    await asRole(db, 'authenticated', () => register(tournamentId, eventId, ' PAT@x.test '));
    expect((await one(db, 'select count(*)::int as n from public.registrations')).n).toBe(1);
  });

  it('lets directors register anyone, and anyone register on a practice tournament', async () => {
    const { tournamentId, eventId, director } = await openTournament();
    await actAs(db, director);
    await asRole(db, 'authenticated', () => register(tournamentId, eventId, 'pat@x.test'));

    await db.query('update public.tournaments set is_demo = true where id = $1', [tournamentId]);
    await actAs(db, null);
    await asRole(db, 'anon', () => register(tournamentId, eventId, 'kim@x.test'));
    expect((await one(db, 'select count(*)::int as n from public.registrations')).n).toBe(2);
  });

  it('keeps the registration logic out of reach except through the check', async () => {
    const { tournamentId, eventId } = await openTournament();
    await actAs(db, null);
    await expect(
      asRole(db, 'anon', () =>
        db.query('select private.register_player($1, $2::jsonb, $3::jsonb)', [
          tournamentId,
          JSON.stringify({ first_name: 'Pat', last_name: 'Lee', email: 'pat@x.test', terms_accepted: true }),
          JSON.stringify([{ event_id: eventId }]),
        ]),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});
