-- Archiving tournaments. Platform admins archive a tournament instead of
-- deleting it: hidden from the public like a draft (its link says it's
-- archived), closed to registration and play, and kept whole: divisions,
-- results, registrations, payments and the books. Its directors still see it,
-- with their records, refunds and finance. Archived ≠ a status: a finished
-- tournament stays Complete, and restoring it just clears archived_at.
--
-- Deleting (admin_delete_tournament, platform_admin_delete) is now only for
-- an abandoned one: never started, its date passed, nothing changed in 30
-- days, and nothing on record (tournament_deletable). Everything else is
-- archived, so no payment record is ever deleted this way.
--
-- Directors' own delete is unchanged (cancel_and_delete): only with nothing
-- on record.

alter table public.tournaments add column archived_at timestamptz;

create table private.archive_log (
  id bigint generated always as identity primary key,
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  archived boolean not null,
  by_user uuid references auth.users (id) on delete set null,
  at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Hidden from the public
-- ---------------------------------------------------------------------------

-- As before (cancel_and_delete), and not archived. Its divisions, teams,
-- courts and matches follow (their policies look the tournament up).
drop policy "Visible tournaments" on public.tournaments;
create policy "Visible tournaments" on public.tournaments for select to anon, authenticated
  using ((status not in ('draft', 'cancelled') and archived_at is null) or public.is_tournament_staff(id));

-- Anyone: an archived tournament's name, for its link.
create function public.archived_tournament(p_tournament uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'name', t.name, 'starts_on', t.starts_on, 'archived_at', t.archived_at)
  from public.tournaments t where t.id = p_tournament and t.archived_at is not null
$$;

-- ---------------------------------------------------------------------------
-- Closed to registration and play
-- ---------------------------------------------------------------------------

-- As before (cancel_and_delete), for archived tournaments too.
create or replace function private.refuse_when_cancelled() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments;
begin
  select * into t from public.tournaments where id = new.tournament_id;
  if t.status = 'cancelled' then
    raise exception 'This tournament is cancelled' using errcode = '55000';
  end if;
  if t.archived_at is not null then
    raise exception 'This tournament is archived' using errcode = '55000';
  end if;
  return new;
end $$;

-- As before (division_start): nothing goes on court in an archived tournament.
create or replace function private.auto_assign(p_tournament uuid) returns void
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.tournaments t where t.id = p_tournament and t.status = 'live' and t.archived_at is null) then
    perform private.forfeit_no_shows(p_tournament);
  end if;
  if exists (
    select 1 from public.tournaments t
    where t.id = p_tournament and t.status = 'live' and t.auto_assign and t.archived_at is null
  ) then
    perform private.run_assignment(p_tournament);
  end if;
end $$;

create or replace function private.assign_live_tournaments() returns void
language plpgsql set search_path = '' as $$
declare
  v_tournament uuid;
begin
  for v_tournament in
    select id from public.tournaments where status = 'live' and archived_at is null
  loop
    perform private.auto_assign(v_tournament);
  end loop;
end $$;

-- As before (cancel_and_delete). An archived tournament can be marked
-- complete, but not opened or started again (restore it first).
create or replace function public.set_tournament_status(p_tournament uuid, p_status public.tournament_status)
returns public.tournaments
language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments;
begin
  perform private.require_staff(p_tournament);
  perform private.lock_tournament(p_tournament);
  select * into t from public.tournaments where id = p_tournament;
  if t.status = 'cancelled' then
    raise exception '% is cancelled', t.name using errcode = '55000';
  end if;
  if t.archived_at is not null and p_status in ('registration', 'live') then
    raise exception '% is archived. Ask Courtside to restore it.', t.name using errcode = '55000';
  end if;
  if p_status = 'cancelled' then
    raise exception 'Cancel a tournament from Settings → Cancel tournament' using errcode = '22023';
  end if;
  if p_status in ('registration', 'live') and private.setup_fee_due(t) > 0 then
    raise exception 'Pay the % setup fee to open this tournament (Setup → Fees)',
      to_char(private.setup_fee_due(t) / 100.0, 'FM$999,990.00') using errcode = '55000';
  end if;
  update public.tournaments set status = p_status where id = p_tournament returning * into t;
  perform private.auto_assign(p_tournament);
  return t;
end $$;

-- As before (cancel_and_delete), plus whether it's archived.
drop function public.my_tournaments();
create function public.my_tournaments()
returns table (id uuid, name text, starts_on date, status public.tournament_status, role text, refunds_due int, archived boolean)
language sql stable security definer set search_path = '' as $$
  select t.id, t.name, t.starts_on, t.status,
         case when t.created_by = auth.uid() then 'owner'
              when exists (select 1 from public.organization_members om
                           where om.organization_id = t.organization_id and om.user_id = auth.uid()) then 'admin'
              else (select s.role from public.tournament_staff s where s.tournament_id = t.id and s.user_id = auth.uid())
         end,
         case when t.status = 'cancelled' and public.is_tournament_staff(t.id)
              then (select count(*)::int from public.player_balances b where b.tournament_id = t.id and b.balance_cents < 0)
              else 0 end,
         t.archived_at is not null
  from public.tournaments t
  where public.is_court_monitor(t.id)
  order by t.starts_on desc, t.name
  limit 100
$$;

-- As before (cancel_and_delete), hidden when archived.
create or replace function public.up_next(p_tournament uuid)
returns table (
  queue_rank int,
  match_id uuid,
  event_id uuid,
  event_name text,
  label text,
  team1_id uuid,
  team1_name text,
  team2_id uuid,
  team2_name text,
  blocked_reason text,
  overdue boolean,
  waiting_since timestamptz,
  court_names text[],
  championship boolean,
  waiting_for_court text,
  wait_until timestamptz,
  stage text,
  round_key text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_now timestamptz := private.clock();
  v_free uuid[];
  v_champ uuid[];
  v_main text;
begin
  if not exists (
    select 1 from public.tournaments t
    where t.id = p_tournament and ((t.status not in ('draft', 'cancelled') and t.archived_at is null) or public.is_tournament_staff(t.id))
  ) then
    raise exception 'Tournament not found' using errcode = 'P0002';
  end if;
  v_free := private.free_courts(p_tournament);
  v_champ := private.championship_courts(p_tournament);
  select c.name into v_main from public.courts c where c.id = v_champ[1];

  return query
  with ready as (
    select r.*, tn.championship_mode = 'wait' and not r.expired as waits
    from private.championship_ready(p_tournament, v_now) r
    join public.tournaments tn on tn.id = p_tournament
  ),
  waiting as (
    select r.match_id, r.is_final, r.wait_until
    from ready r
    where r.waits
      and case when r.is_final then not (v_champ[1] = any (v_free))
               else not (v_champ && v_free) end
  ),
  rows as (
    select q.queue_rank as rank, m.id, e.id as event_id, e.name, m.label, t1.id as t1, t1.name as t1_name,
           t2.id as t2, t2.name as t2_name,
           case when w.match_id is not null then 'waiting_for_championship_court' else q.blocked_reason end as reason,
           q.overdue, q.waiting_since,
           array(
             select c.name from public.courts c
             where c.id = any (e.court_ids) and c.retired_at is null
             order by c.sort_order, c.name
           ) as court_names,
           cardinality(v_champ) > 0 and m.stage = 'bracket' and m.round_key = any (tn.championship_rounds)
             and private.championship_weight(m.round_key) > 0 as championship,
           case when w.is_final then v_main end as waiting_for_court,
           w.wait_until,
           -- Sent ahead of the queue: biggest round, then longest ready.
           case when rd.match_id is not null and not rd.waits then rd.weight end as ahead_weight,
           rd.ready_since as ahead_since,
           m.stage::text as stage,
           m.round_key::text as round_key
    from private.plan_queue(p_tournament, v_now) q
    join public.matches m on m.id = q.match_id
    join public.events e on e.id = m.event_id
    join public.tournaments tn on tn.id = m.tournament_id
    join public.teams t1 on t1.id = m.team1_id
    join public.teams t2 on t2.id = m.team2_id
    left join waiting w on w.match_id = m.id
    left join ready rd on rd.match_id = m.id
  )
  select (row_number() over (
            order by r.reason is not null, r.ahead_weight desc nulls last, r.ahead_since, r.rank
          ))::int,
         r.id, r.event_id, r.name, r.label, r.t1, r.t1_name, r.t2, r.t2_name,
         r.reason, r.overdue, r.waiting_since, r.court_names, r.championship, r.waiting_for_court, r.wait_until,
         r.stage, r.round_key
  from rows r
  order by 1;
end $$;

-- As before (cancel_and_delete), hidden when archived.
create or replace function public.championship_holds(p_tournament uuid)
returns table (court_id uuid, court_name text, match_id uuid, event_name text, label text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.tournaments t
    where t.id = p_tournament and ((t.status not in ('draft', 'cancelled') and t.archived_at is null) or public.is_tournament_staff(t.id))
  ) then
    raise exception 'Tournament not found' using errcode = 'P0002';
  end if;
  return query
  select h.court_id, c.name, h.match_id, e.name, m.label
  from private.championship_holds(p_tournament, private.clock(), private.free_courts(p_tournament)) h
  join public.courts c on c.id = h.court_id
  join public.matches m on m.id = h.match_id
  join public.events e on e.id = m.event_id;
end $$;

-- ---------------------------------------------------------------------------
-- Platform admins: archive, restore, delete
-- ---------------------------------------------------------------------------

-- The last change to the tournament: its settings, divisions, teams, courts,
-- matches or check-ins (tournament_live), or a registration.
create function private.last_activity(t public.tournaments) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select greatest(t.created_at,
                  (select tl.updated_at from public.tournament_live tl where tl.tournament_id = t.id),
                  (select max(r.created_at) from public.registrations r where r.tournament_id = t.id))
$$;

-- Why the tournament can't be deleted, or null when it's abandoned: never
-- started, its date passed, nothing changed in 30 days, nothing on record.
create function private.delete_problem(t public.tournaments) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when t.status in ('live', 'complete')
         or exists (select 1 from public.events e where e.tournament_id = t.id and e.started_at is not null)
      then 'it has started'
    when t.starts_on >= (now() at time zone t.time_zone)::date then 'its date hasn’t passed'
    when private.last_activity(t) > now() - interval '30 days' then 'it was changed in the last 30 days'
    when not public.tournament_deletable(t.id) then 'it has registrations or payments on record'
  end
$$;

-- As before (platform_admin_delete), plus whether it's archived, when it last
-- changed, and why it can't be deleted (null: it can).
drop function public.admin_tournaments(text);
create function public.admin_tournaments(p_query text default null)
returns table (
  id uuid,
  name text,
  starts_on date,
  status public.tournament_status,
  simple boolean,
  is_demo boolean,
  organization_name text,
  owner_email text,
  created_at timestamptz,
  teams int,
  registrations int,
  paid_registrations int,
  paid_cents int,
  archived_at timestamptz,
  last_activity_at timestamptz,
  delete_problem text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_query text := nullif(btrim(p_query), '');
  v_id uuid := substring(lower(coalesce(p_query, '')) from
    '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}')::uuid;
  v_like text := '%' || replace(replace(replace(coalesce(v_query, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform private.require_platform_admin();
  return query
  select t.id, t.name, t.starts_on, t.status, t.simple, t.is_demo, o.name, u.email::text, t.created_at,
         rec.teams, rec.registrations, rec.paid_registrations, rec.paid_cents,
         t.archived_at, private.last_activity(t), private.delete_problem(t)
  from public.tournaments t
  left join public.organizations o on o.id = t.organization_id
  left join auth.users u on u.id = t.created_by
  cross join lateral private.tournament_record(t.id) rec
  where case when v_id is not null then t.id = v_id
             when v_query is null then true
             else t.name ilike v_like or o.name ilike v_like or u.email ilike v_like end
  order by t.created_at desc
  limit 100;
end $$;

-- Platform admins: archive (p_archive) or restore any tournament. Archiving
-- cancels checkouts never finished, so a card payment that lands afterwards
-- shows in its Stripe notices to refund instead of going missing.
create function public.admin_archive_tournament(p_tournament uuid, p_archive boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments;
begin
  perform private.require_platform_admin();
  perform private.lock_tournament(p_tournament);
  select * into t from public.tournaments where id = p_tournament;
  if (t.archived_at is not null) = p_archive then
    return;
  end if;
  if p_archive then
    update public.registrations set status = 'cancelled' where tournament_id = p_tournament and status = 'pending';
  end if;
  update public.tournaments set archived_at = case when p_archive then now() end where id = p_tournament;
  insert into private.archive_log (tournament_id, archived, by_user) values (p_tournament, p_archive, auth.uid());
end $$;

-- As before (platform_admin_delete), only for an abandoned tournament
-- (delete_problem); anything else is archived instead.
create or replace function public.admin_delete_tournament(p_tournament uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments;
  v_problem text;
begin
  perform private.require_platform_admin();
  perform private.lock_tournament(p_tournament);
  select * into t from public.tournaments where id = p_tournament;
  v_problem := private.delete_problem(t);
  if v_problem is not null then
    raise exception '% can’t be deleted: %. Archive it instead.', t.name, v_problem using errcode = '55000';
  end if;
  if btrim(coalesce(p_name, '')) is distinct from btrim(t.name) then
    raise exception 'Type the tournament’s name exactly as shown to delete it' using errcode = '22023';
  end if;

  insert into private.deleted_tournaments
    (tournament_id, name, organization_name, owner_email, starts_on, status, teams, paid_registrations, paid_cents, deleted_by)
  select t.id, t.name, (select o.name from public.organizations o where o.id = t.organization_id),
         (select u.email::text from auth.users u where u.id = t.created_by), t.starts_on, t.status,
         rec.teams, rec.paid_registrations, rec.paid_cents, auth.uid()
  from private.tournament_record(t.id) rec;

  delete from public.tournaments where id = p_tournament;
end $$;

revoke execute on function public.admin_tournaments(text), public.admin_archive_tournament(uuid, boolean) from public, anon;
grant execute on function public.admin_tournaments(text), public.admin_archive_tournament(uuid, boolean) to authenticated;
revoke execute on function private.last_activity(public.tournaments), private.delete_problem(public.tournaments) from public;
