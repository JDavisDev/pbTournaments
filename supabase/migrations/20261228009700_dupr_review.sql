-- What DUPR's integration review asks for (docs/dupr-review.md):
--
--  * DUPR+ divisions (events.dupr_plus): only DUPR+ members may enter or play.
--  * A connected player DUPR has restricted (no BASIC_L1) can't enter any
--    division whose results go to DUPR.
--  * DUPR IDs and DUPR ratings come only from a player's DUPR login. Staff
--    can't type or paste them; practice tournaments keep made-up ones.
--  * DUPR's rating webhook keeps connected players' ratings current.
--  * Send to DUPR uses each player's connection as it is now, updates and
--    removes matches in DUPR, and holds back a match with a disputed score.
--  * Players report a wrong score in a finished match (match_disputes).

-- ---------------------------------------------------------------------------
-- A player's DUPR connection
-- ---------------------------------------------------------------------------

-- When DUPR's rating webhook was turned on for this player.
alter table public.dupr_links add column subscribed_at timestamptz;

-- The DUPR connection of a player row: the account it belongs to, or the
-- account with its (confirmed) email. Someone who connects DUPR after
-- registering counts from then on.
create function private.dupr_link_for(p_user uuid, p_email text) returns public.dupr_links
language sql stable security definer set search_path = '' as $$
  select l from public.dupr_links l
  where l.user_id = p_user
     or l.user_id = (select u.id from auth.users u
                     where lower(u.email) = lower(p_email) and private.email_confirmed(u) limit 1)
  order by (l.user_id is not distinct from p_user) desc
  limit 1
$$;

create or replace function public.dupr_save_link(
  p_user uuid,
  p_dupr_id text,
  p_doubles numeric,
  p_singles numeric,
  p_entitlements text[],
  p_access_token text default null,
  p_refresh_token text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id text := upper(trim(p_dupr_id));
  l public.dupr_links;
begin
  if v_id is null or v_id = '' then
    raise exception 'DUPR didn’t return a DUPR ID' using errcode = '22023';
  end if;
  -- The same DUPR account on another login: the newest login has it now.
  update public.players p set dupr_id = null, dupr_doubles = null, dupr_singles = null, dupr_verified_at = null
  from public.dupr_links o
  where o.dupr_id = v_id and o.user_id <> p_user and p.user_id = o.user_id and p.dupr_verified_at is not null;
  delete from public.dupr_links where dupr_id = v_id and user_id <> p_user;

  insert into public.dupr_links as d (user_id, dupr_id, doubles, singles, entitlements)
  values (p_user, v_id, p_doubles, p_singles, coalesce(p_entitlements, '{}'))
  on conflict (user_id) do update
  set dupr_id = excluded.dupr_id, doubles = excluded.doubles, singles = excluded.singles,
      entitlements = excluded.entitlements, checked_at = now(),
      subscribed_at = case when d.dupr_id = excluded.dupr_id then d.subscribed_at end,
      connected_at = case when d.dupr_id = excluded.dupr_id then d.connected_at else now() end
  returning * into l;

  if p_access_token is not null then
    insert into private.dupr_tokens as k (user_id, access_token, refresh_token)
    values (p_user, p_access_token, p_refresh_token)
    on conflict (user_id) do update
    set access_token = excluded.access_token, refresh_token = coalesce(excluded.refresh_token, k.refresh_token),
        updated_at = now();
  end if;

  -- Their profile (if they've saved one) shows the official rating.
  update public.players
  set dupr_id = l.dupr_id, dupr_doubles = l.doubles, dupr_singles = l.singles, dupr_verified_at = l.connected_at
  where user_id = p_user;
  return private.dupr_link_json(l);
end $$;

create or replace function public.dupr_tokens_for(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('dupr_id', l.dupr_id, 'access_token', k.access_token, 'refresh_token', k.refresh_token,
                            'subscribed', l.subscribed_at is not null)
  from public.dupr_links l join private.dupr_tokens k on k.user_id = l.user_id
  where l.user_id = p_user
$$;

-- Server only: whether DUPR's webhook is on for this player.
create function public.dupr_set_subscribed(p_user uuid, p_on boolean) returns void
language sql security definer set search_path = '' as $$
  update public.dupr_links set subscribed_at = case when p_on then now() end where user_id = p_user
$$;
revoke execute on function public.dupr_set_subscribed(uuid, boolean) from public, anon, authenticated;
grant execute on function public.dupr_set_subscribed(uuid, boolean) to service_role;

-- Server only: a rating DUPR says has changed. False when nobody here has
-- that DUPR account connected. The profile shows it at once; a tournament's
-- copy waits for Refresh DUPR ratings, so nobody's division changes on its own.
-- (checked_at stays: it's also when the entitlements were last fetched.)
create function public.dupr_save_rating(p_dupr_id text, p_doubles numeric, p_singles numeric) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  l public.dupr_links;
begin
  update public.dupr_links set doubles = p_doubles, singles = p_singles
  where dupr_id = upper(trim(p_dupr_id))
  returning * into l;
  if l.user_id is null then
    return false;
  end if;
  update public.players set dupr_doubles = l.doubles, dupr_singles = l.singles
  where user_id = l.user_id and dupr_verified_at is not null;
  return true;
end $$;
revoke execute on function public.dupr_save_rating(text, numeric, numeric) from public, anon, authenticated;
grant execute on function public.dupr_save_rating(text, numeric, numeric) to service_role;

-- ---------------------------------------------------------------------------
-- DUPR IDs and ratings are never typed
-- ---------------------------------------------------------------------------

revoke update (dupr_id, dupr_doubles, dupr_singles, rating_checked_at) on public.players from authenticated;

-- Made-up ratings, for practice tournaments only. Real ones come from DUPR
-- (dupr_save_refresh, by the server).
alter function public.import_dupr_ratings(uuid, jsonb) rename to import_practice_ratings;
alter function public.import_practice_ratings(uuid, jsonb) set schema private;
create function public.import_dupr_ratings(p_tournament uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff(p_tournament);
  if not (select t.is_demo from public.tournaments t where t.id = p_tournament) then
    raise exception 'DUPR ratings come from DUPR: use Refresh DUPR ratings' using errcode = '42501';
  end if;
  return private.import_practice_ratings(p_tournament, p_rows);
end $$;
revoke execute on function public.import_dupr_ratings(uuid, jsonb) from public, anon;
grant execute on function public.import_dupr_ratings(uuid, jsonb) to authenticated;

-- Server only: everyone in a tournament, with the DUPR ID they connected.
create function public.dupr_refresh_players(p_tournament uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'player_id', p.id, 'name', p.first_name || ' ' || p.last_name, 'dupr_id', (x.l).dupr_id
         ) order by p.last_name, p.first_name), '[]'::jsonb)
  from public.players p
  cross join lateral (select private.dupr_link_for(p.user_id, p.email) as l) x
  where p.id in (
    select tp.player_id from public.team_players tp
    join public.teams tm on tm.id = tp.team_id
    where tm.tournament_id = p_tournament and tm.withdrawn_at is null
    union
    select r.player_id from public.registrations r
    where r.tournament_id = p_tournament and r.status in ('paid', 'waitlisted', 'pending')
  )
$$;
revoke execute on function public.dupr_refresh_players(uuid) from public, anon, authenticated;
grant execute on function public.dupr_refresh_players(uuid) to service_role;

-- Server only: DUPR's current ratings for players in a tournament.
-- p_rows: [{player_id, dupr_id, doubles, singles}], null for not rated.
create function public.dupr_save_refresh(p_tournament uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_updated int;
  v_changes jsonb;
begin
  with x as (
    select r.player_id, upper(r.dupr_id) as dupr_id, r.doubles, r.singles
    from jsonb_to_recordset(p_rows) as r(player_id uuid, dupr_id text, doubles numeric, singles numeric)
    where r.player_id in (select (p ->> 'player_id')::uuid from jsonb_array_elements(public.dupr_refresh_players(p_tournament)) p)
  ),
  before as (
    select p.id, p.first_name || ' ' || p.last_name as name, p.dupr_doubles, p.dupr_singles
    from public.players p where p.id in (select x.player_id from x)
  ),
  updated as (
    update public.players p
    set dupr_id = x.dupr_id, dupr_doubles = x.doubles, dupr_singles = x.singles,
        dupr_verified_at = coalesce(p.dupr_verified_at, now()), rating_checked_at = now()
    from x where p.id = x.player_id
    returning p.id, p.dupr_doubles, p.dupr_singles
  )
  select (select count(*) from updated),
         (select jsonb_agg(jsonb_build_object(
                   'player_id', u.id, 'name', b.name,
                   'doubles_from', b.dupr_doubles, 'doubles_to', u.dupr_doubles,
                   'singles_from', b.dupr_singles, 'singles_to', u.dupr_singles) order by b.name)
          from updated u join before b on b.id = u.id
          where u.dupr_doubles is distinct from b.dupr_doubles or u.dupr_singles is distinct from b.dupr_singles)
  into v_updated, v_changes;
  if v_updated > 0 then
    update public.tournaments set ratings_refreshed_at = now() where id = p_tournament;
  end if;
  return jsonb_build_object('updated', v_updated, 'unknown', '[]'::jsonb, 'changes', coalesce(v_changes, '[]'::jsonb));
end $$;
revoke execute on function public.dupr_save_refresh(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.dupr_save_refresh(uuid, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- DUPR+ divisions
-- ---------------------------------------------------------------------------

alter table public.events add column dupr_plus boolean not null default false;
grant update (dupr_plus) on public.events to authenticated;

-- DUPR+ only makes sense where results go to DUPR, and needs a connection.
create function private.events_dupr_plus() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.dupr_plus := new.dupr_plus and new.dupr_rated;
  new.require_dupr_id := new.require_dupr_id or new.dupr_plus;
  return new;
end $$;
create trigger events_dupr_plus before insert or update of dupr_plus, dupr_rated, require_dupr_id on public.events
  for each row execute function private.events_dupr_plus();

-- As before (dupr_login), plus: DUPR+ divisions, and a restricted player
-- can't enter any division whose results go to DUPR.
create or replace function private.dupr_gate(p_entries jsonb, l public.dupr_links, p_self boolean) returns void
language plpgsql stable set search_path = '' as $$
declare
  e public.events;
begin
  for e in
    select * from public.events ev
    where (ev.require_dupr_id or ev.dupr_rated)
      and ev.id in (select (x ->> 'event_id')::uuid from jsonb_array_elements(coalesce(p_entries, '[]')) x)
    order by ev.sort_order
  loop
    if l.user_id is null then
      if not e.require_dupr_id then
        continue;
      elsif p_self then
        raise exception '% needs a DUPR account. Connect DUPR, then register.', e.name using errcode = '42501';
      end if;
      raise exception '% needs a DUPR account, and this player hasn’t connected one. They can connect DUPR on their profile.', e.name
        using errcode = '42501';
    end if;
    if not ('BASIC_L1' = any (l.entitlements)) then
      raise exception 'DUPR has restricted % from rated play, so % can’t be entered.',
        case when p_self then 'your account' else 'this player' end, e.name using errcode = '42501';
    end if;
    if e.dupr_plus and not ('PREMIUM_L1' = any (l.entitlements)) then
      raise exception '% is for DUPR+ members, and % DUPR+.', e.name,
        case when p_self then 'your DUPR account doesn’t have' else 'this player doesn’t have' end using errcode = '42501';
    end if;
  end loop;
end $$;

-- The DUPR ID that counts for a division: the connected one, or in a practice
-- tournament the made-up one. Only looked up where the division needs it.
create function private.division_dupr_id(e public.events, t public.tournaments, p public.players) returns text
language sql stable set search_path = '' as $$
  select case when not e.require_dupr_id then null
              when t.is_demo then p.dupr_id
              else (private.dupr_link_for(p.user_id, p.email)).dupr_id end
$$;

-- What DUPR's rules say about a player in a division, or null.
create function private.dupr_problem(e public.events, t public.tournaments, p_user uuid, p_email text) returns text
language plpgsql stable set search_path = '' as $$
declare
  l public.dupr_links;
begin
  if t.is_demo or not e.require_dupr_id then
    return null;
  end if;
  l := private.dupr_link_for(p_user, p_email);
  if l.user_id is null then
    return 'needs a connected DUPR account';
  elsif not ('BASIC_L1' = any (l.entitlements)) then
    return 'restricted by DUPR from rated play';
  elsif e.dupr_plus and not ('PREMIUM_L1' = any (l.entitlements)) then
    return 'needs DUPR+';
  end if;
  return null;
end $$;

create or replace function private.entry_problem(
  e public.events,
  t public.tournaments,
  p_gender text,
  p_birth_date date,
  p_dupr_doubles numeric,
  p_dupr_singles numeric,
  p_self_rating numeric,
  p_dupr_id text default null
) returns text
language plpgsql stable set search_path = '' as $$
declare
  v_on date;
  v_age int;
  v_rating numeric;
  v_low numeric;
  v_high numeric;
begin
  if e.gender = 'mens' and p_gender is distinct from 'male' then
    return 'is for men';
  elsif e.gender = 'womens' and p_gender is distinct from 'female' then
    return 'is for women';
  elsif e.gender = 'mixed' and p_gender is null then
    return 'needs your gender (mixed doubles is one man and one woman)';
  end if;

  if e.min_age is not null or e.max_age is not null then
    if p_birth_date is null then
      return 'needs your date of birth';
    end if;
    v_on := case when e.age_basis = 'year_end'
                 then make_date(extract(year from t.starts_on)::int, 12, 31)
                 else t.starts_on end;
    v_age := extract(year from age(v_on, p_birth_date))::int;
    if v_age < coalesce(e.min_age, 0) or v_age > coalesce(e.max_age, 200) then
      return case
        when e.max_age is null then format('is for ages %s and up', e.min_age)
        when e.min_age is null then format('is for ages %s and under', e.max_age)
        else format('is for ages %s to %s', e.min_age, e.max_age)
      end;
    end if;
  end if;

  if e.require_dupr_id and nullif(trim(p_dupr_id), '') is null then
    return 'needs a connected DUPR account';
  end if;

  if e.skill_rule <> 'open' then
    v_rating := case when e.kind = 'singles' then p_dupr_singles else p_dupr_doubles end;
    if v_rating is null and e.rating_source = 'dupr_or_self' then
      v_rating := p_self_rating;
    end if;
    if v_rating is null then
      return case when e.rating_source = 'dupr' then 'needs your DUPR rating' else 'needs your rating' end;
    end if;
    v_low := case when e.skill_rule in ('only', 'and_above', 'range') then e.skill_level end;
    v_high := case e.skill_rule
                when 'only' then e.skill_level + 0.5
                when 'and_under' then e.skill_level + 0.5
                when 'range' then e.skill_level_to + 0.5
              end;
    -- rating_tolerance lets players just over the top in (e.g. 0.25: a
    -- 4.20 may play 3.5–4.0); play_up_limit caps how far below the bottom a
    -- player may play up.
    if v_high is not null and v_rating >= v_high + e.rating_tolerance then
      return format('is for players rated under %s', v_high + e.rating_tolerance);
    end if;
    if v_low is not null and v_rating < v_low then
      if not e.allow_play_up then
        return format('is for players rated %s and up', v_low);
      elsif e.play_up_limit is not null and v_rating < v_low - e.play_up_limit then
        return format('lets players rated %s and up play up', v_low - e.play_up_limit);
      end if;
    end if;
  end if;
  return null;
end $$;

create or replace function private.team_problems(p_team uuid, p_event public.events, p_tournament public.tournaments) returns text[]
language sql stable set search_path = '' as $$
  with members as (
    select p.first_name, p.last_name, p.gender, p.birth_date, p.dupr_doubles, p.dupr_singles, p.self_rating,
           private.division_dupr_id(p_event, p_tournament, p) as dupr_id,
           private.dupr_problem(p_event, p_tournament, p.user_id, p.email) as dupr_problem,
           -- Without a DUPR rating, the self rating counts where the division takes one.
           coalesce(case when p_event.kind = 'singles' then p.dupr_singles else p.dupr_doubles end,
                    case when p_event.rating_source = 'dupr_or_self' then p.self_rating end) as rating,
           extract(year from age(
             case when p_event.age_basis = 'year_end'
                  then make_date(extract(year from p_tournament.starts_on)::int, 12, 31) else p_tournament.starts_on end,
             p.birth_date))::int as age
    from public.team_players tp
    join public.players p on p.id = tp.player_id
    where tp.team_id = p_team
  ),
  player_problems as (
    select m.first_name || ' ' || m.last_name || ': ' || coalesce(private.entry_problem(
             p_event, p_tournament, m.gender, m.birth_date, m.dupr_doubles, m.dupr_singles, m.self_rating, m.dupr_id
           ), m.dupr_problem) as problem
    from members m
  ),
  totals as (
    select count(*)::int as players,
           sum(m.rating) as rating_sum, count(m.rating)::int as rated,
           sum(m.age) as age_sum, count(m.age)::int as aged,
           count(*) filter (where m.gender = 'male')::int as men,
           count(*) filter (where m.gender = 'female')::int as women
    from members m
  )
  select array_remove(array_cat(
           coalesce((select array_agg(pp.problem order by pp.problem) from player_problems pp where pp.problem is not null), '{}'),
           array[
             case when p_event.team_rating_max is not null and tm.rated = tm.players
                       and tm.rating_sum >= p_event.team_rating_max
                  then format('Team rating %s is over the %s limit', round(tm.rating_sum, 2), p_event.team_rating_max) end,
             case when p_event.team_rating_max is not null and tm.rated < tm.players
                  then 'Team rating can''t be checked: a player has no rating' end,
             case when p_event.team_age_min is not null and tm.aged = tm.players
                       and tm.age_sum < p_event.team_age_min
                  then format('Combined age %s is under %s', tm.age_sum, p_event.team_age_min) end,
             case when p_event.team_age_min is not null and tm.aged < tm.players
                  then 'Combined age can''t be checked: a birth date is missing' end,
             case when p_event.gender = 'mixed' and tm.players = 2 and not (tm.men = 1 and tm.women = 1)
                  then 'Mixed doubles needs one man and one woman' end
           ]), null)
  from totals tm
$$;

create or replace function public.entry_eligibility(p_tournament uuid)
returns table (registration_id uuid, event_id uuid, event_name text, player_id uuid, player_name text, problem text)
language plpgsql stable security definer set search_path = '' as $$
declare
  t public.tournaments;
begin
  select * into t from public.tournaments where id = p_tournament;
  perform private.require_staff(p_tournament);
  return query
  select x.registration_id, x.event_id, x.event_name, x.player_id, x.player_name, x.problem
  from (
    select re.registration_id, re.event_id, e.name as event_name, p.id as player_id,
           p.first_name || ' ' || p.last_name as player_name,
           coalesce(private.entry_problem(e, t, p.gender, p.birth_date, p.dupr_doubles, p.dupr_singles, p.self_rating,
                                 private.division_dupr_id(e, t, p)),
                    private.dupr_problem(e, t, p.user_id, p.email)) as problem
    from public.registration_entries re
    join public.registrations r on r.id = re.registration_id
    join public.players p on p.id = r.player_id
    join public.events e on e.id = re.event_id
    where r.tournament_id = p_tournament and re.team_id is null and r.status in ('paid', 'waitlisted')
  ) x
  where x.problem is not null
  order by x.player_name;
end $$;

-- Nobody plays in a DUPR+ division without DUPR+: checked when it starts,
-- and when a player or team is brought into it by a director.
create function private.require_dupr_plus(p_event uuid, p_players uuid[]) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  e public.events;
  t public.tournaments;
  v_names text;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or not e.dupr_plus then
    return;
  end if;
  select * into t from public.tournaments where id = e.tournament_id;
  select string_agg(p.first_name || ' ' || p.last_name || ' (' || private.dupr_problem(e, t, p.user_id, p.email) || ')', ', '
                    order by p.last_name, p.first_name)
  into v_names
  from public.players p
  where p.id = any (p_players) and private.dupr_problem(e, t, p.user_id, p.email) is not null;
  if v_names is not null then
    raise exception '% is for DUPR+ members: %. They can connect DUPR or get DUPR+, then open their profile here. Or move them to another division.',
      e.name, v_names using errcode = '42501';
  end if;
end $$;

create function private.events_start_dupr_plus() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_dupr_plus(new.id, array(
    select tp.player_id from public.team_players tp join public.teams tm on tm.id = tp.team_id
    where tm.event_id = new.id and tm.withdrawn_at is null));
  return new;
end $$;
create trigger events_start_dupr_plus before update of started_at on public.events
  for each row when (old.started_at is null and new.started_at is not null and new.dupr_plus)
  execute function private.events_start_dupr_plus();

create function private.team_players_dupr_plus() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_dupr_plus((select tm.event_id from public.teams tm where tm.id = new.team_id), array[new.player_id]);
  return new;
end $$;
create trigger team_players_dupr_plus before update of player_id on public.team_players
  for each row when (old.player_id is distinct from new.player_id) execute function private.team_players_dupr_plus();

create function private.teams_dupr_plus() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_dupr_plus(new.event_id, array(select tp.player_id from public.team_players tp where tp.team_id = new.id));
  return new;
end $$;
create trigger teams_dupr_plus before update of event_id on public.teams
  for each row when (old.event_id is distinct from new.event_id) execute function private.teams_dupr_plus();

-- ---------------------------------------------------------------------------
-- Disputed scores
-- ---------------------------------------------------------------------------

create table public.match_disputes (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  match_id uuid not null references public.matches (id) on delete cascade,
  -- Who reported it, as named in the match. Their account may be deleted later.
  user_id uuid references auth.users (id) on delete set null,
  player_name text not null,
  reason text not null check (length(reason) between 1 and 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null,
  -- corrected: the score was changed. stands: it was right.
  outcome text check (outcome in ('corrected', 'stands')),
  note text check (length(note) <= 500),
  check ((resolved_at is null) = (outcome is null))
);
create index match_disputes_tournament on public.match_disputes (tournament_id) where resolved_at is null;
create index match_disputes_match on public.match_disputes (match_id);
create unique index match_disputes_one_open on public.match_disputes (match_id, user_id) where resolved_at is null;
-- Read and written only through the functions below.
alter table public.match_disputes enable row level security;
revoke all on public.match_disputes from anon, authenticated;

-- Screens showing the tournament fetch again.
create trigger match_disputes_bump_live after insert or update on public.match_disputes
  for each row execute function private.bump_tournament_live('tournament');

-- A player in a finished match says its score is wrong.
create function public.report_wrong_score(p_match uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
  v_name text;
begin
  select * into m from public.matches where id = p_match;
  if auth.uid() is null or m.id is null or not private.plays_in_match(p_match) then
    raise exception 'Only players in this match can report its score. Log in with the email you registered with.' using errcode = '42501';
  end if;
  if m.status <> 'completed' or m.is_bye then
    raise exception 'This match isn’t finished yet' using errcode = '55000';
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'Say what the score should be' using errcode = '22023';
  end if;
  select p.first_name || ' ' || p.last_name into v_name
  from public.team_players tp join public.players p on p.id = tp.player_id
  where tp.team_id in (m.team1_id, m.team2_id) and private.is_my_player(p.id)
  limit 1;
  begin
    insert into public.match_disputes (tournament_id, match_id, user_id, player_name, reason)
    values (m.tournament_id, m.id, auth.uid(), v_name, left(trim(p_reason), 500));
  exception when unique_violation then
    raise exception 'You’ve already reported this score. The tournament desk will look at it.' using errcode = '23505';
  end;
end $$;
revoke execute on function public.report_wrong_score(uuid, text) from public, anon;
grant execute on function public.report_wrong_score(uuid, text) to authenticated;

-- For the match page: whether I can report this score, and what came of my reports.
create function public.my_score_reports(p_match uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'plays', private.plays_in_match(p_match),
    'reports', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'reason', d.reason, 'created_at', d.created_at,
                                          'outcome', d.outcome, 'note', d.note) order by d.created_at desc)
      from public.match_disputes d where d.match_id = p_match and d.user_id = auth.uid()), '[]'::jsonb))
$$;
revoke execute on function public.my_score_reports(uuid) from public;
grant execute on function public.my_score_reports(uuid) to anon, authenticated;

-- Staff: scores reported as wrong, not looked at yet.
create function public.open_disputes(p_tournament uuid)
returns table (id uuid, match_id uuid, event_id uuid, event_name text, label text, team1_name text, team2_name text,
               games jsonb, player_name text, reason text, created_at timestamptz, in_dupr boolean, final boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff(p_tournament);
  return query
  select d.id, m.id, e.id, e.name, m.label, t1.name, t2.name, m.games, d.player_name, d.reason, d.created_at,
         m.dupr_match_code is not null, e.finalized_at is not null
  from public.match_disputes d
  join public.matches m on m.id = d.match_id
  join public.events e on e.id = m.event_id
  left join public.teams t1 on t1.id = m.team1_id
  left join public.teams t2 on t2.id = m.team2_id
  where d.tournament_id = p_tournament and d.resolved_at is null
  order by d.created_at;
end $$;
revoke execute on function public.open_disputes(uuid) from public, anon;
grant execute on function public.open_disputes(uuid) to authenticated;

-- Staff: the score was right after all. (Changing it closes its reports.)
create function public.close_dispute(p_dispute uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.match_disputes;
begin
  select * into d from public.match_disputes where id = p_dispute;
  if d.id is null then
    raise exception 'Report not found' using errcode = 'P0002';
  end if;
  perform private.require_staff(d.tournament_id);
  update public.match_disputes
  set resolved_at = now(), resolved_by = auth.uid(), outcome = 'stands', note = left(nullif(trim(p_note), ''), 500)
  where id = p_dispute and resolved_at is null;
end $$;
revoke execute on function public.close_dispute(uuid, text) from public, anon;
grant execute on function public.close_dispute(uuid, text) to authenticated;

create function private.matches_close_disputes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.match_disputes
  set resolved_at = now(), resolved_by = auth.uid(), outcome = 'corrected'
  where match_id = new.id and resolved_at is null;
  return null;
end $$;
create trigger matches_close_disputes after update of games, winner_team_id on public.matches
  for each row when (old.status = 'completed'
                     and (old.games is distinct from new.games or old.winner_team_id is distinct from new.winner_team_id))
  execute function private.matches_close_disputes();

-- ---------------------------------------------------------------------------
-- Matches in DUPR
-- ---------------------------------------------------------------------------

-- A director took it out of DUPR: not sent again until they say so.
alter table public.matches add column dupr_hold boolean not null default false;

-- Each player in a division's matches and whether DUPR takes them:
-- ok, none (no DUPR connected), restricted (no BASIC_L1), or old (their
-- entitlements are over a day old, the longest DUPR lets us keep them).
create function private.dupr_sides(p_tournament uuid, p_event uuid default null)
returns table (match_id uuid, slot int, names text[], ids text[], states text[], old_users uuid[])
language sql stable security definer set search_path = '' as $$
  with members as (
    select m.id as match_id, s.slot, p.id as player_id
    from public.matches m
    cross join lateral (values (1, m.team1_id), (2, m.team2_id)) as s(slot, team_id)
    join public.team_players tp on tp.team_id = s.team_id
    join public.players p on p.id = tp.player_id
    where m.tournament_id = p_tournament and (p_event is null or m.event_id = p_event)
      and ((m.status = 'completed' and not m.is_bye) or m.dupr_match_code is not null)
  ),
  people as (
    select p.id, p.first_name || ' ' || p.last_name as name, p.last_name, p.first_name,
           case when t.is_demo then upper(p.dupr_id) else (x.l).dupr_id end as dupr_id,
           case when t.is_demo then case when p.dupr_id is null then 'none' else 'ok' end
                when (x.l).user_id is null then 'none'
                when (x.l).checked_at < now() - interval '24 hours' then 'old'
                when not ('BASIC_L1' = any ((x.l).entitlements)) then 'restricted'
                else 'ok' end as state,
           (x.l).user_id as user_id
    from (select distinct player_id from members) q
    join public.players p on p.id = q.player_id
    join public.tournaments t on t.id = p_tournament
    cross join lateral (select case when not t.is_demo then private.dupr_link_for(p.user_id, p.email) end as l) x
  )
  select mb.match_id, mb.slot,
         array_agg(pe.name order by pe.last_name, pe.first_name),
         array_agg(pe.dupr_id order by pe.last_name, pe.first_name),
         array_agg(pe.state order by pe.last_name, pe.first_name),
         array_agg(pe.user_id) filter (where pe.state = 'old')
  from members mb join people pe on pe.id = mb.player_id
  group by mb.match_id, mb.slot
$$;

-- As before (dupr_match_upload), with each player's connection as it is now,
-- and matches DUPR has that no longer count (played: false) so they're removed.
create or replace function public.dupr_upload_list(p_tournament uuid, p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  t public.tournaments;
  e public.events;
begin
  select * into t from public.tournaments where id = p_tournament;
  select * into e from public.events where id = p_event and tournament_id = p_tournament;
  if e.id is null then
    raise exception 'Division not found' using errcode = 'P0002';
  end if;
  if t.is_demo then
    raise exception 'This is a practice tournament: its results don’t go to DUPR.' using errcode = '55000';
  end if;
  if not e.dupr_rated then
    raise exception '% isn’t DUPR rated. Turn on Results go to DUPR in Setup.', e.name using errcode = '55000';
  end if;
  if e.finalized_at is null then
    raise exception 'Finalize % first: only final results go to DUPR.', e.name using errcode = '55000';
  end if;
  return (
    with sides as materialized (select * from private.dupr_sides(p_tournament, p_event)),
    list as (
      select m.*, m.status = 'completed' and not m.forfeit and not m.is_bye as played
      from public.matches m
      where m.event_id = p_event
        and ((m.status = 'completed' and not m.forfeit and not m.is_bye) or m.dupr_match_code is not null)
    )
    select jsonb_build_object(
      'event', t.name || ' - ' || e.name,
      'format', case when e.kind = 'singles' then 'SINGLES' else 'DOUBLES' end,
      'location', t.location,
      'score_type', t.dupr_score_type,
      -- Whose entitlements to fetch again before sending.
      'old_users', coalesce((
        select jsonb_agg(distinct u) from list m join sides s on s.match_id = m.id cross join unnest(s.old_users) u
        where m.played and not m.dupr_hold and (m.dupr_exported_at is null or m.dupr_sent_games is distinct from m.games)
      ), '[]'::jsonb),
      'matches', coalesce((
        select jsonb_agg(jsonb_build_object(
          'match_id', m.id,
          'label', m.label,
          'date', to_char(m.completed_at at time zone t.time_zone, 'YYYY-MM-DD'),
          'games', m.games,
          'a_names', coalesce(to_jsonb(a.names), '[]'), 'a_ids', coalesce(to_jsonb(a.ids), '[]'),
          'a_states', coalesce(to_jsonb(a.states), '[]'),
          'b_names', coalesce(to_jsonb(b.names), '[]'), 'b_ids', coalesce(to_jsonb(b.ids), '[]'),
          'b_states', coalesce(to_jsonb(b.states), '[]'),
          'exported_at', m.dupr_exported_at,
          'identifier', m.dupr_identifier,
          'match_code', m.dupr_match_code,
          'sent_games', m.dupr_sent_games,
          'played', m.played,
          'hold', m.dupr_hold,
          'disputed', exists (select 1 from public.match_disputes d where d.match_id = m.id and d.resolved_at is null)
        ) order by m.completed_at)
        from list m
        left join sides a on a.match_id = m.id and a.slot = 1
        left join sides b on b.match_id = m.id and b.slot = 2
      ), '[]'::jsonb))
  );
end $$;

-- As before, plus hold: a director took the match out of DUPR (true) or let
-- it go again (false).
create or replace function public.dupr_record_sent(p_tournament uuid, p_results jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    select * from jsonb_to_recordset(p_results)
      as x(match_id uuid, ok boolean, identifier text, match_code text, games jsonb, error text, deleted boolean, hold boolean)
  loop
    if r.ok then
      update public.matches
      set dupr_identifier = r.identifier, dupr_match_code = r.match_code, dupr_sent_games = r.games,
          dupr_exported_at = now(), dupr_error = null
      where id = r.match_id and tournament_id = p_tournament;
    elsif coalesce(r.deleted, false) then
      update public.matches
      set dupr_identifier = null, dupr_match_code = null, dupr_sent_games = null, dupr_exported_at = null,
          dupr_error = r.error
      where id = r.match_id and tournament_id = p_tournament;
    elsif r.error is not null then
      update public.matches set dupr_error = r.error where id = r.match_id and tournament_id = p_tournament;
    end if;
    if r.hold is not null then
      update public.matches set dupr_hold = r.hold where id = r.match_id and tournament_id = p_tournament;
    end if;
  end loop;
end $$;

-- Server only: one match's copy in DUPR, to take it out.
create function public.dupr_sent_match(p_tournament uuid, p_match uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('identifier', m.dupr_identifier, 'match_code', m.dupr_match_code)
  from public.matches m where m.id = p_match and m.tournament_id = p_tournament
$$;
revoke execute on function public.dupr_sent_match(uuid, uuid) from public, anon, authenticated;
grant execute on function public.dupr_sent_match(uuid, uuid) to service_role;

-- As before (division_finalize), with connected DUPR IDs only, and how each
-- match stands with DUPR.
drop function public.dupr_results(uuid);
create function public.dupr_results(p_tournament uuid)
returns table (
  match_id uuid, event_id uuid, event_name text, label text, completed_at timestamptz,
  match_type text, event text, date text,
  player_a1 text, player_a1_dupr_id text, player_a2 text, player_a2_dupr_id text,
  player_b1 text, player_b1_dupr_id text, player_b2 text, player_b2_dupr_id text,
  games jsonb, location text, score_type text, missing_ids text[], exported_at timestamptz,
  restricted text[], disputed boolean, hold boolean, in_dupr boolean, changed boolean, error text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff(p_tournament);
  return query
  with sides as materialized (select * from private.dupr_sides(p_tournament))
  select m.id, e.id, e.name, m.label, m.completed_at,
         case when e.kind = 'singles' then 'S' else 'D' end,
         t.name || ' - ' || e.name,
         to_char(m.completed_at at time zone t.time_zone, 'YYYY-MM-DD'),
         a.names[1], a.ids[1], a.names[2], a.ids[2],
         b.names[1], b.ids[1], b.names[2], b.ids[2],
         m.games, t.location, t.dupr_score_type,
         array(select n from unnest(a.names || b.names, a.ids || b.ids) as x(n, i) where i is null),
         m.dupr_exported_at,
         array(select n from unnest(a.names || b.names, a.states || b.states) as x(n, s) where s = 'restricted'),
         exists (select 1 from public.match_disputes d where d.match_id = m.id and d.resolved_at is null),
         m.dupr_hold, m.dupr_match_code is not null,
         m.dupr_match_code is not null and m.dupr_sent_games is distinct from m.games,
         m.dupr_error
  from public.matches m
  join public.tournaments t on t.id = m.tournament_id
  join public.events e on e.id = m.event_id and e.dupr_rated and e.finalized_at is not null
  join sides a on a.match_id = m.id and a.slot = 1
  join sides b on b.match_id = m.id and b.slot = 2
  where m.tournament_id = p_tournament and m.status = 'completed' and not m.forfeit and not m.is_bye
  order by e.sort_order, m.completed_at;
end $$;
revoke execute on function public.dupr_results(uuid) from public, anon;
grant execute on function public.dupr_results(uuid) to authenticated;
