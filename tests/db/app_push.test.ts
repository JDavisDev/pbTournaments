import { beforeEach, describe, expect, it } from 'vitest';
import { type Db, actAs, addPlayer, asRole, createDb, one, rows, signInAs } from './harness';

let db: Db;
beforeEach(async () => {
  db = await createDb();
});

const token = (n: number) => `token-${n}-${'x'.repeat(40)}`;
const save = (t: string, platform = 'android') =>
  asRole(db, 'authenticated', () => db.query('select public.save_app_push_token($1, $2)', [t, platform]));

describe('app push tokens', () => {
  it('saves a phone for the signed-in account and finds it for their players', async () => {
    await signInAs(db, 'pat@x.test');
    await save(token(1));
    await save(token(2), 'ios');

    // A player with the account's email (as registering makes).
    const player = (await one(db, `insert into public.players (first_name, last_name, email) values ('Pat', 'Lee', 'PAT@x.test') returning id`)).id;
    const targets = (await one(db, 'select public.app_push_targets($1) as r', [player])).r;
    expect(targets).toHaveLength(2);
    expect(targets).toEqual(expect.arrayContaining([{ token: token(1), platform: 'android' }, { token: token(2), platform: 'ios' }]));

    // Someone else's player gets none.
    const other = await addPlayer(db, 'Sam', 'Ortiz');
    expect((await one(db, 'select public.app_push_targets($1) as r', [other])).r).toEqual([]);
  });

  it('moves a phone to whoever signs in on it, and only its owner removes it', async () => {
    await signInAs(db, 'pat@x.test');
    await save(token(1));
    const sam = await signInAs(db, 'sam@x.test');
    await save(token(1));
    expect((await one(db, 'select user_id from public.app_push_tokens')).user_id).toBe(sam);

    await signInAs(db, 'pat@x.test');
    await asRole(db, 'authenticated', () => db.query('select public.delete_app_push_token($1)', [token(1)]));
    expect(await rows(db, 'select 1 from public.app_push_tokens')).toHaveLength(1);
    await signInAs(db, 'sam@x.test');
    await asRole(db, 'authenticated', () => db.query('select public.delete_app_push_token($1)', [token(1)]));
    expect(await rows(db, 'select 1 from public.app_push_tokens')).toEqual([]);
  });

  it('refuses visitors and bad input, and keeps the table and server functions private', async () => {
    await actAs(db, null);
    await expect(asRole(db, 'anon', () => db.query('select public.save_app_push_token($1, $2)', [token(1), 'android']))).rejects.toThrow(
      /permission denied/,
    );
    await signInAs(db, 'pat@x.test');
    await expect(save(token(1), 'windows')).rejects.toThrow(/Unknown platform/);
    await expect(save('short')).rejects.toThrow(/Not a device token/);
    await expect(asRole(db, 'authenticated', () => rows(db, 'select * from public.app_push_tokens'))).rejects.toThrow(/permission denied/);
    await expect(
      asRole(db, 'authenticated', () => db.query('select public.app_push_targets(gen_random_uuid())')),
    ).rejects.toThrow(/permission denied/);
  });

  it('records sends and forgets gone phones', async () => {
    await signInAs(db, 'pat@x.test');
    await save(token(1));
    await save(token(2));
    const r = (await one(db, 'select public.app_push_sent($1::jsonb, $2::jsonb) as r', [JSON.stringify([token(1)]), JSON.stringify([token(2)])])).r;
    expect(r).toEqual({ sent: 1, gone: 1 });
    expect(await rows(db, 'select token from public.app_push_tokens where last_sent_at is not null')).toEqual([{ token: token(1) }]);
  });
});
