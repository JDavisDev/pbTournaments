-- Sending a final division's matches to DUPR through its API (Send to DUPR),
-- alongside the CSV file for DUPR's club import. The server sends them: the
-- director presses the button, /api/dupr/matches checks they're staff, reads
-- the matches with dupr_upload_list and records what DUPR said with
-- dupr_record_sent. Both are server only.
--
-- Per match:
--  * dupr_identifier: our ID for the match in DUPR, new each time it's created there.
--  * dupr_match_code: DUPR's code for it, to delete it.
--  * dupr_sent_games: the scores sent. A final score that differs (the
--    division was reopened and corrected) is sent again: deleted in DUPR and
--    created anew, since DUPR updates need its own numeric match ID.
--  * dupr_error: why DUPR turned it down last time.
-- dupr_exported_at stays the "sent" mark, by file or API. A match marked
-- sent by file (no match code) is never sent again by the API.

alter table public.matches
  add column dupr_identifier text,
  add column dupr_match_code text,
  add column dupr_sent_games jsonb,
  add column dupr_error text;

-- Server only: a final, DUPR-rated division's played matches, ready to send.
create function public.dupr_upload_list(p_tournament uuid, p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  t public.tournaments;
  e public.events;
begin
  select * into t from public.tournaments where id = p_tournament;
  select * into e from public.events where id = p_event and tournament_id = p_tournament;
  if e.id is null then
    raise exception 'Division not found' using errcode = 'P0002';
  end if;
  if not e.dupr_rated then
    raise exception '% isn’t DUPR rated. Turn on Results go to DUPR in Setup.', e.name using errcode = '55000';
  end if;
  if e.finalized_at is null then
    raise exception 'Finalize % first: only final results go to DUPR.', e.name using errcode = '55000';
  end if;
  return jsonb_build_object(
    'event', t.name || ' - ' || e.name,
    'format', case when e.kind = 'singles' then 'SINGLES' else 'DOUBLES' end,
    'location', t.location,
    'score_type', t.dupr_score_type,
    'matches', coalesce((
      with sides as (
        select m.id, s.slot,
               array_agg(p.first_name || ' ' || p.last_name order by p.last_name, p.first_name) as names,
               array_agg(upper(p.dupr_id) order by p.last_name, p.first_name) as ids
        from public.matches m
        cross join lateral (values (1, m.team1_id), (2, m.team2_id)) as s(slot, team_id)
        join public.team_players tp on tp.team_id = s.team_id
        join public.players p on p.id = tp.player_id
        where m.event_id = p_event and m.status = 'completed' and not m.forfeit and not m.is_bye
        group by m.id, s.slot
      )
      select jsonb_agg(jsonb_build_object(
        'match_id', m.id,
        'label', m.label,
        'date', to_char(m.completed_at at time zone t.time_zone, 'YYYY-MM-DD'),
        'games', m.games,
        'a_names', to_jsonb(a.names), 'a_ids', to_jsonb(a.ids),
        'b_names', to_jsonb(b.names), 'b_ids', to_jsonb(b.ids),
        'exported_at', m.dupr_exported_at,
        'identifier', m.dupr_identifier,
        'match_code', m.dupr_match_code,
        'sent_games', m.dupr_sent_games
      ) order by m.completed_at)
      from public.matches m
      join sides a on a.id = m.id and a.slot = 1
      join sides b on b.id = m.id and b.slot = 2
    ), '[]'::jsonb)
  );
end $$;
revoke execute on function public.dupr_upload_list(uuid, uuid) from public, anon, authenticated;
grant execute on function public.dupr_upload_list(uuid, uuid) to service_role;

-- Server only: what DUPR said about each match sent. p_results:
-- [{match_id, ok, identifier, match_code, games}] for a match DUPR took, or
-- [{match_id, ok: false, error, deleted}] for one it turned down (deleted:
-- the old copy in DUPR was removed first, so the match isn't in DUPR now).
create function public.dupr_record_sent(p_tournament uuid, p_results jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    select * from jsonb_to_recordset(p_results)
      as x(match_id uuid, ok boolean, identifier text, match_code text, games jsonb, error text, deleted boolean)
  loop
    if r.ok then
      update public.matches
      set dupr_identifier = r.identifier, dupr_match_code = r.match_code, dupr_sent_games = r.games,
          dupr_exported_at = now(), dupr_error = null
      where id = r.match_id and tournament_id = p_tournament;
    elsif coalesce(r.deleted, false) then
      update public.matches
      set dupr_identifier = null, dupr_match_code = null, dupr_sent_games = null, dupr_exported_at = null,
          dupr_error = r.error
      where id = r.match_id and tournament_id = p_tournament;
    else
      update public.matches set dupr_error = r.error where id = r.match_id and tournament_id = p_tournament;
    end if;
  end loop;
end $$;
revoke execute on function public.dupr_record_sent(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.dupr_record_sent(uuid, jsonb) to service_role;
