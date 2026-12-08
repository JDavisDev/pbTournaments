-- Match alerts with texting off. Court calls, court changes and the desk's
-- messages are queued as texts (via 'sms'); the sender delivers each as an
-- alert to the player's phones (the website on the Home Screen, or the app)
-- and texts only when none took it. With texting off (texting_off), texts
-- were dropped before they were queued, and the alerts went with them.
--
-- Now, with texting off, a text for a player with a phone for alerts is kept
-- and marked alert_only: the sender delivers it as an alert and never texts
-- it. Players without one get nothing, as before. Basic tournaments still
-- queue nothing.

alter table public.notifications add column alert_only boolean not null default false;

-- A phone signed in to one of the player's accounts: website alerts or the app.
create function private.has_alert_phone(p_player uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1
    from public.players p
    join auth.users u on u.id = p.user_id or (p.email is not null and lower(u.email) = lower(p.email))
    where p.id = p_player
      and (exists (select 1 from public.push_subscriptions s where s.user_id = u.id)
           or exists (select 1 from public.app_push_tokens t where t.user_id = u.id))
  )
$$;

-- As before (simple_tournaments), but with texting off a text goes on as an
-- alert when the player has a phone for one.
create or replace function private.skip_disabled_texts() returns trigger
language plpgsql set search_path = '' as $$
declare
  t public.tournaments;
begin
  select * into t from public.tournaments where id = new.tournament_id;
  if t.simple then
    return null;
  end if;
  if new.via = 'sms' and not t.texts_enabled then
    if not private.has_alert_phone(new.player_id) then
      return null;
    end if;
    new.alert_only := true;
  end if;
  return new;
end $$;

-- As before (push_alerts), plus alert_only.
create or replace function public.claim_notifications(p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_rows jsonb;
begin
  with claimed as (
    update public.notifications n
    set claimed_at = now()
    where n.id in (
      select id from public.notifications
      where claimed_at is null
      order by id
      limit p_limit
      for update skip locked
    )
    returning n.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'body', c.body, 'kind', c.kind, 'via', c.via, 'subject', c.subject,
           'phone', p.phone, 'sms_opt_in', p.sms_opt_in, 'email', p.email, 'report_code', m.report_code,
           'player_id', c.player_id, 'tournament_id', c.tournament_id, 'alert_only', c.alert_only
         ) order by c.id), '[]'::jsonb)
  into v_rows
  from claimed c
  join public.players p on p.id = c.player_id
  left join public.matches m on m.id = c.match_id;
  return v_rows;
end $$;
