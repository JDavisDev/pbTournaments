// Row shapes of the tables and views the screens read. See docs/api.md.

/** cancelled: called off by its managers, kept (archived) for them but hidden from the public. */
export type TournamentStatus = 'draft' | 'registration' | 'live' | 'complete' | 'cancelled';
export type EventFormat = 'round_robin' | 'pools_to_bracket' | 'single_elim';
export type MatchStatus = 'waiting' | 'queued' | 'assigned' | 'in_progress' | 'completed' | 'cancelled';
/** 'medal': straight to the medal matches, seeds 1 v 2 for gold and 3 v 4 for bronze. */
export type BracketType = 'single' | 'double' | 'medal';
/** How pool play is drawn: everyone in a pool plays each other, or Swiss rounds. */
export type PoolPlay = 'round_robin' | 'swiss';
/** Which format a match uses (see TournamentEvent.round_formats). */
export type RoundKey =
  | 'pool'
  | 'final'
  | 'semifinal'
  | 'quarterfinal'
  | 'earlier'
  | 'bronze'
  | 'winners'
  | 'losers'
  | 'grand_final';

export interface RoundFormat {
  key: RoundKey;
  games_to: number;
  best_of: number;
  point_cap?: number | null;
}
export type BlockedReason =
  | 'on_hold'
  | 'division_not_started'
  | 'not_checked_in'
  | 'player_on_court'
  | 'player_needed_elsewhere'
  | 'waiting_for_championship_court'
  | null;

/** What a championship match does when every championship court is busy (see docs/api.md). */
export type ChampionshipMode = 'off' | 'wait' | 'first_available';

export interface Organization {
  id: string;
  name: string;
  slug: string;
}

/** A screen on the TV board. */
export type TvScreen = 'courts' | 'standings' | 'schedule';
/** tournaments.tv_settings. Missing keys take the defaults in lib/tv.ts. */
export interface TvSettings {
  /** Shown in turn, in this order. */
  screens?: TvScreen[];
  /** How long each screen stays up. */
  seconds?: number;
  /** Divisions on the standings and schedule screens; empty = all. */
  event_ids?: string[];
}

/** Who enters scores: directors and court monitors only; also the match's own players; or anyone with the link. */
export type ScoreEntryMode = 'staff' | 'players' | 'anyone';

export interface Tournament {
  id: string;
  /** Null: a standalone Basic tournament, run by its tournament admins. */
  organization_id: string | null;
  name: string;
  starts_on: string;
  time_zone: string;
  status: TournamentStatus;
  no_show_minutes: number;
  /** Minutes after a division starts for its teams to check in before they forfeit; null = never. */
  checkin_grace_minutes: number | null;
  overdue_after_minutes: number;
  match_slot_minutes: number;
  auto_assign: boolean;
  /** The registration fee, once per player (the regular price, after any price schedule). */
  entry_fee_cents: number;
  /** The fee for each event (the regular price). */
  extra_event_fee_cents: number;
  /** The registration fee covers one event whose division allows it (events.included_in_registration). */
  first_event_included: boolean;
  /** Prices that step up on dates; the regular price applies after the last. */
  price_schedule: PriceStep[];
  /** What the TV board rotates through (see lib/tv.ts). {} = the court board alone. */
  tv_settings: TvSettings;
  /** Registration reopened by a director while the tournament is live. */
  registration_reopened: boolean;
  /** Where players reach the organizer (Contact on the tournament's pages). */
  contact_email: string | null;
  refund_fee_cents: number;
  stream_url: string | null;
  location: string | null;
  /** Two-letter code, e.g. 'TX', to find it by state. */
  state: string | null;
  /** The ball used, e.g. 'Franklin X-40'. */
  ball: string | null;
  /** When ratings were last refreshed from DUPR or a pasted list. */
  ratings_refreshed_at: string | null;
  dupr_score_type: 'SIDEOUT' | 'RALLY';
  championship_mode: ChampionshipMode;
  /** Bracket rounds that go to championship courts first. */
  championship_rounds: RoundKey[];
  /** How long a championship match waits for a championship court in Wait mode (null = no limit). */
  championship_wait_minutes: number | null;
  /** The same for finals, which wait for the Main court. */
  final_wait_minutes: number | null;
  /** A practice tournament: the demo clock works and its texts show on team pages. */
  is_demo: boolean;
  /** Players across the tournament; more go on the waitlist. */
  max_players: number | null;
  registration_closes_at: string | null;
  /** Players must agree to this to register. */
  waiver_text: string | null;
  /** Its image (logo or banner), at imageUrl(image_id). Set with setTournamentImage. */
  image_id: string | null;
  /** Shown before players register and before they withdraw. */
  refund_policy: string | null;
  /** More about the event, on the tournament page. */
  details: string | null;
  /** A short notice for last-minute changes, at the top of the tournament's pages; announcement_at is when it changed. */
  announcement: string | null;
  announcement_at: string | null;
  /** When its managers cancelled it (cancel_tournament). */
  cancelled_at: string | null;
  /** When HyperTournaments archived it: hidden from the public, closed to registration and play, kept for its directors. */
  archived_at: string | null;
  /** Division start times show to players only once published. */
  times_published_at: string | null;
  /** Off: no texts (and no texting fee); emails still go out. */
  texts_enabled: boolean;
  /** The one-time setup fee; needed before registration opens or play starts. */
  setup_paid_at: string | null;
  /** Free, no registration, payments or texts: the director pastes in the teams ('registration' = published). */
  simple: boolean;
  /** Who may enter the score of a match on court. Staff always can. */
  score_entry: ScoreEntryMode;
  /** Simple (Basic) tournaments: players check in at the desk, as at a full tournament. */
  basic_checkin: boolean;
  /** A team event: teams with rosters play matches of several doubles games (see TeamGame). Always simple too. */
  team_play: boolean;
}

/** Whether the tournament uses check-in: always, except Basic tournaments that haven't turned it on. */
export const usesCheckin = (t: Pick<Tournament, 'simple' | 'basic_checkin'>) => !t.simple || t.basic_checkin;

export interface PlatformPricing {
  setup_fee_cents: number;
  per_player_cents: number;
  texting_per_player_cents: number;
}

/** tournament_fees(): what the director owes the platform. */
export interface TournamentFees extends PlatformPricing {
  is_demo: boolean;
  /** A platform admin owns the organization: free, every feature. */
  fees_waived: boolean;
  setup_due_cents: number;
  setup_paid_at: string | null;
  players: number;
  texts_enabled: boolean;
  player_fees_cents: number;
  /** The HyperTournaments fee taken from card payments so far. */
  fees_collected_cents: number;
  /** Players no card payment covered, and HyperTournaments fees for them still due. */
  uncovered_players: number;
  fees_owed_cents: number;
}

/** tournament_finance(): the Finance page. Money in cents. */
export interface TournamentFinance {
  money: {
    entry_fees_cents: number;
    discounts_cents: number;
    card_payments_cents: number;
    card_payment_count: number;
    desk_payments_cents: number;
    card_refunds_cents: number;
    other_refunds_cents: number;
    kept_fees_cents: number;
  };
  balances: { owed_by_players_cents: number; players_owing: number; owed_to_players_cents: number; players_owed: number };
  courtside: {
    from_cards_cents: number;
    paid_separately_cents: number;
    /** For players no card payment covered, not paid yet. */
    owed_cents: number;
    uncovered_players: number;
    rate_cents: number;
  };
  registrations: { paid: number; pending: number; waitlisted: number; cancelled: number };
  players: number;
  withdrawals: number;
  divisions: {
    event_id: string;
    name: string;
    kind: 'singles' | 'doubles';
    max_teams: number | null;
    teams: number;
    players: number;
    waitlisted: number;
    unpaired: number;
  }[];
}

/** card_refund_plan(): what a player is owed and the card payments it can go back to. */
export interface CardRefundPlan {
  owed_cents: number;
  refund_fee_cents: number;
  payments: { registration_id: string; provider: 'stripe' | 'test'; refundable_cents: number }[];
}

/** payments_status(): the organization's connected Stripe account. */
/** The organization's Stripe balance (POST /api/connect/payout). */
export interface PayoutBalance {
  /** Ready to pay out now. */
  available_cents: number;
  /** Still settling from recent card payments (usually about two business days). */
  pending_cents: number;
  /** Payouts wait for the owner (manual schedule). */
  held: boolean;
  test: boolean;
}

export interface PaymentsStatus {
  connected: boolean;
  /** Stripe lets it take payments. */
  ready: boolean;
  details_submitted: boolean;
  /** A pretend account from test mode. */
  test: boolean;
  account_hint: string | null;
  /** The organization's owner or admin, who can connect or change it. */
  can_manage: boolean;
}

export type StaffRole = 'admin' | 'monitor';

export type { PlayerProfile } from './profileTypes';

/** self_checkin_search(): who can be checked in, with no contact details. */
export interface SelfCheckinPlayer {
  player_id: string;
  first_name: string;
  last_name: string;
  /** "Open Doubles: Davis/Lee" */
  teams: string[];
  checked_in: boolean;
}

/** A division merged into another, which can be brought back. */
export interface EventMerge {
  source_event_id: string;
  into_event_id: string;
  source_name: string;
}

/** get_my_dupr(): the DUPR account a player connected through DUPR's login. Ratings are official. */
export interface DuprLink {
  dupr_id: string;
  doubles: string | null;
  singles: string | null;
  connected_at: string;
  /** When ratings and entitlements were last fetched from DUPR. */
  checked_at: string;
  /** DUPR allows them organized, rated play (BASIC_L1). */
  rated_play: boolean;
  /** DUPR+ (PREMIUM_L1). */
  premium: boolean;
  /** Identity verified by DUPR (VERIFIED_L1). */
  verified: boolean;
}

/** my_tournaments(): a tournament this account runs. */
export interface MyTournament {
  id: string;
  name: string;
  starts_on: string;
  status: TournamentStatus;
  role: 'owner' | StaffRole;
  /** Cancelled: how many players it still owes a refund. */
  refunds_due: number;
  /** Archived by HyperTournaments: hidden from the public. */
  archived: boolean;
}

/** admin_tournaments(): any tournament, for platform admins, with what's on record. */
export interface AdminTournament {
  id: string;
  name: string;
  starts_on: string;
  status: TournamentStatus;
  simple: boolean;
  is_demo: boolean;
  organization_name: string | null;
  owner_email: string | null;
  created_at: string;
  teams: number;
  /** Pending, paid and waitlisted. */
  registrations: number;
  paid_registrations: number;
  paid_cents: number;
  archived_at: string | null;
  /** Archived: the admin's email, or what else did it ("the daily clean-up (...)"). */
  archived_by: string | null;
  /** The last change to it: settings, divisions, teams, courts, matches, check-ins or a registration. */
  last_activity_at: string;
  /**
   * Why it can't be deleted; null when it can. Not archived: only when abandoned (it started, its date hasn't
   * passed, ...). Archived: any time, unless registrations or payments are on record.
   */
  delete_problem: string | null;
}

/** tournament_removal(): whether this account may delete it, and whether there's nothing on record to lose. */
export interface TournamentRemoval {
  can_delete: boolean;
  deletable: boolean;
}

/** refunds_due(): a player the tournament owes money, and how much of it can go back to their card. */
export interface RefundDue {
  player_id: string;
  name: string;
  email: string | null;
  owed_cents: number;
  card_cents: number;
}

/** cancelled_tournament(): what anyone opening a cancelled tournament's link sees. */
export interface CancelledTournament {
  id: string;
  name: string;
  starts_on: string;
  time_zone: string;
  announcement: string | null;
  cancelled_at: string;
}

/** archived_tournament(): what an archived tournament's link shows. */
export interface ArchivedTournament {
  id: string;
  name: string;
  starts_on: string;
  archived_at: string;
}

/** tournament_team(): who can run a tournament. */
export interface StaffMember {
  /** Null for a guest (demo sites). */
  email: string | null;
  role: StaffRole;
  /** organization: always an admin; tournament: added here; invite: not signed up yet. */
  source: 'organization' | 'tournament' | 'invite';
  is_me: boolean;
  is_owner: boolean;
}

export interface DiscountCode {
  id: string;
  tournament_id: string;
  code: string;
  percent_off: number | null;
  amount_off_cents: number | null;
  max_uses: number | null;
  expires_at: string | null;
}

/** A tournament that takes sign-ups on another site, listed so players can find it. */
export interface TournamentListing {
  id: string;
  name: string;
  starts_on: string;
  /** Null for a one-day tournament. */
  ends_on: string | null;
  /** The listing shows until this day is over. */
  last_day: string;
  venue: string | null;
  city: string;
  /** Two-letter code, e.g. 'TX'. */
  state: string;
  signup_url: string;
  /** A logo or flyer, at imageUrl(image_id). Set with setListingImage. */
  image_id: string | null;
  refund_policy: string | null;
  /** All-in price for one event, as the poster gives it. */
  price_cents: number | null;
  created_by: string;
  created_at: string;
}

export type ListingFields = Pick<
  TournamentListing,
  'name' | 'starts_on' | 'ends_on' | 'venue' | 'city' | 'state' | 'signup_url' | 'refund_policy' | 'price_cents'
>;

/** demo_inbox(): a text sent to a demo team's player; links are paths (/s/<code>). */
export interface DemoText {
  id: number;
  created_at: string;
  player_name: string;
  body: string;
}

/** A director looking up an email to add (find_player_account): just enough to recognize them. */
export type PlayerAccountMatch =
  | { found: false }
  | { found: true; complete: false }
  | {
      found: true;
      complete: true;
      first_name: string;
      last_name: string;
      dupr_doubles: number | null;
      dupr_singles: number | null;
      self_rating: number | null;
      has_gender: boolean;
      has_birth_date: boolean;
    };

/** Someone on a doubles division's partner list (partner_list). No contact details. */
export interface PartnerPost {
  id: string;
  event_id: string;
  first_name: string;
  last_initial: string;
  /** Only in mixed divisions. */
  gender: 'male' | 'female' | null;
  rating: number | null;
  note: string | null;
  created_at: string;
  /** Registered and paid in the division, without a partner. */
  registered: boolean;
}

/** A poster's own post, opened with the link in their email (get_partner_post). */
export interface PartnerPostManage {
  id: string;
  event_id: string;
  event_name: string;
  first_name: string;
  last_name: string;
  rating: number | null;
  note: string | null;
  removed: boolean;
  /** Still on the list (not removed, no partner yet, division open). */
  live: boolean;
  asks: number;
}

/** Going on the partner list: your details, or your registration's. */
export type PartnerPostForm =
  | { first_name: string; last_name: string; email: string; gender: string | null; rating: string; note: string }
  | { registration_id: string; note: string };

/** Asking someone on the partner list to play (signed in: the account's email is used). */
export interface PartnerAskForm {
  name: string;
  /** Only for an account with no email (a demo guest), on practice tournaments. */
  email: string;
  phone: string;
  rating: string;
  message: string;
}

export interface RegistrationForm {
  player: {
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    sms_opt_in: boolean;
    gender: 'male' | 'female' | null;
    birth_date: string | null;
    /** Ignored: start_registration takes DUPR from the registering player's DUPR connection. */
    dupr_doubles?: number | null;
    dupr_singles?: number | null;
    self_rating: number | null;
    dupr_id?: string | null;
    discount_code?: string | null;
    waiver_accepted?: boolean;
    /** Agreed to the Terms of Service and Privacy Policy (required unless a director registers them). */
    terms_accepted?: boolean;
    answers?: { question_id: string; answer: string | string[] }[];
  };
  entries: { event_id: string; partner_name?: string; partner_email?: string; pay_for_partner?: boolean }[];
}

/** What a player sees about their own registration. */
export interface RegistrationView {
  id: string;
  tournament_id: string;
  tournament_name: string;
  tournament_status: TournamentStatus;
  refund_policy: string | null;
  status: 'pending' | 'paid' | 'cancelled' | 'refunded' | 'waitlisted';
  amount_cents: number;
  discount_cents?: number;
  player_name: string;
  email: string;
  entries: {
    event_id: string;
    event_name: string;
    partner_name: string | null;
    team_id: string | null;
    team_name: string | null;
    waitlisted?: boolean;
    offered?: boolean;
    /** What this player paid toward their partner's entry here. */
    partner_paid_cents: number;
    /** That partner has registered (so their entry fee is used). */
    partner_registered: boolean;
    /** Who paid this player's entry, if their partner did. */
    paid_by_name: string | null;
  }[];
  withdrawals: {
    event_name: string;
    withdrawn_at: string;
    withdrawn_by: 'player' | 'director';
    credit_cents: number;
    partner_paid_cents: number;
  }[];
  answers: { label: string; answer: string[] }[];
  /** Null until they've paid anything. */
  balance: Omit<PlayerBalance, 'tournament_id' | 'player_id'> | null;
  /** What withdrawing from one event (not the last) credits. */
  extra_event_fee_cents: number;
}

export type LedgerKind = 'entry_fees' | 'discount' | 'payment' | 'withdrawal' | 'refund' | 'fee' | 'credit';
export type PaymentMethod = 'stripe' | 'test' | 'cash' | 'check' | 'other';

/** One money event for a player (ledger_entries). Positive adds to what they owe. */
/** Something Stripe told us about a payment (the stripe_notices migration). */
export interface StripeNotice {
  id: number;
  tournament_id: string;
  registration_id: string | null;
  player_id: string | null;
  /** The player's name, when known. */
  player_name: string | null;
  /** A payment that couldn't be applied, a refund made in Stripe's dashboard, or a dispute. */
  kind: 'unmatched_payment' | 'outside_refund' | 'dispute';
  status: 'open' | 'resolved' | 'won' | 'lost';
  amount_cents: number;
  stripe_account_id: string | null;
  payment_intent_id: string | null;
  stripe_ref: string;
  detail: string | null;
  created_at: string;
  resolved_at: string | null;
}

/** A signed-in player's own registration and where its payment stands. */
export interface MyRegistration {
  registration_id: string;
  tournament_id: string;
  tournament_name: string;
  starts_on: string;
  status: 'pending' | 'paid' | 'waitlisted' | 'refunded';
  amount_cents: number;
  paid_at: string | null;
  events: string[];
  /** Positive: they owe; negative: they're owed. */
  balance_cents: number;
  refunded_cents: number;
  /** A dispute of their payment is open. */
  disputed: boolean;
  /** The tournament's image, at imageUrl(image_id). */
  image_id: string | null;
}

export interface LedgerEntry {
  id: number;
  tournament_id: string;
  player_id: string;
  registration_id: string | null;
  event_id: string | null;
  kind: LedgerKind;
  amount_cents: number;
  method: PaymentMethod | null;
  /** The Stripe Checkout session, for checkout payments. */
  payment_ref: string | null;
  note: string | null;
  created_at: string;
}

/** player_balances: amounts are positive; balance_cents > 0 the player owes, < 0 the tournament owes them. */
export interface PlayerBalance {
  tournament_id: string;
  player_id: string;
  entry_fees_cents: number;
  discount_cents: number;
  paid_cents: number;
  withdrawal_credit_cents: number;
  refunded_cents: number;
  fees_cents: number;
  credits_cents: number;
  balance_cents: number;
}

/** withdrawal_details: an entry a player (or an admin) withdrew. */
export interface WithdrawalRow {
  id: number;
  registration_id: string;
  event_id: string | null;
  event_name: string;
  partner_name: string | null;
  team_name: string | null;
  was_waitlisted: boolean;
  withdrawn_by: 'player' | 'director';
  credit_cents: number;
  withdrawn_at: string;
  tournament_id: string;
  player_id: string;
  status: RegistrationView['status'];
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  partner_paid_cents: number;
  cover_credit_cents: number;
}

/** One row per registration entry (registration_details view), for directors. */
export interface RegistrationRow {
  registration_id: string;
  tournament_id: string;
  status: RegistrationView['status'];
  amount_cents: number;
  payment_provider: string | null;
  created_at: string;
  paid_at: string | null;
  player_id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  sms_opt_in: boolean;
  gender: 'male' | 'female' | null;
  birth_date: string | null;
  dupr_doubles: string | null;
  dupr_singles: string | null;
  self_rating: string | null;
  event_id: string;
  event_name: string;
  partner_name: string | null;
  partner_email: string | null;
  team_id: string | null;
  team_name: string | null;
  waitlisted: boolean;
  waitlisted_at: string | null;
  offered_at: string | null;
  discount_code: string | null;
  discount_cents: number;
  partner_paid_cents: number;
  partner_registered: boolean;
  paid_by_registration_id: string | null;
  paid_by_cents: number;
  paid_by_name: string | null;
}

/** A tournament's own question at registration. */
export interface RegistrationQuestion {
  id: string;
  tournament_id: string;
  label: string;
  /** text: a short answer; choice: one option; choices: any of them. */
  kind: 'text' | 'choice' | 'choices';
  options: string[];
  required: boolean;
  sort_order: number;
}

export interface RegistrationAnswer {
  registration_id: string;
  question_id: string;
  answer: string[];
}

export interface TextLogRow {
  id: number;
  tournament_id: string;
  kind: string;
  via: 'sms' | 'email';
  subject: string | null;
  created_at: string;
  sent_at: string | null;
  channel: 'sms' | 'email' | 'push' | 'log' | 'none' | null;
  to_phone: string | null;
  to_email: string | null;
  body: string;
  error: string | null;
  /** Twilio's message id and latest delivery report (queued, sent, delivered, undelivered, failed). */
  provider_id: string | null;
  delivery_status: string | null;
  player_name: string;
  court_name: string | null;
}

/** The Twilio setup, as checked by /api/twilio/check. */
export interface TwilioCheck {
  mode: 'live' | 'log';
  sender: string | null;
  callbackUrl: string | null;
  account: { status: string; type: string; name: string } | null;
  error: string | null;
  warnings: string[];
}

export interface RosterPlayer {
  player_id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string | null;
  sms_opt_in: boolean;
  checked_in: boolean;
  dupr_id: string | null;
  dupr_doubles: number | null;
  dupr_singles: number | null;
  self_rating: number | null;
  /** Set when the ratings came from DUPR (Refresh DUPR ratings). */
  rating_checked_at: string | null;
}

/** entry_eligibility(): a player not on a team yet who doesn't meet their division's rules. */
export interface EntryEligibilityRow {
  registration_id: string;
  event_id: string;
  event_name: string;
  player_id: string;
  player_name: string;
  problem: string;
}

/** team_move_options(): another division a team could move to. */
export interface TeamMoveOption {
  event_id: string;
  event_name: string;
  /** What's wrong with the team there; a move is still allowed. */
  problems: string[];
  /** Why the team can't move there. */
  blocked: string | null;
  teams: number;
  max_teams: number | null;
  /** A schedule built ahead of time gets cleared, and rebuilds when the division starts. */
  clears_schedule: boolean;
}

export interface DuprRefreshPlayer {
  player_id: string;
  first_name: string;
  last_name: string;
  dupr_id: string | null;
  dupr_doubles: number | null;
  dupr_singles: number | null;
}

export interface RatingChange {
  player_id: string;
  name: string;
  doubles_from: number | null;
  doubles_to: number | null;
  singles_from: number | null;
  singles_to: number | null;
}

/** import_dupr_ratings(): who was updated and what changed. */
export interface RatingsImport {
  updated: number;
  unknown: string[];
  changes: RatingChange[];
}

/** division_eligibility(): one row per team; problems is empty when it's fine. */
export interface EligibilityRow {
  event_id: string;
  team_id: string;
  team_name: string;
  problems: string[];
  /** Players in a rated division whose rating no director has confirmed. */
  unchecked_ratings: number;
}

/** dupr_results(): a played match with what DUPR's club CSV upload needs. */
export interface DuprResultRow {
  match_id: string;
  event_id: string;
  event_name: string;
  label: string;
  completed_at: string;
  match_type: 'S' | 'D';
  event: string;
  date: string;
  player_a1: string;
  player_a1_dupr_id: string | null;
  player_a2: string | null;
  player_a2_dupr_id: string | null;
  player_b1: string;
  player_b1_dupr_id: string | null;
  player_b2: string | null;
  player_b2_dupr_id: string | null;
  games: [number, number][];
  location: string | null;
  score_type: 'SIDEOUT' | 'RALLY';
  /** Players with no DUPR connected. */
  missing_ids: string[];
  exported_at: string | null;
  /** Players DUPR has restricted from rated play. */
  restricted: string[];
  /** A player reported the score as wrong, and nobody has looked yet. */
  disputed: boolean;
  /** A director took it out of DUPR. */
  hold: boolean;
  /** Sent through DUPR's API, so it can be changed or taken out there. */
  in_dupr: boolean;
  /** The score changed since it was sent. */
  changed: boolean;
  /** Why DUPR turned it down last time. */
  error: string | null;
}

/** open_disputes(): a finished match a player says has the wrong score. */
export interface OpenDispute {
  id: string;
  match_id: string;
  event_id: string;
  event_name: string;
  label: string;
  team1_name: string | null;
  team2_name: string | null;
  games: [number, number][] | null;
  player_name: string;
  reason: string;
  created_at: string;
  in_dupr: boolean;
  /** The division's results are final: reopen it to change the score. */
  final: boolean;
}

/** my_score_reports(): whether I played in this match, and the scores I reported as wrong. */
export interface MyScoreReports {
  plays: boolean;
  reports: { id: string; reason: string; created_at: string; outcome: 'corrected' | 'stands' | null; note: string | null }[];
}

/** team_roster view */
export interface TeamRosterRow {
  team_id: string;
  tournament_id: string;
  event_id: string;
  event_name: string;
  event_sort_order: number;
  name: string;
  seed: number | null;
  pool: number | null;
  checked_in_at: string | null;
  withdrawn_at: string | null;
  match_count: number;
  players: RosterPlayer[];
  no_show_at: string | null;
  replaced_by_team_id: string | null;
}

/** checkin_roster view: one row per player */
export interface CheckinPlayer {
  tournament_id: string;
  player_id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  checked_in_at: string | null;
  teams: { team_id: string; team_name: string; event_id: string; event_name: string }[];
}

/** division_checkin view */
export interface DivisionCheckin {
  tournament_id: string;
  event_id: string;
  event_name: string;
  sort_order: number;
  not_before: string | null;
  teams: number;
  teams_ready: number;
  players: number;
  players_in: number;
  started_at: string | null;
  no_shows: number;
}

/** start_event's result. */
export interface StartedEvent {
  not_checked_in: number;
  /** Teams not checked in moved to their pool's round-1 sit-out. */
  sitting_out: number;
  /** When teams still not checked in forfeit; null when the tournament doesn't forfeit them. */
  deadline: string | null;
}

export type MessageScope = 'player' | 'team' | 'event' | 'everyone' | 'not_checked_in';

/** Prices through the end of `through` (YYYY-MM-DD) in the tournament's time zone. */
export interface PriceStep {
  through: string;
  registration_cents: number;
  event_cents: number;
}

export interface TournamentEvent {
  id: string;
  tournament_id: string;
  name: string;
  kind: 'doubles' | 'singles';
  format: EventFormat;
  pool_count: number;
  advance_per_pool: number;
  games_to: number;
  best_of: number;
  point_cap: number | null;
  playoff_games_to: number | null;
  playoff_best_of: number | null;
  playoff_point_cap: number | null;
  not_before: string | null;
  sort_order: number;
  playoffs_seeded_at: string | null;
  /** A director reviewed pool play and finalized it, seeding the bracket (finalize_pool_play). */
  pools_finalized_at: string | null;
  /** Swiss rounds planned before pool play was ended early. */
  rounds_before_end: number | null;
  /** When a director started the division (start_event); its matches go on court only after. */
  started_at: string | null;
  /** When a director marked the results final (finalize_event): scores are locked and it can go to DUPR. */
  finalized_at: string | null;
  /** The desk's latest alert to the division (send_division_alert), shown for ALERT_MINUTES after alert_at. */
  alert: string | null;
  alert_at: string | null;
  gender: 'open' | 'mens' | 'womens' | 'mixed';
  min_age: number | null;
  max_age: number | null;
  age_basis: 'tournament_day' | 'year_end';
  skill_rule: 'open' | 'only' | 'and_under' | 'and_above' | 'range';
  skill_level: string | null;
  skill_level_to: string | null;
  rating_source: 'dupr' | 'dupr_or_self';
  allow_play_up: boolean;
  max_teams: number | null;
  partner_required: boolean;
  /** Expected minutes per match (court time included); null = the tournament's match_slot_minutes. */
  pool_match_minutes: number | null;
  bracket_match_minutes: number | null;
  /** The gold and bronze matches' expected minutes; null = bracket_match_minutes. */
  gold_match_minutes: number | null;
  bronze_match_minutes: number | null;
  rating_tolerance: number;
  play_up_limit: number | null;
  require_dupr_id: boolean;
  /** Only DUPR+ members may enter (and so must connect DUPR). */
  dupr_plus: boolean;
  /** Results go to DUPR (Results to DUPR leaves the rest out). */
  dupr_rated: boolean;
  /** Can be the event the registration fee covers (when the tournament includes one). */
  included_in_registration: boolean;
  /** Shown to its players on the division's player guide. */
  player_notes: string | null;
  /** Timeouts each team gets per game, and how long each lasts. */
  timeouts_per_game: number;
  timeout_minutes: number;
  team_rating_max: number | null;
  team_age_min: number | null;
  /** Round robin: stop after this many rounds (null = everyone plays everyone). Swiss: the number of rounds. */
  max_rounds: number | null;
  /** Round robin: how many times teams in a pool play each other (2 = double round robin). */
  round_robin_times: number;
  /** Double/triple round robin: play the repeats against an opponent in a row instead of after everyone. */
  round_robin_back_to_back: boolean;
  pool_play: PoolPlay;
  /** Teams in the bracket; null = pool_count × advance_per_pool. */
  bracket_size: number | null;
  bracket_type: BracketType;
  third_place_match: boolean;
  grand_final_reset: boolean;
  confirm_seeds: boolean;
  round_formats: RoundFormat[];
  /** Court section: this division plays only here (and holds these courts until it's done). Empty = any open court. */
  court_ids: string[];
  /** A team division: the games of each match, in order. Empty = not a team division. */
  team_games: TeamGame[];
  /** Team divisions: the singles tiebreaker's game score when the games are tied; null = no tiebreaker. */
  tiebreaker_to: number | null;
}

/** One game of a team match: women's, men's or mixed doubles, or open doubles (anyone). */
export type TeamGame = 'womens' | 'mens' | 'mixed' | 'open';

/** Who plays each game, by team slot: one list of player ids per game, then the tiebreaker's order. */
export type Lineups = Partial<Record<'1' | '2', string[][]>>;

/** A player on a team event's roster (team_rosters). Staff also get the full name and gender. */
export interface RosterEntry {
  team_id: string;
  player_id: string;
  /** "Pat D." for the public, "Pat Davis" for staff. */
  name: string;
  first_name: string | null;
  last_name: string | null;
  gender: 'male' | 'female' | null;
}

export interface Team {
  id: string;
  event_id: string;
  tournament_id: string;
  name: string;
  seed: number | null;
  pool: number | null;
  checked_in_at: string | null;
  withdrawn_at: string | null;
  /** Missed check-in after the division started: its matches are forfeited until it checks in. */
  no_show_at: string | null;
  created_at: string;
}

export interface CourtBoardRow {
  tournament_id: string;
  court_id: string;
  court_name: string;
  sort_order: number;
  out_of_service: boolean;
  match_id: string | null;
  match_status: 'assigned' | 'in_progress' | null;
  event_id: string | null;
  event_name: string | null;
  label: string | null;
  team1_id: string | null;
  team1_name: string | null;
  team2_id: string | null;
  team2_name: string | null;
  assigned_at: string | null;
  started_at: string | null;
  no_show_deadline: string | null;
  stream_url: string | null;
  stage: 'pool' | 'bracket' | null;
  games_to: number | null;
  best_of: number | null;
  point_cap: number | null;
  format_text: string | null;
  /** 1 = the Main championship court, 2 = the next, ...; null = an ordinary court. */
  championship_rank: number | null;
  round_key: RoundKey | null;
  /** Scores so far (team matches save them game by game). */
  games: [number, number][] | null;
  team_games: TeamGame[] | null;
  tiebreaker_to: number | null;
}

export interface QueueRow {
  queue_rank: number;
  match_id: string;
  event_id: string;
  event_name: string;
  label: string;
  team1_id: string;
  team1_name: string;
  team2_id: string;
  team2_name: string;
  blocked_reason: BlockedReason;
  overdue: boolean;
  waiting_since: string | null;
  /** The division's court section; empty = any court outside the sections. */
  court_names: string[];
  /** A bracket round that goes to championship courts first. */
  championship: boolean;
  /** With waiting_for_championship_court: the court it waits for (null = any championship court). */
  waiting_for_court: string | null;
  /** With waiting_for_championship_court: when it stops waiting and takes any court (null = never). */
  wait_until: string | null;
  stage: 'pool' | 'bracket';
  round_key: RoundKey;
}

/** A free championship court kept for a championship match about to be ready. */
export interface ChampionshipHold {
  court_id: string;
  court_name: string;
  match_id: string;
  event_name: string;
  label: string;
}

export interface MatchDetails {
  id: string;
  tournament_id: string;
  event_id: string;
  event_name: string;
  event_format: EventFormat;
  stage: 'pool' | 'bracket';
  /** main: pools, single elimination, the winners bracket; losers; final: grand final and bronze. */
  side: 'main' | 'losers' | 'final';
  round_key: RoundKey;
  is_bye: boolean;
  /** A slot no team will fill: the other team goes through without playing. */
  team1_bye: boolean;
  team2_bye: boolean;
  pool: number;
  pool_letter: string | null;
  round: number;
  position: number;
  label: string;
  wave: number;
  queue_seq: string;
  on_hold: boolean;
  status: MatchStatus;
  team1_id: string | null;
  team1_name: string;
  team2_id: string | null;
  team2_name: string;
  team1_seed: number | null;
  team2_seed: number | null;
  court_id: string | null;
  court_name: string | null;
  queued_at: string | null;
  assigned_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  games: [number, number][] | null;
  winner_team_id: string | null;
  forfeit: boolean;
  winner_to_match_id: string | null;
  loser_to_match_id: string | null;
  court_stream_url: string | null;
  games_to: number;
  best_of: number;
  point_cap: number | null;
  /** e.g. "one game to 15, win by 2" */
  format_text: string;
  /** When the match last changed (live screens fetch only what changed). */
  updated_at?: string;
  /** A team match's games (empty otherwise); its games hold one score per game, then the tiebreaker. */
  team_games: TeamGame[];
  tiebreaker_to: number | null;
  lineups: Lineups | null;
}

/** The match behind a score link. */
export interface CodeMatch extends MatchDetails {
  tournament_name: string;
  score_entry: ScoreEntryMode;
}

export interface StandingRow {
  tournament_id: string;
  event_id: string;
  pool: number;
  pool_letter: string;
  team_id: string;
  team_name: string;
  seed: number | null;
  played: number;
  wins: number;
  losses: number;
  win_pct: number;
  points_for: number;
  points_against: number;
  point_diff: number;
  wins_vs_tied: number;
  pool_rank: number;
  /** Games won and lost (team divisions: the team games, not the tiebreaker). */
  games_won: number;
  games_lost: number;
}

/** How an account hears about match day (my_notification_settings): per kind, a phone alert and/or an email. */
export interface NotificationSettings {
  calls_alert: boolean;
  calls_email: boolean;
  starts_alert: boolean;
  starts_email: boolean;
  desk_alert: boolean;
  desk_email: boolean;
}
