-- Messages to divisions: the whole tournament or any set of divisions, to
-- everyone entered (on a team, or paid and waiting for a partner), not only
-- players already on teams. With p_start_times each player's message ends with
-- the start times of their own divisions among those chosen (the divisions'
-- saved start times, in the tournament's time zone).

create function public.send_division_message(
  p_tournament uuid,
  p_events uuid[],
  p_body text,
  p_via text[],
  p_subject text default null,
  p_start_times boolean default false
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments;
  v_events uuid[];
  v_count int;
begin
  perform private.require_staff(p_tournament);
  select * into t from public.tournaments where id = p_tournament;
  if coalesce(trim(p_body), '') = '' then
    raise exception 'Write a message first' using errcode = '22023';
  end if;
  if p_via is null or cardinality(p_via) = 0 or not p_via <@ array['sms', 'email'] then
    raise exception 'Choose text and/or email' using errcode = '22023';
  end if;
  -- Null: every division. Otherwise only this tournament's.
  select array_agg(e.id) into v_events
  from public.events e
  where e.tournament_id = p_tournament and (p_events is null or e.id = any (p_events));
  if v_events is null then
    raise exception 'Choose at least one division' using errcode = '22023';
  end if;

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
    select en.player_id,
           string_agg(
             '• ' || ev.name || ': ' || to_char(ev.not_before at time zone t.time_zone, 'Dy, Mon FMDD "at" FMHH12:MI AM'),
             E'\n' order by ev.not_before, ev.sort_order
           ) filter (where ev.not_before is not null) as times,
           count(*) filter (where ev.not_before is not null) as timed
    from entered en
    join public.events ev on ev.id = en.event_id
    group by en.player_id
  ),
  queued as (
    insert into public.notifications (tournament_id, player_id, kind, via, subject, body)
    select p_tournament, pp.player_id, 'message', v.via, nullif(trim(p_subject), ''),
           trim(p_body) || case
             when p_start_times and pp.times is not null
               then E'\n\n' || case when pp.timed = 1 then 'Your start time:' else 'Your start times:' end || E'\n' || pp.times
             else ''
           end
    from per_player pp
    cross join unnest(p_via) as v(via)
    returning 1
  )
  select count(*) into v_count from queued;
  return v_count;
end $$;
revoke execute on function public.send_division_message(uuid, uuid[], text, text[], text, boolean) from public, anon;
grant execute on function public.send_division_message(uuid, uuid[], text, text[], text, boolean) to authenticated;
