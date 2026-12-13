-- Team events: club teams play each other in matches made of several
-- doubles games, the format pro team leagues use.
--
-- A team has a roster (usually two men and two women). When two teams meet,
-- the match is a set of games played one after another on the same court:
-- by default women's doubles, men's doubles and two mixed doubles. The team
-- that wins more games wins the match. Tied 2–2, a singles tiebreaker decides
-- it: rally scoring to 21, with each team's players taking turns (a new player
-- every four points).
--
-- A team event is its own kind of tournament (tournaments.team_play), started
-- from "Start a team event". It runs on the same engine as every other
-- tournament: one team-vs-team match takes one court, goes through the same
-- queue, and pools and brackets work as before. Like a Basic tournament it
-- has no registration or payments: the director enters the rosters.
--
-- What changes for a team division (events.team_games not empty):
--   * matches.games holds one [team1, team2] score per game, in the order of
--     team_games, then the tiebreaker's score when one was played;
--   * the winner is whoever won more games, or the tiebreaker
--     (private.team_score_slot);
--   * scores can be saved game by game while the match is on court
--     (save_game_scores), so screens show the match as it goes;
--   * standings count games won and lost, and rank by games after the match
--     record and head-to-head;
--   * lineups say which players play which game (set_lineup).

alter table public.tournaments
  add column team_play boolean not null default false;

alter table public.events
  -- The games of a team match, in order: womens, mens, mixed or open
  -- (doubles, anyone). Empty: not a team division.
  add column team_games text[] not null default '{}'
    constraint events_team_games_check check (
      team_games <@ array['womens', 'mens', 'mixed', 'open']::text[] and cardinality(team_games) <= 9
    ),
  -- The singles tiebreaker, played to this (rally scoring) when the games are
  -- tied. Null: no tiebreaker, so the number of games must be odd.
  add column tiebreaker_to int
    constraint events_tiebreaker_to_check check (tiebreaker_to in (11, 15, 21)),
  add constraint events_team_games_decided check (
    cardinality(team_games) = 0 or cardinality(team_games) % 2 = 1 or tiebreaker_to is not null
  );
grant update (team_games, tiebreaker_to) on public.events to authenticated;

-- Who plays each game: {"1": [[player, player], ...], "2": [...]} by team
-- slot, one list per game in team_games order, then the tiebreaker's playing
-- order. An empty list is a game not set yet.
alter table public.matches add column lineups jsonb;
grant select (lineups) on public.matches to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Divisions of a team event
-- ---------------------------------------------------------------------------

-- Every division of a team event plays the team format, and no other
-- tournament's does. A team division plays one format for every round (no
-- best-of: the games are the match), and its matches take about an hour.
create function private.events_team_format() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not coalesce((select team_play from public.tournaments where id = new.tournament_id), false) then
    new.team_games := '{}';
    new.tiebreaker_to := null;
    return new;
  end if;
  if cardinality(new.team_games) = 0 then
    new.team_games := array['womens', 'mens', 'mixed', 'mixed'];
    new.tiebreaker_to := coalesce(new.tiebreaker_to, 21);
  end if;
  if cardinality(new.team_games) % 2 = 0 and new.tiebreaker_to is null then
    raise exception 'With an even number of games, a tied match needs the tiebreaker' using errcode = '22023';
  end if;
  new.kind := 'doubles';
  new.best_of := 1;
  new.playoff_best_of := null;
  new.round_formats := '[]'::jsonb;
  if tg_op = 'INSERT' then
    new.pool_match_minutes := coalesce(new.pool_match_minutes, 70);
    new.bracket_match_minutes := coalesce(new.bracket_match_minutes, 70);
  elsif (new.team_games is distinct from old.team_games or new.tiebreaker_to is distinct from old.tiebreaker_to)
        and exists (select 1 from public.matches where event_id = new.id and games is not null) then
    raise exception 'Games have been scored, so the team format can''t change' using errcode = '55000';
  end if;
  return new;
end $$;

create trigger events_team_format before insert or update on public.events
  for each row execute function private.events_team_format();

-- "4 games (women's, men's, mixed, mixed) to 11, win by 2; if tied, a singles
-- tiebreaker to 21". Public: match_details runs as the caller.
create function public.describe_team_format(p_games text[], p_games_to int, p_point_cap int, p_tiebreaker_to int)
returns text
language sql immutable set search_path = '' as $$
  select cardinality(p_games) || ' games ('
         || (select string_agg(case g when 'womens' then 'women''s' when 'mens' then 'men''s' else g end, ', ' order by i)
             from unnest(p_games) with ordinality as x(g, i))
         || ') to ' || p_games_to
         || case when p_point_cap = p_games_to then ', win by 1'
                 else ', win by 2' || case when p_point_cap is not null then ', cap ' || p_point_cap else '' end end
         || case when p_tiebreaker_to is not null then '; if tied, a singles tiebreaker to ' || p_tiebreaker_to else '' end
$$;

-- ---------------------------------------------------------------------------
-- Scoring
-- ---------------------------------------------------------------------------

-- A team match's games and the winning slot (1 or 2). Every game is played,
-- even once a team can't be caught: games won count in the standings. The
-- tiebreaker comes last, only when the games are tied. p_partial: games so far
-- are fine and return null until the match is decided.
create function private.team_score_slot(p_games jsonb, p_count int, p_tiebreaker boolean, p_partial boolean)
returns smallint
language plpgsql immutable set search_path = '' as $$
declare
  v_game jsonb;
  v_a int;
  v_b int;
  v_wins1 int := 0;
  v_wins2 int := 0;
  v_number int := 0;
  v_name text;
begin
  if p_games is null or jsonb_typeof(p_games) <> 'array' or (jsonb_array_length(p_games) = 0 and not p_partial) then
    raise exception 'Enter the game scores' using errcode = '22023';
  end if;
  if jsonb_array_length(p_games) > p_count + (case when p_tiebreaker then 1 else 0 end) then
    v_name := case when p_tiebreaker then ' and a tiebreaker' else '' end;
    raise exception 'This match has % games%', p_count, v_name using errcode = '22023';
  end if;

  for v_game in select value from jsonb_array_elements(p_games) loop
    v_number := v_number + 1;
    v_name := case when v_number > p_count then 'The tiebreaker' else 'Game ' || v_number end;
    if jsonb_typeof(v_game) <> 'array' or jsonb_array_length(v_game) <> 2
       or jsonb_typeof(v_game -> 0) <> 'number' or jsonb_typeof(v_game -> 1) <> 'number' then
      raise exception '% must be two scores, like [11, 7]', v_name using errcode = '22023';
    end if;
    v_a := (v_game ->> 0)::int;
    v_b := (v_game ->> 1)::int;
    if v_a < 0 or v_b < 0 or greatest(v_a, v_b) > 99 then
      raise exception '%: %-% isn''t a possible score', v_name, v_a, v_b using errcode = '22023';
    end if;
    if v_a = v_b then
      raise exception '% can''t end tied (%-%)', v_name, v_a, v_b using errcode = '22023';
    end if;
    if v_number > p_count then
      if v_wins1 <> v_wins2 then
        raise exception 'The tiebreaker is played only when the games are tied, not %-%', v_wins1, v_wins2
          using errcode = '22023';
      end if;
      return case when v_a > v_b then 1 else 2 end;
    end if;
    if v_a > v_b then
      v_wins1 := v_wins1 + 1;
    else
      v_wins2 := v_wins2 + 1;
    end if;
  end loop;

  if v_number < p_count then
    if p_partial then
      return null;
    end if;
    raise exception 'Enter all % games (% so far)', p_count, v_number using errcode = '22023';
  end if;
  if v_wins1 = v_wins2 then
    if p_partial then
      return null;
    end if;
    raise exception 'Tied %-% on games: enter the tiebreaker', v_wins1, v_wins2 using errcode = '22023';
  end if;
  return case when v_wins1 > v_wins2 then 1 else 2 end;
end $$;

-- As before (brackets), and team matches by their games. Every way a score
-- goes in (report_score, report_score_by_code, correct_score) comes here.
create or replace function private.score_winner(m public.matches, p_games jsonb) returns uuid
language plpgsql stable set search_path = '' as $$
declare
  e public.events;
  v_best_of int;
  v_slot smallint;
begin
  select * into e from public.events where id = m.event_id;
  if cardinality(e.team_games) > 0 then
    v_slot := private.team_score_slot(p_games, cardinality(e.team_games), e.tiebreaker_to is not null, false);
  else
    select best_of into v_best_of from public.match_details where id = m.id;
    v_slot := private.match_winner_slot(p_games, v_best_of);
  end if;
  if v_slot = 1 then
    return m.team1_id;
  end if;
  return m.team2_id;
end $$;

-- A team match's scores so far, saved while it's on court (whoever may enter
-- its score, by the tournament's score_entry). Once the games decide it (or
-- the tiebreaker is in), the match finishes and frees the court, as
-- report_score does. An empty list clears the games.
create function public.save_game_scores(p_match uuid, p_games jsonb) returns public.matches
language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
  t public.tournaments;
  e public.events;
  v_staff boolean;
  v_slot smallint;
begin
  m := private.lock_match(p_match);
  select * into t from public.tournaments where id = m.tournament_id;
  select * into e from public.events where id = m.event_id;
  if cardinality(e.team_games) = 0 then
    raise exception 'Only team matches are scored game by game' using errcode = '22023';
  end if;
  v_staff := public.is_court_monitor(m.tournament_id);
  if not (v_staff or t.score_entry = 'anyone'
          or (t.score_entry = 'players' and private.plays_in_match(p_match))) then
    if t.score_entry = 'staff' then
      raise exception 'The tournament desk enters scores here. Tell them your score.' using errcode = '42501';
    end if;
    raise exception 'Only players in this match or tournament staff can report its score' using errcode = '42501';
  end if;
  if m.status not in ('assigned', 'in_progress') then
    raise exception 'This match is not on a court, so it can''t be scored' using errcode = '55000';
  end if;

  v_slot := private.team_score_slot(p_games, cardinality(e.team_games), e.tiebreaker_to is not null, true);
  if v_slot is not null then
    perform private.finish_match(p_match, case when v_slot = 1 then m.team1_id else m.team2_id end, p_games, false);
    perform private.auto_assign(m.tournament_id);
  else
    update public.matches
    set games = case when jsonb_array_length(p_games) = 0 then null else p_games end,
        status = 'in_progress',
        started_at = coalesce(started_at, private.clock())
    where id = p_match;
  end if;
  select * into m from public.matches where id = p_match;
  return m;
end $$;
revoke execute on function public.save_game_scores(uuid, jsonb) from public;
grant execute on function public.save_game_scores(uuid, jsonb) to anon, authenticated;

-- A match sent back to the queue starts over: games saved while it was on
-- court go.
create function private.matches_clear_partial_games() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status in ('waiting', 'queued') and old.status in ('assigned', 'in_progress') then
    new.games := null;
  end if;
  return new;
end $$;

create trigger matches_clear_partial_games before update of status on public.matches
  for each row execute function private.matches_clear_partial_games();

-- ---------------------------------------------------------------------------
-- Views
-- ---------------------------------------------------------------------------

-- As before (live_areas), plus a team division's games and tiebreaker, the
-- match's lineups, and the team format in format_text.
create or replace view public.match_details with (security_invoker = true) as
select m.id,
       m.tournament_id,
       m.event_id,
       e.name as event_name,
       e.format as event_format,
       m.stage,
       m.side,
       m.round_key,
       m.pool,
       case when m.pool > 0 then chr(64 + m.pool) end as pool_letter,
       m.round,
       m.position,
       m.label,
       m.wave,
       m.queue_seq,
       m.on_hold,
       m.status,
       m.is_bye,
       m.team1_bye,
       m.team2_bye,
       m.team1_id,
       coalesce(t1.name,
                case when m.team1_bye then 'BYE' end,
                case when m.round_key = 'grand_final' and m.round = 2 then 'Winners-bracket team' end,
                (select 'Winner of ' || f.label from public.matches f
                 where f.winner_to_match_id = m.id and f.winner_to_slot = 1 limit 1),
                (select 'Loser of ' || f.label from public.matches f
                 where f.loser_to_match_id = m.id and f.loser_to_slot = 1 limit 1),
                'Seed ' || m.team1_seed,
                'TBD') as team1_name,
       m.team2_id,
       coalesce(t2.name,
                case when m.team2_bye then 'BYE' end,
                case when m.round_key = 'grand_final' and m.round = 2 then 'Losers-bracket team' end,
                (select 'Winner of ' || f.label from public.matches f
                 where f.winner_to_match_id = m.id and f.winner_to_slot = 2 limit 1),
                (select 'Loser of ' || f.label from public.matches f
                 where f.loser_to_match_id = m.id and f.loser_to_slot = 2 limit 1),
                'Seed ' || m.team2_seed,
                'TBD') as team2_name,
       m.team1_seed,
       m.team2_seed,
       m.court_id,
       c.name as court_name,
       c.stream_url as court_stream_url,
       m.queued_at,
       m.assigned_at,
       m.started_at,
       m.completed_at,
       m.games,
       m.winner_team_id,
       m.forfeit,
       m.winner_to_match_id,
       m.loser_to_match_id,
       f.games_to,
       f.best_of,
       f.point_cap,
       case when cardinality(e.team_games) > 0
            then public.describe_team_format(e.team_games, f.games_to, f.point_cap, e.tiebreaker_to)
            else public.describe_format(f.games_to, f.best_of, f.point_cap) end as format_text,
       m.updated_at,
       e.team_games,
       e.tiebreaker_to,
       m.lineups
from public.matches m
join public.events e on e.id = m.event_id
cross join lateral (
  select coalesce((rf.x ->> 'games_to')::int,
                  case when m.stage = 'bracket' then coalesce(e.playoff_games_to, e.games_to) else e.games_to end) as games_to,
         coalesce((rf.x ->> 'best_of')::int,
                  case when m.stage = 'bracket' then coalesce(e.playoff_best_of, e.best_of) else e.best_of end) as best_of,
         case when rf.x ? 'point_cap' then (rf.x ->> 'point_cap')::int
              when m.stage = 'bracket' then coalesce(e.playoff_point_cap, e.point_cap)
              else e.point_cap end as point_cap
  from (select (select x from jsonb_array_elements(e.round_formats) x where x ->> 'key' = m.round_key limit 1) as x) rf
) f
left join public.teams t1 on t1.id = m.team1_id
left join public.teams t2 on t2.id = m.team2_id
left join public.courts c on c.id = m.court_id;

-- As before (match_tags), plus the games so far, so boards can show a team
-- match as it goes.
create or replace view public.court_board with (security_invoker = true) as
select c.tournament_id,
       c.id as court_id,
       c.name as court_name,
       c.sort_order,
       c.out_of_service,
       c.stream_url,
       md.id as match_id,
       md.status as match_status,
       md.event_id,
       md.event_name,
       md.label,
       md.stage,
       md.team1_id,
       md.team1_name,
       md.team2_id,
       md.team2_name,
       md.assigned_at,
       md.started_at,
       md.assigned_at + make_interval(mins => t.no_show_minutes) as no_show_deadline,
       md.games_to,
       md.best_of,
       md.point_cap,
       md.format_text,
       c.championship_rank,
       md.round_key,
       md.games,
       md.team_games,
       md.tiebreaker_to
from public.courts c
join public.tournaments t on t.id = c.tournament_id
left join public.match_details md on md.court_id = c.id and md.status in ('assigned', 'in_progress')
where c.retired_at is null;

-- As before (standings_speed_and_checkout_hold), plus games won and lost. In
-- a team division they count the team games alone (not the tiebreaker), as
-- do the points, and games won minus lost ranks teams after the match record
-- and head-to-head. Other divisions rank as before.
create or replace view public.standings with (security_invoker = true) as
with played as not materialized (
  select m.tournament_id, m.event_id, m.pool, m.team1_id, m.team2_id, m.winner_team_id,
         cardinality(e.team_games) > 0 as team_play,
         coalesce(g.points1, 0) as points1, coalesce(g.points2, 0) as points2,
         coalesce(g.games1, 0) as games1, coalesce(g.games2, 0) as games2
  from public.matches m
  join public.events e on e.id = m.event_id
  cross join lateral (
    select sum((x ->> 0)::int) as points1, sum((x ->> 1)::int) as points2,
           count(*) filter (where (x ->> 0)::int > (x ->> 1)::int) as games1,
           count(*) filter (where (x ->> 1)::int > (x ->> 0)::int) as games2
    from jsonb_array_elements(coalesce(m.games, '[]'::jsonb)) with ordinality as gs(x, i)
    where cardinality(e.team_games) = 0 or gs.i <= cardinality(e.team_games)
  ) g
  where m.stage = 'pool' and m.status = 'completed'
),
per_team as not materialized (
  select tournament_id, event_id, team1_id as team_id, team2_id as opponent_id, winner_team_id = team1_id as won,
         points1 as points_for, points2 as points_against, games1 as games_won, games2 as games_lost
  from played
  union all
  select tournament_id, event_id, team2_id, team1_id, winner_team_id = team2_id, points2, points1, games2, games1
  from played
),
totals as not materialized (
  select t.id as team_id, t.tournament_id, t.event_id, t.pool, t.name as team_name, t.seed,
         cardinality(e.team_games) > 0 as team_play,
         count(pt.team_id)::int as played,
         (count(*) filter (where pt.won))::int as wins,
         (count(*) filter (where not pt.won))::int as losses,
         coalesce(sum(pt.points_for), 0)::int as points_for,
         coalesce(sum(pt.points_against), 0)::int as points_against,
         coalesce(sum(pt.games_won), 0)::int as games_won,
         coalesce(sum(pt.games_lost), 0)::int as games_lost
  from public.teams t
  join public.events e on e.id = t.event_id
  left join per_team pt on pt.tournament_id = t.tournament_id and pt.event_id = t.event_id and pt.team_id = t.id
  where t.pool is not null and t.withdrawn_at is null
  group by t.id, e.team_games
),
rated as not materialized (
  select *, case when played > 0 then round(wins::numeric / played, 3) else 0 end as win_pct
  from totals
),
head_to_head as not materialized (
  select a.tournament_id, a.event_id, a.team_id, count(*)::int as wins_vs_tied
  from rated a
  join per_team pt on pt.tournament_id = a.tournament_id and pt.event_id = a.event_id and pt.team_id = a.team_id and pt.won
  join rated b on b.tournament_id = a.tournament_id and b.event_id = a.event_id
              and b.team_id = pt.opponent_id and b.win_pct = a.win_pct
  group by a.tournament_id, a.event_id, a.team_id
)
select tt.tournament_id, tt.event_id, tt.pool, chr(64 + tt.pool) as pool_letter,
       tt.team_id, tt.team_name, tt.seed, tt.played, tt.wins, tt.losses, tt.win_pct,
       tt.points_for, tt.points_against, tt.points_for - tt.points_against as point_diff,
       coalesce(h.wins_vs_tied, 0) as wins_vs_tied,
       row_number() over (
         partition by tt.tournament_id, tt.event_id, tt.pool
         order by tt.win_pct desc, coalesce(h.wins_vs_tied, 0) desc,
                  case when tt.team_play then tt.games_won - tt.games_lost else 0 end desc,
                  tt.points_for - tt.points_against desc, tt.points_for desc,
                  tt.seed nulls last, tt.team_name
       )::int as pool_rank,
       tt.games_won,
       tt.games_lost
from rated tt
left join head_to_head h on h.tournament_id = tt.tournament_id and h.event_id = tt.event_id and h.team_id = tt.team_id;

-- ---------------------------------------------------------------------------
-- Team events and rosters
-- ---------------------------------------------------------------------------

-- Signed in: a team event, a draft with one team division, ready for Setup.
-- Free and without registration, like a Basic tournament: the director enters
-- the rosters.
create function public.new_team_event(p_organization uuid default null) returns public.tournaments
language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments;
begin
  t := public.new_simple_tournament(p_organization);
  update public.tournaments
  set team_play = true, name = case when name = 'New tournament' then 'New team event' else name end
  where id = t.id
  returning * into t;
  update public.events
  set name = 'Teams', team_games = array['womens', 'mens', 'mixed', 'mixed'], tiebreaker_to = 21,
      games_to = 11, point_cap = null, playoff_games_to = null, playoff_point_cap = null,
      format = 'pools_to_bracket', pool_count = 1, advance_per_pool = 4, bracket_size = 4, bracket_type = 'single',
      third_place_match = true, pool_match_minutes = 70, bracket_match_minutes = 70,
      gold_match_minutes = null, bronze_match_minutes = null
  where tournament_id = t.id;
  return t;
end $$;
revoke execute on function public.new_team_event(uuid) from public, anon;
grant execute on function public.new_team_event(uuid) to authenticated;

create function private.require_team_event(e public.events) returns void
language plpgsql set search_path = '' as $$
begin
  if cardinality(e.team_games) = 0 then
    raise exception 'Rosters are for team events' using errcode = '22023';
  end if;
end $$;

-- Checks one roster entry ({first_name, last_name, gender}) and returns it
-- tidied: names trimmed, gender male, female or null.
create function private.roster_player(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_first text := left(coalesce(nullif(trim(p ->> 'first_name'), ''), '-'), 100);
  v_last text := left(coalesce(nullif(trim(p ->> 'last_name'), ''), '-'), 100);
  v_gender text := nullif(p ->> 'gender', '');
begin
  if v_first = '-' and v_last = '-' then
    raise exception 'Each player needs a name' using errcode = '22023';
  end if;
  if v_gender is not null and v_gender not in ('male', 'female') then
    raise exception 'Gender is male or female (or left out)' using errcode = '22023';
  end if;
  return jsonb_build_object('first_name', v_first, 'last_name', v_last, 'gender', v_gender);
end $$;

-- Staff: teams with their rosters, all or none. p_teams = [{name, players:
-- [{first_name, last_name, gender}]}], best seed first, seeded from
-- p_first_seed. Players at a team event check in by being entered.
create function public.add_team_rosters(p_event uuid, p_teams jsonb, p_first_seed int) returns int
language plpgsql security definer set search_path = '' as $$
declare
  e public.events;
  v_team jsonb;
  v_player jsonb;
  v_team_id uuid;
  v_seed int := p_first_seed;
begin
  select * into e from public.events where id = p_event;
  if not found then
    raise exception 'Division not found' using errcode = 'P0002';
  end if;
  perform private.require_staff(e.tournament_id);
  perform private.require_team_event(e);
  if jsonb_typeof(p_teams) is distinct from 'array' or jsonb_array_length(p_teams) not between 1 and 128 then
    raise exception 'Add between 1 and 128 teams at a time' using errcode = '22023';
  end if;
  for v_team in select value from jsonb_array_elements(p_teams) loop
    if length(trim(coalesce(v_team ->> 'name', ''))) not between 1 and 200 then
      raise exception 'Each team needs a name' using errcode = '22023';
    end if;
    if jsonb_typeof(v_team -> 'players') is distinct from 'array' or jsonb_array_length(v_team -> 'players') not between 1 and 16 then
      raise exception '%: list between 1 and 16 players', trim(v_team ->> 'name') using errcode = '22023';
    end if;
    insert into public.teams (event_id, name, seed)
    values (p_event, trim(v_team ->> 'name'), v_seed)
    returning id into v_team_id;
    for v_player in select private.roster_player(value) from jsonb_array_elements(v_team -> 'players') loop
      with p as (
        insert into public.players (first_name, last_name, gender)
        values (v_player ->> 'first_name', v_player ->> 'last_name', v_player ->> 'gender')
        returning id
      )
      insert into public.team_players (team_id, player_id) select v_team_id, p.id from p;
    end loop;
    v_seed := v_seed + 1;
  end loop;
  return jsonb_array_length(p_teams);
end $$;
revoke execute on function public.add_team_rosters(uuid, jsonb, int) from public, anon;
grant execute on function public.add_team_rosters(uuid, jsonb, int) to authenticated;

-- Staff: a team's name and roster as given. p_players = [{id?, first_name,
-- last_name, gender}]: listed players with an id are updated (unless they
-- have their own account), new ones added, and anyone left out comes off the
-- team (and out of its lineups for matches not played yet).
create function public.save_team_roster(p_team uuid, p_name text, p_players jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  tm public.teams;
  e public.events;
  v_player jsonb;
  v_clean jsonb;
  v_id uuid;
  v_keep uuid[] := '{}';
begin
  select * into tm from public.teams where id = p_team;
  if not found then
    raise exception 'Team not found' using errcode = 'P0002';
  end if;
  select * into e from public.events where id = tm.event_id;
  perform private.require_staff(e.tournament_id);
  perform private.require_team_event(e);
  if length(trim(coalesce(p_name, ''))) not between 1 and 200 then
    raise exception 'The team needs a name' using errcode = '22023';
  end if;
  if jsonb_typeof(p_players) is distinct from 'array' or jsonb_array_length(p_players) not between 1 and 16 then
    raise exception 'List between 1 and 16 players' using errcode = '22023';
  end if;

  update public.teams set name = trim(p_name) where id = p_team;
  for v_player in select value from jsonb_array_elements(p_players) loop
    v_clean := private.roster_player(v_player);
    v_id := nullif(v_player ->> 'id', '')::uuid;
    if v_id is not null then
      if not exists (select 1 from public.team_players where team_id = p_team and player_id = v_id) then
        raise exception 'A player listed isn''t on this team' using errcode = '22023';
      end if;
      update public.players
      set first_name = v_clean ->> 'first_name', last_name = v_clean ->> 'last_name', gender = v_clean ->> 'gender'
      where id = v_id and user_id is null;
    else
      insert into public.players (first_name, last_name, gender)
      values (v_clean ->> 'first_name', v_clean ->> 'last_name', v_clean ->> 'gender')
      returning id into v_id;
      insert into public.team_players (team_id, player_id) values (p_team, v_id);
    end if;
    v_keep := v_keep || v_id;
  end loop;

  delete from public.team_players where team_id = p_team and player_id <> all (v_keep);
  -- Lineups of matches still to finish can't name players who left.
  update public.matches m
  set lineups = jsonb_set(m.lineups, array[s.slot],
                          (select coalesce(jsonb_agg(
                                    (select coalesce(jsonb_agg(p), '[]'::jsonb) from jsonb_array_elements(game) p
                                     where (p #>> '{}')::uuid = any (v_keep))
                                    order by gi), '[]'::jsonb)
                           from jsonb_array_elements(m.lineups -> s.slot) with ordinality as g(game, gi)))
  from (values ('1'), ('2')) as s(slot)
  where m.event_id = tm.event_id and m.status <> 'completed' and m.lineups ? s.slot
    and case s.slot when '1' then m.team1_id else m.team2_id end = p_team;
end $$;
revoke execute on function public.save_team_roster(uuid, text, jsonb) from public, anon;
grant execute on function public.save_team_roster(uuid, text, jsonb) to authenticated;

-- Everyone who can see a team event: its rosters. The public sees first names
-- and last initials ("Pat D."), as on the partner list; staff see full names
-- and genders, to edit rosters and set lineups.
create function public.team_rosters(p_tournament uuid)
returns table (team_id uuid, player_id uuid, name text, first_name text, last_name text, gender text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_staff boolean := public.is_tournament_staff(p_tournament);
begin
  if not exists (
    select 1 from public.tournaments t
    where t.id = p_tournament and t.team_play
      and (v_staff or (t.status not in ('draft', 'cancelled') and t.archived_at is null))
  ) then
    return;
  end if;
  return query
  select tm.id, p.id,
         case when p.first_name = '-' then p.last_name
              when p.last_name = '-' then p.first_name
              when v_staff then p.first_name || ' ' || p.last_name
              else p.first_name || ' ' || left(p.last_name, 1) || '.' end,
         case when v_staff then p.first_name end,
         case when v_staff then p.last_name end,
         case when v_staff then p.gender end
  from public.teams tm
  join public.team_players tp on tp.team_id = tm.id
  join public.players p on p.id = tp.player_id
  where tm.tournament_id = p_tournament
  order by tm.id, p.gender nulls last, p.last_name, p.first_name;
end $$;
grant execute on function public.team_rosters(uuid) to anon, authenticated;

-- Staff: who plays which game for one team in a match. p_lineup: one list per
-- game in team_games order (two players, or empty for not set yet), then
-- optionally the tiebreaker's playing order. Players must be on the team, and
-- in a women's or men's game (one of each in mixed) when their gender is
-- known. Null clears the team's lineup.
create function public.set_lineup(p_match uuid, p_team uuid, p_lineup jsonb) returns public.matches
language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
  e public.events;
  v_slot text;
  v_count int;
  v_game jsonb;
  v_index int := 0;
  v_ids uuid[];
  v_kind text;
  v_men int;
  v_women int;
  v_label text;
begin
  m := private.lock_match(p_match);
  perform private.require_staff(m.tournament_id);
  select * into e from public.events where id = m.event_id;
  if cardinality(e.team_games) = 0 then
    raise exception 'Lineups are for team matches' using errcode = '22023';
  end if;
  if p_team is null or p_team not in (m.team1_id, m.team2_id) then
    raise exception 'That team isn''t in this match' using errcode = '22023';
  end if;
  v_slot := case when p_team = m.team1_id then '1' else '2' end;

  if p_lineup is null or jsonb_typeof(p_lineup) = 'null' then
    update public.matches set lineups = nullif(coalesce(lineups, '{}'::jsonb) - v_slot, '{}'::jsonb)
    where id = p_match returning * into m;
    return m;
  end if;
  v_count := cardinality(e.team_games);
  if jsonb_typeof(p_lineup) <> 'array'
     or jsonb_array_length(p_lineup) > v_count + (case when e.tiebreaker_to is not null then 1 else 0 end) then
    raise exception 'A lineup has one list of players per game' using errcode = '22023';
  end if;

  for v_game in select value from jsonb_array_elements(p_lineup) loop
    v_index := v_index + 1;
    if jsonb_typeof(v_game) <> 'array' then
      raise exception 'A lineup has one list of players per game' using errcode = '22023';
    end if;
    select coalesce(array_agg((x #>> '{}')::uuid), '{}') into v_ids from jsonb_array_elements(v_game) x;
    if cardinality(v_ids) <> (select count(distinct u) from unnest(v_ids) u) then
      raise exception 'A player is listed twice in the same game' using errcode = '22023';
    end if;
    if exists (select 1 from unnest(v_ids) u
               where not exists (select 1 from public.team_players tp where tp.team_id = p_team and tp.player_id = u)) then
      raise exception 'Everyone in a lineup must be on the team' using errcode = '22023';
    end if;
    if v_index > v_count then
      continue; -- the tiebreaker's order: any of the team's players
    end if;
    v_kind := e.team_games[v_index];
    v_label := 'Game ' || v_index || ' (' || case v_kind when 'womens' then 'women''s' when 'mens' then 'men''s' else v_kind end || ')';
    if cardinality(v_ids) not in (0, 2) then
      raise exception '% needs two players', v_label using errcode = '22023';
    end if;
    select count(*) filter (where gender = 'male'), count(*) filter (where gender = 'female')
    into v_men, v_women
    from public.players where id = any (v_ids);
    if (v_kind = 'womens' and v_men > 0) or (v_kind = 'mens' and v_women > 0) or (v_kind = 'mixed' and (v_men > 1 or v_women > 1)) then
      raise exception '%: the players don''t fit the game', v_label using errcode = '22023';
    end if;
  end loop;

  update public.matches
  set lineups = coalesce(lineups, '{}'::jsonb) || jsonb_build_object(v_slot, p_lineup)
  where id = p_match
  returning * into m;
  return m;
end $$;
revoke execute on function public.set_lineup(uuid, uuid, jsonb) from public, anon;
grant execute on function public.set_lineup(uuid, uuid, jsonb) to authenticated;

-- Practice tournaments: teams of two men and two women with made-up names, to
-- try a team event without real players.
create function public.add_mock_rosters(p_event uuid, p_count int default 4) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_teams text[] := string_to_array(
    'Aces,Kitchen Kings,Dink Dynasty,Net Rushers,Third Shot Crew,Lob City,Spin Doctors,Erne Express,'
    'Soft Hands,Drop Zone,Baseline Bandits,Volley Llamas,Smash Brothers,Pickle Jar,Rally Cats,Sidespin Society', ',');
  v_men text[] := string_to_array('Alex Sam Jordan Casey Riley Drew Quinn Parker Reese Blake Pat Lee Marcus Ben Omar Luis', ' ');
  v_women text[] := string_to_array('Morgan Taylor Jamie Avery Rowan Skyler Jo Kim Ana Maya Grace Nina Rosa Leah Tess Ivy', ' ');
  v_last text[] := string_to_array(
    'Davis Lee Park Cho Nguyen Ruiz Patel Kim Shah Brooks Reed Hayes Ortiz Price Bell Ward Foster Hughes Myers '
    'Long Ross Perry Powell Butler Barnes Fisher Henry Graham Wallace West Cole Ellis Ford Marsh Owens Gibbs', ' ');
  e public.events;
  v_seed int;
  v_used int;
  v_team uuid;
  v_player uuid;
  v_gender text;
  i int;
  j int;
begin
  select * into e from public.events where id = p_event;
  if not found then
    raise exception 'Division not found' using errcode = 'P0002';
  end if;
  perform private.require_staff(e.tournament_id);
  perform private.require_team_event(e);
  if not (select is_demo from public.tournaments where id = e.tournament_id) then
    raise exception 'Mock players are only for practice tournaments' using errcode = '55000';
  end if;
  if p_count not between 1 and 16 then
    raise exception 'Add between 1 and 16 at a time' using errcode = '22023';
  end if;
  select coalesce(max(seed), 0), count(*) into v_seed, v_used from public.teams where event_id = p_event;

  for i in 1 .. p_count loop
    v_seed := v_seed + 1;
    insert into public.teams (event_id, name, seed)
    values (p_event,
            v_teams[1 + (v_used + i - 1) % cardinality(v_teams)]
            || case when v_used + i > cardinality(v_teams) then ' ' || ((v_used + i - 1) / cardinality(v_teams) + 1) else '' end,
            v_seed)
    returning id into v_team;
    for j in 1 .. 4 loop
      v_gender := case when j <= 2 then 'male' else 'female' end;
      insert into public.players (first_name, last_name, gender, self_rating)
      values (case when v_gender = 'male' then v_men[1 + floor(random() * cardinality(v_men))::int]
                   else v_women[1 + floor(random() * cardinality(v_women))::int] end,
              v_last[1 + floor(random() * cardinality(v_last))::int],
              v_gender,
              round((3.0 + random() * 1.5)::numeric, 2))
      returning id into v_player;
      insert into public.team_players (team_id, player_id) values (v_team, v_player);
    end loop;
  end loop;
  return p_count;
end $$;
revoke execute on function public.add_mock_rosters(uuid, int) from public, anon;
grant execute on function public.add_mock_rosters(uuid, int) to authenticated;
