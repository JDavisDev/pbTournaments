-- Division alerts: a short call from the desk to everyone in a division
-- ("Please come to the tournament desk", "Bracket players, gather at
-- Court 1"), in place of a gym-wide announcement.
--
--  * On the division's pages, the tournament's pages and the app, labelled
--    with the division, for 30 minutes (events.alert / alert_at).
--  * To each player's phone as an alert: the app, or the website on the Home
--    Screen. Queued as a text of kind 'division_alert', so the sender alerts
--    first and texts only with texting on and no phone for alerts; never an
--    email. It follows the player's "messages from the desk" alert setting.
--
-- Kept quiet on purpose: short (140 characters), one alert per player per
-- send however many of their divisions were chosen, and each division at most
-- once every 2 minutes. On the phone each alert replaces the one before.

alter table public.events
  add column alert text,
  add column alert_at timestamptz;

-- division_alert follows the desk's settings (notification_settings).
create or replace function private.notification_group(p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_kind in ('court_assigned', 'court_changed', 'match_called_off') then 'calls'
    when p_kind = 'division_started' then 'starts'
    when p_kind in ('message', 'division_alert') then 'desk'
  end
$$;

/** Staff: alert everyone entered in these divisions. Returns the players alerted (queued). */
create function public.send_division_alert(p_tournament uuid, p_events uuid[], p_body text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_body text := regexp_replace(trim(coalesce(p_body, '')), '\s+', ' ', 'g');
  v_events uuid[];
  v_recent text;
  v_count int;
begin
  perform private.require_staff(p_tournament);
  if v_body = '' then
    raise exception 'Write the alert first' using errcode = '22023';
  end if;
  if length(v_body) > 140 then
    raise exception 'Keep the alert to 140 characters' using errcode = '22023';
  end if;
  select array_agg(e.id) into v_events
  from public.events e
  where e.tournament_id = p_tournament and e.id = any (p_events);
  if v_events is null then
    raise exception 'Choose a division' using errcode = '22023';
  end if;
  select string_agg(e.name, ', ' order by e.sort_order) into v_recent
  from public.events e
  where e.id = any (v_events) and e.alert_at > now() - interval '2 minutes';
  if v_recent is not null then
    raise exception '% just got an alert. Wait a couple of minutes before sending another.', v_recent using errcode = '22023';
  end if;

  update public.events set alert = v_body, alert_at = now() where id = any (v_events);

  with entered as (
    -- On a team that's still in.
    select tp.player_id, tm.event_id
    from public.teams tm
    join public.team_players tp on tp.team_id = tm.id
    where tm.event_id = any (v_events) and tm.withdrawn_at is null
    union
    -- Paid and entered, with or without a partner yet (not the waitlist).
    select r.player_id, re.event_id
    from public.registration_entries re
    join public.registrations r on r.id = re.registration_id and r.status = 'paid'
    where re.event_id = any (v_events) and not re.waitlisted
  ),
  per_player as (
    select en.player_id, string_agg(distinct ev.name, ', ') as divisions
    from entered en
    join public.events ev on ev.id = en.event_id
    group by en.player_id
  ),
  queued as (
    insert into public.notifications (tournament_id, player_id, kind, via, body)
    select p_tournament, pp.player_id, 'division_alert', 'sms', pp.divisions || ': ' || v_body
    from per_player pp
    returning 1
  )
  select count(*) into v_count from queued;
  return v_count;
end $$;

/** Staff: take a division's alert off its pages (alerts already sent stay sent). */
create function public.clear_division_alert(p_event uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_tournament uuid;
begin
  select tournament_id into v_tournament from public.events where id = p_event;
  if v_tournament is null then
    raise exception 'Division not found' using errcode = 'P0002';
  end if;
  perform private.require_staff(v_tournament);
  update public.events set alert = null where id = p_event;
end $$;

revoke execute on function public.send_division_alert(uuid, uuid[], text) from public, anon;
revoke execute on function public.clear_division_alert(uuid) from public, anon;
grant execute on function public.send_division_alert(uuid, uuid[], text) to authenticated;
grant execute on function public.clear_division_alert(uuid) to authenticated;
