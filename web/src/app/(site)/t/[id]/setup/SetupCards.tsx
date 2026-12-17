'use client';

// Settings sections: who runs the tournament, registration limits and
// extras (waiver, image, close date, refund policy), your own registration
// questions, and discount codes.
import { useState, type ReactNode } from 'react';
import { Icon } from '@/components/Icon';
import { Badge, Button, ErrorText, Field, Input, Select, Textarea } from '@/components/ui';
import {
  addDiscountCode,
  addTournamentStaff,
  deleteDiscountCode,
  deleteRegistrationQuestion,
  getDiscountCodes,
  getRegistrationQuestions,
  saveRegistrationQuestion,
  getTournamentFees,
  getTournamentTeam,
  removeTournamentStaff,
  setTournamentImage,
  updateTournament,
  connectPayments,
  getPaymentsStatus,
  getPayoutBalance,
  payOutBalance,
} from '@/lib/api';
import { textingAvailable } from '@/lib/config';
import { formatMoney, fromZonedInput, toZonedInput } from '@/lib/format';
import { useAction, useLoad } from '@/lib/hooks';
import { goToCheckout } from '@/lib/http';
import { imageUrl, shrinkImage } from '@/lib/image';
import { ANNOUNCEMENT_MAX } from '@/components/Announcement';
import { useUnsaved } from './SaveAll';
import type { RegistrationQuestion, StaffRole, Tournament } from '@/lib/types';

const roleText: Record<StaffRole, string> = { admin: 'Manager', monitor: 'Court monitor' };

const columns = 'md:grid md:grid-cols-[13rem_1fr] md:gap-10';

/**
 * One group of settings: its title and what it's for on the left (above, on
 * phones), its fields on the right. `foldable` groups (the optional ones)
 * close to a line with their summary; their fields stay mounted, so nothing
 * typed is lost and Save still sees it.
 */
export function SettingsGroup({
  title,
  description,
  summary,
  foldable = false,
  children,
}: {
  title: string;
  description?: ReactNode;
  /** A folded group's one line: "2 codes", "Texting on". */
  summary?: ReactNode;
  foldable?: boolean;
  children: ReactNode;
}) {
  const body = <div className="flex min-w-0 flex-col gap-4">{children}</div>;
  if (!foldable) {
    return (
      <section className={`flex flex-col gap-4 border-t border-border py-8 first:border-t-0 first:pt-2 ${columns}`}>
        <div>
          <h2 className="text-2xl">{title}</h2>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        </div>
        {body}
      </section>
    );
  }
  return (
    <details className="group border-t border-border">
      <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 py-4 [&::-webkit-details-marker]:hidden">
        <span className={`min-w-0 flex-1 md:items-baseline ${columns}`}>
          <span className="block font-display text-2xl leading-tight font-bold uppercase">{title}</span>
          {summary && <span className="block text-muted">{summary}</span>}
        </span>
        <Icon name="chevron" className="h-6 w-6 shrink-0 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className={`flex flex-col gap-4 pb-8 ${columns}`}>
        <div className="text-sm text-muted">{description}</div>
        {body}
      </div>
    </details>
  );
}

/** Share the tournament with other admins and court monitors, by email. */
export function SharingCard({ tournament }: { tournament: Tournament }) {
  const team = useLoad(() => getTournamentTeam(tournament.id), [tournament.id]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<StaffRole>('admin');
  const [note, setNote] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const people = team.data?.length ?? 0;

  return (
    <SettingsGroup
      title="Managers"
      foldable
      summary={team.data ? (people === 1 ? 'Just you' : `${people} people`) : null}
      description={
        <>
      <b>Managers</b> can change everything, using the same account they play on. <b>Court monitors</b> see the courts and queue, enter scores, check players in
      and send a no-show back to the queue.
    </>
  }
>
  <ul className="flex flex-col divide-y divide-border text-sm">
    {[...(team.data ?? [])].sort((a, b) => Number(b.is_owner) - Number(a.is_owner)).map((m) => (
      <li key={`${m.source}-${m.email ?? 'guest'}`} className="flex items-center justify-between gap-2 py-2">
        <span className="min-w-0">
          <span className="block truncate font-medium">
            {m.email ?? 'Guest'}
            {m.is_me ? ' (you)' : ''}
          </span>
          <span className="text-xs text-muted">
            {m.is_owner ? 'Owner' : roleText[m.role]}
            {m.is_owner ? '' : m.source === 'organization' ? ' · whole organization' : m.source === 'invite' ? ' · invited, not signed up yet' : ''}
          </span>
        </span>
        {m.source !== 'organization' && !m.is_me && m.email && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => run(() => removeTournamentStaff(tournament.id, m.email!), team.reload)}
          >
            Remove
          </Button>
        )}
      </li>
    ))}
  </ul>
  <form
    className="flex flex-col gap-2"
    onSubmit={(e) => {
      e.preventDefault();
      setNote(null);
      run(async () => {
        const result = await addTournamentStaff(tournament.id, email, role);
        setNote(
          result === 'invited'
            ? `${email} doesn’t have an account yet. They’ll get access when they sign up with that email.`
            : `${email} added as ${roleText[role].toLowerCase()}.`,
        );
        setEmail('');
      }, team.reload);
    }}
  >
    <Input type="email" required placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
    <div className="flex gap-2">
      <Select className="flex-1" value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
        <option value="admin">Manager</option>
        <option value="monitor">Court monitor</option>
      </Select>
      <Button type="submit" disabled={busy || !email}>
        Add
      </Button>
    </div>
  </form>
  {note && <p className="text-sm text-live">{note}</p>}
  <ErrorText>{error}</ErrorText>
    </SettingsGroup>
  );
}

/** What players read about the event, and the announcement for last-minute changes. */
export function AboutCard({ tournament }: { tournament: Tournament }) {
  const [form, setForm] = useState({ details: tournament.details ?? '', announcement: tournament.announcement ?? '' });
  useUnsaved('about', form, () =>
    updateTournament(tournament.id, { details: form.details.trim() || null, announcement: form.announcement.trim() || null }),
  );
  return (
    <SettingsGroup title="About" description="What players read on the tournament page, and a notice for last-minute changes.">
      <Field label="Details" hint="Schedule notes, parking, food, what to bring, prizes. Web links work.">
        <Textarea
          rows={8}
          maxLength={10000}
          value={form.details}
          onChange={(e) => setForm({ ...form, details: e.target.value })}
          placeholder={'Check-in opens at 7:30 in the main lobby.\nFree parking in the north lot.\nFood trucks from 11.'}
        />
      </Field>
      <Field
        label="Announcement"
        hint={`For last-minute changes: a yellow notice at the top of the tournament’s pages. Leave blank for none. ${form.announcement.length}/${ANNOUNCEMENT_MAX}`}
      >
        <Textarea
          rows={2}
          maxLength={ANNOUNCEMENT_MAX}
          value={form.announcement}
          onChange={(e) => setForm({ ...form, announcement: e.target.value })}
          placeholder="Courts 5–8 are moving to the north gym at noon."
        />
      </Field>
    </SettingsGroup>
  );
}

/** Registration limits and extras. */
export function RegistrationCard({ tournament, onChanged }: { tournament: Tournament; onChanged: () => void }) {
  const tz = tournament.time_zone;
  const [form, setForm] = useState({
    max_players: tournament.max_players?.toString() ?? '',
    closes: toZonedInput(tournament.registration_closes_at, tz),
    waiver: tournament.waiver_text ?? '',
    refundPolicy: tournament.refund_policy ?? '',
  });
  const { busy, error, run } = useAction();
  useUnsaved('registration', form, () =>
    updateTournament(tournament.id, {
      max_players: form.max_players ? Number(form.max_players) : null,
      registration_closes_at: form.closes ? new Date(fromZonedInput(form.closes, tz)).toISOString() : null,
      waiver_text: form.waiver.trim() || null,
      refund_policy: form.refundPolicy.trim() || null,
    }),
  );

  return (
    <SettingsGroup title="Registration" description="Limits, the closing date, and what players agree to when they sign up.">
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Tournament image</span>
        {tournament.image_id ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl(tournament.image_id)!} alt="" decoding="async" className="max-h-40 w-full rounded-xl object-cover" />
        ) : (
          <p className="text-sm text-muted">A logo or banner, shown on the tournament page and sign-up form.</p>
        )}
        <div className="flex gap-2">
          <label className="inline-flex h-10 cursor-pointer items-center rounded-full border border-border px-4 text-sm font-medium hover:border-text">
            {tournament.image_id ? 'Change image' : 'Add an image'}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) run(async () => setTournamentImage(tournament.id, await shrinkImage(file)), onChanged);
              }}
            />
          </label>
          {tournament.image_id && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => setTournamentImage(tournament.id, null), onChanged)}>
              Remove
            </Button>
          )}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Max players" hint="Whole tournament, then the waitlist. Divisions have their own “Max teams”.">
          <Input type="number" min={1} placeholder="No limit" value={form.max_players} onChange={(e) => setForm({ ...form, max_players: e.target.value })} />
        </Field>
        <Field label="Registration closes">
          <Input type="datetime-local" value={form.closes} onChange={(e) => setForm({ ...form, closes: e.target.value })} />
        </Field>
      </div>
      <Field label="Waiver" hint="Optional. Players must agree to it to register.">
        <Textarea rows={4} value={form.waiver} onChange={(e) => setForm({ ...form, waiver: e.target.value })} placeholder="I understand pickleball involves risk of injury…" />
      </Field>
      <Field label="Refund policy" hint="Shown on the tournament page, at registration and when a player withdraws. You decide each refund.">
        <Textarea
          rows={3}
          maxLength={5000}
          value={form.refundPolicy}
          onChange={(e) => setForm({ ...form, refundPolicy: e.target.value })}
          placeholder="Full refund less a $5 processing fee until 7 days before the tournament. No refunds after that."
        />
      </Field>
      <ErrorText>{error}</ErrorText>
    </SettingsGroup>
  );
}

/** Discount codes players enter at registration. */
export function DiscountCodesCard({ tournament }: { tournament: Tournament }) {
  const codes = useLoad(() => getDiscountCodes(tournament.id), [tournament.id]);
  const [form, setForm] = useState({ code: '', kind: 'percent', value: '', maxUses: '', expires: '' });
  const { busy, error, run } = useAction();
  const count = codes.data?.length ?? 0;

  return (
    <SettingsGroup
      title="Discount codes"
      foldable
      summary={codes.data ? (count ? `${count} code${count === 1 ? '' : 's'}` : 'None') : null}
      description="Players enter a code when they register."
    >
      {count > 0 && (
        <ul className="flex flex-col divide-y divide-border text-sm">
          {codes.data!.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 py-2">
              <span>
                <span className="font-mono font-semibold">{c.code}</span>{' '}
                <Badge tone="live">{c.percent_off ? `${c.percent_off}% off` : `${formatMoney(c.amount_off_cents ?? 0)} off`}</Badge>
                <span className="block text-xs text-muted">
                  {[c.max_uses ? `up to ${c.max_uses} uses` : 'unlimited uses', c.expires_at ? `until ${new Date(c.expires_at).toLocaleDateString()}` : '']
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => deleteDiscountCode(c.id), codes.reload)}>
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid grid-cols-2 gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () =>
              addDiscountCode({
                tournament_id: tournament.id,
                code: form.code.trim().toUpperCase(),
                percent_off: form.kind === 'percent' ? Number(form.value) : null,
                amount_off_cents: form.kind === 'amount' ? Math.round(Number(form.value) * 100) : null,
                max_uses: form.maxUses ? Number(form.maxUses) : null,
                expires_at: form.expires ? new Date(fromZonedInput(`${form.expires}T23:59`, tournament.time_zone)).toISOString() : null,
              }),
            () => (setForm({ code: '', kind: 'percent', value: '', maxUses: '', expires: '' }), codes.reload()),
          );
        }}
      >
        <Input className="col-span-2 font-mono uppercase" required placeholder="CODE, e.g. MEMBER10" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
        <Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
          <option value="percent">% off</option>
          <option value="amount">$ off</option>
        </Select>
        <Input type="number" min={1} step={form.kind === 'percent' ? 1 : 0.01} required placeholder={form.kind === 'percent' ? '10' : '5.00'} value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
        <Input type="number" min={1} placeholder="Max uses (optional)" value={form.maxUses} onChange={(e) => setForm({ ...form, maxUses: e.target.value })} />
        <Input type="date" aria-label="Expires (optional)" value={form.expires} onChange={(e) => setForm({ ...form, expires: e.target.value })} />
        <Button type="submit" className="col-span-2" disabled={busy || !form.code || !form.value}>
          Add code
        </Button>
      </form>
      <ErrorText>{error}</ErrorText>
    </SettingsGroup>
  );
}

/** Where players' money goes: the organization's own Stripe account (Stripe Connect). */
export function PaymentsCard({ tournament }: { tournament: Tournament }) {
  const status = useLoad(() => getPaymentsStatus(tournament.id), [tournament.id]);
  const { busy, error, run } = useAction();
  const p = status.data;
  if (tournament.is_demo || !p) return null;

  const connect = () =>
    run(async () => {
      window.location.href = await connectPayments(tournament.id);
    });

  return (
    <SettingsGroup
      title="Payments"
      foldable
      summary={p.ready ? 'Stripe connected' : p.connected ? 'Finish Stripe setup' : 'Stripe not connected'}
      description="Players pay into your own Stripe account. Stripe’s card fee and the HyperTournaments per-player fee come out of each payment. The rest waits in your Stripe balance until you pay it out, so refunds are easy until then."
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-2 p-3">
        <span>
          <span className="block font-semibold">
            {p.ready ? `Stripe account ••••${p.account_hint}` : p.connected ? 'Stripe needs a few more details' : 'No Stripe account yet'}
          </span>
          <span className="text-sm text-muted">
            {p.ready
              ? 'Payouts, refunds and disputes are handled in your Stripe account.'
              : 'Needed before players can pay by card. Takes about 10 minutes: your business details and a bank account for payouts.'}
          </span>
        </span>
        {p.ready ? (
          <Badge tone="live">{p.test ? 'Connected (test)' : 'Connected'}</Badge>
        ) : p.can_manage ? (
          <Button size="sm" variant="primary" disabled={busy} onClick={connect}>
            {p.connected ? 'Finish setup' : 'Connect Stripe'}
          </Button>
        ) : (
          <Badge>Owner only</Badge>
        )}
      </div>
      {!p.can_manage && <p className="text-sm text-muted">Only the tournament’s owner can connect or change the Stripe account.</p>}
      {p.test && (
        <p className="text-sm text-muted">Test mode: a pretend Stripe account. Nothing is charged until the site has Stripe keys.</p>
      )}
      {p.ready && !p.test && p.can_manage && <PayoutPanel tournamentId={tournament.id} />}
      {p.ready && !p.test && (
        <a href="https://dashboard.stripe.com" target="_blank" rel="noopener noreferrer" className="self-start text-sm font-medium underline">
          Open your Stripe dashboard
        </a>
      )}
      <ErrorText>{error}</ErrorText>
    </SettingsGroup>
  );
}

/** What this tournament costs on the platform, the setup fee, and the texting switch. */
/** The organization's held Stripe balance, and paying it out once the tournament is over. */
function PayoutPanel({ tournamentId }: { tournamentId: string }) {
  const balance = useLoad(() => getPayoutBalance(tournamentId), [tournamentId]);
  const { busy, error, run } = useAction();
  const [paid, setPaid] = useState<number | null>(null);
  const b = balance.data;
  if (balance.error) return <ErrorText>{balance.error}</ErrorText>;
  if (!b) return null;
  const payOut = () => {
    if (!confirm(`Pay ${formatMoney(b.available_cents)} out to your bank now? Refunds after this come out of your bank account.`)) return;
    run(async () => setPaid(await payOutBalance(tournamentId)), balance.reload);
  };
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-surface-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>
          <span className="block font-semibold">{formatMoney(b.available_cents)} ready to pay out</span>
          <span className="text-sm text-muted">
            {b.pending_cents > 0 ? `${formatMoney(b.pending_cents)} more is still settling. ` : ''}
            {b.held ? 'Held until you pay it out: do it after the tournament, once refunds are done.' : 'Stripe pays this out on your own schedule.'}
          </span>
        </span>
        <Button size="sm" disabled={busy || b.available_cents <= 0} onClick={payOut}>
          {busy ? 'Paying out…' : 'Pay out to bank'}
        </Button>
      </div>
      {paid !== null && <p className="text-sm text-live">{formatMoney(paid)} is on its way to your bank (usually 2 business days).</p>}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

export function FeesCard({ tournament, onChanged }: { tournament: Tournament; onChanged: () => void }) {
  const fees = useLoad(() => getTournamentFees(tournament.id), [tournament.id, tournament.texts_enabled, tournament.setup_paid_at]);
  const { busy, error, run } = useAction();
  const f = fees.data;
  if (!f) return null;

  const paySetup = () => run(() => goToCheckout('/api/checkout/setup', { tournamentId: tournament.id }, { signedIn: true }));

  return (
    <SettingsGroup
      title="Fees"
      foldable
      summary={[
        f.is_demo ? 'Practice: free' : f.fees_waived ? 'Free: platform admin' : f.setup_due_cents ? `Setup fee ${formatMoney(f.setup_due_cents)} due` : 'Setup fee paid',
        textingAvailable && (f.texts_enabled ? 'texting on' : 'texting off'),
      ]
        .filter(Boolean)
        .join(' · ')}
      description="What this tournament costs on HyperTournaments. Tip: build these into your entry price so players see one all-in price."
    >
      <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 p-3">
        <span>
          <span className="block font-semibold">Setup fee</span>
          <span className="text-sm text-muted">One time. Needed before registration opens or play starts.</span>
        </span>
        {f.setup_due_cents === 0 ? (
          <Badge tone="live">{f.is_demo ? 'Not needed' : f.fees_waived ? 'Waived' : 'Paid'}</Badge>
        ) : (
          <Button size="sm" variant="primary" disabled={busy} onClick={paySetup}>
            Pay {formatMoney(f.setup_due_cents)}
          </Button>
        )}
      </div>

      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
        <dt>
          Players · {formatMoney(f.per_player_cents)} each × {f.players}
        </dt>
        <dd className="tnum text-right">{formatMoney(f.players * f.per_player_cents)}</dd>
        {textingAvailable && (
          <>
        <dt className={f.texts_enabled ? '' : 'text-muted line-through'}>
          Texting · {formatMoney(f.texting_per_player_cents)} each × {f.players}
        </dt>
        <dd className={`tnum text-right ${f.texts_enabled ? '' : 'text-muted line-through'}`}>
          {formatMoney(f.players * f.texting_per_player_cents)}
        </dd>
          </>
        )}
        <dt className="border-t border-border pt-1 font-semibold">{f.is_demo ? 'Would cost (practice is free)' : 'Player fees so far'}</dt>
        <dd className="tnum border-t border-border pt-1 text-right font-semibold">
          {formatMoney(f.is_demo ? f.players * (f.per_player_cents + (f.texts_enabled ? f.texting_per_player_cents : 0)) : f.player_fees_cents)}
        </dd>
      </dl>

      {f.fees_waived && (
        <p className="text-sm text-muted">
          A platform admin owns this organization, so its tournaments are free with every feature: no setup or player fees.
        </p>
      )}
      {!f.is_demo && !f.fees_waived && (
        <p className="text-sm text-muted">
          Player fees come out of each card payment automatically ({formatMoney(f.fees_collected_cents)} so far). Players who didn’t
          pay by card (added at the desk, free entries) are billed to you
          {f.fees_owed_cents > 0 ? `: ${formatMoney(f.fees_owed_cents)} due for ${f.uncovered_players} on the Finance page` : ''}.
        </p>
      )}

      {textingAvailable && (
      <label className="flex items-start gap-3 rounded-xl bg-surface-2 p-3">
        <input
          type="checkbox"
          className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--accent)]"
          checked={tournament.texts_enabled}
          disabled={busy}
          onChange={(e) => run(() => updateTournament(tournament.id, { texts_enabled: e.target.checked }), onChanged)}
        />
        <span>
          <span className="block font-semibold">Text players</span>
          <span className="text-sm text-muted">
            Court calls, messages and waitlist offers by text. Turn off to save {formatMoney(f.texting_per_player_cents)} per
            player; emails still go out and players can follow their team page.
          </span>
        </span>
      </label>
      )}
      <ErrorText>{error}</ErrorText>
    </SettingsGroup>
  );
}

const kindText: Record<RegistrationQuestion['kind'], string> = {
  text: 'Short answer',
  choice: 'One choice',
  choices: 'Multiple choices',
};

const blankQuestion = { id: undefined as string | undefined, label: '', kind: 'choice' as RegistrationQuestion['kind'], options: '', required: false };

/** Your own questions at registration: T-shirt size, home club, lunch… */
export function QuestionsCard({ tournament }: { tournament: Tournament }) {
  const questions = useLoad(() => getRegistrationQuestions(tournament.id), [tournament.id]);
  const [form, setForm] = useState(blankQuestion);
  const { busy, error, run } = useAction();
  const list = questions.data ?? [];
  const options = form.options.split('\n').map((o) => o.trim()).filter(Boolean);

  const save = (q: RegistrationQuestion | (Omit<RegistrationQuestion, 'id'> & { id?: string })) =>
    saveRegistrationQuestion({
      id: q.id,
      tournament_id: tournament.id,
      label: q.label,
      kind: q.kind,
      options: q.options,
      required: q.required,
      sort_order: q.sort_order,
    });
  /** Swaps a question with its neighbor, numbering the whole list again. */
  const move = (i: number, by: -1 | 1) =>
    run(async () => {
      const order = [...list];
      [order[i], order[i + by]] = [order[i + by], order[i]];
      for (const [n, q] of order.entries()) if (q.sort_order !== n) await save({ ...q, sort_order: n });
    }, questions.reload);

  return (
    <SettingsGroup
      title="Questions"
      foldable
      summary={questions.data ? (list.length ? list.map((q) => q.label).join(', ') : 'None') : null}
      description="Anything you need from players at registration: T-shirt size, home club, lunch. Answers show on the Players page."
    >
      {list.length > 0 && (
        <ol className="flex flex-col divide-y divide-border text-sm">
          {list.map((q, i) => (
            <li key={q.id} className="flex flex-col gap-1 py-2">
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium">{q.label}</span>
                <Badge>{kindText[q.kind]}</Badge>
                {q.required && <Badge tone="info">Required</Badge>}
              </span>
              {q.kind !== 'text' && <span className="text-muted">{q.options.join(' · ')}</span>}
              <span className="flex flex-wrap gap-1">
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setForm({ ...q, options: q.options.join('\n') })}>
                  Edit
                </Button>
                <Button size="sm" variant="ghost" disabled={busy || i === 0} aria-label={`Move ${q.label} up`} onClick={() => move(i, -1)}>
                  Up
                </Button>
                <Button size="sm" variant="ghost" disabled={busy || i === list.length - 1} aria-label={`Move ${q.label} down`} onClick={() => move(i, 1)}>
                  Down
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-late"
                  disabled={busy}
                  onClick={() =>
                    confirm(`Delete “${q.label}”? Answers players already gave to it are deleted too.`) &&
                    run(() => deleteRegistrationQuestion(q.id), questions.reload)
                  }
                >
                  Delete
                </Button>
              </span>
            </li>
          ))}
        </ol>
      )}
      <form
        className="flex flex-col gap-3 rounded-xl bg-surface-2 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () =>
              save({
                id: form.id,
                tournament_id: tournament.id,
                label: form.label.trim(),
                kind: form.kind,
                options: form.kind === 'text' ? [] : options,
                required: form.required,
                sort_order: form.id ? (list.find((q) => q.id === form.id)?.sort_order ?? 0) : list.length,
              }),
            () => (setForm(blankQuestion), questions.reload()),
          );
        }}
      >
        <h3 className="font-medium">{form.id ? 'Edit question' : 'Add a question'}</h3>
        <Field label="Question">
          <Input required maxLength={200} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="T-shirt size" />
        </Field>
        <Field label="Answer">
          <Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as RegistrationQuestion['kind'] })}>
            <option value="choice">Pick one from a list</option>
            <option value="choices">Pick any from a list</option>
            <option value="text">Short answer (they type it)</option>
          </Select>
        </Field>
        {form.kind !== 'text' && (
          <Field label="Choices" hint="One per line.">
            <Textarea
              rows={4}
              required
              value={form.options}
              onChange={(e) => setForm({ ...form, options: e.target.value })}
              placeholder={'S\nM\nL\nXL'}
            />
          </Field>
        )}
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5 accent-[var(--accent)]"
            checked={form.required}
            onChange={(e) => setForm({ ...form, required: e.target.checked })}
          />
          Players must answer
        </label>
        <ErrorText>{error}</ErrorText>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy || !form.label.trim() || (form.kind !== 'text' && options.length === 0)}>
            {form.id ? 'Save question' : 'Add question'}
          </Button>
          {form.id && (
            <Button type="button" variant="ghost" onClick={() => setForm(blankQuestion)}>
              Cancel
            </Button>
          )}
        </div>
      </form>
    </SettingsGroup>
  );
}
