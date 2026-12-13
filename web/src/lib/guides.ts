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
      { heading: 'Find a tournament', todo: 'Tournaments page, searching by state, the listing card and its all-in price.', screenshot: 'Tournaments page' },
      { heading: 'Choose your events', todo: 'Division rules (ratings, ages, mixed), why an event might be unavailable.', screenshot: 'Registration form, events step' },
      { heading: 'Your partner', todo: 'Naming a partner by email, paying their entry, the sign-up link to send them, being paired by the desk.' },
      { heading: 'Paying, the waitlist and withdrawing', todo: 'Checkout, waitlist offers, the confirmation email link, withdrawing and refunds.', screenshot: 'Registration done page' },
    ],
  },
  {
    slug: 'tournament-day',
    audience: 'players',
    title: 'Tournament day',
    summary: 'Check in, find your court and report your scores.',
    sections: [
      { heading: 'Check in', todo: 'The desk QR code, logging in, “Jamie Checking In” and Confirm, partners checking in separately, the deadline, the desk if you have no account.', screenshot: 'Self check-in on a phone' },
      { heading: 'Your court', todo: 'Court call texts and alerts, the team page, court changes.', screenshot: 'Team page with a match on court' },
      { heading: 'Report your score', todo: 'The score link, entering games, what happens when scores disagree, asking the desk to fix one.', screenshot: 'Score entry' },
      { heading: 'Brackets and results', todo: 'Pool standings, tiebreaks, the bracket, watching on the TV board.' },
    ],
  },
  {
    slug: 'app-and-alerts',
    audience: 'players',
    title: 'The Home Screen app and match alerts',
    summary: 'Add Courtside to your phone and get a notification when your match is called.',
    sections: [
      { heading: 'Add to your Home Screen', todo: 'iPhone and Android steps (the same as Help).', screenshot: 'Add to Home Screen sheet' },
      { heading: 'Turn on match alerts', todo: 'Logging in inside the app, Turn on, the test alert, alerts replacing texts.', screenshot: 'Match alerts card' },
      { heading: 'If alerts don’t arrive', todo: 'The messages on the card and how to fix each (Help → Match alerts).' },
    ],
  },
  {
    slug: 'account',
    audience: 'players',
    title: 'Your account',
    summary: 'One account for every tournament: your details, sign-in links and deleting it.',
    sections: [
      { heading: 'Signing up', todo: '18+, confirming your email, what the profile is used for.', screenshot: 'Sign-up form' },
      { heading: 'Logging in', todo: 'Password, Email me a sign-in link, the Home Screen app’s own login.' },
      { heading: 'Deleting your account', todo: 'What’s removed, what tournaments keep, when it’s refused (see the Privacy Policy).' },
    ],
  },
  {
    slug: 'first-tournament',
    audience: 'directors',
    title: 'Your first tournament',
    summary: 'From Create Tournament to registration open, step by step.',
    sections: [
      { heading: 'Create it', todo: 'Create Tournament, the details, venue, state and ball.', screenshot: 'Setup, first step' },
      { heading: 'Divisions', todo: 'Formats (round robin, pools to bracket, elimination), skill and age rules, team limits, merging small divisions.', screenshot: 'A division’s settings' },
      { heading: 'Prices and registration', todo: 'Registration and event fees, early prices, discount codes, questions, the refund policy, closing date.', screenshot: 'Registration settings' },
      { heading: 'Managers', todo: 'Adding managers and court monitors; what each can do.' },
      { heading: 'Open registration', todo: 'The setup fee, sharing the link, listing it on the Tournaments page.' },
    ],
  },
  {
    slug: 'payments',
    audience: 'directors',
    title: 'Payments, fees and refunds',
    summary: 'Players pay into your own Stripe account; Courtside’s fee comes out of each payment.',
    sections: [
      {
        heading: 'Connect Stripe',
        body: 'In Setup → Payments, tap Connect Stripe. Stripe asks for your business details and a bank account, and pays out to you directly. Only the tournament’s owner can connect it.',
        screenshot: 'Setup → Payments card',
      },
      { heading: 'What comes out of each payment', todo: 'Stripe’s card fee, Courtside’s per-player and texting fee, with a worked example (link to Pricing).' },
      { heading: 'Refunds', todo: 'Withdrawal credits, Refund to their card, keeping the refund fee, why Courtside’s and Stripe’s fees aren’t returned.', screenshot: 'Refund to their card' },
      { heading: 'Players who didn’t pay by card', todo: 'Why their fee is billed to you, paying it on the Finance page.' },
    ],
  },
  {
    slug: 'match-day',
    audience: 'directors',
    title: 'Running match day',
    summary: 'Check-in, the court desk, scores and fixing what goes wrong.',
    sections: [
      { heading: 'Check-in', todo: 'The Check-in page, self check-in QR code, late players and forfeits.', screenshot: 'Check-in page' },
      { heading: 'The court desk', todo: 'Starting divisions, calling matches, holding a court, the queue.', screenshot: 'Court desk' },
      { heading: 'Fixing things', todo: 'Correcting scores, reopening matches, substitutes and alternates, dropping and bringing back teams, moving teams between divisions.' },
      { heading: 'Paper backup', todo: 'Printing scoresheets and draws.' },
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
        body: 'Under the division, paste the rosters into Add teams: a team per block, its name first, then one player per line with M or F after the name. Courtside counts the players and warns about anything that doesn’t fit, such as a team without two women for a women’s game. Tap a team later to edit its roster. A team can have up to 16 players. On the public pages, players show as first name and last initial.',
        screenshot: 'Add teams, with two pasted rosters',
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
      { heading: 'Finishing divisions', todo: 'Making a division final, what changes after.' },
      { heading: 'DUPR', todo: 'Ratings refresh, division rules warnings, DUPR IDs, the results file.', screenshot: 'DUPR page' },
      { heading: 'The Finance page', todo: 'Each number on it and what’s still open.', screenshot: 'Finance page' },
    ],
  },
];

export const faq: { group: string; items: { q: string; a?: string }[] }[] = [
  {
    group: 'Players',
    items: [
      { q: 'Do I need an account to register?', a: 'No, but with one your details fill in and you can get match alerts.' },
      { q: 'How do I withdraw?', a: 'Open the link in your registration email and tap Withdraw. Refunds follow the tournament’s refund policy.' },
      { q: 'My partner hasn’t registered yet. Are we a team?' },
      { q: 'Why didn’t I get a text?' },
    ],
  },
  {
    group: 'Directors',
    items: [
      { q: 'What does Courtside cost?', a: 'A setup fee per tournament and a fee per player; see Pricing.' },
      { q: 'Where does the money go?', a: 'Into your own Stripe account. Courtside’s fee comes out of each payment.' },
      {
        q: 'Can I run a team league night or club team event?',
        a: 'Yes, for free: tap Start a team event on the home page. Teams play women’s, men’s and mixed doubles games, with a singles tiebreaker. See Running a team event.',
      },
      { q: 'Can I run a tournament registered somewhere else?' },
      { q: 'What happens if the internet goes down?' },
    ],
  },
];
