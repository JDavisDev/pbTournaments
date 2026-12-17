# HyperTournaments rename: what's left to do

The code is done: the website, the app, the database messages and the docs all say HyperTournaments, with the new logo and icons. What's below happens outside the code, roughly in this order. Tick each box as you go.


## 3. Email

- [ ] Vercel → Environment Variables: change `EMAIL_FROM` to `HyperTournaments <...@hypertournaments.com>`.


## 6. Other services

- [ ] Fourthwall: rename the shop. Send Claude the new shop URL so the footer and Menu link to it (`shopUrl` in web/src/lib/brand.ts).
- [ ] Optional: rename the Firebase and Sentry projects so they're easy to find. Nothing depends on their names.

## 7. Website release

- [ ] Commit and push, and let Vercel deploy.
- [ ] Open hypertournaments.com: check the logo, the tab icon, Sign in, a registration checkout (test mode) and that courtsidetournaments.com redirects.
- [ ] On a phone, add the site to the Home Screen and check the new icon and name.

## 8. Phone app release

- [x] The name under the home-screen icon is "Hyper", so it isn't cut off. The store listings still say HyperTournaments. (On iPhone, permission prompts also say "Hyper"; Android keeps HyperTournaments there and in Settings.)
- [x] Version bumped to 1.3 (Android `versionCode` 4, iOS build 5). The "What's new" text is in mobile/courtside/STORE.md.
- [x] Store screenshots retaken with the new name and logo, in mobile/courtside/store-assets/ (with the Play icon and feature graphic).
- [ ] Build the release apps. Android: Build → Generate Signed App Bundle (your upload key). iOS: set `TEAM_ID` in iosApp/Configuration/Config.xcconfig, then Product → Archive in Xcode. Check `sample.data=false` in mobile/courtside/local.properties first.
- [ ] App Store Connect → the app → App Information: change the name to HyperTournaments. Then in the new version: screenshots, support URL, marketing URL and privacy policy URL (all on hypertournaments.com). Submit for review.
- [ ] Google Play Console → Store presence → Main store listing: the app name, icon, feature graphic and screenshots. App content → the privacy policy and account deletion URLs. Then release the new build.

## 9. Tell people

- [ ] Let directors and players you know about the new name and address (an email, or a note on the home page for a few weeks).
