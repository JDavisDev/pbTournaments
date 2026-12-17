import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage } from '@/components/LegalPage';
import { BRAND, OPERATOR } from '@/lib/brand';

export const metadata: Metadata = { title: 'Privacy Policy' };

// A draft for legal review. Keep it in step with what the website and the
// HyperTournaments app collect (registration form, accounts, device storage, push
// tokens) and who it shares with, and with the app's store privacy answers.
// Bump BRAND.legalUpdated when it changes.
export default function PrivacyPage() {
  const name = BRAND.name;
  const operator = OPERATOR;
  return (
    <LegalPage title="Privacy Policy">
      <p>
        This policy explains what {operator} (“{name}”, “we”) collects when you use {BRAND.domain}, the {name} app for iPhone and
        Android, our texts and emails (the “Service”), how we use it, and the choices you have. It’s part of our <Link href="/terms">Terms of Service</Link>.
        We don’t sell your information, and we don’t show ads.
      </p>

      <h2>1. What we collect</h2>
      <p>
        <b>When you register for a tournament:</b>
      </p>
      <ul>
        <li>your name, email and mobile number, and whether you agree to texts;</li>
        <li>what a division needs to check eligibility, such as gender, birth date, DUPR ID and ratings, or a self-rating;</li>
        <li>your partner’s name and email, and your answers to the Director’s questions (for example, T-shirt size);</li>
        <li>that you accepted the waiver and these terms, and when;</li>
        <li>payment status, amounts, discounts, credits and refunds. Card details go to Stripe; we never see or store your full card number.</li>
      </ul>
      <p>
        <b>On tournament day:</b> check-in, your matches, scores, standings and results.
      </p>
      <p>
        <b>When someone else enters you:</b> a partner may give us your name and email so we can pair you, and a Director may
        add or correct your details, or enter you on a team’s roster with your name and gender.
      </p>
      <p>
        <b>The partner list:</b> if you ask to be listed, other players looking for a partner in that event can ask to play
        with you. We send you their details by email; your email isn’t shown to them.
      </p>
      <p>
        <b>Directors and staff:</b> your account email and sign-in details (passwords are stored hashed by our authentication
        provider), your organization, the tournaments you run, and the people you invite. If you connect Stripe, we keep your
        Stripe account’s ID and status, not your bank details.
      </p>
      <p>
        <b>Listings:</b> what you post about a tournament.
      </p>
      <p>
        <b>Automatically:</b> our hosting providers keep standard logs (such as IP address, browser and pages requested) to
        run and protect the Service. Your browser stores a few settings on your device, such as your sign-in session, text
        size, the team you follow and sections you’ve opened. We count page views with Vercel Web Analytics, which uses no
        cookies and doesn’t identify you or follow you across other sites. If you turn on match alerts in your browser, we
        store its push subscription, linked to your account. We don’t use advertising cookies or ad trackers.
      </p>
      <p>
        <b>In the app:</b> the app keeps your sign-in session and a few settings on your phone. If you allow notifications,
        we store your device’s push token, linked to your account, so we can alert you when you’re called to a court. The
        app uses your camera only to scan the check-in QR code at the tournament desk; it doesn’t save or send any images.
        The app has no ads, no analytics and no third-party trackers.
      </p>

      <h2>2. How we use it</h2>
      <ul>
        <li>to run tournaments: registration, eligibility, partners, waitlists, schedules, court calls, scores and results;</li>
        <li>to take payments, apply discounts, and handle credits and refunds;</li>
        <li>to send texts, emails and app notifications about the tournaments you’re in, and messages from their Directors;</li>
        <li>to send results of DUPR-rated divisions to DUPR;</li>
        <li>to support you, keep the Service secure, prevent fraud, and meet legal obligations;</li>
        <li>to fix and improve the Service.</li>
      </ul>

      <h2>3. Who sees it and who we share it with</h2>
      <ul>
        <li>
          <b>The tournament’s Director and staff</b> see what you entered when registering for their tournament, including
          your contact details, answers and payments, to run the event.
        </li>
        <li>
          <b>Anyone</b> can see names, team names, divisions, schedules, scores, standings and results on a tournament’s
          public pages and screens. On team events, players’ names show as first name and last initial. Contact details,
          birth dates, gender and payments are never public. Directors may also link a live stream of their courts.
        </li>
        <li>
          <b>DUPR</b> receives players’ names, DUPR IDs and match results for DUPR-rated divisions.
        </li>
        <li>
          <b>Service providers</b> who process data for us to run the Service: Supabase (database and sign-in), Vercel
          (website hosting and page-view counts), Stripe (payments), Twilio (text messages), Resend (email), Cloudflare
          (domain), and Apple, Google (Firebase Cloud Messaging) and browser makers’ push services to deliver notifications.
          They may use it only to provide their services to us.
        </li>
        <li>
          <b>When the law requires it</b>, or to protect people’s safety, our rights, or the Service; and to a buyer or
          successor if our business changes hands, under this policy.
        </li>
      </ul>
      <p>
        <b>Text messages:</b> we don’t sell or share mobile numbers or text-message consent with third parties or affiliates
        for their marketing or promotional purposes. The sharing described above excludes text-messaging opt-in data and
        consent; that information is not shared with any third parties.
      </p>
      <p>
        <b>Directors’ own use:</b> each Director runs their own event and may keep or export what players entered for it,
        such as for check-in lists or DUPR. Their own privacy practices apply to that.
      </p>
      <p>
        <b>Other sites:</b> links to other services, such as DUPR, live streams, other sign-up sites and our merchandise store
        (run by Fourthwall), go to sites with their own privacy policies.
      </p>

      <h2>4. How long we keep it</h2>
      <p>
        Server logs are kept for a limited time, set by our hosting providers. We keep tournament records, including
        registrations, payments and results, for as long as needed to run the
        tournament, keep its results, meet accounting and legal requirements, and resolve disputes. Practice tournaments are
        deleted after about two weeks. You can ask us to delete your information sooner, subject to those requirements.
        You can also delete your account yourself from your profile, on the website or in the app: we remove your login and your details (name, contact
        details, birthday, gender, ratings and DUPR ID), your answers to registration questions and your messages. We keep
        tournament registration and payment records and results without your name; team names in past results stay as they
        were.
      </p>

      <h2>5. Your choices and rights</h2>
      <ul>
        <li>Reply STOP to any text to stop texts; you can follow your team’s page instead.</li>
        <li>Turn app notifications or camera access off at any time in your phone’s settings.</li>
        <li>Ask us, or the tournament’s Director, to see, correct or delete your information.</li>
        <li>Depending on where you live, you may have more rights, such as to know what we collect, get a copy, correct or delete it, and not be treated differently for using these rights. Contact us to use them; we’ll verify your request first. You can use an authorized agent, and if we turn down your request, you can appeal by replying to our answer.</li>
      </ul>
      <p>
        We don’t sell personal information, share it for cross-context behavioral advertising, or use sensitive information
        to infer things about you, so there’s nothing to opt out of; we treat Global Privacy Control and Do Not Track signals
        the same way. California residents can ask us, once a year, about any sharing with others for their direct marketing:
        we don’t do it.
      </p>

      <h2>6. Children</h2>
      <p>
        The Service is only for people 18 or older, and we don’t knowingly collect information from or about anyone younger. If
        you think someone under 18 has given us their information, or someone has given it for them, contact us and we’ll delete it.
      </p>

      <h2>7. Security</h2>
      <p>
        We use encryption in transit, access controls and trusted providers to protect your information. No system is
        perfectly secure, so we can’t guarantee it.
      </p>

      <h2>8. Where it’s stored</h2>
      <p>Your information is stored and processed in the United States.</p>

      <h2>9. Changes</h2>
      <p>We’ll post any changes here with a new effective date, and tell account holders of significant ones.</p>

      <h2>10. Contact</h2>
      <p>
        {operator} · <a href={`mailto:${BRAND.contactEmail}`}>{BRAND.contactEmail}</a>
      </p>
    </LegalPage>
  );
}
