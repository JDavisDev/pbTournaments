// The product name in one place, so renaming is a one-line change.
export const BRAND = {
  name: 'HyperTournaments',
  /** The logo's two words, either side of the bracket: HYPER ⊐ TOURNAMENTS. */
  logoWords: ['Hyper', 'Tournaments'] as const,
  tagline: 'Run the whole tournament from one screen.',
  /** Who owns the product, and the year it was first published (the footer's copyright line). */
  owner: 'Rocket Ventures, LLC',
  /** The registered trade name the owner does business as. */
  tradeName: 'HyperTournaments',
  since: 2026,
  /** Where questions about the Terms and Privacy Policy go. Set up this address before launch. */
  contactEmail: 'support@hypertournaments.com',
  domain: 'hypertournaments.com',
  /** The merch store (Fourthwall), linked from the footer and the phone Menu. */
  shopUrl: 'https://courtside-tournaments-shop.fourthwall.com',
  /**
   * The mobile app in the stores, for the badges (components/AppBadges).
   * Leave one blank until the app is live there: its badge stays hidden.
   * App Store: App Store Connect → the app → App Information → Apple ID, as
   * https://apps.apple.com/app/id<that number>.
   */
  appStoreUrl: 'https://apps.apple.com/app/id6842753137',
  playStoreUrl: 'https://play.google.com/store/apps/details?id=com.rocketventuresllc.courtside',
  /** The Terms and Privacy Policy's effective date (YYYY-MM-DD); change it with them. */
  legalUpdated: '2026-12-17',
};

/** Who the Terms and Privacy Policy are with: "Rocket Ventures, LLC d/b/a HyperTournaments". */
export const OPERATOR = `${BRAND.owner} d/b/a ${BRAND.tradeName}`;
