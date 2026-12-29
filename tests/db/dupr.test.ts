import { beforeEach, describe, expect, it } from 'vitest';
import {
  type Db,
  actAs,
  addEvent,
  addPair,
  asRole,
  checkIn,
  connectDupr,
  createDb,
  createLiveTournament,
  generate,
  liveMatches,
  one,
  reportScore,
  rows, signInAs } from './harness';

const START = new Date('2026-11-07T13:00:00Z');

let db: Db;
beforeEach(async () => {
  db = await createDb();
});

const setEvent = (eventId: string, fields: Record<string, unknown>) =>
  db.query(
    `update public.events set ${Object.keys(fields).map((k, i) => `${k} = $${i + 2}`).join(', ')} where id = $1`,
    [eventId, ...Object.values(fields)],
  );

const playersOf = (teamId: string) =>
  rows(db, 'select p.id from public.players p join public.team_players tp on tp.player_id = p.id where tp.team_id = $1 order by p.last_name', [teamId]);

describe('registration rules', () => {
  async function openEvent(fields: Record<string, unknown>) {
    const { tournamentId } = await createLiveTournament(db, { courts: 1, start: START });
    await db.query(`update public.tournaments set status = 'registration', entry_fee_cents = 0 where id = $1`, [tournamentId]);
    const eventId = await addEvent(db, tournamentId, '3.5 & under');
    await setEvent(eventId, { skill_rule: 'and_under', skill_level: 3.5, ...fields });
    const register = async (player: Record<string, unknown>) => {
      const email = (player.email as string | undefined) ?? `${Math.random()}@x.test`;
      await signInAs(db, email);
      return asRole(db, 'authenticated', () =>
        one(db, 'select public.start_registration($1, $2::jsonb, $3::jsonb) as r', [
          tournamentId,
          JSON.stringify({ terms_accepted: true, first_name: 'Pat', last_name: 'Ray', email, dupr_id: Math.random().toString(36).slice(2, 8).toUpperCase(), ...player }),
          JSON.stringify([{ event_id: eventId, partner_name: 'Sam', partner_email: 'sam@x.test' }]),
        ]),
      );
    };
    return { tournamentId, eventId, register };
  }

  it('needs a DUPR connection only where a division asks for it, and never takes a typed DUPR ID', async () => {
    const optional = await openEvent({});
    await optional.register({ self_rating: 3.0, dupr_id: null });

    const { register } = await openEvent({ require_dupr_id: true });
    await expect(register({ self_rating: 3.0, dupr_id: '7K2QXW', dupr_doubles: 3.2 })).rejects.toThrow(/needs a DUPR account/);
    await connectDupr(db, await signInAs(db, 'ray@x.test'), '7k2qxw', { doubles: 3.2 });
    await register({ email: 'ray@x.test', dupr_id: 'TYPED1' });
    expect((await one(db, 'select dupr_id from public.players where email = $1 and user_id is null', ['ray@x.test'])).dupr_id).toBe('7K2QXW');
  });

  it('lets players just over the cap in with a tolerance', async () => {
    const strict = await openEvent({});
    await expect(strict.register({ self_rating: 4.1 })).rejects.toThrow(/rated under 4/);
    const lenient = await openEvent({ rating_tolerance: 0.25 });
    await lenient.register({ self_rating: 4.1 });
    await expect(lenient.register({ self_rating: 4.3 })).rejects.toThrow(/rated under 4.25/);
  });

  it('limits how far a player may play up', async () => {
    const { register } = await openEvent({ skill_rule: 'only', allow_play_up: true, play_up_limit: 0.5 });
    await register({ self_rating: 3.1 });
    await expect(register({ self_rating: 2.8 })).rejects.toThrow(/3.0 and up play up|3.00 and up play up/);
  });
});

describe('division eligibility', () => {
  it('flags teams over the combined rating or under the combined age', async () => {
    const { tournamentId } = await createLiveTournament(db, { courts: 1, start: START });
    const eventId = await addEvent(db, tournamentId, 'Senior 7.0');
    await setEvent(eventId, { team_rating_max: 7.0, team_age_min: 110 });
    const ok = await addPair(db, eventId, ['Able', 'Baker']);
    const over = await addPair(db, eventId, ['Cole', 'Dunn']);
    const young = await addPair(db, eventId, ['Ezra', 'Ford']);
    const set = async (team: string, ratings: number[], births: string[]) => {
      for (const [i, p] of (await playersOf(team)).entries()) {
        await db.query(`update public.players set dupr_doubles = $2, birth_date = $3, dupr_id = 'ID' || left(md5(id::text), 5) where id = $1`, [
          p.id,
          ratings[i],
          births[i],
        ]);
      }
    };
    await set(ok, [3.4, 3.4], ['1960-01-01', '1965-01-01']);
    await set(over, [3.6, 3.6], ['1960-01-01', '1965-01-01']);
    await set(young, [3.0, 3.0], ['1990-01-01', '1985-01-01']);

    const report = await rows(db, 'select * from public.division_eligibility($1)', [tournamentId]);
    const problems = Object.fromEntries(report.map((r) => [r.team_id, r.problems]));
    expect(problems[ok]).toEqual([]);
    expect(problems[over]).toEqual(['Team rating 7.20 is over the 7.00 limit']);
    expect(problems[young][0]).toMatch(/^Combined age \d+ is under 110$/);
  });

  it('takes made-up ratings only in a practice tournament', async () => {
    const { tournamentId } = await createLiveTournament(db, { courts: 1, start: START });
    await expect(db.query(`select public.import_dupr_ratings($1, '[]')`, [tournamentId])).rejects.toThrow(/come from DUPR/);
    await db.query('update public.tournaments set is_demo = true where id = $1', [tournamentId]);
    const eventId = await addEvent(db, tournamentId, 'Open');
    const team = await addPair(db, eventId, ['Able', 'Baker']);
    const [able] = await playersOf(team);
    await db.query(`update public.players set dupr_id = 'AB12CD' where id = $1`, [able.id]);
    const result = (
      await one(db, `select public.import_dupr_ratings($1, $2::jsonb) as r`, [
        tournamentId,
        JSON.stringify([
          { dupr_id: 'ab12cd', doubles: 3.912 },
          { dupr_id: 'ZZZZZZ', doubles: 4 },
        ]),
      ])
    ).r;
    expect(result).toMatchObject({ updated: 1, unknown: ['ZZZZZZ'], changes: [{ name: 'Pat Able', doubles_from: null, doubles_to: 3.912 }] });
    const p = await one(db, 'select dupr_doubles, rating_checked_at from public.players where id = $1', [able.id]);
    expect(Number(p.dupr_doubles)).toBe(3.912);
    expect(p.rating_checked_at).not.toBeNull();
  });
});

describe('DUPR results', () => {
  it('lists played matches with names, DUPR IDs and games, and marks them exported', async () => {
    const { tournamentId } = await createLiveTournament(db, { courts: 2, start: START });
    await db.query(`update public.tournaments set location = 'Rocket Gym' where id = $1`, [tournamentId]);
    const eventId = await addEvent(db, tournamentId, 'Open');
    const a = await addPair(db, eventId, ['Able', 'Baker'], 1);
    const b = await addPair(db, eventId, ['Cole', 'Dunn'], 2);
    let n = 0;
    for (const team of [a, b]) {
      for (const p of await playersOf(team)) {
        // A typed ID (the fourth) doesn't count: only a DUPR login does.
        await db.query(`update public.players set dupr_id = $2, email = $3 where id = $1`, [p.id, `ID000${++n}`, `p${n}@x.test`]);
        if (n < 4) {
          const director = (await one(db, 'select auth.uid() as id')).id;
          await connectDupr(db, await signInAs(db, `p${n}@x.test`), `ID000${n}`);
          await actAs(db, director);
        }
      }
      await checkIn(db, team);
    }
    await generate(db, eventId);
    const [m] = await liveMatches(db, tournamentId);
    await reportScore(db, m.id, [[11, 7]]);
    // Only final divisions go to DUPR.
    expect(await rows(db, 'select * from public.dupr_results($1)', [tournamentId])).toEqual([]);
    await db.query('select public.finalize_event($1)', [eventId]);

    const [r] = await rows(db, 'select * from public.dupr_results($1)', [tournamentId]);
    expect(r).toMatchObject({
      match_type: 'D',
      date: '2026-11-07',
      location: 'Rocket Gym',
      score_type: 'SIDEOUT',
      games: [[11, 7]],
      missing_ids: ['Sam Dunn'],
      restricted: [],
      disputed: false,
      in_dupr: false,
    });
    expect([r.player_a1, r.player_a2, r.player_b1, r.player_b2].sort()).toEqual(['Pat Able', 'Pat Cole', 'Sam Baker', 'Sam Dunn']);

    expect((await one(db, 'select public.mark_dupr_exported($1, array[$2::uuid]) as n', [tournamentId, m.id])).n).toBe(1);
    expect((await one(db, 'select exported_at from public.dupr_results($1)', [tournamentId])).exported_at).not.toBeNull();
  });
});
