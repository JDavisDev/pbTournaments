-- The archive is where a platform admin decides. The daily clean-up now
-- archives Basic tournaments abandoned during play (it deleted them,
-- abandoned_basic_cleanup) and never deletes an archived tournament. A
-- platform admin can delete any archived tournament from the archive, unless
-- registrations or payments are on record: those stay, for the books.
-- Tournaments abandoned before they ever started are still deleted by the
-- clean-up (clean_up_abandoned), unless archived.

-- Who or what archived it: by_user, or a note for the clean-up.
alter table private.archive_log add column note text;

-- As before (archive_tournaments). An archived tournament: whenever the
-- admin chooses, as long as nothing is on record.
create or replace function private.delete_problem(t public.tournaments) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when t.archived_at is not null then
      case when not public.tournament_deletable(t.id) then 'it has registrations or payments on record' end
    when t.status in ('live', 'complete')
         or exists (select 1 from public.events e where e.tournament_id = t.id and e.started_at is not null)
      then 'it has started'
    when t.starts_on >= (now() at time zone t.time_zone)::date then 'its date hasn’t passed'
    when private.last_activity(t) > now() - interval '30 days' then 'it was changed in the last 30 days'
    when not public.tournament_deletable(t.id) then 'it has registrations or payments on record'
  end
$$;

-- As before (archive_tournaments), plus p_archived (null: all, true: the
-- archive, newest archived first; false: the rest) and who archived it.
drop function public.admin_tournaments(text);
create function public.admin_tournaments(p_query text default null, p_archived boolean default null)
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
  archived_by text,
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
         t.archived_at,
         case when t.archived_at is not null then (
           select coalesce(au.email::text, l.note)
           from private.archive_log l left join auth.users au on au.id = l.by_user
           where l.tournament_id = t.id and l.archived
           order by l.id desc limit 1)
         end,
         private.last_activity(t), private.delete_problem(t)
  from public.tournaments t
  left join public.organizations o on o.id = t.organization_id
  left join auth.users u on u.id = t.created_by
  cross join lateral private.tournament_record(t.id) rec
  where (p_archived is null or (t.archived_at is not null) = p_archived)
    and case when v_id is not null then t.id = v_id
             when v_query is null then true
             else t.name ilike v_like or o.name ilike v_like or u.email ilike v_like end
  order by case when p_archived then t.archived_at end desc nulls last, t.created_at desc
  limit 100;
end $$;

revoke execute on function public.admin_tournaments(text, boolean) from public, anon;
grant execute on function public.admin_tournaments(text, boolean) to authenticated;

-- As before (archive_tournaments), saying an archived one stays archived.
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
    raise exception '% can’t be deleted: %. %', t.name, v_problem,
      case when t.archived_at is not null then 'It stays archived, for the records.'
           else 'Archive it instead; you can delete it from the archive later.' end
      using errcode = '55000';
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

-- As before (clean_up_abandoned), except:
--  * Basic tournaments abandoned during play (a division started over 14 days
--    ago, neither marked complete nor fully played) are archived, not
--    deleted; one a platform admin restored isn't archived again.
--  * Archived tournaments are never deleted here; that's the admin's call.
-- Returns how many it deleted or archived.
create or replace function private.clean_up_demo_tournaments() returns int
language plpgsql set search_path = '' as $$
declare
  v_deleted int;
  v_archived int;
  v_unused int;
begin
  delete from public.tournaments where is_demo and created_at < now() - interval '14 days';
  get diagnostics v_deleted = row_count;

  with archived as (
    update public.tournaments t set archived_at = now()
    where t.simple and not t.is_demo and t.archived_at is null and t.status not in ('complete', 'cancelled')
      and (select min(e.started_at) from public.events e where e.tournament_id = t.id) < now() - interval '14 days'
      and not (
        exists (select 1 from public.matches m where m.tournament_id = t.id and m.status = 'completed')
        and not exists (select 1 from public.matches m where m.tournament_id = t.id
                        and m.status in ('waiting', 'queued', 'assigned', 'in_progress'))
      )
      and not exists (select 1 from private.archive_log l where l.tournament_id = t.id and not l.archived)
    returning t.id
  )
  insert into private.archive_log (tournament_id, archived, by_user, note)
  select id, true, null, 'the daily clean-up (Basic, abandoned during play)' from archived;
  get diagnostics v_archived = row_count;

  -- One statement, so the log has exactly the ones deleted.
  with doomed as (
    select t.id, t.name, t.starts_on, t.status,
           (select o.name from public.organizations o where o.id = t.organization_id) as organization_name,
           (select u.email::text from auth.users u where u.id = t.created_by) as owner_email,
           rec.teams, rec.paid_registrations, rec.paid_cents
    from public.tournaments t
    cross join lateral private.tournament_record(t.id) rec
    where not t.is_demo and t.archived_at is null and private.delete_problem(t) is null
  ),
  gone as (
    delete from public.tournaments t using doomed d where t.id = d.id returning t.id
  )
  insert into private.deleted_tournaments
    (tournament_id, name, organization_name, owner_email, starts_on, status, teams, paid_registrations, paid_cents, deleted_by)
  select d.id, d.name, d.organization_name, d.owner_email, d.starts_on, d.status, d.teams, d.paid_registrations, d.paid_cents, null
  from doomed d join gone g on g.id = d.id;
  get diagnostics v_unused = row_count;

  delete from public.players p
  where p.user_id is null and p.email like '%@players.test'
    and not exists (select 1 from public.team_players tp where tp.player_id = p.id)
    and not exists (select 1 from public.registrations r where r.player_id = p.id);
  return v_deleted + v_archived + v_unused;
end $$;
