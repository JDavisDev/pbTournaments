// Who is calling one of the site's routes: the Supabase sign-in sent as
// `authorization`, or the local user in local mode.
import { createClient } from '@supabase/supabase-js';

/** The signed-in caller's user id, or null. The shared demo guest counts as nobody. */
export async function signedInUser(request: Request): Promise<string | null> {
  if (process.env.NEXT_PUBLIC_DATA_MODE === 'local') return request.headers.get('x-local-user') || null;
  const token = request.headers.get('authorization')?.replace(/^Bearer /, '');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !key) return null;
  const { data, error } = await createClient(url, key, { auth: { persistSession: false } }).auth.getUser(token);
  if (error || !data.user) return null;
  const guest = process.env.NEXT_PUBLIC_DEMO_GUEST_EMAIL?.toLowerCase();
  if (guest && data.user.email?.toLowerCase() === guest) return null;
  return data.user.id;
}
