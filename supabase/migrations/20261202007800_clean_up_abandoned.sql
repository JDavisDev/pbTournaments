-- The daily clean-up also deletes abandoned tournaments: the ones a platform
-- admin could delete (archive_tournaments, private.delete_problem): never
-- started, its date passed, nothing changed in 30 days, and nothing on record.
-- Each is logged in private.deleted_tournaments with no deleted_by (the job).
-- Everything else stays; a platform admin archives what should be hidden.

-- As before (cancel_and_delete): practice tournaments after 14 days, Basic
-- tournaments abandoned during play; plus abandoned tournaments. Runs daily
-- (pg_cron 'clean-up-demo-tournaments'). Returns how many it deleted.
create or replace function private.clean_up_demo_tournaments() returns int
language plpgsql set search_path = '' as $$
declare
  v_deleted int;
  v_abandoned int;
  v_unused int;
begin
  delete from public.tournaments where is_demo and created_at < now() - interval '14 days';
  get diagnostics v_deleted = row_count;

  delete from public.tournaments t
  where t.simple and not t.is_demo and t.status not in ('complete', 'cancelled')
    and (select min(e.started_at) from public.events e where e.tournament_id = t.id) < now() - interval '14 days'
    and not (
      exists (select 1 from public.matches m where m.tournament_id = t.id and m.status = 'completed')
      and not exists (select 1 from public.matches m where m.tournament_id = t.id
                      and m.status in ('waiting', 'queued', 'assigned', 'in_progress'))
    );
  get diagnostics v_abandoned = row_count;

  -- One statement, so the log has exactly the ones deleted.
  with doomed as (
    select t.id, t.name, t.starts_on, t.status,
           (select o.name from public.organizations o where o.id = t.organization_id) as organization_name,
           (select u.email::text from auth.users u where u.id = t.created_by) as owner_email,
           rec.teams, rec.paid_registrations, rec.paid_cents
    from public.tournaments t
    cross join lateral private.tournament_record(t.id) rec
    where not t.is_demo and private.delete_problem(t) is null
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
  return v_deleted + v_abandoned + v_unused;
end $$;
