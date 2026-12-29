# HyperTournaments app (Android and iPhone)

Kotlin Multiplatform with shared Compose UI: `shared/` holds the app, `androidApp/` and `iosApp/` start it on each platform. It talks to the same Supabase project as the website, through the functions in [docs/api.md](../../docs/api.md).

## What it does

For players, in Material 3 with the website's brand green (light and dark), large text, and the same look on Android and iPhone:

- **Welcome, Sign up and Log in:** sign-up takes a name and email; both send a 6-digit code by email, the same as the website (no password needed). Log in can use a password instead, for accounts that set one on the website.
- **My matches** (tab): each tournament coming up or going on, with the court to go to now, their place in line, and results. **Enter the score** for a match on court, which frees the court. Refreshes every 20 seconds, or pull down.
- **Tournaments** (tab): tournaments run on HyperTournaments, taking sign-ups or being played, and tournaments on other sites (Sign up opens their page). Search by name, city or state.
- **A tournament:** shows what matters at the time (`TournamentScreen.kt`). Before the day: image, date, directions, price and Register (the website's page, where payment happens), divisions, and the times and notes from the organizer's details. On the day: check-in, until the player's teams are in. During play: live courts in numbers and each division's progress. After: results. Lines in the details that are just a name and a time ("Check-in: 8:15 AM") show as a schedule (`EventInfo.kt`).
- **A division:** before it starts, its start time, format and teams; then its progress, standings by pool, and matches (the bracket by round, then each pool) with scores and courts. Team events show games won and each game's score (WD 11–7 · MD 9–11 …), and standings by games won–lost; live courts show a team match's score game by game. Team match scores are entered on the website.
- **Live courts:** every court in play with its match and how long it's been on, the queue in order, and the open courts.
- **Check in:** on tournament day, scan the QR code at the desk and every one of the account's entries in that tournament is checked in (the website's self check-in). Android uses Google's code scanner (no camera permission); iPhone a camera preview.
- **Match alerts:** after signing in the app asks to show notifications; court calls and messages from the desk arrive as alerts (Firebase on Android, Apple's push service on iPhone; setup in [docs/alerts.md](../../docs/alerts.md)).
- **Your profile** (Account, top right): details, ratings, an optional password, sign out, and **Delete my account** (required by both stores).

Registering and paying, and everything directors do, stay on the website.

## Setup

1. In `local.properties` (not committed), set the Supabase project from Supabase → Project Settings → API:
   ```
   supabase.url=https://<project-ref>.supabase.co
   supabase.key=<publishable key>
   ```
   The build writes them into a generated `Config` object (`shared/build.gradle.kts`).
   With Supabase's Bot and Abuse Protection on (Turnstile), also set the website's `NEXT_PUBLIC_TURNSTILE_SITE_KEY` as `turnstile.siteKey`. The check runs in a small web view loaded as if from `turnstile.host` (default `hypertournaments.com`), which must be one of the widget's hostnames in Cloudflare → Turnstile.
2. iPhone signing: set `TEAM_ID` in `iosApp/Configuration/Config.xcconfig` to your Apple Developer Team ID.

## Run

- **Android:** open `mobile/courtside` in Android Studio and run `androidApp`, or `./gradlew :androidApp:assembleDebug`.
- **iPhone:** open `iosApp/iosApp.xcodeproj` in Xcode and run.

App ID on both stores: `com.rocketventuresllc.courtside` (permanent once published).

## Releasing

[STORE.md](STORE.md) has the listing copy, the privacy answers, reviewer notes and the release checklist. Android release signing reads the upload key from `local.properties` (`release.*`); `./gradlew :androidApp:bundleRelease` makes the bundle for Google Play.

## Not done yet

- **Live updates:** it polls every 20 seconds; Supabase Realtime would make it instant.
