-- DUPR login. A player connects their DUPR account by logging in to DUPR
-- inside our page (DUPR's SSO iframe). The server checks the login with DUPR,
-- then saves the account here: that's the only way a DUPR ID or an official
-- DUPR rating gets onto an account. DUPR doesn't allow typed DUPR IDs.
--
--  * public.dupr_links: one per login, the verified DUPR ID, ratings and the
--    player's DUPR entitlements. Each player reads their own.
--  * private.dupr_tokens: DUPR's tokens for that login. Only the server.
--  * players.dupr_verified_at: set on a player row whose DUPR ID and ratings
--    came from a DUPR login (the account's own row, and registrations made
--    while connected). Rows without it hold typed or self-entered values.
--
-- A rating a player enters themselves is their self_rating: never official.
-- Connecting DUPR isn't needed to register, except in a division with
-- events.require_dupr_id on ("Players must connect DUPR"). There the player
-- must be connected, and DUPR must allow them rated play (BASIC_L1).
--
-- DUPR IDs typed into accounts before this stay where they are, unverified,
-- but registration and profiles no longer take DUPR IDs or DUPR ratings from
-- the form: they come from the link.

alter table public.players add column dupr_verified_at timestamptz;

create table public.dupr_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- One login per DUPR account: connecting it to another login moves it.
  dupr_id text not null unique,
  doubles numeric(4, 3),
  singles numeric(4, 3),
  -- DUPR's entitlements for organized play ("tournaments"), e.g. {BASIC_L1}.
  -- Without BASIC_L1, DUPR has restricted the player from rated play.
  entitlements text[] not null default '{}',
  connected_at timestamptz not null default now(),
  -- When ratings and entitlements were last fetched from DUPR.
  checked_at timestamptz not null default now()
);
alter table public.dupr_links enable row level security;
create policy "Own DUPR link" on public.dupr_links for select to authenticated using (user_id = auth.uid());
grant select on public.dupr_links to authenticated;

create table private.dupr_tokens (
  user_id uuid primary key references public.dupr_links (user_id) on delete cascade,
  access_token text not null,
  refresh_token text,
  updated_at timestamptz not null default now()
);
revoke all on private.dupr_tokens from public, anon, authenticated;

create function private.dupr_link_json(l public.dupr_links) returns jsonb
language sql stable set search_path = '' as $$
  select case when l.user_id is null then null else jsonb_build_object(
    'dupr_id', l.dupr_id, 'doubles', l.doubles, 'singles', l.singles,
    'connected_at', l.connected_at, 'checked_at', l.checked_at,
    'rated_play', 'BASIC_L1' = any (l.entitlements),
    'premium', 'PREMIUM_L1' = any (l.entitlements),
    'verified', 'VERIFIED_L1' = any (l.entitlements)
  ) end
$$;

-- Signed-in player: their DUPR connection, or null.
create function public.get_my_dupr() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.dupr_link_json(l) from public.dupr_links l where l.user_id = auth.uid()
$$;
revoke execute on function public.get_my_dupr() from public, anon;
grant execute on function public.get_my_dupr() to authenticated;

-- Server only (after DUPR confirmed the login): saves the connection, or new
-- ratings and entitlements for it. Null tokens keep the ones on file.
create function public.dupr_save_link(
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
revoke execute on function public.dupr_save_link(uuid, text, numeric, numeric, text[], text, text) from public, anon, authenticated;
grant execute on function public.dupr_save_link(uuid, text, numeric, numeric, text[], text, text) to service_role;

-- Server only: the DUPR tokens for a login, to refresh its rating.
create function public.dupr_tokens_for(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('dupr_id', l.dupr_id, 'access_token', k.access_token, 'refresh_token', k.refresh_token)
  from public.dupr_links l join private.dupr_tokens k on k.user_id = l.user_id
  where l.user_id = p_user
$$;
revoke execute on function public.dupr_tokens_for(uuid) from public, anon, authenticated;
grant execute on function public.dupr_tokens_for(uuid) to service_role;

-- Signed-in player: disconnects DUPR. Registrations already made keep their DUPR ID.
create function public.disconnect_my_dupr() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Log in first' using errcode = '42501';
  end if;
  update public.players set dupr_id = null, dupr_doubles = null, dupr_singles = null, dupr_verified_at = null
  where user_id = auth.uid() and dupr_verified_at is not null;
  delete from public.dupr_links where user_id = auth.uid();
end $$;
revoke execute on function public.disconnect_my_dupr() from public, anon;
grant execute on function public.disconnect_my_dupr() to authenticated;

-- Stops an entry into a "Players must connect DUPR" division without a DUPR
-- connection that allows rated play. p_self: the player is registering
-- themselves (not added by a director), for the wording.
create function private.dupr_gate(p_entries jsonb, l public.dupr_links, p_self boolean) returns void
language plpgsql stable set search_path = '' as $$
declare
  v_event text;
begin
  select e.name into v_event
  from public.events e
  where e.require_dupr_id
    and e.id in (select (x ->> 'event_id')::uuid from jsonb_array_elements(coalesce(p_entries, '[]')) x)
  order by e.sort_order
  limit 1;
  if v_event is null then
    return;
  end if;
  if l.user_id is null then
    if p_self then
      raise exception '% needs a DUPR account. Connect DUPR, then register.', v_event using errcode = '42501';
    end if;
    raise exception '% needs a DUPR account, and this player hasn’t connected one. They can connect DUPR on their profile.', v_event
      using errcode = '42501';
  end if;
  if not ('BASIC_L1' = any (l.entitlements)) then
    raise exception 'DUPR has restricted % from rated play, so % can’t be entered.',
      case when p_self then 'your account' else 'this player' end, v_event using errcode = '42501';
  end if;
end $$;

-- Saving a profile no longer takes a DUPR ID or DUPR ratings: they come from
-- the DUPR link. A new profile picks up a link made before it was saved.
create or replace function public.save_my_profile(p_profile jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_first text := nullif(trim(p_profile ->> 'first_name'), '');
  v_last text := nullif(trim(p_profile ->> 'last_name'), '');
  v_gender text := nullif(p_profile ->> 'gender', '');
  l public.dupr_links;
begin
  if auth.uid() is null then
    raise exception 'Log in to save your profile' using errcode = '42501';
  end if;
  if v_first is null or v_last is null then
    raise exception 'Enter your first and last name' using errcode = '22023';
  end if;
  if v_gender not in ('male', 'female') then
    raise exception 'Unknown gender' using errcode = '22023';
  end if;
  select * into l from public.dupr_links where user_id = auth.uid();
  insert into public.players (user_id, first_name, last_name, email, phone, sms_opt_in, gender, birth_date,
                              dupr_id, dupr_doubles, dupr_singles, dupr_verified_at, self_rating, added_by)
  values (auth.uid(), v_first, v_last, (select lower(email) from auth.users where id = auth.uid()),
          nullif(trim(p_profile ->> 'phone'), ''), coalesce((p_profile ->> 'sms_opt_in')::boolean, false), v_gender,
          nullif(p_profile ->> 'birth_date', '')::date, l.dupr_id, l.doubles, l.singles, l.connected_at,
          nullif(p_profile ->> 'self_rating', '')::numeric, auth.uid())
  on conflict (user_id) do update
  set first_name = excluded.first_name, last_name = excluded.last_name, email = excluded.email,
      phone = excluded.phone, sms_opt_in = excluded.sms_opt_in, gender = excluded.gender,
      birth_date = excluded.birth_date, self_rating = excluded.self_rating;
  return public.get_my_profile();
end $$;

-- Registration takes DUPR from the registering player's DUPR link, never
-- from the form. Directors registering someone else enter no DUPR: the
-- player connects DUPR and registers themselves for a division that needs it.
create or replace function public.start_registration(p_tournament uuid, p_player jsonb, p_entries jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments;
  v_email text := lower(trim(p_player ->> 'email'));
  v_account text;
  v_self boolean;
  l public.dupr_links;
  v_result jsonb;
begin
  select * into t from public.tournaments where id = p_tournament;
  if not found then
    raise exception 'Tournament not found' using errcode = 'P0002';
  end if;
  select lower(u.email) into v_account from auth.users u where u.id = auth.uid();
  if not t.is_demo and not public.is_tournament_staff(p_tournament) then
    if v_account is null then
      raise exception 'Verify your email to register' using errcode = '42501';
    end if;
    if v_account is distinct from v_email then
      raise exception 'You’re verified as %. Register with that email, or verify %.', v_account, v_email using errcode = '42501';
    end if;
  end if;

  v_self := v_account is not null and v_account = v_email;
  if v_self then
    select * into l from public.dupr_links where user_id = auth.uid();
  end if;
  perform private.dupr_gate(p_entries, l, v_self or not public.is_tournament_staff(p_tournament));

  p_player := p_player - 'dupr_id' - 'dupr_doubles' - 'dupr_singles';
  if l.user_id is not null then
    p_player := p_player || jsonb_build_object('dupr_id', l.dupr_id, 'dupr_doubles', l.doubles, 'dupr_singles', l.singles);
  end if;
  v_result := private.register_player(p_tournament, p_player, p_entries);
  if l.user_id is not null then
    update public.players p set dupr_verified_at = l.connected_at
    from public.registrations r
    where r.id = (v_result ->> 'registration_id')::uuid and p.id = r.player_id;
  end if;
  return v_result;
end $$;

-- Adding a player by email: their DUPR only if it came from a DUPR login, and
-- a division that needs DUPR needs them connected.
create or replace function public.add_player_by_email(p_tournament uuid, p_email text, p_entries jsonb, p_options jsonb default '{}')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments;
  p public.players;
  l public.dupr_links;
  v_result jsonb;
  v_registration uuid;
  v_player uuid;
  v_events text;
  v_amount int;
begin
  perform private.require_staff(p_tournament);
  select * into t from public.tournaments where id = p_tournament;
  if t.simple then
    raise exception 'Basic tournaments don’t take registrations: add teams in Setup' using errcode = '55000';
  end if;
  if not exists (
    select 1 from auth.users u where lower(u.email) = lower(trim(p_email)) and private.email_confirmed(u)
  ) then
    raise exception 'No account with that email. They can sign up, or use the full registration form.' using errcode = 'P0002';
  end if;
  p := private.account_profile(p_email);
  if p.id is null or coalesce(trim(p.first_name), '') = '' or coalesce(trim(p.last_name), '') = '' then
    raise exception 'Their account has no name yet. Ask them to fill in their profile, or use the full registration form.'
      using errcode = '22023';
  end if;
  if exists (
    select 1 from public.registration_entries re
    join public.registrations r on r.id = re.registration_id and r.status in ('pending', 'paid')
    join public.players pl on pl.id = r.player_id
    where r.tournament_id = p_tournament and lower(pl.email) = lower(trim(p_email))
      and re.event_id in (select (x ->> 'event_id')::uuid from jsonb_array_elements(p_entries) x)
  ) then
    raise exception '% is already entered in one of those divisions', p.first_name || ' ' || p.last_name using errcode = '23505';
  end if;
  select * into l from public.dupr_links where user_id = p.user_id;
  perform private.dupr_gate(p_entries, l, false);

  v_result := private.register_player(p_tournament, jsonb_build_object(
    'first_name', p.first_name, 'last_name', p.last_name, 'email', lower(trim(p_email)),
    'phone', p.phone, 'sms_opt_in', p.sms_opt_in, 'gender', p.gender, 'birth_date', p.birth_date,
    'dupr_id', l.dupr_id, 'dupr_doubles', l.doubles, 'dupr_singles', l.singles, 'self_rating', p.self_rating,
    'waiver_accepted', coalesce((p_options ->> 'waiver_accepted')::boolean, false)
  ), p_entries);

  v_registration := (v_result ->> 'registration_id')::uuid;
  v_amount := (v_result ->> 'amount_cents')::int;
  select r.player_id into v_player from public.registrations r where r.id = v_registration;
  if l.user_id is not null then
    update public.players set dupr_verified_at = l.connected_at where id = v_player;
  end if;
  select string_agg(ev.name, ', ' order by ev.sort_order) into v_events
  from public.registration_entries re join public.events ev on ev.id = re.event_id
  where re.registration_id = v_registration;

  -- Paid (free) ones get the usual confirmation email. {url} becomes the site address.
  if v_result ->> 'status' = 'pending' and coalesce((p_options ->> 'send_pay_link')::boolean, true) then
    insert into public.notifications (tournament_id, player_id, kind, via, subject, body)
    values (t.id, v_player, 'added_by_director', 'email', 'You’ve been added to ' || t.name,
            'The organizers of ' || t.name || ' added you to ' || v_events || '. Pay $'
            || to_char(v_amount / 100.0, 'FM999990.00') || ' to finish registering and hold your spot: {url}/t/' || t.id
            || '/register/done?r=' || v_registration);
  elsif v_result ->> 'status' = 'waitlisted' then
    insert into public.notifications (tournament_id, player_id, kind, via, subject, body)
    values (t.id, v_player, 'added_by_director', 'email', 'You’re on the waitlist for ' || t.name,
            'The organizers of ' || t.name || ' put you on the waitlist for ' || v_events
            || '. Nothing is charged unless a spot opens; then we email you a link to pay. Your registration: {url}/t/'
            || t.id || '/register/done?r=' || v_registration);
  end if;
  return v_result;
end $$;

-- Looking an email up shows their official DUPR ratings only.
create or replace function public.find_player_account(p_tournament uuid, p_email text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.players;
  l public.dupr_links;
begin
  perform private.require_staff(p_tournament);
  if not exists (
    select 1 from auth.users u where lower(u.email) = lower(trim(p_email)) and private.email_confirmed(u)
  ) then
    return jsonb_build_object('found', false);
  end if;
  p := private.account_profile(p_email);
  if p.id is null or coalesce(trim(p.first_name), '') = '' or coalesce(trim(p.last_name), '') = '' then
    return jsonb_build_object('found', true, 'complete', false);
  end if;
  select * into l from public.dupr_links where user_id = p.user_id;
  return jsonb_build_object(
    'found', true, 'complete', true,
    'first_name', p.first_name, 'last_name', p.last_name,
    'dupr_doubles', l.doubles, 'dupr_singles', l.singles, 'self_rating', p.self_rating,
    'dupr_connected', l.user_id is not null,
    'has_gender', p.gender is not null, 'has_birth_date', p.birth_date is not null
  );
end $$;
