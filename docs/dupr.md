# DUPR

Connecting DUPR is optional for players. They only need it for a division with **Players must connect a DUPR account to register** on (Setup → division, under *Results go to DUPR*; `events.require_dupr_id`).

## Connect DUPR

DUPR only allows DUPR IDs that come from its own login: nobody types one in, not players and not directors. So:

- **Profile → DUPR → Connect DUPR** opens DUPR's login in a dialog (an iframe of `uat.dupr.gg/login-external-app/<base64 client key>`, or `dashboard.dupr.com/...` in production). The player logs in, enters the 6-digit code DUPR emails them if it asks for one, and presses **Authorize** to share their DUPR ID, name and ratings; then DUPR posts their tokens to the page. A message at the bottom of the screen says whether it worked, and the server logs it (never the tokens).
- The page sends them to `/api/dupr/connect`. The server asks DUPR whose token it is (`GET /public/user/info`), fetches their entitlements (`POST /subscription/active`) and official ratings (Partner API `GET /user/v1.0/{duprId}`), and saves them with `dupr_save_link`. Tokens are kept in `private.dupr_tokens`, which only the server reads.
- The player's connection is `public.dupr_links`. Their ratings show on the profile as **official DUPR ratings**. A rating they enter themselves is their **self rating**, never official.
- Registration takes DUPR from the connection, never from the form. A division that requires DUPR needs a connection, and DUPR's `BASIC_L1` entitlement (without it DUPR has restricted them from rated play). Directors can't register someone into such a division for them, and adding a player by email checks the same.
- Registrations made while connected have `players.dupr_verified_at` set.
- `/api/dupr/sync` fetches ratings and entitlements again (refreshing DUPR's token when it has expired). Registration calls it when the entitlements are over a day old, as DUPR asks.

Not done yet: DUPR's rating webhooks (keeping ratings current) and DUPR+ (premium) divisions. Directors can still type DUPR IDs and ratings on the Players page and paste a list on the DUPR page, which DUPR's review won't accept.

## Ratings and division rules

Ratings come from:

1. the player's DUPR connection (official), or the self rating they enter,
2. ratings a director types on the Players page ("I checked these ratings on DUPR"),
3. a pasted list on the **DUPR** page, e.g. `7K2QXW 3.82 3.60` per line (ID, doubles, singles), matched by DUPR ID, and
4. **Refresh DUPR ratings** on the Players page.

Confirmed ratings show a check mark.

### Refresh DUPR ratings

The button shows who changed and by how much, and lists anyone it couldn't check. Anyone now outside their division's rules shows up under **Division rules** on the Players page, with a warning on the Overview, and a team can be moved from there.

- **Demo sites and local mode without keys:** ratings are made up, and the result says so.
- **Live site without keys:** nothing changes; the result points to the pasted list.
- **With keys:** `/api/dupr/refresh` calls DUPR's Partner API (`POST /auth/v1.0/token`, `POST /user/v1.0/batch`). DUPR only returns players who connected through its login.

### Connecting to DUPR

1. Get partner keys: email tech@mydupr.com. DUPR reviews an integration against [its checklist](https://dupr.gitbook.io/dupr-raas), which typically takes up to 10 business days.
2. Set `DUPR_CLIENT_KEY`, `DUPR_CLIENT_SECRET`, `DUPR_CLIENT_ID` and, for DUPR's test environment, `DUPR_ENV=uat`. The server also needs `SUPABASE_SECRET_KEY` to save connections.
3. Test with DUPR's UAT test accounts (production DUPR logins don't work on UAT).

Each division has its own rules (Setup → event):

| Rule | Example |
|---|---|
| Skill: only / and under / and above / range | 3.5 only = 3.50 up to (not including) 4.00 |
| Leeway over the top | 0.25 lets a 4.20 into a 3.5–4.0 division |
| Allow playing up, and how far | Up to 0.5: a 3.0 may play 3.5, a 2.9 may not |
| DUPR, or self-rating if no DUPR | |
| Ages: min/max, counted on the tournament day or Dec 31 | 50+ |
| Team rating limit (doubles) | Ratings added under 7.5 |
| Combined age (doubles) | Ages added at least 110 |

Sign-up checks each player against the player rules. The **Players** page checks every team with everyone's current details, including the team rules, and lists what's wrong ("Team rating 7.20 is over the 7.00 limit"). "N teams to check" filters to those.

## Sending results to DUPR

### Send to DUPR (with DUPR keys)

Once a DUPR-rated division is final, its DUPR card (on the division page and on **DUPR**) has **Send N to DUPR**. It's manual for now: nothing goes to DUPR until a director presses it.

- `/api/dupr/matches` checks the caller is staff, reads the division with `dupr_upload_list` and creates the matches with DUPR's Partner API (`POST /match/v1.0/batch`, as `matchSource: PARTNER`, `matchPlayType: TOURNAMENT`). What DUPR said is saved with `dupr_record_sent`: its match code, our identifier and the scores sent.
- Pressing it again sends only what's new. A match whose final score changed (the division was reopened and corrected) is deleted in DUPR (`DELETE /match/v1.0/delete`) and created again, because DUPR's update needs its own numeric match ID, which creating a match doesn't return. **Send corrections** shows once everything is sent.
- Held back, with the reason shown: a player without a DUPR ID, a tied game, the same DUPR ID twice. Forfeits and byes are left out, as in the file.
- A match marked sent by file is never sent again by the API.

Matches go in as the platform's (`PARTNER`), not under a DUPR club: the site isn't tied to a club, so directors don't need one. Not yet: sending automatically.

### The club import file

The file stays as a backup (**Or download the file for DUPR's club import**), and it's the only way on a site without DUPR keys.

After play, open **DUPR** (directors):

1. Make sure every player has a DUPR ID; the page lists who's missing one. Matches with a missing ID are held back, since DUPR rejects them.
2. Set the venue and scoring (side-out or rally) in Setup. Both go in the file.
3. Download a division's file (or all of them), then in DUPR: your club → **Matches** → **Add Matches** → **Import Matches via CSV** and upload it.
4. Confirm "Mark these as sent". Next time, only unsent matches are downloaded.

The file uses DUPR's club import columns: `matchType, event, date, playerA1, playerA1DuprId, playerA1ExternalId, …, teamAGame1, teamBGame1, … teamBGame5, location, scoreType`. One row per match; team A is the first team listed; forfeits and byes are left out. The event reads "Tournament - Division", and the date is the day the match finished.

DUPR can change its template. If an upload fails, download the template from the import screen and compare the column names with `web/src/lib/dupr.ts`.
