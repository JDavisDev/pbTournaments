-- How players hear about match day: for each kind of message, a phone alert
-- (the app, or the website on the Home Screen) and/or an email. Saved per
-- account, from the profile on the website or in the app.
--
--   calls   court calls, court changes, matches called off
--   starts  a division starting
--   desk    messages from the tournament desk
--
-- Defaults (an account that never changed them, or a player without one):
-- alerts for all three, email for the desk's messages only, which is what
-- happened before. Court calls keep at least one way on.
--
-- How it routes (private.route_notification, before each message is queued):
--  * Calls and starts are queued as texts (via 'sms'): the sender alerts the
--    player's phones and texts only when none took it (texting on). With an
--    email chosen, an email copy is queued too. Without the alert chosen, or
--    with texting off and no phone for alerts, the text-or-alert is dropped.
--  * The desk chooses its own channels. With texting off it emails: a player
--    who wants alerts for the desk's messages also gets one, and one who
--    turned the desk's email off doesn't get the email when an alert went.
-- Basic tournaments still queue nothing. Texts never go out with texting off.

create table public.notification_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  calls_alert boolean not null default true,
  calls_email boolean not null default false,
  starts_alert boolean not null default true,
  starts_email boolean not null default false,
  desk_alert boolean not null default true,
  desk_email boolean not null default true,
  updated_at timestamptz not null default now(),
  check (calls_alert or calls_email)
);
alter table public.notification_settings enable row level security;
revoke all on public.notification_settings from anon, authenticated;

/** The signed-in account's settings, defaults when never saved. */
create function public.my_notification_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'calls_alert', coalesce(s.calls_alert, true), 'calls_email', coalesce(s.calls_email, false),
    'starts_alert', coalesce(s.starts_alert, true), 'starts_email', coalesce(s.starts_email, false),
    'desk_alert', coalesce(s.desk_alert, true), 'desk_email', coalesce(s.desk_email, true))
  from (select auth.uid() as id) me
  left join public.notification_settings s on s.user_id = me.id
  where me.id is not null
$$;

create function public.save_notification_settings(p_settings jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Log in first' using errcode = '42501';
  end if;
  if not (coalesce((p_settings ->> 'calls_alert')::boolean, true) or coalesce((p_settings ->> 'calls_email')::boolean, false)) then
    raise exception 'Keep at least one way to hear about court calls' using errcode = '22023';
  end if;
  insert into public.notification_settings as s
    (user_id, calls_alert, calls_email, starts_alert, starts_email, desk_alert, desk_email)
  values (v_user,
          coalesce((p_settings ->> 'calls_alert')::boolean, true), coalesce((p_settings ->> 'calls_email')::boolean, false),
          coalesce((p_settings ->> 'starts_alert')::boolean, true), coalesce((p_settings ->> 'starts_email')::boolean, false),
          coalesce((p_settings ->> 'desk_alert')::boolean, true), coalesce((p_settings ->> 'desk_email')::boolean, true))
  on conflict (user_id) do update
  set calls_alert = excluded.calls_alert, calls_email = excluded.calls_email,
      starts_alert = excluded.starts_alert, starts_email = excluded.starts_email,
      desk_alert = excluded.desk_alert, desk_email = excluded.desk_email, updated_at = now();
  return public.my_notification_settings();
end $$;
revoke execute on function public.my_notification_settings() from public, anon;
revoke execute on function public.save_notification_settings(jsonb) from public, anon;
grant execute on function public.my_notification_settings() to authenticated;
grant execute on function public.save_notification_settings(jsonb) to authenticated;

/** Which settings a message kind follows: calls, starts, desk, or null (others, such as registration emails). */
create function private.notification_group(p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_kind in ('court_assigned', 'court_changed', 'match_called_off') then 'calls'
    when p_kind = 'division_started' then 'starts'
    when p_kind = 'message' then 'desk'
  end
$$;

/**
 * A player's choice for a group: 'alert' or 'email'. Players follow the
 * accounts they belong to (linked, or with their email); any of them asking
 * counts. Without an account, the defaults.
 */
create function private.player_wants(p_player uuid, p_group text, p_channel text) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(bool_or(case p_group || '_' || p_channel
                            when 'calls_alert' then s.calls_alert
                            when 'calls_email' then s.calls_email
                            when 'starts_alert' then s.starts_alert
                            when 'starts_email' then s.starts_email
                            when 'desk_alert' then s.desk_alert
                            when 'desk_email' then s.desk_email
                          end),
                  p_channel = 'alert' or p_group = 'desk')
  from public.players p
  join auth.users u on u.id = p.user_id or (p.email is not null and lower(u.email) = lower(p.email))
  join public.notification_settings s on s.user_id = u.id
  where p.id = p_player
$$;

/** Subject for a match-day email copy. */
create function private.notification_subject(p_kind text, p_tournament text) returns text
language sql immutable set search_path = '' as $$
  select p_tournament || ': ' || case p_kind
    when 'court_assigned' then 'your match is ready'
    when 'court_changed' then 'court change'
    when 'match_called_off' then 'match called off'
    when 'division_started' then 'your division has started'
    else 'update'
  end
$$;

-- Replaces skip_disabled_texts (alerts_with_texting_off), with the settings.
create or replace function private.skip_disabled_texts() returns trigger
language plpgsql set search_path = '' as $$
declare
  t public.tournaments;
  v_group text := private.notification_group(new.kind);
  v_alert boolean;
begin
  select * into t from public.tournaments where id = new.tournament_id;
  if t.simple then
    return null;
  end if;
  -- Copies this function queued go as they are.
  if new.alert_only or v_group is null then
    if new.via = 'sms' and not t.texts_enabled and not new.alert_only then
      return null;
    end if;
    return new;
  end if;

  v_alert := private.player_wants(new.player_id, v_group, 'alert');

  if new.via = 'sms' then
    -- The desk chose to text; for calls and starts, the email copy.
    if v_group <> 'desk' and private.player_wants(new.player_id, v_group, 'email') then
      insert into public.notifications (tournament_id, player_id, match_id, kind, via, subject, body)
      values (new.tournament_id, new.player_id, new.match_id, new.kind, 'email',
              private.notification_subject(new.kind, t.name), new.body);
    end if;
    if not v_alert then
      return null;
    end if;
    -- Texting on: as before, an alert, else a text.
    if t.texts_enabled then
      return new;
    end if;
    if private.has_alert_phone(new.player_id) then
      new.alert_only := true;
      return new;
    end if;
    return null;
  end if;

  -- Email. The desk's: with texting off, an alert too for players who want one.
  if v_group = 'desk' and not t.texts_enabled and v_alert and private.has_alert_phone(new.player_id) then
    insert into public.notifications (tournament_id, player_id, match_id, kind, via, subject, body, alert_only)
    values (new.tournament_id, new.player_id, new.match_id, new.kind, 'sms', new.subject, new.body, true);
    if not private.player_wants(new.player_id, 'desk', 'email') then
      return null;
    end if;
  end if;
  return new;
end $$;
