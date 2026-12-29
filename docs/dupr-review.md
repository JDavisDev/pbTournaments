# DUPR integration review: HyperTournaments

HyperTournaments (Rocket Ventures, LLC) runs pickleball tournaments: registration, check-in, live courts, brackets and results. Site: https://www.hypertournaments.com, currently connected to DUPR's UAT environment. Support: support@hypertournaments.com.

## How each requirement is met

| Requirement | What we built |
|---|---|
| SSO login | Players connect only through DUPR's login iframe. The server confirms the DUPR ID with `GET /public/user/info`. Nobody can type or paste a DUPR ID or DUPR rating, players or directors. |
| Match posting | Directors send a division's matches after making its results final. Matches can be created, updated and deleted. |
| Disputes | A player in a match can report a wrong score. The match is held back from DUPR until a director corrects the score or confirms it. |
| Rating display | Official ratings show on the player's profile and stay current through the `RATING` webhook. Self ratings are labeled as self ratings. |
| Gating | `BASIC_L1` is required to enter a DUPR-rated division with a connected account, and for every player in a match we send. Divisions can be limited to DUPR+ members (`PREMIUM_L1`). |
| Support | Help → DUPR, the profile and the directors' DUPR page say who to contact. Problems with our site come to us; ratings, DUPR logins and restrictions go to DUPR. |

## Try it

You need two or more UAT accounts, one of them with DUPR+, and an account on our site for each. Use a separate account as the director.

**1. Connect (each player)**

1. Log in and open **Profile → DUPR → Connect DUPR**.
2. Log in to DUPR and press **Authorize**.
3. The profile shows the DUPR ID and the doubles and singles ratings (NR when there is no rating).

**2. Gating**

1. As the director, create a tournament. In **Setup**, add a singles division with **Results go to DUPR** and **Players must connect a DUPR account to register** on. Add a second one with **DUPR+ members only** on as well.
2. Open registration.
3. As a player who hasn't connected DUPR, try either division: registration asks you to connect DUPR.
4. As a connected player without DUPR+, try the DUPR+ division: it is refused.
5. As a DUPR+ member, register for it: it goes through.

A DUPR+ division also can't be started while someone in it doesn't have DUPR+.

**3. Post matches**

1. As the director, check the players in, start the division, enter the scores, and press **Results are right: finalize**.
2. Open **More → DUPR** and press **Send to DUPR**.
3. The card shows how many were sent, and the reason for any match held back.

**4. Dispute and correct**

1. As a player, open a finished match from your team's page and press **Report a wrong score**.
2. As the director, see it on the tournament's **Overview** and on the **DUPR** page. Either press **The score is right**, or reopen the division, correct the score and finalize again.
3. On **DUPR**, press **Send correction**. The match is updated in DUPR under the same identifier.

**5. Delete a match**

On **DUPR**, choose **Take a match out of DUPR**, then **Take out**. It stays out until the director presses **Send it again**, which gives it a new identifier. A sent match that is later changed to a forfeit is deleted the next time the director sends.

**6. Rating updates**

Once a match changes a connected player's rating in DUPR, the webhook updates their profile here.

## Technical notes

| | |
|---|---|
| Ratings | `GET /user/v1.0/{id}` and `POST /user/v1.0/batch` |
| Entitlements | `POST /subscription/active` with the player's token, fetched again before registering and before sending when over 24 hours old |
| Matches | `POST /match/v1.0/batch`, `POST /match/v1.0/update`, `DELETE /match/v1.0/delete`; `matchSource: PARTNER`, `matchPlayType: TOURNAMENT` |
| Identifiers | Unique for every created match, never reused after a delete |
| Checked before sending | A winner in every game, at least 6 points for each game won, no player twice, and no forfeits or byes |
| Webhook | `RATING`, subscribed when a player connects and unsubscribed when they disconnect. The address carries a secret key. We answer 200 at once, then fetch the rating from DUPR's API. |
| Tokens | Kept on the server only. The client secret is never sent to the browser. |
