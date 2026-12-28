# Home Screen and match alerts

## Add to Home

Every page has **Add to Home** at the top right on phones (Android, iPhone). The button hides once the site runs from the Home Screen.

- **Android / Chrome:** the browser's own install prompt.
- **iPhone (Safari or Chrome):** there is no prompt, so the button shows the steps: Share → Add to Home Screen → Add.

The site has an app manifest (`web/src/app/manifest.ts`), icons (`web/public/icon-*.png`) and a service worker (`web/public/sw.js`) that caches nothing, so pages are never stale.

## Match alerts

Signed-in players turn on **Match alerts** on their profile or after registering. When a text is queued for one of their players (court calls, court changes, division started, messages from the desk), it goes to their phones as a notification instead, and tapping it opens the score link. The Messages page shows it as **App alert**. Players without alerts get the text as before.

- A phone belongs to an account. An account's players are those linked to it, or with its email (as for self check-in).
- **iPhone:** only once the site is on the Home Screen and opened from there (iOS 16.4 or later). The card says so and shows the steps.
- Alerts are free and have no delivery reports: a sent alert can still go unseen on a muted phone.
- A match call expires after 15 minutes if the phone is off.
- With texting off (the default), these messages are only queued for players with a phone for alerts, and they're never texted: no phone took it, no message.
- Alerts go out with the message outbox (`/api/texts/send`), which needs calling on a schedule (below). Local mode sends automatically.

### Notification settings

Players choose how they hear about match day on their profile (website or app), for **court calls** (and court changes, matches called off), **division starting** and **messages from the desk**: a phone **alert**, an **email**, or both. Saved per account (`notification_settings`); a player follows the accounts linked to them or with their email. Defaults: alerts for all three, email for the desk's messages. Court calls keep at least one on.

- Calls and starts with email chosen get an email copy (subject "<tournament>: your match is ready", with the score link).
- The desk's messages go by email (texting off); players who want alerts for them get one too, and those who turned the desk's email off skip the email when an alert went to a phone.
- `private.skip_disabled_texts` does the routing as each message is queued.

### Division alerts

Directors can send a short alert to one or more divisions ("Please come to the
tournament desk") with **Alert players**, in the tournament header or on a
division's page, during play. It's queued as a text of kind `division_alert`,
so each player gets it as an alert on their phone (app or Home Screen
website), as a text only with texting on and no phone for alerts, and never as
an email. It follows the "messages from the desk" alert setting. It also shows
under the announcement on the tournament's pages and in the app for 30 minutes
(`events.alert`, `alert_at`); directors can clear it.

To stay quiet, `send_division_alert` keeps alerts to 140 characters, sends one
per player however many of their divisions were chosen, and allows each
division one alert every 2 minutes. Each alert replaces the last on the phone
(same notification tag).

### Sending the outbox

The database calls the sender every 30 seconds when messages are waiting (pg_cron + pg_net, `private.send_outbox`). It's off until two secrets are in Supabase's Vault (SQL Editor):

```sql
select vault.create_secret('https://www.hypertournaments.com/api/texts/send', 'outbox_url');
select vault.create_secret('<the website''s CRON_SECRET>', 'cron_secret');
```

The address must be the `www` one: the others redirect to it, and the key isn't sent on to another address, so nothing goes out.

`CRON_SECRET` must be set on the website host too (any long random string). Supabase → Integrations → Cron shows each run, and `select * from net._http_response order by id desc limit 5` the sender's replies.

### Setup

1. `npx web-push generate-vapid-keys`
2. Set `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (server only) in `web/.env.local` and on the host. Changing them later means everyone turns alerts on again.
3. Optional: `VAPID_SUBJECT` (default `mailto:` the support address).

**Send a test alert** on the profile checks the setup end to end.

## The app (Android and iPhone)

The app (`mobile/courtside`) gets the same alerts as the website: once a player signs in, the app asks to show notifications and saves the phone's token for their account (`save_app_push_token`). The sender (`/api/texts/send`, `web/src/server/appPush.ts`) delivers each alert to every phone of the account, website and app, and only texts when none took it. Android alerts go through Firebase Cloud Messaging and iPhone alerts straight to Apple's push service. Each side is off until its keys are set; nothing else changes.

### Android: Firebase

1. In the [Firebase console](https://console.firebase.google.com), make a project (or use one) and add an **Android app** with the package `com.rocketventuresllc.courtside`.
2. **The app:** Project settings → General → Your apps → the Android app. Put its App ID, Web API key, Project ID and Project number in `mobile/courtside/local.properties` as `firebase.appId`, `firebase.apiKey`, `firebase.projectId` and `firebase.senderId`. (No `google-services.json` is needed; the app starts Firebase from these.)
3. **The server:** Project settings → Service accounts → **Generate new private key**. Put the whole JSON file in the host's `FCM_SERVICE_ACCOUNT` (server only; it can send to any of your users' phones).

### iPhone: Apple Push Notification service

1. [developer.apple.com](https://developer.apple.com/account/resources/authkeys/list) → Certificates, Identifiers & Profiles → **Keys** → + → **Apple Push Notifications service (APNs)**. Download the `.p8` file (you can only download it once) and note its **Key ID** and your **Team ID** (top right, or Membership).
2. **The server:** `APNS_KEY` (the `.p8` file's text; line breaks may be written as `\n`), `APNS_KEY_ID`, `APNS_TEAM_ID`. `APNS_BUNDLE_ID` defaults to `com.rocketventuresllc.courtside`. Leave `APNS_SANDBOX` unset: builds run from Xcode (sandbox tokens) and TestFlight/App Store builds both get alerts, since a token one Apple service rejects is tried on the other.
4. **Test:** debug builds of the app have **Send test notification (debug)** on the profile. It sends to the account's phones (`/api/push/app-test`) and shows what happened to each.
3. **The app** already has the Push Notifications entitlement (`iosApp/iosApp.entitlements`). With automatic signing, Xcode turns the capability on for the App ID; if signing complains, turn on **Push Notifications** for the App ID under Identifiers.

Alerts need a real phone: Android emulators with Google Play work for Firebase, but the iPhone Simulator can't get Apple push tokens.
