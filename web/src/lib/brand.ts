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
  contactEmail: 'support@courtsidetournaments.com',
  domain: 'courtsidetournaments.com',
  /** The merch store (Fourthwall), linked from the footer and the phone Menu. */
  shopUrl: 'https://courtside-tournaments-shop.fourthwall.com',
  /** The Terms and Privacy Policy's effective date (YYYY-MM-DD); change it with them. */
  legalUpdated: '2026-12-13',
};

/** Who the Terms and Privacy Policy are with: "Rocket Ventures, LLC d/b/a HyperTournaments". */
export const OPERATOR = `${BRAND.owner} d/b/a ${BRAND.tradeName}`;
