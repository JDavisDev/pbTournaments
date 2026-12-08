-- Signed in: this account's app phones, for a test notification
-- (/api/push/app-test, from the app's debug builds).
create function public.my_app_push_tokens() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('token', t.token, 'platform', t.platform) order by t.created_at), '[]'::jsonb)
  from public.app_push_tokens t
  where t.user_id = auth.uid()
$$;
revoke execute on function public.my_app_push_tokens() from public, anon;
grant execute on function public.my_app_push_tokens() to authenticated;
