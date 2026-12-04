-- Match alerts to the Android and iPhone app (mobile/courtside), alongside
-- the website's web push (push_alerts). A signed-in app saves its device
-- token: Firebase Cloud Messaging's on Android, Apple's (APNs) on iPhone. The
-- sender (web/src/server/texts.ts) delivers a player's alerts to every phone
-- of their account, web or app, before falling back to a text.

create table public.app_push_tokens (
  token text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);
create index on public.app_push_tokens (user_id);
-- Only through the functions below.
alter table public.app_push_tokens enable row level security;
revoke all on public.app_push_tokens from anon, authenticated;

-- Signed in: this phone gets the account's match alerts. A phone that was
-- someone else's moves to this account.
create function public.save_app_push_token(p_token text, p_platform text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Log in to get match alerts' using errcode = '42501';
  end if;
  if p_platform not in ('android', 'ios') then
    raise exception 'Unknown platform' using errcode = '22023';
  end if;
  if coalesce(length(p_token), 0) not between 32 and 4096 then
    raise exception 'Not a device token' using errcode = '22023';
  end if;
  insert into public.app_push_tokens (token, user_id, platform)
  values (p_token, auth.uid(), p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform;
end $$;

-- Signed in: stop this phone's alerts (signing out).
create function public.delete_app_push_token(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from public.app_push_tokens where token = p_token and user_id = auth.uid()
$$;

-- Server: the app phones for a player, through the account linked to them or
-- signed in with their email (as push_targets does for the website).
create function public.app_push_targets(p_player uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(distinct jsonb_build_object('token', t.token, 'platform', t.platform)), '[]'::jsonb)
  from public.players p
  join auth.users u on u.id = p.user_id or (p.email is not null and lower(u.email) = lower(p.email))
  join public.app_push_tokens t on t.user_id = u.id
  where p.id = p_player
$$;

-- Server: after sending. Tokens Firebase or Apple say are gone are removed.
-- p_sent, p_gone: JSON arrays of tokens.
create function public.app_push_sent(p_sent jsonb, p_gone jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  with gone as (delete from public.app_push_tokens
                where token in (select jsonb_array_elements_text(p_gone)) returning 1),
       sent as (update public.app_push_tokens set last_sent_at = now()
                where token in (select jsonb_array_elements_text(p_sent)) returning 1)
  select jsonb_build_object('gone', (select count(*) from gone), 'sent', (select count(*) from sent))
$$;

revoke execute on function public.save_app_push_token(text, text) from public, anon;
revoke execute on function public.delete_app_push_token(text) from public, anon;
revoke execute on function public.app_push_targets(uuid) from public, anon, authenticated;
revoke execute on function public.app_push_sent(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.save_app_push_token(text, text), public.delete_app_push_token(text) to authenticated;
grant execute on function public.app_push_targets(uuid), public.app_push_sent(jsonb, jsonb) to service_role;
