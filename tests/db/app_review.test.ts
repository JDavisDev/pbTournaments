import { beforeEach, describe, expect, it } from "vitest";
import {
  type Db,
  actAs,
  asRole,
  createDb,
  one,
  rows,
  signInAs,
} from "./harness";

let db: Db;
beforeEach(async () => {
  db = await createDb();
});

const EMAIL = "review@courtsidetournaments.com";
const reset = async () =>
  (await one(db, "select private.reset_review_tournament() as id")).id as
    string | null;

describe("app review tournament", () => {
  it("waits for the review account", async () => {
    expect(await reset()).toBeNull();
  });

  it("puts the review account on a court in today’s practice tournament, as a player", async () => {
    const user = await signInAs(db, EMAIL);
    await db.query(
      `insert into public.players (user_id, first_name, last_name, email) values ($1, 'Riley', 'Review', $2)`,
      [user, EMAIL],
    );
    await actAs(db, null);
    const id = await reset();
    expect(id).toBeTruthy();

    const t = await one(db, "select * from public.tournaments where id = $1", [
      id,
    ]);
    expect(t).toMatchObject({
      name: "App Review Open",
      is_demo: true,
      status: "live",
    });
    const today = (
      await one(
        db,
        `select (now() at time zone 'America/New_York')::date::text as d`,
      )
    ).d;
    expect(t.starts_on.toISOString().slice(0, 10)).toBe(today);

    await actAs(db, user);
    await asRole(db, "authenticated", async () => {
      const regs = await rows(db, "select * from public.my_registrations()");
      expect(regs.map((r) => r.tournament_id)).toEqual([id]);
      const teams = await rows(db, "select * from public.my_teams($1) as id", [
        id,
      ]);
      expect(teams).toHaveLength(1);
      const called = await rows(
        db,
        `select * from public.match_details where tournament_id = $1 and status in ('assigned', 'in_progress') and $2 in (team1_id, team2_id)`,
        [id, teams[0].id],
      );
      expect(called).toHaveLength(1);
      expect(called[0].team1_name).toMatch(/^Review\//);
      expect(
        (await one(db, "select public.is_tournament_staff($1) as staff", [id]))
          .staff,
      ).toBe(false);
      // The reviewer can score it.
      await db.query(`select public.report_score($1, '[[11, 6]]'::jsonb)`, [
        called[0].id,
      ]);
    });
    expect(
      (
        await one(
          db,
          "select count(*)::int as n from public.notifications where tournament_id = $1 and player_id in (select id from public.players where user_id = $2)",
          [id, user],
        )
      ).n,
    ).toBe(0);

    // The next day's replaces it.
    await actAs(db, null);
    const next = await reset();
    expect(next).not.toBe(id);
    expect(
      await rows(db, "select id from public.tournaments where id = $1", [id]),
    ).toHaveLength(0);
  });

  it("keeps the courts’ times recent", async () => {
    await signInAs(db, EMAIL);
    await actAs(db, null);
    const id = await reset();
    const on = `tournament_id = $1 and status in ('assigned', 'in_progress')`;
    await db.query(
      `update public.matches set assigned_at = now() - interval '5 hours', started_at = now() - interval '5 hours' where ${on}`,
      [id],
    );
    await db.query("select private.freshen_review_tournament()");
    const t = await one(
      db,
      `select min(assigned_at) as called, min(started_at) as started, bool_and(started_at >= assigned_at) as ordered from public.matches where ${on}`,
      [id],
    );
    expect(Date.now() - new Date(t.called).getTime()).toBeLessThan(21 * 60_000);
    expect(Date.now() - new Date(t.started).getTime()).toBeLessThan(
      21 * 60_000,
    );
    expect(t.ordered).toBe(true);
  });
});
