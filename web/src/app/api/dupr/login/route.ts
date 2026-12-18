import { duprConnected, duprLogin } from '@/server/dupr';

/** Where DUPR's login iframe is, or {available: false} on a site without DUPR keys. */
export async function POST() {
  if (!duprConnected()) return Response.json({ available: false });
  return Response.json({ available: true, ...duprLogin() });
}
