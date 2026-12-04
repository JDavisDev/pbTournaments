// Match alerts to the Android and iPhone app (mobile/courtside): Firebase
// Cloud Messaging for Android and Apple's push service (APNs) for iPhone,
// called directly with their HTTP APIs. Each is on when its keys are set:
//   Android: FCM_SERVICE_ACCOUNT, the Firebase service account's JSON key.
//   iPhone:  APNS_KEY (the .p8 key's text), APNS_KEY_ID, APNS_TEAM_ID;
//            APNS_BUNDLE_ID (default the app's ID); APNS_SANDBOX=1 for builds
//            run from Xcode (development), unset for TestFlight and the App Store.
// docs/alerts.md has the setup.
import { createSign, sign as signData } from 'node:crypto';
import { connect, type ClientHttp2Session } from 'node:http2';
import type { PushMessage } from './push';

export interface AppPushTarget {
  token: string;
  platform: 'android' | 'ios';
}

const BUNDLE_ID = process.env.APNS_BUNDLE_ID || 'com.rocketventuresllc.courtside';
/** A match call is stale after 15 minutes, as for web push. */
const TTL_SECONDS = 15 * 60;

export const fcmConfigured = () => !!process.env.FCM_SERVICE_ACCOUNT;
export const apnsConfigured = () => !!(process.env.APNS_KEY && process.env.APNS_KEY_ID && process.env.APNS_TEAM_ID);
export const appPushConfigured = () => fcmConfigured() || apnsConfigured();

const base64url = (data: string | Buffer) => Buffer.from(data).toString('base64url');

// Android: Firebase Cloud Messaging (HTTP v1) ------------------------------------

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
}

let fcmAccess: { token: string; expires: number } | null = null;

/** An OAuth token for FCM from the service account (a signed JWT), kept until near its hour is up. */
async function fcmAccessToken(account: ServiceAccount) {
  if (fcmAccess && fcmAccess.expires > Date.now() + 60_000) return fcmAccess.token;
  const tokenUri = account.token_uri || 'https://oauth2.googleapis.com/token';
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64url(
    JSON.stringify({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: tokenUri,
      iat: now,
      exp: now + 3600,
    }),
  )}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(account.private_key);
  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${base64url(signature)}` }),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!res.ok || !json.access_token) throw new Error(`Firebase sign-in failed: ${json.error_description ?? res.status}`);
  fcmAccess = { token: json.access_token, expires: Date.now() + (json.expires_in ?? 3600) * 1000 };
  return fcmAccess.token;
}

/** 'sent', 'gone' (the app was uninstalled or the token replaced), or an error to log. */
async function sendFcm(token: string, message: PushMessage): Promise<'sent' | 'gone' | string> {
  const account = JSON.parse(process.env.FCM_SERVICE_ACCOUNT!) as ServiceAccount;
  const access = await fcmAccessToken(account);
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    method: 'POST',
    headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: message.title, body: message.body },
        data: { url: message.url, ...(message.tag ? { tag: message.tag } : {}) },
        android: {
          priority: 'high',
          ttl: `${TTL_SECONDS}s`,
          // The app's channel (MainActivity makes it); a newer alert with the same tag replaces the last.
          notification: { channel_id: 'match_alerts', ...(message.tag ? { tag: message.tag } : {}) },
        },
      },
    }),
  });
  if (res.ok) return 'sent';
  const err = (await res.json().catch(() => ({}))) as { error?: { status?: string; message?: string } };
  if (res.status === 404 || err.error?.status === 'NOT_FOUND' || err.error?.status === 'UNREGISTERED') return 'gone';
  if (res.status === 400 && /registration token/i.test(err.error?.message ?? '')) return 'gone';
  return `FCM ${res.status}: ${err.error?.message ?? 'error'}`;
}

// iPhone: Apple Push Notification service ------------------------------------------

let apnsJwt: { token: string; made: number } | null = null;

/** Apple's provider token: an ES256 JWT, good for an hour; made again after 50 minutes. */
function apnsToken() {
  if (apnsJwt && Date.now() - apnsJwt.made < 50 * 60_000) return apnsJwt.token;
  const unsigned = `${base64url(JSON.stringify({ alg: 'ES256', kid: process.env.APNS_KEY_ID }))}.${base64url(
    JSON.stringify({ iss: process.env.APNS_TEAM_ID, iat: Math.floor(Date.now() / 1000) }),
  )}`;
  // Keys pasted into an environment variable often lose their line breaks.
  const key = process.env.APNS_KEY!.replace(/\\n/g, '\n');
  const signature = signData('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' });
  apnsJwt = { token: `${unsigned}.${base64url(signature)}`, made: Date.now() };
  return apnsJwt.token;
}

function sendApns(session: ClientHttp2Session, token: string, message: PushMessage): Promise<'sent' | 'gone' | string> {
  return new Promise((resolve) => {
    const req = session.request({
      ':method': 'POST',
      ':path': `/3/device/${token}`,
      authorization: `bearer ${apnsToken()}`,
      'apns-topic': BUNDLE_ID,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-expiration': String(Math.floor(Date.now() / 1000) + TTL_SECONDS),
      ...(message.tag ? { 'apns-collapse-id': message.tag.slice(0, 64) } : {}),
      'content-type': 'application/json',
    });
    let status = 0;
    let body = '';
    req.on('response', (headers) => (status = Number(headers[':status'])));
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      if (status === 200) return resolve('sent');
      const reason = (() => {
        try {
          return (JSON.parse(body) as { reason?: string }).reason ?? '';
        } catch {
          return '';
        }
      })();
      if (status === 410 || reason === 'BadDeviceToken' || reason === 'Unregistered' || reason === 'DeviceTokenNotForTopic') {
        return resolve('gone');
      }
      resolve(`APNs ${status}: ${reason || 'error'}`);
    });
    req.on('error', (e) => resolve(`APNs: ${e.message}`));
    // A stalled request mustn't hold up the rest of the outbox.
    req.setTimeout(10_000, () => {
      req.close();
      resolve('APNs: timed out');
    });
    req.end(JSON.stringify({ aps: { alert: { title: message.title, body: message.body }, sound: 'default' }, url: message.url }));
  });
}

// Both --------------------------------------------------------------------------

/** Sends to each phone. `gone`: tokens to forget. */
export async function sendAppPush(targets: AppPushTarget[], message: PushMessage) {
  const sent: string[] = [];
  const gone: string[] = [];
  const note = (token: string, result: 'sent' | 'gone' | string) => {
    if (result === 'sent') sent.push(token);
    else if (result === 'gone') gone.push(token);
    else console.error(`App alert failed: ${result}`);
  };

  const android = fcmConfigured() ? targets.filter((t) => t.platform === 'android') : [];
  const ios = apnsConfigured() ? targets.filter((t) => t.platform === 'ios') : [];

  await Promise.all(android.map(async (t) => note(t.token, await sendFcm(t.token, message).catch((e: Error) => e.message))));

  if (ios.length > 0) {
    const host = process.env.APNS_SANDBOX === '1' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com';
    const session = connect(host);
    session.on('error', (e) => console.error(`APNs connection: ${e.message}`));
    try {
      await Promise.all(ios.map(async (t) => note(t.token, await sendApns(session, t.token, message))));
    } finally {
      session.close();
    }
  }
  return { sent, gone };
}
