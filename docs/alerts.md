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
- Alerts go out with the text outbox (`/api/texts/send`), so a live site needs that scheduled the same as texts. Local mode sends automatically.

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
2. **The server:** `APNS_KEY` (the `.p8` file's text; line breaks may be written as `\n`), `APNS_KEY_ID`, `APNS_TEAM_ID`. `APNS_BUNDLE_ID` defaults to `com.rocketventuresllc.courtside`. Set `APNS_SANDBOX=1` while testing builds run from Xcode; leave it unset for TestFlight and the App Store.
3. **The app** already has the Push Notifications entitlement (`iosApp/iosApp.entitlements`). With automatic signing, Xcode turns the capability on for the App ID; if signing complains, turn on **Push Notifications** for the App ID under Identifiers.

Alerts need a real phone: Android emulators with Google Play work for Firebase, but the iPhone Simulator can't get Apple push tokens.
