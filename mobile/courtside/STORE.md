# Store listings and release checklist

Everything the App Store and Google Play ask for, ready to paste, plus the steps to ship. The app's ID on both stores is `com.rocketventuresllc.courtside` (permanent once published).

## Listing

**Name:** HyperTournaments
**Subtitle (App Store, 30 characters):** Your matches, courts and scores
**Short description (Google Play, 80 characters):** Pickleball tournament day: your court, your place in line, and entering scores.
**Category:** Sports
**Price:** Free (registering and paying for tournaments happens on the website)

**Description:**

> HyperTournaments is for pickleball players on tournament day.
>
> • See which court to go to the moment you're called, and who you're playing.
> • Your next match stays pinned to the top of every screen: your place in line and about when you'll play.
> • Enter the score when you finish, which frees the court for the next match.
> • Check in by scanning the QR code at the tournament desk.
> • See live courts, the queue, standings and brackets for every division, updating as scores come in.
> • Team events: follow your club team's matches game by game.
> • Get an alert when you're called to a court.
> • Find tournaments near you, and register on the website.
>
> Sign in with your email: we send a 6-digit code, so there's no password to remember. Large, clear text throughout, and it follows your phone's text size.

**Keywords (App Store, 100 characters):** pickleball,tournament,bracket,court,score,DUPR,round robin,check in,league,doubles

**Support URL:** https://hypertournaments.com/docs
**Marketing URL:** https://hypertournaments.com
**Privacy policy URL:** https://hypertournaments.com/privacy
**Account deletion URL (Google Play asks for one on the web too):** https://hypertournaments.com/profile (signed in: Delete your account). In the app: Account → Your profile → Delete my account.

**Age rating:** no objectionable content in either questionnaire (no user-to-user chat, no gambling, no ads). App Store: 4+. Google Play: Everyone.

## What's new

Paste into App Store Connect (What's New in This Version) and Google Play (Release notes, 500 characters at most).

**1.4**

> • Connect DUPR right in the app: your profile shows your official doubles and singles ratings, kept up to date.
> • A rating you enter yourself is now your self rating, kept apart from DUPR.
> • A fresh look to match the website: bold headings, cleaner screens, less to read.

If 1.3 never went out to the stores, add its lines below to these.

**1.3**

> • Courtside is now HyperTournaments: a new name, a new icon and a fresh look. Same app, same account, nothing to set up again.
> • Enter a win and get a little celebration. Win the final and it's gold.
> • Brackets show the medals: gold, silver and bronze, with a trophy for the champions.

If 1.2 never went out to the stores, add its lines below to these.

**1.2**

> • Your match, pinned: when you're on court, waiting in line or between pool matches, it stays at the top of every screen. Tap to enter the score or see your place, with about when you'll play.
> • Team events: follow team matches game by game.
> • Standings and scores come alive: teams slide to their new place and numbers roll as results come in.
> • Tournament images on My matches, and easier-to-read panels in dark mode.

## Privacy answers

**Tracking:** none. No ads, no analytics in the app, no data sold or shared for advertising.

| Data | Collected | Why | Linked to the player |
|---|---|---|---|
| Email address | Yes | Sign-in, registration, tournament emails | Yes |
| Name | Yes | Teams, brackets, check-in | Yes |
| Phone number | Optional (profile) | The tournament reaching the player | Yes |
| Date of birth, gender, ratings, DUPR ID | Optional (profile) | Division rules (age, gender, skill) | Yes |
| User ID | Yes | The account | Yes |
| Other user content | Yes | Scores entered | Yes |
| Device ID (push token) | Yes | Match alerts | Yes |

- **Google Play's data safety form:** the same list; data is encrypted in transit (HTTPS), and people can ask for deletion (in the app, or the URL above). Data isn't shared with third parties except the services that run the app (Supabase hosts the data; Firebase and Apple deliver alerts).
- **Apple:** the app ships the matching privacy manifest (`iosApp/iosApp/PrivacyInfo.xcprivacy`). Camera: only to scan the check-in QR code, nothing is saved.
- **Encryption export question (Apple):** the app only uses standard HTTPS, so it's exempt (`ITSAppUsesNonExemptEncryption` is `NO` in Info.plist; App Store Connect won't ask each time).

## Notes for reviewers

Apple's and Google's reviewers can't receive a sign-in code by email, so give them an account with a password:

1. Make an account on the website for the review (for example `review@courtsidetournaments.com`) and set a password on its profile.
2. Register it in a practice or real tournament that's coming up, so My matches has something to show.
3. In App Store Connect (App Review Information) and Google Play (App access), give the email and password with this note:

> Sign in with Log in → Use my password instead. Registering and paying for tournaments happens on our website (the app's Register button opens it); the app has no in-app purchases. Account deletion: Account (top right) → Your profile → Delete my account.

Registration fees are for real-world events (tournament entry), which both stores allow paying for outside the app.

## Screenshots and graphics

Ready in `store-assets/`, made from the app with made-up players (no real names):

- `app-store/`: six 1206 × 2622 images (the 6.3-inch iPhone size; App Store Connect also takes 1179 × 2556 for 6.1-inch), each a short headline over the app's screen, in listing order.
- `google-play/`: the same six screens as phone screenshots (1080 × 1920), `icon-512.png` (the Play icon) and `feature-graphic-1024x500.png`.

To make them again after the app changes:

1. Set `sample.data=true` in `local.properties` (made-up data, signed in as a sample player) and install a debug build on an emulator.
2. Open each screen with `adb shell am start -S -n com.rocketventuresllc.courtside/.MainActivity --es screen <name>` (welcome, matches, tournaments, tournament, division, live) and take it with `adb exec-out screencap -p`: at 1080 × 1920 for Google Play, and 1080 × 2232 for the App Store frames.
3. `node store-assets/make-store-images.cjs <path to sharp> <folder with play/ and tall/>` builds the finished images.
4. Set `sample.data=false` again. **A release build must never have sample data on.**

The App Store images are taken from the Android build (the app's screens are the same shared code), framed without a status bar. Real iPhone captures can replace them later: on an iPhone 16 or 17 Pro Max, or the simulator on an Apple-silicon Mac (`xcrun simctl launch booted com.rocketventuresllc.courtside -screen live` opens a screen the same way).

## Release checklist

**Both:**
- [ ] `sample.data=false` in `local.properties`.
- [ ] Push the database migrations, deploy the website, and set the alert keys (`docs/alerts.md`).
- [ ] Make the review account (above).
- [ ] Upload the screenshots and graphics in `store-assets/` (above).

**Google Play:**
- [ ] Make an upload key (Android Studio → Build → Generate Signed App Bundle → Create new) and put it in `local.properties` (`release.storeFile`, `release.storePassword`, `release.keyAlias`, `release.keyPassword`). Back the key up.
- [ ] `./gradlew :androidApp:bundleRelease` → `androidApp/build/outputs/bundle/release/androidApp-release.aab`.
- [ ] Play Console → Create app → upload to Internal testing first; fill in the listing, data safety, content rating, target audience (adults; not designed for children) and app access (the review account).
- [ ] New personal developer accounts must run a closed test with testers for 14 days before production. Organization accounts don't.
- [ ] Raise `versionCode` in `androidApp/build.gradle.kts` for every upload.

**App Store:**
- [ ] `TEAM_ID` is set in `iosApp/Configuration/Config.xcconfig`.
- [ ] App Store Connect → My Apps → + → New App, bundle ID `com.rocketventuresllc.courtside`, name HyperTournaments.
- [ ] Xcode → Product → Archive → Distribute App → App Store Connect. Test it on TestFlight.
- [ ] Fill in the listing, App Privacy (the table above), age rating and review notes; submit for review.
- [ ] Raise `CURRENT_PROJECT_VERSION` in `Config.xcconfig` for every upload, and `MARKETING_VERSION` for each release people see.
