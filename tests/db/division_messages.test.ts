import { beforeEach, describe, expect, it } from 'vitest';
import { type Db, actAs, addEvent, addPair, asRole, createDb, createLiveTournament, one, rows, signInAs } from './harness';

let db: Db;
beforeEach(async () => {
  db = await createDb();
});

async function setup() {
  const s = await createLiveTournament(db, { courts: 2, start: new Date('2026-12-05T15:00:00Z') });
  await db.query(`update public.tournaments set time_zone = 'America/Denver' where id = $1`, [s.tournamentId]);
  const mens = await addEvent(db, s.tournamentId, "Men's 3.5");
  const mixed = await addEvent(db, s.tournamentId, 'Mixed 3.5');
  // 8:00 AM and 1:30 PM in Denver.
  await db.query(`update public.events set not_before = '2026-12-05T15:00:00Z' where id = $1`, [mens]);
  await db.query(`update public.events set not_before = '2026-12-05T20:30:00Z' where id = $1`, [mixed]);
  const a = await addPair(db, mens, ['Davis', 'Lee']);
  const b = await addPair(db, mixed, ['Park', 'Cho']);
  return { ...s, mens, mixed, a, b };
}

const send = (director: string, t: string, events: string[] | null, startTimes: boolean) =>
  actAs(db, director).then(() =>
    asRole(db, 'authenticated', async () =>
      (
        await one(db, 'select public.send_division_message($1, $2, $3, $4, $5, $6) as n', [
          t,
          events,
          'See you Saturday!',
          ['email'],
          'Start times',
          startTimes,
        ])
      ).n,
    ),
  );

describe('messages to divisions', () => {
  it('goes to the chosen divisions only, with each player’s own start times', async () => {
    const { director, tournamentId, mens } = await setup();
    expect(await send(director, tournamentId, [mens], true)).toBe(2);
    const bodies = await rows(db, `select body from public.notifications where kind = 'message'`);
    expect(bodies.map((r) => r.body)).toEqual([
      "See you Saturday!\n\nYour start time:\n• Men's 3.5: Sat, Dec 5 at 8:00 AM",
      "See you Saturday!\n\nYour start time:\n• Men's 3.5: Sat, Dec 5 at 8:00 AM",
    ]);
  });

  it('reaches the whole tournament, and leaves start times out unless asked', async () => {
    const { director, tournamentId } = await setup();
    expect(await send(director, tournamentId, null, false)).toBe(4);
    expect((await rows(db, `select distinct body from public.notifications where kind = 'message'`)).map((r) => r.body)).toEqual([
      'See you Saturday!',
    ]);
  });

  it('lists every division a player is in, in order', async () => {
    const { director, tournamentId, mixed, a } = await setup();
    // Davis also plays mixed.
    const davis = (await one(db, `select tp.player_id from public.team_players tp where tp.team_id = $1 limit 1`, [a])).player_id;
    const partner = (await one(db, `insert into public.players (first_name, last_name) values ('Kim', 'Ray') returning id`)).id;
    const team = (await one(db, `insert into public.teams (event_id, tournament_id, name) values ($1, $2, 'Lee/Ray') returning id`, [mixed, tournamentId])).id;
    await db.query(`insert into public.team_players (team_id, player_id) values ($1, $2), ($1, $3)`, [team, davis, partner]);
    await send(director, tournamentId, null, true);
    const body = (await one(db, `select body from public.notifications where player_id = $1`, [davis])).body;
    expect(body).toContain("Your start times:\n• Men's 3.5: Sat, Dec 5 at 8:00 AM\n• Mixed 3.5: Sat, Dec 5 at 1:30 PM");
  });

  it('includes paid players still waiting for a partner, and is for staff only', async () => {
    const { director, tournamentId, mens } = await setup();
    const player = (await one(db, `insert into public.players (first_name, last_name, email) values ('Solo', 'Player', 'solo@x.test') returning id`)).id;
    const reg = (await one(db, `insert into public.registrations (tournament_id, player_id, amount_cents, status) values ($1, $2, 0, 'paid') returning id`, [tournamentId, player])).id;
    await db.query(`insert into public.registration_entries (registration_id, event_id) values ($1, $2)`, [reg, mens]);
    expect(await send(director, tournamentId, [mens], false)).toBe(3);

    await signInAs(db, 'someone@x.test');
    await expect(
      asRole(db, 'authenticated', () =>
        db.query('select public.send_division_message($1, $2, $3, $4)', [tournamentId, null, 'Hi', ['email']]),
      ),
    ).rejects.toThrow(/staff/);
  });
});
