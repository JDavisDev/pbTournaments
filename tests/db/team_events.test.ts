import { beforeEach, describe, expect, it } from 'vitest';
import { type Db, actAs, asRole, createDb, createOrganization, one, rows } from './harness';

let db: Db;
beforeEach(async () => {
  db = await createDb();
});

const asUser = <T>(fn: () => Promise<T>) => asRole(db, 'authenticated', fn);

const roster = (name: string) => ({
  name,
  players: [
    { first_name: 'Pat', last_name: `${name}man`, gender: 'male' },
    { first_name: 'Sam', last_name: `${name}son`, gender: 'male' },
    { first_name: 'Jo', last_name: `${name}ley`, gender: 'female' },
    { first_name: 'Ana', last_name: `${name}ton`, gender: 'female' },
  ],
});

async function teamEvent() {
  const { owner, organizationId } = await createOrganization(db);
  const t = await asUser(() => one(db, 'select * from public.new_team_event($1)', [organizationId]));
  const event = await one(db, 'select * from public.events where tournament_id = $1', [t.id]);
  return { owner, t, event, eventId: event.id as string };
}

const addRosters = (eventId: string, teams: unknown[], firstSeed = 1) =>
  asUser(() =>
    one<{ n: number }>(db, 'select public.add_team_rosters($1, $2::jsonb, $3) as n', [eventId, JSON.stringify(teams), firstSeed]),
  );

/** Starts a round robin of the given teams and returns the first match on court. */
async function liveMatch(eventId: string, names: string[]) {
  await db.query(`update public.events set format = 'round_robin' where id = $1`, [eventId]);
  await addRosters(eventId, names.map(roster));
  await asUser(() => db.query('select public.start_event($1)', [eventId]));
  return one(db, `select * from public.matches where event_id = $1 and status in ('assigned', 'in_progress') order by queue_seq limit 1`, [
    eventId,
  ]);
}

const save = (matchId: string, games: number[][]) =>
  asUser(() => one(db, 'select * from public.save_game_scores($1, $2::jsonb)', [matchId, JSON.stringify(games)]));
const report = (matchId: string, games: number[][]) =>
  asUser(() => one(db, 'select * from public.report_score($1, $2::jsonb)', [matchId, JSON.stringify(games)]));

describe('team events', () => {
  it('start as a free draft with one team division: 4 games and a singles tiebreaker', async () => {
    const { t, event } = await teamEvent();
    expect(t).toMatchObject({ team_play: true, simple: true, name: 'New team event' });
    expect(event).toMatchObject({ team_games: ['womens', 'mens', 'mixed', 'mixed'], tiebreaker_to: 21, best_of: 1, pool_match_minutes: 70 });

    // A new division of the event plays the team format; other tournaments' divisions never do.
    const added = await asUser(() =>
      one(db, `insert into public.events (tournament_id, name) values ($1, 'Second') returning team_games, tiebreaker_to`, [t.id]),
    );
    expect(added).toEqual({ team_games: ['womens', 'mens', 'mixed', 'mixed'], tiebreaker_to: 21 });
    await expect(
      asUser(() => db.query(`update public.events set tiebreaker_to = null where id = $1`, [event.id])),
    ).rejects.toThrow(/needs the tiebreaker/);
    // Three games can't tie, so no tiebreaker is needed.
    const three = await asUser(() =>
      one(db, `update public.events set team_games = '{mens,womens,mixed}', tiebreaker_to = null where id = $1 returning team_games`, [event.id]),
    );
    expect(three.team_games).toEqual(['mens', 'womens', 'mixed']);

    // Signs in as another director.
    const { organizationId } = await createOrganization(db);
    const other = await asUser(() => one(db, 'select * from public.new_tournament($1)', [organizationId]));
    const plain = await asUser(() =>
      one(db, `insert into public.events (tournament_id, name, team_games) values ($1, 'X', '{mens}') returning team_games`, [other.id]),
    );
    expect(plain.team_games).toEqual([]);
  });

  it('take rosters with genders, checked in, shown to the public by first name and initial', async () => {
    const { owner, t, eventId } = await teamEvent();
    expect((await addRosters(eventId, [roster('Ace'), roster('Lob')])).n).toBe(2);
    await expect(addRosters(eventId, [{ name: 'Empty', players: [] }], 3)).rejects.toThrow(/between 1 and 16 players/);
    expect((await one(db, 'select count(*)::int as n from public.teams where event_id = $1 and checked_in_at is null', [eventId])).n).toBe(0);

    const staffView = await asUser(() => rows(db, 'select * from public.team_rosters($1)', [t.id]));
    expect(staffView).toHaveLength(8);
    expect(staffView.find((r) => r.last_name === 'Aceman')).toMatchObject({ name: 'Pat Aceman', gender: 'male' });

    // Drafts are private; once published the public sees short names and no genders.
    await actAs(db, null);
    expect(await asRole(db, 'anon', () => rows(db, 'select * from public.team_rosters($1)', [t.id]))).toHaveLength(0);
    await actAs(db, owner);
    await asUser(() => db.query(`select public.set_tournament_status($1, 'registration')`, [t.id]));
    await actAs(db, null);
    const publicView = await asRole(db, 'anon', () => rows(db, 'select * from public.team_rosters($1)', [t.id]));
    expect(publicView.find((r) => r.name === 'Pat A.')).toMatchObject({ first_name: null, last_name: null, gender: null });
  });

  it('save games as they go, then finish when the games decide it', async () => {
    const { eventId } = await teamEvent();
    const m = await liveMatch(eventId, ['Ace', 'Lob']);

    let saved = await save(m.id, [[11, 7]]);
    expect(saved).toMatchObject({ status: 'in_progress', games: [[11, 7]] });
    const board = await one(db, 'select games, team_games, tiebreaker_to, format_text from public.court_board where match_id = $1', [m.id]);
    expect(board).toMatchObject({ games: [[11, 7]], team_games: ['womens', 'mens', 'mixed', 'mixed'], tiebreaker_to: 21 });
    expect(board.format_text).toBe("4 games (women's, men's, mixed, mixed) to 11, win by 2; if tied, a singles tiebreaker to 21");

    // 3-0 still plays the fourth game: every game counts in the standings.
    saved = await save(m.id, [[11, 7], [11, 9], [11, 4]]);
    expect(saved.status).toBe('in_progress');
    await expect(save(m.id, [[11, 7], [11, 9], [11, 4], [5, 11], [21, 15]])).rejects.toThrow(/only when the games are tied/);
    saved = await save(m.id, [[11, 7], [11, 9], [11, 4], [5, 11]]);
    expect(saved).toMatchObject({ status: 'completed', winner_team_id: m.team1_id });
  });

  it('send a 2–2 match to the singles tiebreaker', async () => {
    const { eventId } = await teamEvent();
    const m = await liveMatch(eventId, ['Ace', 'Lob']);
    const tied = [[11, 7], [7, 11], [11, 9], [9, 11]];
    await expect(report(m.id, tied)).rejects.toThrow(/enter the tiebreaker/);
    await expect(report(m.id, tied.slice(0, 3))).rejects.toThrow(/Enter all 4 games/);
    expect((await save(m.id, tied)).status).toBe('in_progress');
    const done = await report(m.id, [...tied, [18, 21]]);
    expect(done).toMatchObject({ status: 'completed', winner_team_id: m.team2_id });
  });

  it('rank by matches, then games won minus lost, leaving the tiebreaker out', async () => {
    const { eventId } = await teamEvent();
    await db.query(`update public.events set format = 'round_robin' where id = $1`, [eventId]);
    await addRosters(eventId, ['Ace', 'Lob', 'Dink'].map(roster));
    await asUser(() => db.query('select public.start_event($1)', [eventId]));
    const teams = Object.fromEntries(
      (await rows(db, 'select id, name from public.teams where event_id = $1', [eventId])).map((r) => [r.name, r.id as string]),
    );
    const matches = await rows(db, 'select * from public.matches where event_id = $1 and not is_bye', [eventId]);
    expect(matches).toHaveLength(3);
    // Everyone goes 1-1. Ace wins 4-0 and loses in the tiebreaker, so it has the best game record;
    // Lob and Dink are even on games, and Dink's points put it ahead.
    const results: Record<string, [string, number[][]]> = {
      'Ace|Lob': ['Ace', [[11, 1], [11, 2], [11, 3], [11, 4]]],
      'Ace|Dink': ['Dink', [[11, 5], [5, 11], [11, 5], [5, 11], [19, 21]]],
      'Dink|Lob': ['Lob', [[3, 11], [11, 9], [9, 11], [9, 11]]],
    };
    for (let round = 0; round < 3; round += 1) {
      const live = await rows(db, `select * from public.matches where event_id = $1 and status in ('assigned', 'in_progress')`, [eventId]);
      for (const m of live) {
        const names = [m.team1_id, m.team2_id].map((id) => Object.keys(teams).find((n) => teams[n] === id)!);
        const key = [...names].sort().join('|');
        const [winner, games] = results[key];
        // Results are written with the alphabetically first team's score first.
        const flipped = names[0] !== [...names].sort()[0];
        const scored = flipped ? games.map(([a, b]) => [b, a]) : games;
        const done = await report(m.id, scored);
        expect(done.winner_team_id).toBe(teams[winner]);
      }
    }
    const table = await rows(db, 'select team_name, wins, losses, games_won, games_lost, points_for, pool_rank from public.standings where event_id = $1 order by pool_rank', [eventId]);
    expect(table.map((r) => [r.team_name, r.wins, r.losses, r.games_won, r.games_lost])).toEqual([
      ['Ace', 1, 1, 6, 2],
      ['Dink', 1, 1, 3, 5],
      ['Lob', 1, 1, 3, 5],
    ]);
    // The tiebreaker's points aren't counted: Ace scored 44 + 32.
    expect(table[0].points_for).toBe(76);
  });

  it('set lineups that fit each game, and clear players who leave the roster', async () => {
    const { eventId } = await teamEvent();
    const m = await liveMatch(eventId, ['Ace', 'Lob']);
    const players = await rows(
      db,
      `select p.id, p.gender, p.last_name from public.team_players tp join public.players p on p.id = tp.player_id
       where tp.team_id = $1 order by p.gender, p.last_name`,
      [m.team1_id],
    );
    const [w1, w2, m1, m2] = players.map((p) => p.id as string); // female first
    const setLineup = (lineup: unknown) =>
      asUser(() => one(db, 'select * from public.set_lineup($1, $2, $3::jsonb)', [m.id, m.team1_id, JSON.stringify(lineup)]));

    await expect(setLineup([[w1, m1]])).rejects.toThrow(/don't fit the game/);
    await expect(setLineup([[w1]])).rejects.toThrow(/needs two players/);
    const set = await setLineup([[w1, w2], [m1, m2], [m1, w1], [m2, w2], [m1, w1, m2, w2]]);
    expect(set.lineups['1']).toHaveLength(5);

    // One of the women leaves the team: she comes out of the lineup.
    const kept = players.filter((p) => p.id !== w1).map((p) => ({ id: p.id, first_name: 'X', last_name: p.last_name, gender: p.gender }));
    await asUser(() => db.query('select public.save_team_roster($1, $2, $3::jsonb)', [m.team1_id, 'Aces', JSON.stringify(kept)]));
    const after = await one(db, 'select lineups from public.matches where id = $1', [m.id]);
    expect(after.lineups['1']).toEqual([[w2], [m1, m2], [m1], [m2, w2], [m1, m2, w2]]);
    expect((await one(db, 'select name from public.teams where id = $1', [m.team1_id])).name).toBe('Aces');
  });

  it('start a match over when it goes back to the queue', async () => {
    const { eventId } = await teamEvent();
    const m = await liveMatch(eventId, ['Ace', 'Lob']);
    await save(m.id, [[11, 7]]);
    await asUser(() => db.query('select public.requeue_match($1, null)', [m.id]));
    const back = await one(db, 'select status, games from public.matches where id = $1', [m.id]);
    expect(back.games).toBeNull();
  });
});
