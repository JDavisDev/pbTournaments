import { beforeEach, describe, expect, it } from 'vitest';
import { type Db, actAs, addEvent, addPair, asRole, createDb, createLiveTournament, one, rows, signInAs } from './harness';

let db: Db;
beforeEach(async () => {
  db = await createDb();
});

async function setup() {
  const s = await createLiveTournament(db, { courts: 2, start: new Date() });
  await db.query(`update public.tournaments set texts_enabled = true where id = $1`, [s.tournamentId]);
  const mens = await addEvent(db, s.tournamentId, "Men's 3.5");
  const mixed = await addEvent(db, s.tournamentId, 'Mixed 3.5');
  const a = await addPair(db, mens, ['Davis', 'Lee']);
  const b = await addPair(db, mixed, ['Park', 'Cho']);
  return { ...s, mens, mixed, a, b };
}

const alert = (user: string, t: string, events: string[], body: string) =>
  actAs(db, user).then(() =>
    asRole(db, 'authenticated', async () => (await one(db, 'select public.send_division_alert($1, $2, $3) as n', [t, events, body])).n),
  );

describe('division alerts', () => {
  it('alerts the division’s players once each, as a text-or-alert, and posts it on the division', async () => {
    const { director, tournamentId, mens } = await setup();
    expect(await alert(director, tournamentId, [mens], '  Please come to   the desk. ')).toBe(2);
    const sent = await rows(db, `select kind, via, body from public.notifications`);
    expect(sent).toEqual([
      { kind: 'division_alert', via: 'sms', body: "Men's 3.5: Please come to the desk." },
      { kind: 'division_alert', via: 'sms', body: "Men's 3.5: Please come to the desk." },
    ]);
    const e = await one(db, `select alert, alert_at is not null as at from public.events where id = $1`, [mens]);
    expect(e).toEqual({ alert: 'Please come to the desk.', at: true });
  });

  it('sends one alert to a player in several of the chosen divisions', async () => {
    const { director, tournamentId, mens, mixed, a } = await setup();
    const davis = (await one(db, `select player_id from public.team_players where team_id = $1 limit 1`, [a])).player_id;
    const partner = (await one(db, `insert into public.players (first_name, last_name) values ('Kim', 'Ray') returning id`)).id;
    const team = (await one(db, `insert into public.teams (event_id, tournament_id, name) values ($1, $2, 'Davis/Ray') returning id`, [mixed, tournamentId])).id;
    await db.query(`insert into public.team_players (team_id, player_id) values ($1, $2), ($1, $3)`, [team, davis, partner]);
    expect(await alert(director, tournamentId, [mens, mixed], 'Gather at Court 1.')).toBe(5);
    const mine = await rows(db, `select body from public.notifications where player_id = $1`, [davis]);
    expect(mine).toEqual([{ body: "Men's 3.5, Mixed 3.5: Gather at Court 1." }]);
  });

  it('waits two minutes between alerts to a division, and keeps them short', async () => {
    const { director, tournamentId, mens, mixed } = await setup();
    await alert(director, tournamentId, [mens], 'Please come to the desk.');
    await expect(alert(director, tournamentId, [mens, mixed], 'Again')).rejects.toThrow("Men's 3.5 just got an alert");
    await expect(alert(director, tournamentId, [mixed], 'x'.repeat(141))).rejects.toThrow('140 characters');
    await db.query(`update public.events set alert_at = now() - interval '3 minutes' where id = $1`, [mens]);
    expect(await alert(director, tournamentId, [mens], 'Second call.')).toBe(2);
  });

  it('never emails, and with texting off reaches only players with a phone for alerts', async () => {
    const { director, tournamentId, mens } = await setup();
    await db.query(`update public.tournaments set texts_enabled = false where id = $1`, [tournamentId]);
    expect(await alert(director, tournamentId, [mens], 'Please come to the desk.')).toBe(0);
    expect(await rows(db, `select 1 from public.notifications`)).toEqual([]);
    // Still posted on the division.
    expect((await one(db, `select alert from public.events where id = $1`, [mens])).alert).toBe('Please come to the desk.');
  });

  it('is for staff only, and staff can take it down', async () => {
    const { director, tournamentId, mens } = await setup();
    await signInAs(db, 'someone@x.test');
    await expect(
      asRole(db, 'authenticated', () => db.query('select public.send_division_alert($1, $2, $3)', [tournamentId, [mens], 'Hi'])),
    ).rejects.toThrow(/staff/);
    await alert(director, tournamentId, [mens], 'Please come to the desk.');
    await actAs(db, director);
    await asRole(db, 'authenticated', () => db.query('select public.clear_division_alert($1)', [mens]));
    expect((await one(db, `select alert from public.events where id = $1`, [mens])).alert).toBeNull();
  });
});
