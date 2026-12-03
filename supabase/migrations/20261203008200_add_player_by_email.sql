-- Directors add a player by email: someone with an account (so a confirmed
-- email) and a profile. The registration is built here from their profile,
-- so the director never sees the player's birth date or phone; looking an
-- email up shows only a name and ratings, to check it's the right person.
-- (Linked to DUPR becomes a second requirement once DUPR login exists.)
--
-- The player pays from an emailed link, or the director takes their card at
-- the desk through the usual checkout. Free entries are in at once.
-- The full registration form stays for players without an account.

-- Supabase's auth.users records when an email was confirmed; the local and
-- test stand-ins have no such column, and their accounts count as confirmed.
create function private.email_confirmed(u auth.users) returns boolean
language sql stable set search_path = '' as $$
  select not (to_jsonb(u) ? 'email_confirmed_at') or (to_jsonb(u) ->> 'email_confirmed_at') is not null
$$;

-- The account with this confirmed email, and its profile (players.user_id).
create function private.account_profile(p_email text) returns public.players
language sql stable security definer set search_path = '' as $$
  select p.*
  from auth.users u
  join public.players p on p.user_id = u.id
  where lower(u.email) = lower(trim(p_email)) and private.email_confirmed(u)
  limit 1
$$;

-- Staff: whether this email can be added, with just enough to recognize them.
-- {found: false} when there's no account (or it isn't confirmed), {found:
-- true, complete: false} when it has no name yet.
create function public.find_player_account(p_tournament uuid, p_email text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.players;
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
  return jsonb_build_object(
    'found', true, 'complete', true,
    'first_name', p.first_name, 'last_name', p.last_name,
    'dupr_doubles', p.dupr_doubles, 'dupr_singles', p.dupr_singles, 'self_rating', p.self_rating,
    'has_gender', p.gender is not null, 'has_birth_date', p.birth_date is not null
  );
end $$;
revoke execute on function public.find_player_account(uuid, text) from public, anon;
grant execute on function public.find_player_account(uuid, text) to authenticated;

-- Staff: register the account with this email, from its profile. p_entries
-- as in start_registration: [{event_id, partner_name, partner_email}].
-- p_options: {waiver_accepted, send_pay_link} (send_pay_link default true:
-- an amount due is emailed as a link to pay; false when the director takes
-- the card at the desk). Returns start_registration's result.
create function public.add_player_by_email(p_tournament uuid, p_email text, p_entries jsonb, p_options jsonb default '{}')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments;
  p public.players;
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

  v_result := private.register_player(p_tournament, jsonb_build_object(
    'first_name', p.first_name, 'last_name', p.last_name, 'email', lower(trim(p_email)),
    'phone', p.phone, 'sms_opt_in', p.sms_opt_in, 'gender', p.gender, 'birth_date', p.birth_date,
    'dupr_id', p.dupr_id, 'dupr_doubles', p.dupr_doubles, 'dupr_singles', p.dupr_singles, 'self_rating', p.self_rating,
    'waiver_accepted', coalesce((p_options ->> 'waiver_accepted')::boolean, false)
  ), p_entries);

  v_registration := (v_result ->> 'registration_id')::uuid;
  v_amount := (v_result ->> 'amount_cents')::int;
  select r.player_id into v_player from public.registrations r where r.id = v_registration;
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
revoke execute on function public.add_player_by_email(uuid, text, jsonb, jsonb) from public, anon;
grant execute on function public.add_player_by_email(uuid, text, jsonb, jsonb) to authenticated;
