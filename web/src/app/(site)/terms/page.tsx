import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage } from '@/components/LegalPage';
import { BRAND, OPERATOR } from '@/lib/brand';

export const metadata: Metadata = { title: 'Terms of Service' };

// A draft for legal review. Keep in step with the Privacy Policy and the app:
// what it collects, who runs each tournament, payments, texts and DUPR.
// Bump BRAND.legalUpdated when it changes.
export default function TermsPage() {
  const name = BRAND.name;
  const owner = BRAND.owner;
  const operator = OPERATOR;
  const email = <a href={`mailto:${BRAND.contactEmail}`}>{BRAND.contactEmail}</a>;
  return (
    <LegalPage title="Terms of Service">
      <p>
        These Terms of Service (“Terms”) are an agreement between you and {operator} (“{name}”, “we”, “us”). They cover{' '}
        {BRAND.domain}, the {name} app for iPhone and Android, the texts, emails and notifications we send, and everything
        else we provide to run pickleball tournaments and events (together, the “Service”). By creating an account,
        registering for or entering a tournament, or otherwise using the Service, you agree to these Terms and to our{' '}
        <Link href="/privacy">Privacy Policy</Link>. If you don’t agree, don’t use the Service.
      </p>
      <p>
        <b>
          Please read section 4 (assumption of risk and release), sections 15 and 16 (disclaimers and limits on our
          liability) and section 18 (disputes). Section 18 requires most disputes to be resolved by individual arbitration
          instead of in court or in a class action, and explains how to opt out.
        </b>
      </p>
      <p>
        You must be 18 or older to create an account, register for a tournament or play in one. If you register or enter
        someone else, such as a partner or a team’s players, you confirm they’re 18 or older, that you’re allowed to, and
        that they’ve agreed to these Terms.
      </p>

      <h2>1. Who runs a tournament</h2>
      <p>
        {name} is software that tournament directors and their organizations (“Directors”) use to run their events:
        registration, payments, brackets, team play, court assignments, notifications and results. Each tournament or event
        is organized by its Director, not by {name}. {name} doesn’t run, host, supervise, insure, staff or inspect any event,
        venue, court or piece of equipment, and doesn’t screen Directors, players or spectators. The Director is responsible
        for the event itself, including its venue, schedule, rules, divisions and eligibility, prices, refunds, waivers,
        safety, medical and emergency arrangements, conduct, and decisions made during play. Questions about a tournament
        should go to its Director.
      </p>

      <h2>2. Accounts</h2>
      <ul>
        <li>You need an account to register for most tournaments, run one, or get match alerts. You can follow a tournament’s public pages without one.</li>
        <li>Give accurate information, keep your password private, and tell us if you think your account has been misused. You’re responsible for what happens under your account.</li>
        <li>Demo and practice tournaments are for trying the Service. They may be shared with other visitors and are deleted after about two weeks.</li>
        <li>Free Basic tournaments and team events stay as long as you like, except one that was started and not finished within 14 days, which may be archived and later deleted as abandoned.</li>
      </ul>

      <h2>3. Registration and payments</h2>
      <ul>
        <li>Directors set each tournament’s prices, which may include a registration fee, event fees, and prices that change on set dates. The price shown when you register is the price you pay.</li>
        <li>
          Payments are processed by Stripe under its own terms. We don’t store your full card number. Entry fees are paid to
          the Director’s own Stripe account, and the Director is the seller: {name} isn’t a party to that sale, doesn’t hold
          or transmit the Director’s funds, and isn’t responsible for refunds, chargebacks or disputes, which go through the
          Director. {name}’s fee comes out of each payment.
        </li>
        <li>A spot is held while you pay, for a limited time. Divisions that are full take a waitlist; you aren’t charged unless a spot is offered and you accept it.</li>
        <li>You can pay a partner’s entry. That payment covers their spot; they still register to add their details and agree to any waiver.</li>
        <li>Refunds follow the tournament’s refund policy, which its Director sets and decides. Withdrawing may credit you, as the tournament’s page and registration explain. {name} isn’t responsible for a Director’s refund decisions.</li>
        <li>Discount codes are offered by Directors, on the terms they set.</li>
        <li>Fees paid to {name} itself, such as a setup fee or player fees, aren’t refundable, except for a duplicate payment or where the law requires.</li>
      </ul>

      <h2>4. Assumption of risk and release</h2>
      <p>
        Pickleball is a physical activity with inherent risks, including falls, collisions, being struck by a ball or paddle,
        strains, heat illness, heart problems and other injuries, some of them serious or fatal, as well as risks from the
        venue, the weather, equipment, travel, and other players and spectators. You take part in any event at your own risk.
        You confirm that you’re physically able to play, and that you’ll follow the Director’s rules and the venue’s rules.
      </p>
      <p>
        Waivers you accept when registering are between you and the tournament’s Director or organization; {name} is not a
        party to them, and they don’t limit this section. To the fullest extent the law allows, you release {owner} and its
        owners, members, employees and contractors from all claims arising out of or related to any event you register for,
        attend or play in, or any person you meet through the Service, including claims for injury, illness, death, property
        damage or loss. This release doesn’t cover anything the law doesn’t allow to be released, such as gross negligence or
        intentional misconduct where the law protects it.
      </p>
      <p>
        If you’re a California resident, you waive California Civil Code section 1542, which says: “A general release does
        not extend to claims that the creditor or releasing party does not know or suspect to exist in his or her favor at
        the time of executing the release and that, if known by him or her, would have materially affected his or her
        settlement with the debtor or released party.” You waive any similar law of any other place.
      </p>

      <h2>5. Ratings, eligibility, scores and results</h2>
      <ul>
        <li>Enter your own DUPR ID and ratings accurately. Directors may check them, move you to another division, or remove an entry that doesn’t meet a division’s rules.</li>
        <li>Scores are entered by players, Directors and their staff. {name} doesn’t check them, and the Director decides any disagreement. Ratings come from DUPR or from what players enter; {name} doesn’t control DUPR or its ratings.</li>
        <li>Names, team names, divisions, schedules, scores, standings and results are shown publicly on the tournament’s pages and screens.</li>
        <li>When a division is DUPR-rated, its results, with players’ names and DUPR IDs, are sent to DUPR.</li>
      </ul>

      <h2>6. Text messages and notifications</h2>
      <p>
        If you give a mobile number and agree to texts, you’ll get messages about the tournaments you’re in: when your match
        is called and where, schedule changes, waitlist offers, and messages from the Director. How many depends on the
        tournament; expect several on a tournament day. Message and data rates may apply. Reply STOP to stop texts and HELP
        for help, or contact us. Carriers aren’t liable for delayed or undelivered messages.
      </p>
      <p>
        Texts, emails, app notifications and match alerts can be late or not arrive, for reasons outside our control. Keep
        an eye on your team’s page and listen for the desk on tournament day. {name} isn’t responsible for a missed match,
        forfeit or other result of a message that arrived late or not at all.
      </p>

      <h2>7. Directors</h2>
      <p>If you run tournaments or events on {name}, you also agree that:</p>
      <ul>
        <li>You’re authorized to run the event and to accept these Terms for your organization.</li>
        <li>You’ll describe your event, prices, refund policy and waiver accurately, and honor them.</li>
        <li>You’re responsible for your event’s safety and for having the permits, venue permissions, insurance, waivers and emergency plans it needs, and for complying with the laws that apply to it, including tax, consumer protection, privacy and accessibility laws.</li>
        <li>You have permission to enter anyone you add yourself, such as pasted teams and team rosters, and they’re 18 or older and know their names and results will be public.</li>
        <li>You’ll use players’ information only to run your events and contact players about them, as our Privacy Policy describes and the law requires, and you won’t use the Service to send marketing or unrelated messages.</li>
        <li>To take payments, you’ll connect your own Stripe account and agree to Stripe’s terms (the Stripe Services Agreement). You’re the seller of your entries: you’re responsible for refunds, chargebacks, disputes, taxes and tax forms, and for paying out and handling the money in your Stripe account.</li>
        <li>You’ll pay the platform fees shown in the Service when they’re due, such as a setup fee per tournament, a fee per player, and texting per player. We may change fees for future tournaments with notice.</li>
        <li>You’re responsible for the staff you add and what they do, and for any live stream, video or photos you link to or take at your event, including having permission from the people in them.</li>
      </ul>

      <h2>8. Tournament listings</h2>
      <p>
        Anyone signed in can list a tournament that takes sign-ups on another site. We don’t check listings, and the other
        site’s own terms apply to signing up there. We may edit or remove any listing.
      </p>

      <h2>9. Other services and links</h2>
      <p>
        The Service works with and links to services we don’t control, such as Stripe, DUPR, app stores, live streams, other
        sign-up sites, and our merchandise store (run by Fourthwall, whose terms cover your purchase there). Their own terms
        and privacy policies apply, and we aren’t responsible for them.
      </p>

      <h2>10. Acceptable use</h2>
      <p>Don’t use the Service to:</p>
      <ul>
        <li>break the law or anyone’s rights, or harass, threaten or impersonate anyone;</li>
        <li>enter false information, or register people without their permission;</li>
        <li>send spam, or collect other people’s information for purposes they didn’t agree to;</li>
        <li>post anything unlawful, hateful, sexually explicit or infringing, including in team names, images and messages;</li>
        <li>interfere with the Service, get around its security, or access it with bots or scrapers except as we allow.</li>
      </ul>

      <h2>11. Your content</h2>
      <p>
        You keep ownership of what you add, such as tournament details, images, team names and messages. You let us host,
        copy, display and process it as needed to run the Service, including showing it on public tournament pages. You
        confirm you have the rights to what you add. We may remove anything that breaks these Terms. If you send us ideas or
        feedback, we may use them without owing you anything.
      </p>
      <p>
        If you think something on the Service infringes your copyright, email {email} with the work, where it appears on the
        Service, your contact details, and a statement that you believe in good faith the use isn’t authorized. We remove
        infringing material and close the accounts of repeat infringers.
      </p>

      <h2>12. Our property</h2>
      <p>
        The {name} name, logo and software belong to {owner}. These Terms don’t give you any right to them beyond using the
        Service as intended.
      </p>

      <h2>13. The app and app stores</h2>
      <p>
        If you get the {name} app from Apple’s App Store or Google Play, these Terms are between you and us, not Apple or
        Google. We, not they, are responsible for the app, its support and maintenance, and any claims about it, including
        product liability, legal compliance and intellectual property claims. You may use the app on devices you own or
        control, as the store’s rules allow. If the app fails to meet a warranty that applies, you may tell Apple, and Apple
        may refund what you paid for it (the app is free); Apple has no other warranty obligation for it. You confirm you’re
        not in a country under a U.S. embargo or on a U.S. list of prohibited or restricted parties. Apple and its
        subsidiaries are third-party beneficiaries of these Terms and may enforce them against you as an app user. You must
        also follow the terms of any third party you use with the app, such as your phone carrier.
      </p>

      <h2>14. Changes and availability</h2>
      <p>
        We may change, suspend or stop any part of the Service. We work to keep it running on tournament days, but we don’t
        promise it will always be available, on time or error-free; have a backup, such as printed scoresheets. Court
        assignments, wait times and schedules are estimates; the Director has the final say.
      </p>

      <h2>15. Disclaimers</h2>
      <p>
        The Service is provided “as is” and “as available”. To the fullest extent the law allows, we disclaim all warranties,
        express or implied, including merchantability, fitness for a particular purpose, title and non-infringement. We
        don’t promise that the Service, its schedules, court calls, notifications, scores, standings, ratings or eligibility
        checks will be accurate, complete, timely or uninterrupted. We aren’t responsible for the acts or omissions of
        Directors, players, spectators, venues, or other services and links.
      </p>

      <h2>16. Limitation of liability</h2>
      <p>
        To the fullest extent the law allows, {owner} and its owners, members, employees and contractors won’t be liable for
        indirect, incidental, special, consequential, exemplary or punitive damages, for lost profits, revenue, data or
        goodwill, or for any injury, illness, death or property damage at or related to an event, even if we were told they
        were possible. Our total liability for any claim about the Service is limited to the greater of what you paid{' '}
        {name} itself (not tournament entry fees) in the 12 months before the claim, or $100. Some places don’t allow some
        of these limits; there, they apply as far as the law allows.
      </p>

      <h2>17. Indemnity</h2>
      <p>
        You’ll defend, indemnify and hold harmless {owner} and its owners, members, employees and contractors from claims,
        losses and costs, including reasonable attorneys’ fees, arising from your use of the Service, your content, your
        breach of these Terms or the law, or, for Directors, the events you run and the people you add.
      </p>

      <h2>18. Disputes and arbitration</h2>
      <p>
        <b>Try us first.</b> Before starting any claim, email {email} with your name, a description of the problem and what
        you want. We’ll try to resolve it with you within 60 days.
      </p>
      <p>
        <b>Arbitration.</b> If we can’t, you and {name} agree that any dispute about the Service or these Terms will be
        resolved by binding individual arbitration administered by the American Arbitration Association under its Consumer
        Arbitration Rules, instead of in court, except that either of us may bring an individual claim in small claims court,
        and either of us may ask a court to stop infringement or misuse of intellectual property. The arbitration may be
        held by video or phone, or in the county where you live. The Federal Arbitration Act governs this section. We’ll pay
        the filing and arbitrator fees beyond what you would pay to file in court, unless the arbitrator finds your claim
        frivolous.
      </p>
      <p>
        <b>No class actions or juries.</b> Claims may be brought only individually, not as a plaintiff or class member in any
        class, collective or representative action, and you and {name} each give up the right to a jury trial. If this
        class waiver is found unenforceable for a claim, that claim goes to court, not arbitration.
      </p>
      <p>
        <b>Opting out.</b> You can opt out of arbitration within 30 days of first accepting these Terms by emailing {email}{' '}
        with your name, account email and a statement that you opt out of arbitration.
      </p>

      <h2>19. Ending your use</h2>
      <p>
        You can stop using the Service at any time, and delete your account from your profile. We may suspend or end your
        access if you break these Terms or misuse the Service. Sections that by their nature should continue, such as
        payments owed, the release, disclaimers, limits of liability, indemnity and disputes, continue after that.
      </p>

      <h2>20. Governing law</h2>
      <p>
        These Terms are governed by the laws of the state in which {owner} is organized, without regard to its conflict-of-law
        rules. Any dispute that goes to court under section 18 will be resolved in the state or federal courts located there.
        The Service is used in many states: if you live where consumer protection laws can’t be given up by agreement, you
        keep those protections, and the rest of these Terms apply as far as those laws allow.
      </p>

      <h2>21. General</h2>
      <ul>
        <li>You agree to receive these Terms, notices and other communications from us electronically, and that they meet any requirement to be in writing.</li>
        <li>These Terms and the Privacy Policy are the whole agreement between you and us about the Service. If part of them can’t be enforced, the rest still applies. Not enforcing a part isn’t a waiver of it.</li>
        <li>You can’t transfer these Terms without our consent; we may transfer them, for example if our business changes hands.</li>
        <li>We aren’t responsible for delays or failures caused by things outside our reasonable control, such as outages of the internet or of our providers, weather, or venue closures.</li>
      </ul>

      <h2>22. Changes to these Terms</h2>
      <p>
        We may update these Terms. We’ll post the new version here with its effective date, and tell account holders of
        significant changes. Using the Service after that means you accept them.
      </p>

      <h2>23. Contact</h2>
      <p>
        {operator} · {email}
      </p>
    </LegalPage>
  );
}
