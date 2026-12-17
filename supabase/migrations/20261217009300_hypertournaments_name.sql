-- The product is now HyperTournaments. These functions are as before, with the
-- name in what people see changed. The App Review account keeps its address
-- and its organization's slug (courtside-review); only the organization's
-- name changes.

create or replace function private.require_platform_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only HyperTournaments’ platform admins can do that' using errcode = '42501';
  end if;
end $$;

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
    raise exception '% is archived. Ask HyperTournaments to restore it.', t.name using errcode = '55000';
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

create or replace function private.reset_review_tournament() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_email constant text := 'review@courtsidetournaments.com';
  v_user uuid;
  v_player uuid;
  v_org uuid;
  v_tournament uuid;
  v_match record;
  v_partner uuid;
  v_registration uuid;
begin
  select id into v_user from auth.users where lower(email) = v_email;
  if v_user is null then
    return null;
  end if;

  -- The account's player: its profile, or one made now.
  select id into v_player from public.players where user_id = v_user;
  if v_player is null then
    select id into v_player from public.players where lower(email) = v_email order by created_at limit 1;
    if v_player is null then
      insert into public.players (user_id, first_name, last_name, email, added_by)
      values (v_user, 'App', 'Reviewer', v_email, null)
      returning id into v_player;
    end if;
  end if;

  select id into v_org from public.organizations where slug = 'courtside-review';
  if v_org is null then
    insert into public.organizations (name, slug) values ('HyperTournaments Review', 'courtside-review') returning id into v_org;
  end if;

  delete from public.tournaments where organization_id = v_org;

  -- The practice tournament builder works as the signed-in user, so it runs
  -- as the review account, a member of the organization just for this.
  insert into public.organization_members (organization_id, user_id, role)
  values (v_org, v_user, 'owner')
  on conflict do nothing;
  perform set_config('request.jwt.claim.sub', v_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  v_tournament := public.create_demo_tournament(true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  delete from public.organization_members where organization_id = v_org and user_id = v_user;
  update public.tournaments
  set organization_id = v_org, name = 'App Review Open', created_by = null
  where id = v_tournament;

  -- The review account takes one player's place on a team that's on a court.
  select m.id, m.event_id, m.team1_id as team_id into v_match
  from public.matches m join public.events e on e.id = m.event_id
  where m.tournament_id = v_tournament and m.status in ('assigned', 'in_progress')
  order by m.status = 'assigned' desc, e.sort_order, m.assigned_at, m.id
  limit 1;
  if v_match.id is null then
    raise exception 'The review tournament has no match on a court';
  end if;
  select player_id into v_partner from public.team_players where team_id = v_match.team_id order by player_id limit 1;
  delete from public.team_players where team_id = v_match.team_id and player_id <> v_partner;
  insert into public.team_players (team_id, player_id) values (v_match.team_id, v_player);
  update public.teams
  set name = (select last_name from public.players where id = v_player) || '/'
             || (select last_name from public.players where id = v_partner)
  where id = v_match.team_id;
  insert into public.player_checkins (tournament_id, player_id, checked_in_at)
  values (v_tournament, v_player, now())
  on conflict do nothing;

  -- Registered (free), which is what puts it on My matches.
  insert into public.registrations (tournament_id, player_id, status, amount_cents, payment_provider, paid_at)
  values (v_tournament, v_player, 'paid', 0, 'test', now())
  returning id into v_registration;
  insert into public.registration_entries (registration_id, event_id, team_id)
  values (v_registration, v_match.event_id, v_match.team_id);
  -- No "You're registered" email every day.
  delete from public.notifications where tournament_id = v_tournament and player_id = v_player;

  return v_tournament;
end $$;

update public.organizations set name = 'HyperTournaments Review' where slug = 'courtside-review';
