-- Looking for a partner. A player posts themselves on a doubles division's
-- partner list, registered or not (most divisions require a partner, so
-- people need to find one before they can register). The public list shows
-- first name, last initial, rating and a short note; never an email or phone.
-- Others ask to partner through the site, signed in, which emails the poster
-- their name, account email (so it's one they've proved is theirs), phone and
-- message, and the two of them sort it out.
--
-- Teams still form the usual way (private.form_teams): each names the other,
-- at registration or afterwards from their registration page
-- (set_entry_partner), and the team is made once both have paid.
--
-- A post leaves the list when its poster is on a team in the division or has
-- named a partner there, when the division starts or registration closes, or
-- when the poster (with the link in their email) or a director removes it.

create table public.partner_posts (
  id uuid primary key default gen_random_uuid(),
  -- Only in the poster's emails: opens their post so they can remove it.
  manage_token uuid not null unique default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  -- Who the emails go to: their registration's player, else one made for the post.
  player_id uuid not null references public.players (id) on delete cascade,
  registration_id uuid references public.registrations (id) on delete set null,
  first_name text not null,
  last_name text not null,
  email text not null,
  gender text check (gender in ('male', 'female')),
  rating numeric(4, 3),
  note text check (length(note) <= 200),
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
create unique index partner_posts_one_per_division on public.partner_posts (event_id, lower(email)) where removed_at is null;
create index on public.partner_posts (tournament_id);

-- Each "Ask to partner": kept to limit how many one email can send.
create table public.partner_asks (
  id bigint generated always as identity primary key,
  post_id uuid not null references public.partner_posts (id) on delete cascade,
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  from_name text not null,
  from_email text not null,
  from_phone text,
  message text,
  created_at timestamptz not null default now()
);
create unique index partner_asks_once on public.partner_asks (post_id, lower(from_email));
create index on public.partner_asks (tournament_id, lower(from_email));

-- Reached only through the functions below.
alter table public.partner_posts enable row level security;
alter table public.partner_asks enable row level security;
revoke all on public.partner_posts, public.partner_asks from anon, authenticated;

-- On the list: not removed, the division open to sign-ups and not started,
-- and the poster not yet on a team there or waiting on a partner they named.
create function private.partner_post_live(p public.partner_posts) returns boolean
language sql stable security definer set search_path = '' as $$
  select p.removed_at is null
     and exists (
       select 1 from public.events e
       join public.tournaments t on t.id = e.tournament_id
       where e.id = p.event_id and e.kind = 'doubles' and e.started_at is null
         and not t.simple and t.archived_at is null and private.registration_open(t)
     )
     and not exists (
       select 1 from public.teams tm
       join public.team_players tp on tp.team_id = tm.id
       join public.players pl on pl.id = tp.player_id
       where tm.event_id = p.event_id and tm.withdrawn_at is null and lower(pl.email) = lower(p.email)
     )
     and not exists (
       select 1 from public.registration_entries re
       join public.registrations r on r.id = re.registration_id and r.status in ('pending', 'paid')
       join public.players pl on pl.id = r.player_id
       where re.event_id = p.event_id and re.partner_email is not null and lower(pl.email) = lower(p.email)
     )
$$;

-- The poster's registration in the division, if they have one, for the link in their emails.
create function private.partner_post_registration(p public.partner_posts) returns uuid
language sql stable security definer set search_path = '' as $$
  select r.id
  from public.registration_entries re
  join public.registrations r on r.id = re.registration_id and r.status in ('pending', 'paid')
  join public.players pl on pl.id = r.player_id
  where re.event_id = p.event_id and lower(pl.email) = lower(p.email)
  order by r.id = p.registration_id desc, r.created_at desc
  limit 1
$$;

-- Anyone: everyone looking for a partner in the tournament. Gender only in mixed divisions.
create function public.partner_list(p_tournament uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id,
           'event_id', p.event_id,
           'first_name', p.first_name,
           'last_initial', left(p.last_name, 1),
           'gender', case when e.gender = 'mixed' then p.gender end,
           'rating', p.rating,
           'note', p.note,
           'created_at', p.created_at,
           'registered', exists (
             select 1 from public.registration_entries re
             join public.registrations r on r.id = re.registration_id and r.status = 'paid'
             join public.players pl on pl.id = r.player_id
             where re.event_id = p.event_id and not re.waitlisted and lower(pl.email) = lower(p.email)
           )
         ) order by e.sort_order, p.created_at), '[]'::jsonb)
  from public.partner_posts p
  join public.events e on e.id = p.event_id
  where p.tournament_id = p_tournament and private.partner_post_live(p)
$$;
grant execute on function public.partner_list(uuid) to anon, authenticated;

-- Anyone: go on a division's partner list. p_post has first_name, last_name,
-- email, gender, rating and note; or registration_id and note, to post as
-- that registration's player (from their registration page, or right after
-- registering). Posting again from a registration changes the note.
create function public.post_partner_listing(p_event uuid, p_post jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e public.events;
  t public.tournaments;
  r public.registrations;
  pl public.players;
  v_post public.partner_posts;
  v_first text;
  v_last text;
  v_email text;
  v_gender text;
  v_rating numeric;
  v_note text := nullif(trim(p_post ->> 'note'), '');
  v_player uuid;
  v_registration uuid;
begin
  select * into e from public.events where id = p_event;
  if not found then
    raise exception 'Division not found' using errcode = 'P0002';
  end if;
  select * into t from public.tournaments where id = e.tournament_id;
  if e.kind <> 'doubles' then
    raise exception 'The partner list is for doubles divisions' using errcode = '22023';
  end if;
  if t.simple or t.archived_at is not null or not private.registration_open(t) then
    raise exception 'Registration for % is not open', t.name using errcode = '55000';
  end if;
  if e.started_at is not null then
    raise exception '% has already started', e.name using errcode = '55000';
  end if;
  if length(v_note) > 200 then
    raise exception 'Keep your note to 200 characters' using errcode = '22023';
  end if;

  if nullif(p_post ->> 'registration_id', '') is not null then
    select * into r from public.registrations
    where id = (p_post ->> 'registration_id')::uuid and tournament_id = t.id and status in ('pending', 'paid');
    if not found or not exists (
      select 1 from public.registration_entries
      where registration_id = r.id and event_id = e.id and team_id is null and partner_email is null
    ) then
      raise exception 'You’re not entered in % without a partner', e.name using errcode = '22023';
    end if;
    select * into pl from public.players where id = r.player_id;
    v_player := pl.id;
    v_registration := r.id;
    v_first := pl.first_name;
    v_last := pl.last_name;
    v_email := lower(pl.email);
    v_gender := pl.gender;
    v_rating := coalesce(pl.dupr_doubles, pl.self_rating);
  else
    v_first := nullif(trim(p_post ->> 'first_name'), '');
    v_last := nullif(trim(p_post ->> 'last_name'), '');
    v_email := lower(nullif(trim(p_post ->> 'email'), ''));
    v_gender := nullif(p_post ->> 'gender', '');
    if v_first is null or v_last is null then
      raise exception 'Enter your first and last name' using errcode = '22023';
    end if;
    if length(v_first) > 60 or length(v_last) > 60 then
      raise exception 'That name is too long' using errcode = '22023';
    end if;
    if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'Enter a valid email address' using errcode = '22023';
    end if;
    if v_gender is not null and v_gender not in ('male', 'female') then
      raise exception 'Unknown gender' using errcode = '22023';
    end if;
    begin
      v_rating := nullif(trim(p_post ->> 'rating'), '')::numeric;
    exception when others then
      raise exception 'Enter your rating as a number, like 3.5' using errcode = '22023';
    end;
    if v_rating is not null and (v_rating < 1 or v_rating > 8) then
      raise exception 'Enter a rating between 1 and 8' using errcode = '22023';
    end if;
  end if;

  if e.gender = 'mixed' and v_gender is null then
    raise exception 'Choose your gender for mixed doubles' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.teams tm
    join public.team_players tp on tp.team_id = tm.id
    join public.players p2 on p2.id = tp.player_id
    where tm.event_id = e.id and tm.withdrawn_at is null and lower(p2.email) = v_email
  ) then
    raise exception 'You already have a partner in %', e.name using errcode = '55000';
  end if;

  select * into v_post from public.partner_posts where event_id = e.id and lower(email) = v_email and removed_at is null;
  if found then
    -- Only the registration (whose id is private to the player) can change a post.
    if v_registration is null then
      raise exception 'You’re already on the partner list for %. The email we sent you has a link to change it.', e.name
        using errcode = '23505';
    end if;
    update public.partner_posts
    set note = v_note, rating = coalesce(v_rating, rating), registration_id = v_registration
    where id = v_post.id
    returning * into v_post;
    return jsonb_build_object('id', v_post.id, 'updated', true);
  end if;

  if v_player is null then
    insert into public.players (first_name, last_name, email, gender, added_by)
    values (v_first, v_last, v_email, v_gender, null)
    returning id into v_player;
  end if;
  insert into public.partner_posts (tournament_id, event_id, player_id, registration_id, first_name, last_name, email,
                                    gender, rating, note, created_at)
  values (t.id, e.id, v_player, v_registration, v_first, v_last, v_email, v_gender, v_rating, v_note, private.clock())
  returning * into v_post;

  -- {url} becomes the site address when the message is sent.
  insert into public.notifications (tournament_id, player_id, kind, via, subject, body)
  values (t.id, v_player, 'partner_post', 'email', 'You’re on the partner list for ' || e.name,
          'You’re on the partner list for ' || e.name || ' at ' || t.name || '. When someone asks to partner with you, '
          || 'we’ll email you their name and how to reach them. Your email isn’t shown on the list. '
          || 'Found a partner, or changed your mind? Take yourself off the list here: {url}/t/' || t.id
          || '/partners?post=' || v_post.manage_token);
  return jsonb_build_object('id', v_post.id, 'updated', false);
end $$;
grant execute on function public.post_partner_listing(uuid, jsonb) to anon, authenticated;

-- Signed-in players: ask someone on the list to partner. p_from has name,
-- phone (optional), rating (optional) and message (optional). The poster gets
-- an email with them and the account's email; the asker's details go nowhere
-- else. On practice tournaments an account without an email (a demo guest)
-- can give one in p_from.email.
create function public.ask_partner(p_post uuid, p_from jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_post public.partner_posts;
  e public.events;
  t public.tournaments;
  v_name text := nullif(trim(p_from ->> 'name'), '');
  v_email text;
  v_phone text := nullif(trim(p_from ->> 'phone'), '');
  v_rating text := nullif(trim(p_from ->> 'rating'), '');
  v_message text := nullif(trim(p_from ->> 'message'), '');
  v_registration uuid;
begin
  select * into v_post from public.partner_posts where id = p_post;
  if not found or not private.partner_post_live(v_post) then
    raise exception 'This player has found a partner or left the list' using errcode = '55000';
  end if;
  select * into e from public.events where id = v_post.event_id;
  select * into t from public.tournaments where id = v_post.tournament_id;
  if auth.uid() is null then
    raise exception 'Sign in to ask someone to partner' using errcode = '42501';
  end if;
  select lower(nullif(trim(u.email), '')) into v_email from auth.users u where u.id = auth.uid();
  if v_email is null and t.is_demo then
    v_email := lower(nullif(trim(p_from ->> 'email'), ''));
  end if;
  if v_email is null then
    raise exception 'Your account needs an email address to ask someone to partner' using errcode = '22023';
  end if;
  if v_name is null or length(v_name) > 80 then
    raise exception 'Enter your name' using errcode = '22023';
  end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid email address' using errcode = '22023';
  end if;
  if length(v_phone) > 30 then
    raise exception 'Enter a valid phone number' using errcode = '22023';
  end if;
  if length(v_rating) > 10 then
    raise exception 'Enter your rating as a number, like 3.5' using errcode = '22023';
  end if;
  if length(v_message) > 500 then
    raise exception 'Keep your message to 500 characters' using errcode = '22023';
  end if;
  if v_email = lower(v_post.email) then
    raise exception 'That’s your own post' using errcode = '22023';
  end if;
  if exists (select 1 from public.partner_asks where post_id = p_post and lower(from_email) = v_email) then
    raise exception 'You already asked %. They have your details.', v_post.first_name using errcode = '23505';
  end if;
  if (select count(*) from public.partner_asks
      where tournament_id = t.id and lower(from_email) = v_email and created_at > private.clock() - interval '1 day') >= 10 then
    raise exception 'That’s a lot of requests for one day. Try again tomorrow.' using errcode = '54000';
  end if;

  insert into public.partner_asks (post_id, tournament_id, from_name, from_email, from_phone, message, created_at)
  values (p_post, t.id, v_name, v_email, v_phone, v_message, private.clock());

  v_registration := private.partner_post_registration(v_post);
  insert into public.notifications (tournament_id, player_id, kind, via, subject, body)
  values (t.id, v_post.player_id, 'partner_ask', 'email', v_name || ' would like to partner with you',
          v_name || coalesce(' (rating ' || v_rating || ')', '') || ' saw you on the partner list for ' || e.name || ' at '
          || t.name || ' and would like to play with you.'
          || coalesce(' Their message: “' || v_message || '”', '')
          || ' Reach them at ' || v_email || coalesce(' or ' || v_phone, '') || '. '
          || case when v_registration is not null
               then 'If you team up, add them as your partner on your registration: {url}/t/' || t.id
                    || '/register/done?r=' || v_registration || ' and they name you when they register.'
               else 'If you team up, you each register and name the other as your partner: {url}/t/' || t.id
                    || '/register?event=' || e.id
             end
          || ' Your team is set once you’ve both done that. Found a partner? Take yourself off the list: {url}/t/'
          || t.id || '/partners?post=' || v_post.manage_token);
  return jsonb_build_object('first_name', v_post.first_name);
end $$;
revoke execute on function public.ask_partner(uuid, jsonb) from public, anon;
grant execute on function public.ask_partner(uuid, jsonb) to authenticated;

-- Anyone with the link from their email: their post.
create function public.get_partner_post(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'event_id', p.event_id, 'event_name', e.name, 'first_name', p.first_name, 'last_name', p.last_name,
    'rating', p.rating, 'note', p.note, 'removed', p.removed_at is not null, 'live', private.partner_post_live(p),
    'asks', (select count(*) from public.partner_asks a where a.post_id = p.id)
  )
  from public.partner_posts p
  join public.events e on e.id = p.event_id
  where p.manage_token = p_token
$$;
grant execute on function public.get_partner_post(uuid) to anon, authenticated;

-- Anyone with the link from their email: off the list.
create function public.remove_partner_post(p_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.partner_posts set removed_at = coalesce(removed_at, private.clock()) where manage_token = p_token;
  if not found then
    raise exception 'Post not found' using errcode = 'P0002';
  end if;
end $$;
grant execute on function public.remove_partner_post(uuid) to anon, authenticated;

-- Directors: take a post off the list.
create function public.staff_remove_partner_post(p_post uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_tournament uuid;
begin
  select tournament_id into v_tournament from public.partner_posts where id = p_post;
  if not found then
    raise exception 'Post not found' using errcode = 'P0002';
  end if;
  perform private.require_staff(v_tournament);
  update public.partner_posts set removed_at = coalesce(removed_at, private.clock()) where id = p_post;
end $$;
grant execute on function public.staff_remove_partner_post(uuid) to authenticated;

-- Anyone with their registration link: name a partner for a doubles entry
-- that has none (they found one on the partner list, or later on). When the
-- partner has registered naming them too, the team forms now; otherwise it
-- forms when the partner registers. Entries paid for by or for a partner keep
-- the partner they were paid with.
create function public.set_entry_partner(p_registration uuid, p_event uuid, p_name text, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.registrations;
  t public.tournaments;
  e public.events;
  me public.players;
  re public.registration_entries;
  v_name text := nullif(trim(p_name), '');
  v_email text := lower(nullif(trim(p_email), ''));
  v_team record;
begin
  select * into r from public.registrations where id = p_registration;
  if not found or r.status not in ('pending', 'paid') then
    raise exception 'Registration not found' using errcode = 'P0002';
  end if;
  select * into t from public.tournaments where id = r.tournament_id;
  if t.status in ('complete', 'cancelled') or t.archived_at is not null then
    raise exception '% is closed', t.name using errcode = '55000';
  end if;
  select * into re from public.registration_entries where registration_id = r.id and event_id = p_event;
  if not found then
    raise exception 'You’re not entered in this division' using errcode = 'P0002';
  end if;
  select * into e from public.events where id = p_event;
  if e.kind <> 'doubles' then
    raise exception '% is singles', e.name using errcode = '22023';
  end if;
  if e.started_at is not null then
    raise exception '% has already started. Ask the desk to pair you.', e.name using errcode = '55000';
  end if;
  if re.team_id is not null then
    raise exception 'You already have a team in %', e.name using errcode = '55000';
  end if;
  if re.partner_paid_cents > 0 or re.paid_by_registration_id is not null then
    raise exception 'Your partner in % came with the entry fee paid for them. Ask the director to change it.', e.name
      using errcode = '55000';
  end if;
  if v_name is null or length(v_name) > 120 then
    raise exception 'Enter your partner’s name' using errcode = '22023';
  end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter your partner’s email' using errcode = '22023';
  end if;
  select * into me from public.players where id = r.player_id;
  if v_email = lower(me.email) then
    raise exception 'Enter your partner’s email, not yours' using errcode = '22023';
  end if;
  perform private.lock_tournament(t.id);

  update public.registration_entries set partner_name = v_name, partner_email = v_email
  where registration_id = r.id and event_id = p_event;
  if r.status = 'paid' then
    perform private.form_teams(r.id);
  end if;
  -- Named a partner: off the partner list.
  update public.partner_posts set removed_at = private.clock()
  where event_id = p_event and lower(email) = lower(me.email) and removed_at is null;

  select tm.id, tm.name into v_team
  from public.registration_entries x join public.teams tm on tm.id = x.team_id
  where x.registration_id = r.id and x.event_id = p_event;
  return jsonb_build_object('team_id', v_team.id, 'team_name', v_team.name);
end $$;
grant execute on function public.set_entry_partner(uuid, uuid, text, text) to anon, authenticated;
