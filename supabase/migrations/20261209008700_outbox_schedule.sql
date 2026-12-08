-- Sends the message outbox: every 30 seconds, when messages are waiting, the
-- database calls the website's sender (/api/texts/send), which delivers
-- emails, match alerts (website and app) and texts. pg_cron + pg_net.
--
-- Off until two Vault secrets exist (Supabase → Project Settings → Vault, or
-- `select vault.create_secret('<value>', '<name>')`):
--   outbox_url   https://courtsidetournaments.com/api/texts/send
--   cron_secret  the website's CRON_SECRET
-- Nothing else needs it: another scheduler calling the sender works the same
-- (messages are claimed once, whoever asks first).

create function private.send_outbox() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  if to_regnamespace('net') is null or to_regclass('vault.decrypted_secrets') is null then
    return;
  end if;
  if not exists (select 1 from public.notifications where claimed_at is null) then
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'outbox_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
    perform cron.schedule('send-outbox', '30 seconds', 'select private.send_outbox()');
  end if;
end $$;
