-- Platform admins (private.platform_admins: Courtside's own people) can find
-- any tournament and delete it for good, whoever runs it and whatever is on
-- record: spam, abandoned tests, a director's request. Directors still delete
-- their own only when nothing is on record (cancel_and_delete).
--
-- Deleting doesn't touch Stripe: money players paid stays in the
-- organization's Stripe account, and any refund is sent from there. Each
-- deletion is logged (private.deleted_tournaments) with what was on record.

create function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.platform_admins where user_id = auth.uid())
$$;

create function private.require_platform_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only Courtside’s platform admins can do that' using errcode = '42501';
  end if;
end $$;

create table private.deleted_tournaments (
  id bigint generated always as identity primary key,
  tournament_id uuid not null,
  name text not null,
  organization_name text,
  owner_email text,
  starts_on date,
  status public.tournament_status,
  teams int not null,
  paid_registrations int not null,
  paid_cents int not null,
  deleted_by uuid references auth.users (id) on delete set null,
  deleted_at timestamptz not null default now()
);

-- What's on record for a tournament, for the list and the log.
create function private.tournament_record(p_tournament uuid)
returns table (teams int, registrations int, paid_registrations int, paid_cents int)
language sql stable security definer set search_path = '' as $$
  select (select count(*)::int from public.teams tm where tm.tournament_id = p_tournament and tm.withdrawn_at is null),
         (select count(*)::int from public.registrations r
          where r.tournament_id = p_tournament and r.status in ('pending', 'paid', 'waitlisted')),
         (select count(*)::int from public.registrations r where r.tournament_id = p_tournament and r.status = 'paid'),
         (select coalesce(sum(r.amount_cents), 0)::int from public.registrations r
          where r.tournament_id = p_tournament and r.status = 'paid')
$$;

-- Platform admins: tournaments matching p_query, newest first (at most 100).
-- The query matches the name, organization or owner's email; a tournament id,
-- or a link with one in it, finds that tournament.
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
  paid_cents int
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
         rec.teams, rec.registrations, rec.paid_registrations, rec.paid_cents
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

-- Platform admins: deletes the tournament for good, with everything in it.
-- p_name must be its name, so a slip can't delete the wrong one.
create function public.admin_delete_tournament(p_tournament uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments;
begin
  perform private.require_platform_admin();
  perform private.lock_tournament(p_tournament);
  select * into t from public.tournaments where id = p_tournament;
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

revoke execute on function public.is_platform_admin(), public.admin_tournaments(text),
  public.admin_delete_tournament(uuid, text) from public, anon;
grant execute on function public.is_platform_admin(), public.admin_tournaments(text),
  public.admin_delete_tournament(uuid, text) to authenticated;
revoke execute on function private.require_platform_admin(), private.tournament_record(uuid) from public;
