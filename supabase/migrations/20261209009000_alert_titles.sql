-- Match alerts lead with the court ("Court 3 · You're up"), so a glance at a
-- phone's lock screen or a watch is enough. The sender builds the title from
-- these; the queued text stays as it was for texts and emails.

-- As before (alerts_with_texting_off), plus the match's court and division,
-- the player's opponent, and the tournament's name.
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
           'player_id', c.player_id, 'tournament_id', c.tournament_id, 'alert_only', c.alert_only,
           'tournament_name', t.name,
           'court_name', (select ct.name from public.courts ct where ct.id = m.court_id),
           'event_name', (select e.name from public.events e where e.id = m.event_id),
           'opponent', (select o.name
                        from public.team_players tp
                        join public.teams o on o.id = case when tp.team_id = m.team1_id then m.team2_id else m.team1_id end
                        where tp.player_id = c.player_id and tp.team_id in (m.team1_id, m.team2_id)
                        limit 1)
         ) order by c.id), '[]'::jsonb)
  into v_rows
  from claimed c
  join public.players p on p.id = c.player_id
  join public.tournaments t on t.id = c.tournament_id
  left join public.matches m on m.id = c.match_id;
  return v_rows;
end $$;
