'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { use, useEffect, useState } from 'react';
import { ConnectDuprButton, duprRating } from '@/components/ConnectDupr';
import { ConnectNotice } from '@/components/ConnectNotice';
import { DivisionGroups } from '@/components/DivisionGroups';
import { EmailCode } from '@/components/EmailCode';
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Select, Spinner } from '@/components/ui';
import {
  checkDiscountCode,
  getEvents,
  getMyDupr,
  postPartnerListing,
  getPartnerPaidEvents,
  getRegistrationAvailability,
  getRegistrationQuestions,
  getTournament,
  startRegistration,
} from '@/lib/api';
import { isGuest } from '@/lib/auth';
import { textingAvailable } from '@/lib/config';
import { duprStale, syncMyDupr } from '@/lib/duprLink';
import { describeDivision, entryProblem, type PlayerFacts } from '@/lib/eligibility';
import { entryCost, formatMoney, formatTime, priceAt, priceSummary, registrationOpen } from '@/lib/format';
import { useAction, useLoad, useNow, useSession, useStaffAccess } from '@/lib/hooks';
import { goToCheckout } from '@/lib/http';
import { saveProfile, useProfile, type PlayerProfile } from '@/lib/profile';
import { imageUrl } from '@/lib/image';

interface Choice {
  partner_name: string;
  partner_email: string;
  /** Pay the partner's entry too. */
  pay_for_partner: boolean;
  /** No partner named: go on the division's partner list after registering. */
  list_me: boolean;
}

/** A discount code that checked out: what it takes off `price`, the total it was checked against. */
interface Discount {
  code: string;
  cents: number;
  price: number;
}

const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const optionalNumber = (v: string) => (v.trim() === '' ? null : Number(v));

const hasPartner = (c: Choice) => !!c.partner_name.trim() || !!c.partner_email.trim();

export function RegisterForm({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const profile = useProfile();
  const staff = useStaffAccess(id);
  // Confirming their email signs the player in, which reloads the profile and
  // role: the form stays as it was (pinned) so nothing typed is lost.
  const [pinned, setPinned] = useState<{ saved: PlayerProfile | null; isStaff: boolean } | null>(null);
  const ready = staff.data !== undefined && profile !== undefined;
  // A director registers someone else, so their own profile doesn't fill it in.
  const current = ready ? { saved: staff.data ? null : profile, isStaff: !!staff.data } : null;
  const shown = pinned ?? current;
  if (!shown) return <Spinner />;
  // Keyed so choosing another test player starts the form over.
  return <Form key={shown.saved?.email ?? 'new'} id={id} saved={shown.saved} isStaff={shown.isStaff} onVerifying={() => setPinned(shown)} />;
}

function Form({
  id,
  saved,
  isStaff,
  onVerifying,
}: {
  id: string;
  saved: PlayerProfile | null;
  isStaff: boolean;
  onVerifying: () => void;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const cancelled = searchParams.get('cancelled');
  // A division's sign-up link (?event=) opens with that division picked.
  const linkedEvent = searchParams.get('event');
  const data = useLoad(async () => {
    const [tournament, events, availability, questions] = await Promise.all([
      getTournament(id),
      getEvents(id),
      getRegistrationAvailability(id),
      getRegistrationQuestions(id),
    ]);
    return { tournament, events, availability, questions };
  }, [id]);
  const [me, setMe] = useState({
    first_name: saved?.first_name ?? '',
    last_name: saved?.last_name ?? '',
    email: saved?.email ?? '',
    phone: saved?.phone ?? '',
    // Texts need a yes the player gave: never ticked for them.
    sms_opt_in: saved?.sms_opt_in ?? false,
  });
  const [facts, setFacts] = useState<PlayerFacts>({
    gender: saved?.gender ?? '',
    birth_date: saved?.birth_date ?? '',
    // DUPR comes from the player's DUPR connection (below), never typed.
    dupr_doubles: '',
    dupr_singles: '',
    self_rating: saved?.self_rating ?? '',
    dupr_id: '',
  });
  const [editing, setEditing] = useState(false);
  const session = useSession();
  // The signed-in player's DUPR connection. Directors registering someone else don't use theirs.
  const signedIn = !!session && !isGuest(session);
  const checkPlus = useAction();
  const dupr = useLoad(() => (signedIn && !isStaff ? getMyDupr() : Promise.resolve(null)), [signedIn, isStaff, session?.id]);
  const [chosen, setChosen] = useState<Record<string, Choice>>(() =>
    linkedEvent ? { [linkedEvent]: { partner_name: '', partner_email: '', pay_for_partner: false, list_me: false } } : {},
  );
  // Events whose entry fee a partner already paid for this email.
  const myEmail = emailPattern.test(me.email.trim()) ? me.email.trim().toLowerCase() : '';
  const partnerPaid = useLoad(() => (myEmail ? getPartnerPaidEvents(id, myEmail) : Promise.resolve([])), [id, myEmail]);
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const submit = useAction();
  const now = useNow(60_000);
  const [code, setCode] = useState('');
  const [discount, setDiscount] = useState<Discount | null>(null);
  const [waiverOk, setWaiverOk] = useState(false);
  const [termsOk, setTermsOk] = useState(false);
  // On the way to checkout (or the done page): the button stays off, so a second tap can't start a second registration.
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    // Back from Stripe with the browser's Back button: the page comes back as it was left.
    const onShow = (e: PageTransitionEvent) => e.persisted && setLeaving(false);
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  if (data.error === 'not-configured') return <ConnectNotice />;
  if (data.error) return <Empty>{data.error}</Empty>;
  if (!data.data) return <Spinner />;
  const { tournament: t, events, availability, questions } = data.data;
  const paidByPartner = new Set(partnerPaid.data ?? []);
  const full = new Set(availability.filter((a) => a.full).map((a) => a.event_id));
  const spotsLeft = new Map(availability.map((a) => [a.event_id, a.spots_left]));
  const closesAt = t.registration_closes_at ? new Date(t.registration_closes_at).getTime() : null;

  // Simple tournaments: the director pastes in the teams.
  if (t.simple) return <Empty>This tournament doesn’t take registrations. Ask the director to add you.</Empty>;
  const open = registrationOpen(t, now);
  // Directors can register someone any time until the tournament is over.
  const director = isStaff && t.status !== 'complete';
  if (!open && !director) {
    if ((t.status === 'registration' || t.status === 'live') && closesAt !== null && closesAt < now) {
      return <Empty>Registration closed on {new Date(closesAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}.</Empty>;
    }
    return (
      <Empty>
        {t.status === 'live' || t.status === 'complete'
          ? 'Registration for this tournament is closed.'
          : 'Registration isn’t open yet.'}
      </Empty>
    );
  }

  // Ignore a linked division that isn't in this tournament.
  const picks = Object.entries(chosen).filter(([eventId]) => events.some((e) => e.id === eventId));
  // Full divisions go on the waitlist and cost nothing until a spot opens.
  // An event a partner already paid for holds its spot, even in a full division.
  const coveredPicks = picks.filter(([eventId]) => paidByPartner.has(eventId));
  const waitlistPicks = picks.filter(([eventId]) => full.has(eventId) && !paidByPartner.has(eventId));
  const paidPicks = picks.filter(([eventId]) => !full.has(eventId) && !paidByPartner.has(eventId));
  const payingFor = paidPicks.filter(([, c]) => c.pay_for_partner);
  const count = paidPicks.length;
  const fees = priceAt(t, now);
  const includable = (eventId: string) => !!events.find((e) => e.id === eventId)?.included_in_registration;
  // A partner's entry: their registration and, unless it's the included one, the event.
  const partnerCost = (eventId: string) => entryCost(t, [includable(eventId)], now);
  const partnersTotal = payingFor.reduce((sum, [eventId]) => sum + partnerCost(eventId), 0);
  // Same as start_registration: with an event a partner paid, each of yours costs the event fee.
  const price =
    (coveredPicks.length > 0 ? count * fees.event : entryCost(t, paidPicks.map(([eventId]) => includable(eventId)), now)) +
    partnersTotal;
  // A code counts for the total it was checked against; DiscountCode checks it again when the total changes.
  const applied = discount && discount.price === price ? discount : null;
  const total = Math.max(0, price - (applied?.cents ?? 0));
  const needsWaiver = !!t.waiver_text?.trim();
  // The DUPR connection counts for the email it belongs to, as start_registration checks.
  const accountEmail = signedIn ? session?.email?.toLowerCase() ?? null : null;
  const mine = !director && !!accountEmail && accountEmail === me.email.trim().toLowerCase();
  const linked = mine ? (dupr.data ?? null) : null;
  const withDupr: PlayerFacts = {
    ...facts,
    dupr_id: linked?.dupr_id ?? '',
    dupr_doubles: linked?.doubles ?? '',
    dupr_singles: linked?.singles ?? '',
    dupr_plus: !!linked?.premium,
    dupr_restricted: !!linked && !linked.rated_play,
  };
  // A started division has its schedule: players can't join it; a director adds an alternate.
  const problems = Object.fromEntries(
    events.map((e) => [e.id, e.started_at && !director ? 'has already started' : entryProblem(e, t.starts_on, withDupr)]),
  );
  // Only ask for what some event needs.
  const needsAge = events.some((e) => e.min_age !== null || e.max_age !== null);
  const needsRating = events.some((e) => e.skill_rule !== 'open');
  const needsGender = events.some((e) => e.gender !== 'open');
  const needsDupr = events.some((e) => e.require_dupr_id);
  const hasPlus = events.some((e) => e.dupr_plus);
  const hasRated = events.some((e) => e.dupr_rated);
  const linkedRated = !!linked && (linked.doubles !== null || linked.singles !== null);
  // With everything on file, the details fold away to a line. They open again
  // if a chosen event needs something more, like a rating.
  const onFile =
    !!me.first_name.trim() &&
    !!me.last_name.trim() &&
    emailPattern.test(me.email.trim()) &&
    (!needsDupr || !!linked) &&
    (!needsGender || !!facts.gender) &&
    (!needsAge || !!facts.birth_date);
  const needsMore = picks.some(([eventId]) => problems[eventId]?.startsWith('needs'));
  // A confirmed email: signed in to that email's account (an emailed code does it, no password).
  // Not for directors registering someone, or practice tournaments (made-up emails).
  const needsVerify = !director && !t.is_demo;
  const verified = !needsVerify || (!!accountEmail && accountEmail === me.email.trim().toLowerCase());
  const folded = !!saved && onFile && !editing && !needsMore && verified;

  const toggle = (eventId: string) =>
    setChosen((c) => {
      const next = { ...c };
      if (next[eventId]) delete next[eventId];
      else next[eventId] = { partner_name: '', partner_email: '', pay_for_partner: false, list_me: false };
      return next;
    });
  const setPartner = <K extends keyof Choice>(eventId: string, field: K, value: Choice[K]) =>
    setChosen((c) => ({ ...c, [eventId]: { ...c[eventId], [field]: value } }));

  return (
    <form
      className="mx-auto flex max-w-xl flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit.run(async () => {
          const unanswered = questions.find((q) => q.required && q.kind === 'choices' && !(answers[q.id] as string[] | undefined)?.length);
          if (unanswered) throw new Error(`Please answer “${unanswered.label}”`);
          // DUPR entitlements are good for a day: fetch them again first.
          if (linked && duprStale(linked)) await syncMyDupr().then(() => dupr.reload()).catch(() => null);
          const reg = await startRegistration(id, {
            player: {
              ...me,
              gender: facts.gender || null,
              birth_date: facts.birth_date || null,
              self_rating: optionalNumber(facts.self_rating),
              discount_code: applied?.code ?? (code.trim() || null),
              waiver_accepted: needsWaiver ? waiverOk : undefined,
              terms_accepted: termsOk,
              answers: Object.entries(answers).map(([question_id, answer]) => ({ question_id, answer })),
            },
            entries: picks.map(([event_id, c]) => ({
              event_id,
              partner_name: c.partner_name,
              partner_email: c.partner_email,
              pay_for_partner: c.pay_for_partner && !full.has(event_id) && !paidByPartner.has(event_id),
            })),
          });
          // The partner list, for divisions entered without a partner. Not a reason to stop:
          // the registration page has the same button.
          await Promise.all(
            picks
              .filter(([event_id, c]) => c.list_me && !hasPartner(c) && !full.has(event_id))
              .map(([event_id]) => postPartnerListing(event_id, { registration_id: reg.registration_id, note: '' }).catch(() => null)),
          );
          // Next time they only choose events.
          if (!director && session && !isGuest(session)) await saveProfile({ ...me, ...facts }).catch(() => null);
          if (reg.status === 'paid' || reg.status === 'waitlisted') {
            setLeaving(true);
            router.push(`/t/${id}/register/done?r=${reg.registration_id}`);
            return;
          }
          await goToCheckout('/api/checkout', { registrationId: reg.registration_id });
          setLeaving(true);
        });
      }}
    >
      {t.image_id && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl(t.image_id)!} alt="" decoding="async" className="max-h-56 w-full rounded-2xl object-cover" />
      )}
      <div>
        <h2 className="text-4xl">Register</h2>
        <p className="mt-1 text-muted">
          {priceSummary(t, now)}. One price, no added fees.
        </p>
        {closesAt && (
          <p className="mt-1 font-semibold">
            Registration closes {new Date(closesAt).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}.
          </p>
        )}
      </div>
      {!open && (
        <p className="rounded-lg bg-info-soft px-3 py-2 text-info">
          Registration is closed to players. As a director, you can still register someone here.
        </p>
      )}
      {t.is_demo && (
        <p className="rounded-lg bg-called-soft px-3 py-2 text-called">
          Practice tournament: anyone trying the demo can see what you enter here. Use made-up names, phone numbers and
          emails.
        </p>
      )}
      {cancelled && (
        <p className="rounded-lg bg-called-soft px-3 py-2 text-sm text-called">
          Payment was cancelled, so you’re not registered yet. You can try again.
        </p>
      )}

      {folded ? (
        <Card className="flex items-start justify-between gap-3 p-5">
          <div className="min-w-0">
            <p className="text-sm text-muted">Playing as</p>
            <p className="text-xl font-semibold">
              {me.first_name} {me.last_name}
            </p>
            <p className="truncate text-sm text-muted">
              {needsVerify && <span className="font-medium text-live">Confirmed · </span>}{[me.email, me.phone, linked && `DUPR ${linked.dupr_id}`].filter(Boolean).join(' · ')}</p>
          </div>
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(true)}>
            Change
          </Button>
        </Card>
      ) : (
      <Card className="flex flex-col gap-3 p-5">
        <h3 className="text-xl">Your details</h3>
        {!director && !session && (
          <p className="text-sm text-muted">
            Already have an account?{' '}
            <Link href={`/profile?mode=login&next=${encodeURIComponent(`/t/${id}/register`)}`} className="font-medium text-text underline">
              Log in
            </Link>
            . Registered already?{' '}
            <Link href="/profile?mode=code" className="font-medium text-text underline">
              Find your registration
            </Link>
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name">
            <Input required autoComplete="given-name" value={me.first_name} onChange={(e) => setMe({ ...me, first_name: e.target.value })} />
          </Field>
          <Field label="Last name">
            <Input required autoComplete="family-name" value={me.last_name} onChange={(e) => setMe({ ...me, last_name: e.target.value })} />
          </Field>
        </div>
        <Field label="Email">
          <Input type="email" required autoComplete="email" value={me.email} onChange={(e) => setMe({ ...me, email: e.target.value })} />
        </Field>
        {needsVerify &&
          (verified ? (
            <p className="-mt-1 text-sm font-medium text-live">Email confirmed</p>
          ) : (
            <EmailCode email={me.email} signedInAs={accountEmail} onVerifying={onVerifying} />
          ))}
        <Field label="Mobile number">
          <Input
            type="tel"
            autoComplete="tel"
            placeholder="(555) 123-4567"
            value={me.phone}
            onChange={(e) => setMe({ ...me, phone: e.target.value })}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          {needsGender && (
            <Field label="Gender" hint="For men’s, women’s and mixed events">
              <Select value={facts.gender} onChange={(e) => setFacts({ ...facts, gender: e.target.value as PlayerFacts['gender'] })}>
                <option value="">Choose…</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
              </Select>
            </Field>
          )}
          {needsAge && (
            <Field label="Date of birth" hint="For age divisions">
              <Input
                type="date"
                autoComplete="bday"
                value={facts.birth_date}
                onChange={(e) => setFacts({ ...facts, birth_date: e.target.value })}
              />
            </Field>
          )}
        </div>
        {linked && (needsDupr || needsRating) && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3">
            <div className="min-w-0">
              <p className="font-medium">
                DUPR <span className="font-mono">{linked.dupr_id}</span>
              </p>
              <p className="text-sm text-muted">
                Doubles {duprRating(linked.doubles)} · Singles {duprRating(linked.singles)}
              </p>
            </div>
            <Badge tone="live">Connected</Badge>
          </div>
        )}
        {linked && hasRated && !linked.rated_play && (
          <p className="rounded-lg bg-late-soft px-3 py-2 text-sm text-late">
            DUPR has restricted your account from rated play, so you can’t enter divisions whose results go to DUPR. Contact DUPR
            about your account.
          </p>
        )}
        {linked && hasPlus && linked.rated_play && !linked.premium && (
          <div className="flex flex-col items-start gap-2 rounded-xl bg-surface p-4">
            <p className="font-medium">Some divisions here are for DUPR+ members</p>
            <p className="text-sm text-muted">Your DUPR account doesn’t have DUPR+. Joined just now? Check again.</p>
            <Button type="button" size="sm" disabled={checkPlus.busy} onClick={() => checkPlus.run(syncMyDupr, () => dupr.reload())}>
              {checkPlus.busy ? 'Checking…' : 'Check again'}
            </Button>
            <ErrorText>{checkPlus.error}</ErrorText>
          </div>
        )}
        {!linked && needsDupr && (
          <div className="flex flex-col items-start gap-2 rounded-xl bg-surface p-4">
            <p className="font-medium">Some divisions here require DUPR{hasPlus ? ' or DUPR+' : ''}</p>
            {director ? (
              <p className="text-sm text-muted">
                For those, the player connects their own DUPR account and registers themselves. DUPR doesn’t allow entering
                DUPR IDs for someone.
              </p>
            ) : mine ? (
              <>
                <p className="text-sm text-muted">Log in to DUPR to connect your account. No account yet? It’s free at dupr.com.</p>
                <ConnectDuprButton size="sm" onConnected={() => dupr.reload()} />
              </>
            ) : (
              <p className="text-sm text-muted">Confirm your email above, then connect your DUPR account here.</p>
            )}
          </div>
        )}
        {needsRating && !linkedRated && (
          <Field label="Self rating" hint="Your own estimate, not official. Divisions that accept self-ratings use it when there’s no DUPR rating.">
            <Input
              type="number"
              step="any"
              min="1"
              max="6"
              inputMode="decimal"
              placeholder="e.g. 3.5"
              value={facts.self_rating}
              onChange={(e) => setFacts({ ...facts, self_rating: e.target.value })}
            />
          </Field>
        )}
        {needsRating && !linked && !needsDupr && mine && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
            Have a DUPR account?
            <ConnectDuprButton size="sm" variant="secondary" onConnected={() => dupr.reload()}>
              Connect DUPR
            </ConnectDuprButton>
          </div>
        )}
        {textingAvailable && (
        <label className="flex items-start gap-3 rounded-xl bg-surface p-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 accent-[var(--accent)]"
            checked={me.sms_opt_in}
            onChange={(e) => setMe({ ...me, sms_opt_in: e.target.checked })}
          />
          <span>
            <span className="font-medium">Text me match and court updates</span>
            <span className="block text-muted">
              Only tournament updates, like which court to go to. Message frequency varies; msg &amp; data rates may apply.
              Reply STOP to opt out, HELP for help.
            </span>
          </span>
        </label>
        )}
      </Card>
      )}

      <Card className="flex flex-col gap-4 p-5">
        <h3 className="text-2xl">Events</h3>
        {events.length === 0 && <p className="text-sm text-muted">No events yet.</p>}
        <DivisionGroups events={events} heading="h4">
          {(group, headed) =>
            group.map((e) => {
              const picked = chosen[e.id];
              const problem = problems[e.id];
              // "Needs your ..." isn't a no: it just means fill in that field first.
              const blocked = problem !== null && !problem.startsWith('needs');
              return (
                <div
                  key={e.id}
                  className={`rounded-xl border p-3 ${picked ? 'border-text bg-surface' : 'border-border'} ${blocked && !picked ? 'opacity-50' : ''}`}
                >
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-5 w-5 accent-[var(--accent)]"
                      checked={!!picked}
                      disabled={blocked && !picked}
                      onChange={() => toggle(e.id)}
                    />
                    <span>
                      <span className="font-medium">{e.name}</span>
                      <span className="block text-sm text-muted">
                        {describeDivision(e, { withType: !headed })}
                        {e.not_before && t.times_published_at ? ` · starts ${formatTime(e.not_before, t.time_zone)}` : ''}
                        {e.started_at && director ? ' · already started: joins as an alternate' : ''}
                        {t.first_event_included && !e.included_in_registration
                          ? ` · always ${formatMoney(fees.event)}, not covered by registration`
                          : ''}
                      </span>
                      <span className="mt-1 flex flex-wrap gap-1.5">
                        {paidByPartner.has(e.id) ? (
                          <Badge tone="live">Your partner paid your entry</Badge>
                        ) : full.has(e.id) ? (
                          <Badge tone="called">Full: you’ll join the waitlist</Badge>
                        ) : spotsLeft.get(e.id) != null && spotsLeft.get(e.id)! <= 6 ? (
                          <Badge tone="info">{Math.ceil(spotsLeft.get(e.id)! / (e.kind === 'doubles' ? 2 : 1))} spots left</Badge>
                        ) : null}
                      </span>
                      {problem && (
                        <span className={`block text-sm ${blocked ? 'text-late' : 'text-called'}`}>This event {problem}.</span>
                      )}
                    </span>
                  </label>
                  {picked && e.kind === 'doubles' && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <Field label={e.partner_required ? 'Partner’s name' : 'Partner’s name (optional)'}>
                        <Input
                          required={e.partner_required}
                          value={picked.partner_name}
                          onChange={(ev) => setPartner(e.id, 'partner_name', ev.target.value)}
                        />
                      </Field>
                      <Field
                        label={e.partner_required ? 'Partner’s email' : 'Partner’s email (optional)'}
                        hint={
                          picked.pay_for_partner
                            ? 'We email you their sign-up link'
                            : e.partner_required
                              ? 'They register separately'
                              : 'No partner yet? Leave blank and the desk will pair you.'
                        }
                      >
                        <Input
                          type="email"
                          required={e.partner_required || picked.pay_for_partner}
                          value={picked.partner_email}
                          onChange={(ev) => setPartner(e.id, 'partner_email', ev.target.value)}
                        />
                      </Field>
                      {e.partner_required && !paidByPartner.has(e.id) && (
                        <p className="text-sm text-muted sm:col-span-2">
                          No partner yet?{' '}
                          <Link href={`/t/${id}/partners?event=${e.id}`} className="font-medium text-text underline underline-offset-4">
                            Find one on the partner list
                          </Link>
                          , then come back to register together.
                        </p>
                      )}
                      {!e.partner_required && !hasPartner(picked) && !full.has(e.id) && !paidByPartner.has(e.id) && (
                        <label className="flex items-start gap-3 rounded-xl bg-surface-2 p-3 sm:col-span-2">
                          <input
                            type="checkbox"
                            className="mt-0.5 h-5 w-5 accent-[var(--accent)]"
                            checked={picked.list_me}
                            onChange={(ev) => setPartner(e.id, 'list_me', ev.target.checked)}
                          />
                          <span>
                            <span className="font-medium">Put me on the partner list</span>
                            <span className="block text-sm text-muted">
                              Others looking for a partner here can ask to play with you. We email you their details;
                              your email isn’t shown.{' '}
                              <Link href={`/t/${id}/partners?event=${e.id}`} target="_blank" className="font-medium text-text underline underline-offset-4">
                                See who’s looking
                              </Link>
                            </span>
                          </span>
                        </label>
                      )}
                      {!full.has(e.id) && !paidByPartner.has(e.id) && (
                        <label className="flex items-start gap-3 rounded-xl bg-surface-2 p-3 sm:col-span-2">
                          <input
                            type="checkbox"
                            className="mt-0.5 h-5 w-5 accent-[var(--accent)]"
                            checked={picked.pay_for_partner}
                            onChange={(ev) => setPartner(e.id, 'pay_for_partner', ev.target.checked)}
                          />
                          <span>
                            <span className="font-medium">Pay for my partner too (+{formatMoney(partnerCost(e.id))})</span>
                            <span className="block text-sm text-muted">
                              Their spot is held. They still register to add their own details and agree to the waiver, and
                              this event costs them nothing.
                            </span>
                          </span>
                        </label>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          }
        </DivisionGroups>
      </Card>

      {(payingFor.length > 0 || coveredPicks.length > 0) && (
        <p className="rounded-lg bg-live-soft px-3 py-2 text-live">
          {payingFor.length > 0 &&
            `Includes ${payingFor.map(([, c]) => c.partner_name.trim() || c.partner_email.trim()).join(' and ')}’s entry (${formatMoney(partnersTotal)}). `}
          {coveredPicks.length > 0 &&
            `Your partner already paid for ${coveredPicks.map(([eventId]) => events.find((e) => e.id === eventId)?.name).join(', ')}.`}
        </p>
      )}

      {count > 0 && (
        <DiscountCode
          tournamentId={id}
          price={price}
          code={code}
          onCode={setCode}
          discount={discount}
          applied={applied}
          onDiscount={setDiscount}
        />
      )}

      {needsWaiver && (
        <Card className="flex flex-col gap-3 p-5">
          <h3 className="text-xl">Waiver</h3>
          <div className="max-h-56 overflow-y-auto rounded-xl bg-surface p-3 text-sm whitespace-pre-wrap">{t.waiver_text}</div>
          <label className="flex items-start gap-3">
            <input type="checkbox" required className="mt-0.5 h-6 w-6 accent-[var(--accent)]" checked={waiverOk} onChange={(e) => setWaiverOk(e.target.checked)} />
            <span className="font-medium">I have read and agree to the waiver.</span>
          </label>
        </Card>
      )}

      {questions.length > 0 && (
        <Card className="flex flex-col gap-4 p-5">
          <h3 className="text-xl">A few questions</h3>
          {questions.map((q) => {
            const label = q.required ? q.label : `${q.label} (optional)`;
            if (q.kind === 'text') {
              return (
                <Field key={q.id} label={label}>
                  <Input
                    required={q.required}
                    maxLength={500}
                    value={(answers[q.id] as string | undefined) ?? ''}
                    onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                  />
                </Field>
              );
            }
            if (q.kind === 'choice') {
              return (
                <Field key={q.id} label={label}>
                  <Select
                    required={q.required}
                    value={(answers[q.id] as string | undefined) ?? ''}
                    onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                  >
                    <option value="">Choose…</option>
                    {q.options.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </Select>
                </Field>
              );
            }
            const picked = (answers[q.id] as string[] | undefined) ?? [];
            return (
              <fieldset key={q.id} className="flex flex-col gap-1">
                <legend className="mb-1 text-sm font-medium">{label} · choose any</legend>
                {q.options.map((o) => (
                  <label key={o} className="flex min-h-11 items-center gap-3">
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-[var(--accent)]"
                      checked={picked.includes(o)}
                      onChange={(e) =>
                        setAnswers({ ...answers, [q.id]: e.target.checked ? [...picked, o] : picked.filter((x) => x !== o) })
                      }
                    />
                    {o}
                  </label>
                ))}
              </fieldset>
            );
          })}
        </Card>
      )}

      {t.refund_policy?.trim() && (
        <Card className="flex flex-col gap-2 p-5">
          <h3 className="text-xl">Refund policy</h3>
          <p className="whitespace-pre-wrap text-muted">{t.refund_policy}</p>
        </Card>
      )}

      {waitlistPicks.length > 0 && (
        <p className="rounded-lg bg-called-soft px-3 py-2 text-called">
          You’ll join the waitlist for {waitlistPicks.map(([eventId]) => events.find((e) => e.id === eventId)?.name).join(', ')}.
          Nothing is charged for it unless a spot opens; then we {textingAvailable ? 'text and email' : 'email'} you a link to pay.
        </p>
      )}

      {/* A director registering someone else can't agree for them. */}
      {!director && (
        <label className="flex items-start gap-3">
          <input type="checkbox" required className="mt-0.5 h-6 w-6 accent-[var(--accent)]" checked={termsOk} onChange={(e) => setTermsOk(e.target.checked)} />
          <span>
            I’m 18 or older, and I agree to the{' '}
            <Link href="/terms" target="_blank" className="font-medium underline">
              Terms of Service
            </Link>{' '}
            and{' '}
            <Link href="/privacy" target="_blank" className="font-medium underline">
              Privacy Policy
            </Link>
            , including texts about this tournament if I opted in.
          </span>
        </label>
      )}
      <ErrorText>{submit.error}</ErrorText>
      <div className="sticky bottom-0 -mx-4 bg-bg/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:bg-transparent sm:p-0">
        <Button
          variant="primary"
          type="submit"
          className="h-14 w-full text-base"
          disabled={submit.busy || leaving || !verified || picks.length === 0 || (needsWaiver && !waiverOk) || (!director && !termsOk)}
        >
          {!verified
            ? 'Confirm your email above first'
            : submit.busy || leaving
            ? total === 0 || count === 0
              ? 'Registering…'
              : 'Starting checkout…'
            : picks.length === 0
              ? 'Choose an event'
              : count === 0 && coveredPicks.length === 0
                ? 'Join the waitlist'
                : total === 0
                  ? 'Register'
                  : `Continue to payment · ${formatMoney(total)}`}
        </Button>
      </div>
    </form>
  );
}

/**
 * The discount code box. A percentage code is worth more or less as events
 * are added or removed, so when the total changes the code is checked again
 * and the amount off follows it.
 */
function DiscountCode({
  tournamentId,
  price,
  code,
  onCode,
  discount,
  applied,
  onDiscount,
}: {
  tournamentId: string;
  price: number;
  code: string;
  onCode: (code: string) => void;
  discount: Discount | null;
  /** `discount`, while it's for this price. */
  applied: Discount | null;
  onDiscount: (discount: Discount | null) => void;
}) {
  const check = useAction();
  useEffect(() => {
    if (!discount || discount.price === price) return;
    let current = true;
    checkDiscountCode(tournamentId, discount.code, price)
      .then((r) => current && onDiscount(r.problem ? null : { code: r.code!, cents: r.cents, price }))
      .catch(() => current && onDiscount(null));
    return () => {
      current = false;
    };
  }, [tournamentId, discount, price, onDiscount]);

  return (
    <Card className="flex flex-col gap-2 p-5">
      <Field label="Discount code" hint="Optional">
        <div className="flex gap-2">
          <Input className="min-w-0 flex-1 font-mono uppercase" value={code} onChange={(e) => (onCode(e.target.value), onDiscount(null))} />
          <Button
            type="button"
            disabled={!code.trim() || check.busy}
            onClick={() =>
              check.run(async () => {
                const r = await checkDiscountCode(tournamentId, code.trim(), price);
                if (r.problem) throw new Error(r.problem);
                onDiscount({ code: r.code!, cents: r.cents, price });
              })
            }
          >
            Apply
          </Button>
        </div>
      </Field>
      {applied && (
        <p className="text-live">
          {applied.code}: {formatMoney(applied.cents)} off.
        </p>
      )}
      <ErrorText>{check.error}</ErrorText>
    </Card>
  );
}
