-- A tournament for Apple's and Google's app reviewers: the review account
-- (review@courtsidetournaments.com, made on the website with a password) is
-- in a practice tournament that is always on today, with its team called to a
-- court, so the app's My matches has a match to show and score.
--
-- Rebuilt every day (pg_cron 'reset-review-tournament'): the old one is
-- deleted and a fresh practice tournament made, owned by a "Courtside Review"
-- organization the review account isn't part of (it plays, it doesn't direct).
-- Every 10 minutes, matches on court that have run long get recent times again,
-- so the live courts read "12 min", not "9 hr". Nothing happens until the
-- review account exists. Run it by hand with:
--   -- Build it now when the review account exists; a problem here shouldn't stop
-- the migration (the daily job tries again).
do $$
begin
  perform private.reset_review_tournament();
exception when others then
  raise warning 'Review tournament not built: %', sqlerrm;
end $$;

create function private.reset_review_tournament() returns uuid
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
    insert into public.organizations (name, slug) values ('Courtside Review', 'courtside-review') returning id into v_org;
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

-- Matches on the review tournament's courts for more than 25 minutes are
-- called again 2 to 20 minutes ago (each its own, so the courts differ), and
-- the ones playing started a minute after.
create function private.freshen_review_tournament() returns void
language sql security definer set search_path = '' as $$
  update public.matches m
  set assigned_at = now() - make_interval(mins => 2 + abs(hashtext(m.id::text || now()::date::text)) % 19),
      started_at = case when m.started_at is not null
                        then now() - make_interval(mins => 1 + abs(hashtext(m.id::text || now()::date::text)) % 19) end
  from public.tournaments t
  join public.organizations o on o.id = t.organization_id and o.slug = 'courtside-review'
  where m.tournament_id = t.id and m.status in ('assigned', 'in_progress')
    and coalesce(m.started_at, m.assigned_at) < now() - interval '25 minutes'
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    -- 9:00 UTC: early morning across the US, so the date is already today's.
    perform cron.schedule('reset-review-tournament', '0 9 * * *', 'select private.reset_review_tournament()');
    perform cron.schedule('freshen-review-tournament', '*/10 * * * *', 'select private.freshen_review_tournament()');
  end if;
end $$;

-- Build it now when the review account exists; a problem here shouldn't stop
-- the migration (the daily job tries again).
do $$
begin
  perform private.reset_review_tournament();
exception when others then
  raise warning 'Review tournament not built: %', sqlerrm;
end $$;
