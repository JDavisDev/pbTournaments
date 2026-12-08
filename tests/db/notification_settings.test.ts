import { beforeEach, describe, expect, it } from 'vitest';
import { type Db, actAs, addPlayer, asRole, createDb, createLiveTournament, one, rows, signInAs } from './harness';

let db: Db;
let tournamentId: string;
beforeEach(async () => {
  db = await createDb();
  ({ tournamentId } = await createLiveTournament(db, { start: new Date(), courts: 1 }));
  await actAs(db, null);
});

const asUser = <T>(fn: () => Promise<T>) => asRole(db, 'authenticated', fn);
const settings = () => asUser(async () => (await one(db, 'select public.my_notification_settings() as s')).s);
const saveSettings = (s: Record<string, boolean>) =>
  asUser(async () => (await one(db, 'select public.save_notification_settings($1::jsonb) as s', [JSON.stringify(s)])).s);

/** A signed-in player; with a phone for alerts unless told not to. */
async function player(email: string, phone = true) {
  const user = await signInAs(db, email);
  if (phone) await asUser(() => db.query('select public.save_app_push_token($1, $2)', [`token-${email}-${'x'.repeat(40)}`, 'ios']));
  const id = await addPlayer(db, 'Pat', email.split('@')[0], user);
  await db.query('update public.players set email = $2 where id = $1', [id, email]);
  return id;
}

const queue = (playerId: string, kind: string, via = 'sms') =>
  db.query(`insert into public.notifications (tournament_id, player_id, kind, via, body) values ($1, $2, $3, $4, 'Hello {url}')`, [
    tournamentId,
    playerId,
    kind,
    via,
  ]);
const queued = async (playerId: string) =>
  (await rows(db, 'select via, alert_only, subject from public.notifications where player_id = $1 order by via', [playerId])).map(
    (r) => `${r.via}${r.alert_only ? ' (alert)' : ''}${r.via === 'email' && r.subject ? `: ${r.subject}` : ''}`,
  );

describe('notification settings', () => {
  it('starts on the defaults and keeps a way to hear about court calls', async () => {
    await signInAs(db, 'pat@x.test');
    expect(await settings()).toEqual({
      calls_alert: true,
      calls_email: false,
      starts_alert: true,
      starts_email: false,
      desk_alert: true,
      desk_email: true,
    });
    expect(await saveSettings({ calls_alert: false, calls_email: true, desk_email: false })).toMatchObject({
      calls_alert: false,
      calls_email: true,
      desk_email: false,
    });
    await expect(saveSettings({ calls_alert: false, calls_email: false })).rejects.toThrow(/at least one way/);
    await actAs(db, null);
    await expect(asRole(db, 'anon', () => db.query('select public.my_notification_settings()'))).rejects.toThrow(/permission denied/);
  });

  it('with texting off, sends court calls as alerts and emails as each player chose', async () => {
    const alertOnly = await player('a@x.test');
    const both = await player('b@x.test');
    await saveSettings({ calls_alert: true, calls_email: true });
    const emailOnly = await player('c@x.test');
    await saveSettings({ calls_alert: false, calls_email: true });
    const noPhone = await player('d@x.test', false);
    const noAccount = await addPlayer(db, 'Sam', 'Ortiz');
    await actAs(db, null);
    for (const p of [alertOnly, both, emailOnly, noPhone, noAccount]) await queue(p, 'court_assigned');

    expect(await queued(alertOnly)).toEqual(['sms (alert)']);
    expect(await queued(both)).toEqual(['email: Test Open: your match is ready', 'sms (alert)']);
    expect(await queued(emailOnly)).toEqual(['email: Test Open: your match is ready']);
    expect(await queued(noPhone)).toEqual([]);
    expect(await queued(noAccount)).toEqual([]);
  });

  it('sends the desk’s emails, with an alert for players who want one', async () => {
    const defaults = await player('a@x.test');
    const alertNotEmail = await player('b@x.test');
    await saveSettings({ desk_alert: true, desk_email: false });
    // No phone: the email goes anyway, so they still hear from the desk.
    const noPhone = await player('c@x.test', false);
    await saveSettings({ desk_alert: true, desk_email: false });
    await actAs(db, null);
    for (const p of [defaults, alertNotEmail, noPhone]) await queue(p, 'message', 'email');

    expect(await queued(defaults)).toEqual(['email', 'sms (alert)']);
    expect(await queued(alertNotEmail)).toEqual(['sms (alert)']);
    expect(await queued(noPhone)).toEqual(['email']);
  });

  it('leaves other emails alone and still drops texts with texting off', async () => {
    const p = await player('a@x.test');
    await actAs(db, null);
    await queue(p, 'registration_confirmed', 'email');
    await queue(p, 'waitlist_offer', 'sms');
    expect(await queued(p)).toEqual(['email']);
  });
});
