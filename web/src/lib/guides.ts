// The guides at /docs: an outline to write into. Each section has either its
// text, or a `todo` saying what it should cover; `screenshot` names the
// screen to capture for it (files go in web/public/docs/<slug>/).

export interface GuideSection {
  heading: string;
  body?: string;
  todo?: string;
  /** What the screenshot shows, until there's an image. */
  screenshot?: string;
  /** The image once captured, e.g. '/docs/payments/connect.png'. */
  image?: string;
  /** Keys and what they do, shown as a table: keys are space-separated, e.g. 'g c'. */
  keys?: [keys: string, what: string][];
}

export interface Guide {
  slug: string;
  audience: 'players' | 'directors';
  title: string;
  summary: string;
  sections: GuideSection[];
}

export const guides: Guide[] = [
  {
    slug: 'registering',
    audience: 'players',
    title: 'Registering for a tournament',
    summary: 'Find a tournament, choose your events, pair with a partner and pay.',
    sections: [
      { heading: 'Find a tournament', body: 'Tap Find Tournaments on the home page. Pick your state, or search by city, venue or name. Each card shows the dates, the venue and what one event costs. Tournaments run on HyperTournaments have Register and Details buttons. Some are only listed here and take sign-ups on another site: their Sign up button opens that site, named under the button.', screenshot: 'Tournaments page' },
      { heading: 'Choose your events', body: 'Tap Register, fill in your details, then tick the events you want. Each one shows its format and rules. If you can’t enter an event, it says why, such as “This event is for women” or “is for players rated under 4.0”. If it only needs something from you, like your date of birth or rating, fill that in above and it opens up. A full event shows “Full: you’ll join the waitlist”.', screenshot: 'Registration form, events step' },
      { heading: 'Your partner', body: 'For a doubles event, enter your partner’s name and email. They register separately, and you’re a team once they enter your email as their partner. Until then your registration shows Pending partner. Tick Pay for my partner too to cover their entry: their spot is held, the event costs them nothing, and your confirmation email has a sign-up link to send them. No partner yet? Where the event allows it, leave it blank and the desk pairs you, or tick Put me on the partner list so others looking for a partner can ask to play with you.' },
      { heading: 'Paying, the waitlist and withdrawing', body: 'Pay by card at checkout. Your confirmation email has a link to your registration, with your events, your partner, your payments and Withdraw. Joining a waitlist costs nothing: if a spot opens, the director offers it to you and you get an email with a link to claim it. To withdraw, open your registration link and tap Withdraw, any time before your division starts. What you get back follows the tournament’s refund policy, which is shown before you confirm, and the director sends refunds to your card.', screenshot: 'Registration done page' },
    ],
  },
  {
    slug: 'tournament-day',
    audience: 'players',
    title: 'Tournament day',
    summary: 'Check in, find your court and report your scores.',
    sections: [
      { heading: 'Check in', body: 'Check in at the desk when you arrive. If there’s a QR code, scan it with your phone’s camera, log in and tap Confirm. Your partner checks in too, on their own phone or at the desk. No account? The desk checks you in. Once your division starts, teams have a few minutes to arrive, set by the director. A team that never arrives forfeits its matches, and gets back any that nobody has played on from when it checks in.', screenshot: 'Self check-in on a phone' },
      { heading: 'Your court', body: 'When your match is called, a match alert on your phone tells you the court and your opponent (turn alerts on first: see The Home Screen app and match alerts). Your team’s page shows it too: on the tournament’s page, type your last name under Find your matches and tap your team. Called means playing, so head to the court and start. If the desk moves your match to another court, your team’s page updates.', screenshot: 'Team page with a match on court' },
      { heading: 'Report your score', body: 'Right after the match, tap your alert, or open your team’s page while logged in, and enter each game. Then tap the team that won to confirm. The first score in counts and frees the court for the next match. If it’s wrong, tell the desk: directors can correct it. At some tournaments only the desk enters scores, so tell them the score there.', screenshot: 'Score entry' },
      { heading: 'Brackets and results', body: 'Each division’s page shows its pools, standings and bracket, updated live. Pool standings rank teams by the share of matches won, then head-to-head, then point difference. When pool play ends, the director checks the standings and the bracket is seeded from them. Anyone can follow along, and More → TV board shows every court on a big screen.' },
    ],
  },
  {
    slug: 'app-and-alerts',
    audience: 'players',
    title: 'The Home Screen app and match alerts',
    summary: 'Add HyperTournaments to your phone and get a notification when your match is called.',
    sections: [
      { heading: 'Add to your Home Screen', body: 'On iPhone, in Safari or Chrome, tap Share (at the bottom in Safari, at the top in Chrome), scroll down and tap Add to Home Screen, then Add. On Android, tap Add to Home at the top of HyperTournaments, or open your browser’s menu (⋮) and tap Install or Add to Home screen. HyperTournaments then opens full screen, like an app. It’s free and takes no space.', screenshot: 'Add to Home Screen sheet' },
      { heading: 'Turn on match alerts', body: 'Open HyperTournaments from its Home Screen icon, not your browser, and log in. On iPhone the Home Screen app has its own login, so you log in once more there. Tap the person icon at the top right, then under Match alerts tap Turn on match alerts, then Allow. Tap Send a test alert: it should pop up within a few seconds. From then on your court calls arrive as alerts, with a tap to report the score.', screenshot: 'Match alerts card' },
      { heading: 'If alerts don’t arrive', body: 'The Match alerts card says what’s wrong. “Add HyperTournaments to your Home Screen first”: you’re in the browser, so open HyperTournaments from its icon. “This browser can’t show alerts”: iPhones need iOS 16.4 or later (Settings → General → About). “Notifications are blocked”: go to Settings → Notifications → HyperTournaments and turn on Allow Notifications. “Nothing went out”: tap Turn off, then Turn on match alerts again. No Match alerts card at all? Log in with your own account, not a shared one.' },
    ],
  },
  {
    slug: 'account',
    audience: 'players',
    title: 'Your account',
    summary: 'One account for every tournament: your details, sign-in links and deleting it.',
    sections: [
      { heading: 'Signing up', body: 'Tap Sign up at the top and enter your email and a password. You must be 18 or older. You may be asked to confirm your email: the link opens in your browser, so confirm there, then log in again if you use the Home Screen app. Your profile (name, phone, gender, birth date and ratings) fills in every registration, so after that registering only asks which events.', screenshot: 'Sign-up form' },
      { heading: 'Logging in', body: 'Log in with your email and password. Forgot your password? Enter your email on the log-in page and tap “Forgot password?” We’ll email you a sign-in link, then you can set a new password on your profile. The Home Screen app on iPhone keeps its own login, separate from your browser, so log in there too.' },
      { heading: 'Deleting your account', body: 'At the bottom of your profile, tap Delete my account. Your name becomes “Deleted player”, and your contact details, birthday, gender, ratings and DUPR ID are removed, along with your answers, alerts and any staff roles. Tournaments keep their registrations, payment records and results, without your name. You can’t delete it while you’re entered in a tournament that isn’t over, while you owe or are owed money, or while you’re the only one running a tournament that isn’t over.' },
    ],
  },
  {
    slug: 'first-tournament',
    audience: 'directors',
    title: 'Your first tournament',
    summary: 'From Create Tournament to registration open, step by step.',
    sections: [
      { heading: 'Create it', body: 'Tap Create Tournament on the home page. You get a draft that only you can see, dated four weeks out, with four courts and one division to change. On the Tournament step, set the name, date, venue and state (so players can find it by state), the ball, the time zone and a contact email. Then choose how the day runs: whether the desk checks players in, who enters scores, and the match length. Tap Continue to divisions.', screenshot: 'Setup, first step' },
      { heading: 'Divisions', body: 'Each division has a type (doubles or singles; men’s, women’s, mixed or open), a skill rule (by DUPR, or self-rating where there’s none), optional ages and Max teams. Format: pool play then a bracket, pool play only, or bracket only, with single or double elimination or straight to medal matches. Set the games for pools and the bracket, and a start time. Turn on Results go to DUPR for rated divisions. Too few teams in a division? Before it starts, Merge into… moves its teams into another one.', screenshot: 'A division’s settings' },
      { heading: 'Prices and registration', body: 'Under Prices, set the Registration fee (once per player) and the Event fee (each event). Tick First event included in registration if the registration fee covers one event. Add price dates to charge less until a date, for early sign-ups. Under Registration, set a closing date and a player limit, add a waiver and questions for players, and write your refund policy: players see it before they register and before they withdraw. Kept on refunds is what you keep from each refund.', screenshot: 'Registration settings' },
      { heading: 'Managers', body: 'Under Managers, add people by email. A manager can do everything you can, except connecting Stripe, which only the owner can do. A court monitor gets the court desk, check-in and score entry, without settings or money. If someone doesn’t have an account yet, they’re invited and get access when they sign up with that email.' },
      { heading: 'Open registration', body: 'Connect Stripe first so players can pay (see Payments, fees and refunds). Then tap Open registration at the top of Setup and pay the one-time setup fee. The tournament is now public: it shows on the Tournaments page in its state, and Share gives you its link and a QR code. Setup moves to More → Settings. The tournament goes live when you start its first division.' },
    ],
  },
  {
    slug: 'payments',
    audience: 'directors',
    title: 'Payments, fees and refunds',
    summary: 'Players pay into your own Stripe account; the HyperTournaments fee comes out of each payment.',
    sections: [
      {
        heading: 'Connect Stripe',
        body: 'In Setup → Payments, tap Connect Stripe. Stripe asks for your business details and a bank account, and pays out to you directly. Only the tournament’s owner can connect it.',
        screenshot: 'Setup → Payments card',
      },
      { heading: 'What comes out of each payment', body: 'Two fees come out of each payment, and the rest is yours: Stripe’s card fee (2.9% + 30¢) and the HyperTournaments fee per player (see Pricing for the current amount). For example, with a $2.50 fee per player, a $40 entry leaves you $36.04: Stripe takes $1.46 and HyperTournaments $2.50. A player who pays for their partner pays the HyperTournaments fee for both. Payouts wait in your Stripe balance until you tap Pay out to bank in Setup → Payments, so do that after the tournament, once refunds are done.' },
      { heading: 'Refunds', body: 'When a player withdraws, they’re credited what that entry cost, under your refund policy. To send it back, open Players, tap the player and choose Refund to their card: it goes back to the card they paid with. The HyperTournaments fee and Stripe’s card fee aren’t returned to you, so set Kept on refunds under Prices if you want to keep a fee. To keep what they’re owed instead, as your policy allows, keep it and their balance goes to $0. Refunded with cash or a check? Record it in the same place.', screenshot: 'Refund to their card' },
      { heading: 'Players who didn’t pay by card', body: 'Players you add at the desk, free entries and cash payments don’t go through a card payment, so the HyperTournaments fee for them couldn’t come out of one. The Finance page shows HyperTournaments fees due, with a button to pay them.' },
    ],
  },
  {
    slug: 'match-day',
    audience: 'directors',
    title: 'Running match day',
    summary: 'Check-in, the court desk, scores and fixing what goes wrong.',
    sections: [
      { heading: 'Check-in', body: 'Open Check-in and pick the day. Each of today’s divisions lists its teams: tap Check in as players arrive. Turn on Self check-in for a QR code to put at the desk: players scan it, log in and tap Confirm. On a tablet at the door, the same link lets you find and check in anyone. When a division is ready, tap Start division. Teams not here yet get the check-in minutes you set, then forfeit. Checking in late brings back the forfeits nobody has played on from.', screenshot: 'Check-in page' },
      { heading: 'The court desk', body: 'The desk shows every court and the queue. Once a division starts, matches go on court from the top of the queue as courts and teams come free, so you don’t call them yourself. Move a match up or to the top, or hold it until you release it. From a court, send a match to it by hand or pause the court. Tap a match on court to move it to another court, send it back to the queue (a team isn’t here, or a court problem) or award a forfeit. Mark your best courts as championship courts to keep them for semifinals and finals.', screenshot: 'Court desk' },
      { heading: 'Fixing things', body: 'Wrong score? Tap the match on its division’s page and correct it. A new winner moves on through the bracket if nothing has been played on top of the old result. Reopening a match undoes its result. On the Players page, tap a team to put in a substitute, swap in an alternate, rename it, move it to another division, or drop it (its remaining matches are forfeited). A dropped team can be put back. Add alternates from the division’s card in Settings.' },
      { heading: 'Paper backup', body: 'On a division’s page, Print sheets prints a scoresheet for every match and the draw for the desk. Print them before play in case the internet goes down. Played on paper? Enter each score afterward: tap the match, then use Already played? to enter it without sending it to a court.' },
    ],
  },
  {
    slug: 'keyboard-shortcuts',
    audience: 'directors',
    title: 'Keyboard shortcuts',
    summary: 'On a computer: find any player in a few keystrokes and jump between the tournament’s pages.',
    sections: [
      {
        heading: 'Find anyone',
        body: 'On any page of your tournament, press / (or ⌘ K on a Mac, Ctrl K on Windows), or click Find at the top. Type a few letters of a name, phone number, email or DUPR ID. Each player shows their team, their division and whether they’ve checked in. Courts with a match on show who’s playing, so typing “court 4” finds what’s on court 4. Divisions and pages are there too. Press Enter to open the team’s matches, or Shift Enter to open the player on the Players page, with their details and payments. Players can use Find too: it finds teams, courts and divisions, but never contact details.',
        screenshot: 'Quick find, searching for a player',
        image: '/docs/keyboard-shortcuts/quick-find.png',
        keys: [
          ['/', 'Quick find, on a page without its own search box'],
          ['⌘ K', 'Quick find, from anywhere in the tournament (Ctrl K on Windows)'],
          ['↑ ↓', 'Move through the results'],
          ['Enter', 'Open the team’s matches, the court’s match, the division or the page'],
          ['Shift Enter', 'Open the player on the Players page'],
          ['Esc', 'Close Quick find'],
        ],
      },
      {
        heading: 'Jump between pages',
        body: 'Press g, then a letter, to go to one of the tournament’s pages: g c for Check-in, g d for the court desk, g p for Players. A bar at the bottom of the screen lists the letters while it waits. You get the same pages as your tabs, so the court desk is there once a division starts. Each letter means the same page in every tournament.',
        screenshot: 'The Go to bar after pressing g',
        image: '/docs/keyboard-shortcuts/go-to.png',
        keys: [
          ['g o', 'Overview'],
          ['g c', 'Check-in'],
          ['g d', 'Court desk'],
          ['g p', 'Players'],
          ['g s', 'Setup, or Settings once registration opens'],
          ['g m', 'Messages'],
          ['g f', 'Finance'],
          ['g l', 'Live schedule'],
          ['g n', 'Planner'],
          ['g u', 'DUPR'],
          ['g r', 'Register a player'],
          ['g a', 'Partner list'],
          ['g t', 'TV board, in a new tab'],
          ['g y', 'My matches (players)'],
        ],
      },
      {
        heading: 'Search the page you’re on',
        body: 'Where a page has its own search box, / goes straight to it: Players, Check-in and Messages, and the Tournaments list. At the check-in desk that means / and a last name finds the player to check in, without reaching for the mouse. Press Esc to leave the box, and the shortcuts work again. Keys you type into a box or a form are never taken as shortcuts.',
      },
      {
        heading: 'See them all',
        body: 'Press ? on any page for a list of the shortcuts you can use there, including the pages of the tournament you’re in. Keyboard shortcuts at the bottom of every page opens the same list.',
        screenshot: 'The list of shortcuts',
        image: '/docs/keyboard-shortcuts/shortcut-list.png',
      },
    ],
  },
  {
    slug: 'team-events',
    audience: 'directors',
    title: 'Running a team event',
    summary: 'Teams of four or more play matches of women’s, men’s and mixed doubles games, with a singles tiebreaker. Free.',
    sections: [
      {
        heading: 'What a team event is',
        body: 'Each match is one team against another, played as several doubles games on one court. By default that’s a women’s game, a men’s game and two mixed games, each to 11, win by 2. The team that wins more games wins the match. If it ends 2–2, one player from each team plays a singles tiebreaker to 21, rally scoring, with each team’s players taking turns, a new one every 4 points.',
      },
      {
        heading: 'Start one',
        body: 'On the home page, tap Start a team event, or on your organization’s page choose Team event. Team events are free: there’s no registration or payment, and you enter the teams yourself. You get one division called Teams, played as pools then a bracket. Add more divisions in Setup if you need them, for example by skill level.',
        screenshot: 'Setup for a new team event',
      },
      {
        heading: 'Choose the games',
        body: 'In a division’s settings, Each match picks the games: women’s, men’s and 2 mixed (the default), women’s, men’s and mixed, 4 mixed games, or 4 games anyone can play. You can also set each game yourself, up to 9. With an even number of games, choose the tiebreaker under When the games are tied: singles to 11, 15 or 21. Once a match has a score, the games can’t change.',
        screenshot: 'A team division’s Each match setting',
      },
      {
        heading: 'Enter the teams',
        body: 'Under the division, the New team tab adds one team at a time: type its name, then its players, one per line with M or F after the name, and tap Save team. HyperTournaments counts the players and warns about anything that doesn’t fit, such as a team without two women for a women’s game. The team gets its own tab above, and the form clears for the next one. Tap a team’s tab later to edit its name and players, or remove it. A team can have up to 16 players. On the public pages, players show as first name and last initial.',
        screenshot: 'Team tabs and the New team form',
      },
      {
        heading: 'Lineups',
        body: 'Every team match has its own page: tap it in the schedule. There, set each team’s lineup with the team’s Lineup button: who plays each game and the order for the tiebreaker. It starts filled in from the roster, so check it and save. Players must fit the game: two women for women’s, two men for men’s, one of each for mixed.',
        screenshot: 'Team match page with lineups',
      },
      {
        heading: 'Scores, game by game',
        body: 'The court desk calls team matches to courts like any other match. On the match page, staff tap Enter scores and type each game as it ends, then Save games so far. Everyone following sees the games so far, such as “Games 2–1 · now Mixed doubles 1”, on the tournament’s page, the TV board and the app. After the last game, or the tiebreaker if it’s 2–2, tap Submit and confirm the winner. To fix a finished match, use Correct score.',
        screenshot: 'Entering a team match’s games',
      },
      {
        heading: 'Standings',
        body: 'Teams are ranked by the share of matches they won, then by head-to-head, then by games won minus games lost, then by points won minus points lost. The standings show each team’s games won and lost, so a 3–1 win helps more than a win in the tiebreaker. The tiebreaker decides the match but isn’t counted as a game.',
      },
    ],
  },
  {
    slug: 'results-and-finance',
    audience: 'directors',
    title: 'Results, DUPR and finance',
    summary: 'Finish divisions, send results to DUPR and see where the money went.',
    sections: [
      { heading: 'Finishing divisions', body: 'When every match is played, the division’s page asks you to review the scores. Fix any that are wrong, then tap Results are right: finalize. Final results are locked, and rated divisions can go to DUPR. Need to change one later? Reopen the division, fix it, and finalize again. Once every division is final, mark the tournament complete at the top of Settings. Results stay public.' },
      { heading: 'DUPR', body: 'DUPR is optional: a division only goes to DUPR if Results go to DUPR is on. On the Players page, Check eligibility flags anyone outside a division’s rules, and Refresh DUPR ratings brings in current ratings. More → DUPR checks three things: the divisions are final, every player has connected DUPR, and the venue and scoring are set. Then send each division to DUPR. If a player reports a wrong score, that match waits until you fix it or say it’s right. Changed a score after sending? Finalize again and send corrections. Forfeits and byes are left out.', screenshot: 'DUPR page' },
      { heading: 'The Finance page', body: 'More → Finance shows card payments, payments at the desk, refunds, Stripe’s card fees, HyperTournaments fees, and what’s yours after fees. Still open lists players who owe you, players you owe a refund, and any HyperTournaments fees due. Below that are paid registrations, the waitlist and players by division.', screenshot: 'Finance page' },
    ],
  },
];

export const faq: { group: string; items: { q: string; a?: string }[] }[] = [
  {
    group: 'Players',
    items: [
      { q: 'Do I need an account to register?', a: 'No, but with one your details fill in and you can get match alerts.' },
      { q: 'How do I withdraw?', a: 'Open the link in your registration email and tap Withdraw. Refunds follow the tournament’s refund policy.' },
      { q: 'My partner hasn’t registered yet. Are we a team?', a: 'Not yet. You’re a team once they register and enter your email as their partner. Until then your registration shows Pending partner.' },
      { q: 'Why didn’t I get a match alert?', a: 'Alerts only reach the Home Screen app, after you turn them on in your profile there. See The Home Screen app and match alerts. Your team’s page always shows your court too.' },
    ],
  },
  {
    group: 'Directors',
    items: [
      { q: 'What does HyperTournaments cost?', a: 'A setup fee per tournament and a fee per player; see Pricing.' },
      { q: 'Where does the money go?', a: 'Into your own Stripe account. The HyperTournaments fee comes out of each payment.' },
      {
        q: 'Can I run a team league night or club team event?',
        a: 'Yes, for free: tap Start a team event on the home page. Teams play women’s, men’s and mixed doubles games, with a singles tiebreaker. See Running a team event.',
      },
      { q: 'Can I run a tournament registered somewhere else?', a: 'Yes. Start a Basic tournament for free and paste in the teams. You can also list it on the Tournaments page with a link to where players sign up.' },
      { q: 'What happens if the internet goes down?', a: 'Print each division’s sheets before play (Print sheets on its page). Play on paper, then enter the scores once you’re back online.' },
    ],
  },
];
