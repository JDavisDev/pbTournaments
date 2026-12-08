import { createClient } from '@supabase/supabase-js';
import { appPushConfigured, sendAppPush, type AppPushTarget } from '@/server/appPush';
import { testAlert } from '@/server/pushTest';

/**
 * Signed in: a test notification to this account's own app phones (the app
 * shows the button in debug builds). Returns how many got it and, for the
 * rest, why not. Open to any account, but it only reaches their own phones.
 */
export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const authorization = request.headers.get('authorization');
  if (!appPushConfigured()) {
    return Response.json({ error: 'App notifications aren’t set up on this site (FCM_SERVICE_ACCOUNT, APNS_*)' }, { status: 404 });
  }
  if (!authorization) return Response.json({ error: 'Log in first' }, { status: 401 });
  if (!url || !key) return Response.json({ error: 'Supabase is not configured' }, { status: 500 });
  const db = createClient(url, key, { auth: { persistSession: false }, global: { headers: { authorization } } });

  const { data, error } = await db.rpc('my_app_push_tokens');
  if (error) {
    const auth = error.code === 'PGRST301' || /jwt/i.test(error.message);
    return Response.json({ error: auth ? 'Log in again' : error.message }, { status: auth ? 401 : 500 });
  }
  const targets = data as AppPushTarget[];
  if (targets.length === 0) return Response.json({ error: 'No phone saved for this account yet: allow notifications, then try again' }, { status: 404 });
  const { sent, gone, failed } = await sendAppPush(targets, { ...testAlert, url: '/' });
  for (const token of gone) await db.rpc('delete_app_push_token', { p_token: token });
  return Response.json({ phones: targets.length, sent: sent.length, gone: gone.length, failed });
}
