// Delivers the message outbox (public.notifications): texts and emails.
//   Texts:  real with TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER
//           or TWILIO_MESSAGING_SERVICE_SID (and SMS_MODE not 'log'); otherwise
//           logged. Twilio reports delivery to /api/twilio/status (docs/twilio.md).
//   Alerts: a text for a player whose phone turned on match alerts goes there
//           instead, free: the website on the Home Screen (server/push.ts) or
//           the app (server/appPush.ts); otherwise it's texted as above. With
//           texting off, only players with a phone for alerts get these
//           (alert_only), and they're never texted.
//   Emails: real with RESEND_API_KEY and EMAIL_FROM; otherwise logged.
// Directors can read every message, sent or logged, on the Messages page.
import { BRAND } from '@/lib/brand';
import { appPushConfigured, sendAppPush, type AppPushTarget } from './appPush';
import { alertMessage, pushConfigured, sendPush, type PushTarget } from './push';
import { appUrl, serverRpc } from './serverRpc';

export type DeliveryMode = 'live' | 'log';

export const textsMode = (): DeliveryMode =>
  process.env.SMS_MODE !== 'log' &&
  process.env.NEXT_PUBLIC_DEMO_MODE !== '1' &&
  process.env.TWILIO_ACCOUNT_SID &&
  process.env.TWILIO_AUTH_TOKEN &&
  (process.env.TWILIO_FROM_NUMBER || process.env.TWILIO_MESSAGING_SERVICE_SID)
    ? 'live'
    : 'log';

/** Where Twilio posts delivery reports. Twilio can't reach localhost, so none there. */
export function statusCallbackUrl(): string | null {
  const url = `${appUrl()}/api/twilio/status`;
  return /^https:\/\//.test(url) && !/\/\/(localhost|127\.0\.0\.1)/.test(url) ? url : null;
}

export const emailMode = (): DeliveryMode =>
  process.env.RESEND_API_KEY && process.env.EMAIL_FROM && process.env.NEXT_PUBLIC_DEMO_MODE !== '1' ? 'live' : 'log';

interface Claimed {
  id: number;
  body: string;
  kind: string;
  via: 'sms' | 'email';
  subject: string | null;
  phone: string | null;
  sms_opt_in: boolean;
  email: string | null;
  report_code: string | null;
  player_id: string;
  tournament_id: string;
  /** Texting is off: an alert or nothing, never a text. */
  alert_only?: boolean;
  // For the alert's title (alertMessage).
  tournament_name?: string | null;
  court_name?: string | null;
  event_name?: string | null;
  opponent?: string | null;
}

const finish = (id: number, channel: string, to: string | null, body: string, error: string | null) =>
  serverRpc('finish_notification', { p_id: id, p_channel: channel, p_to: to, p_sent_body: body, p_error: error });

export const twilioAuth = () =>
  `Basic ${Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64')}`;

/** Sends one text. Returns Twilio's message id, or the error to log. */
async function sendText(to: string, body: string): Promise<{ sid?: string; error?: string }> {
  const sid = process.env.TWILIO_ACCOUNT_SID!;
  const form = new URLSearchParams({ To: to, Body: body });
  // A messaging service picks the sender (and handles opt-outs); otherwise our number sends.
  if (process.env.TWILIO_MESSAGING_SERVICE_SID) form.set('MessagingServiceSid', process.env.TWILIO_MESSAGING_SERVICE_SID);
  else form.set('From', process.env.TWILIO_FROM_NUMBER!);
  const callback = statusCallbackUrl();
  if (callback) form.set('StatusCallback', callback);

  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { authorization: twilioAuth(), 'content-type': 'application/x-www-form-urlencoded' },
    body: form,
  });
  const json = (await res.json().catch(() => ({}))) as { sid?: string; message?: string; code?: number };
  if (res.ok) return { sid: json.sid };
  return { error: `${json.message ?? `Twilio error ${res.status}`}${json.code ? ` (code ${json.code})` : ''}` };
}

async function sendEmail(to: string, subject: string, body: string): Promise<string | null> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to, subject, text: body }),
  });
  if (res.ok) return null;
  const err = (await res.json().catch(() => ({}))) as { message?: string };
  return err.message ?? `Email error ${res.status}`;
}

/** Sends a text as an alert to the player's phones, website and app. True when at least one took it. */
async function pushText(n: Claimed, url: string) {
  const message = { ...alertMessage(n, BRAND.name), url, tag: n.kind };
  let delivered = false;
  if (pushConfigured()) {
    const targets = (await serverRpc<PushTarget[]>('push_targets', { p_player: n.player_id })) ?? [];
    if (targets.length > 0) {
      const { sent, gone } = await sendPush(targets, message);
      await serverRpc('push_sent', { p_sent: sent, p_gone: gone });
      delivered ||= sent.length > 0;
    }
  }
  if (appPushConfigured()) {
    const targets = (await serverRpc<AppPushTarget[]>('app_push_targets', { p_player: n.player_id })) ?? [];
    if (targets.length > 0) {
      const { sent, gone } = await sendAppPush(targets, message);
      await serverRpc('app_push_sent', { p_sent: sent, p_gone: gone });
      delivered ||= sent.length > 0;
    }
  }
  return delivered;
}

async function deliver(n: Claimed) {
  const url = n.report_code ? `${appUrl()}/s/${n.report_code}` : `${appUrl()}/t/${n.tournament_id}`;
  // {url}/t/… is a page on the site; {url} alone is this message's own link (the score report).
  const body = n.body.replaceAll('{url}/', `${appUrl()}/`).replaceAll('{url}', url);

  if (n.via === 'sms' && (await pushText(n, url).catch((e: Error) => (console.error(`Push failed: ${e.message}`), false)))) {
    return finish(n.id, 'push', null, body, null);
  }
  if (n.alert_only) return finish(n.id, 'none', null, body, 'No phone took the alert');

  if (n.via === 'email') {
    if (!n.email) return finish(n.id, 'none', null, body, 'No email address');
    if (emailMode() === 'log') {
      console.log(`[email to ${n.email}] ${n.subject ?? ''} ${body}`);
      return finish(n.id, 'log', n.email, body, null);
    }
    const error = await sendEmail(n.email, n.subject ?? 'Tournament update', body).catch((e: Error) => e.message);
    return finish(n.id, 'email', n.email, body, error);
  }

  if (!n.phone || !n.sms_opt_in) {
    return finish(n.id, 'none', n.phone, body, n.phone ? 'Player did not opt in to texts' : 'No phone number');
  }
  if (textsMode() === 'log') {
    console.log(`[text to ${n.phone}] ${body}`);
    return finish(n.id, 'log', n.phone, body, null);
  }
  const sent = await sendText(n.phone, body).catch((e: Error) => ({ error: e.message, sid: undefined }));
  await finish(n.id, 'sms', n.phone, body, sent.error ?? null);
  // It's sent: without the id it only misses its delivery report.
  if (sent.sid) {
    await serverRpc('set_notification_provider_id', { p_id: n.id, p_provider_id: sent.sid }).catch((e: Error) =>
      console.error(`Text ${n.id} sent, but its Twilio id wasn’t saved: ${e.message}`),
    );
  }
}

// The outbox goes out in small batches, a few messages at a time, until it's
// empty or the time budget is used: one run never comes near the function's
// time limit, and a run cut off part way strands at most one small batch
// (claimed messages aren't claimed again).
const BATCH = 10;
const AT_ONCE = 5;
const BUDGET_MS = 20_000;

/** Sends one message; one that fails is marked failed (the Messages page shows why) and the rest go on. */
const deliverOrFail = (n: Claimed) =>
  deliver(n).catch((err: Error) =>
    finish(n.id, 'none', null, n.body, err.message).catch((e: Error) => console.error(`Message ${n.id} failed: ${err.message}; ${e.message}`)),
  );

let running: Promise<number> | null = null;

/** Sends (or logs) the queued messages. Returns how many it handled. */
export function sendPendingTexts(): Promise<number> {
  // One run at a time per server (local mode starts one every few seconds).
  running ??= drainOutbox().finally(() => {
    running = null;
  });
  return running;
}

async function drainOutbox(): Promise<number> {
  const started = Date.now();
  let handled = 0;
  while (Date.now() - started < BUDGET_MS) {
    const batch = (await serverRpc<Claimed[]>('claim_notifications', { p_limit: BATCH })) ?? [];
    for (let i = 0; i < batch.length; i += AT_ONCE) {
      await Promise.all(batch.slice(i, i + AT_ONCE).map(deliverOrFail));
    }
    handled += batch.length;
    if (batch.length < BATCH) break;
  }
  return handled;
}
