-- Registration needs a verified email. Players still register without
-- making an account: the form emails a 6-digit code (Supabase Auth's
-- passwordless sign-in), and entering it signs them in quietly to a
-- password-less account for that email. So start_registration now checks
-- that the caller is signed in as the email being registered. The same code
-- sign-in finds their registrations later (my_registrations), and they can
-- add a password from their profile any time.
--
-- Not checked when tournament staff register someone, or on practice
-- tournaments (testers use made-up emails).
--
-- The registration logic itself is unchanged: it moves to
-- private.register_player, and public.start_registration checks the email
-- and calls it. Change registration in private.register_player.

alter function public.start_registration(uuid, jsonb, jsonb) set schema private;
alter function private.start_registration(uuid, jsonb, jsonb) rename to register_player;
revoke execute on function private.register_player(uuid, jsonb, jsonb) from public, anon, authenticated;

create function public.start_registration(p_tournament uuid, p_player jsonb, p_entries jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments;
  v_email text := lower(trim(p_player ->> 'email'));
  v_account text;
begin
  select * into t from public.tournaments where id = p_tournament;
  if not found then
    raise exception 'Tournament not found' using errcode = 'P0002';
  end if;
  if not t.is_demo and not public.is_tournament_staff(p_tournament) then
    select lower(u.email) into v_account from auth.users u where u.id = auth.uid();
    if v_account is null then
      raise exception 'Verify your email to register' using errcode = '42501';
    end if;
    if v_account is distinct from v_email then
      raise exception 'You’re verified as %. Register with that email, or verify %.', v_account, v_email using errcode = '42501';
    end if;
  end if;
  return private.register_player(p_tournament, p_player, p_entries);
end $$;
grant execute on function public.start_registration(uuid, jsonb, jsonb) to anon, authenticated;
