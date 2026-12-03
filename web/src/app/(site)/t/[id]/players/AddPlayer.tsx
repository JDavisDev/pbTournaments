'use client';

// Add a player by email: someone with an account. Their details come from
// their profile on the server; the director sees only a name and ratings to
// check it's the right person, then picks divisions (and partners) and how
// they'll pay. Players without an account go through the full form.
import Link from 'next/link';
import { useState } from 'react';
import { Button, ErrorText, Field, Input, Modal } from '@/components/ui';
import { addPlayerByEmail, findPlayerAccount } from '@/lib/api';
import { describeDivision } from '@/lib/eligibility';
import { formatMoney } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { goToCheckout } from '@/lib/http';
import type { PlayerAccountMatch, Tournament, TournamentEvent } from '@/lib/types';

const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function AddPlayer({ tournament, events, onAdded }: { tournament: Tournament; events: TournamentEvent[]; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (tournament.simple || tournament.status === 'complete' || tournament.status === 'cancelled' || tournament.archived_at) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => (setOpen(true), setNote(null))}>Add a player by email</Button>
        <Link href={`/t/${tournament.id}/register`} className="font-medium underline underline-offset-4">
          Full registration form
        </Link>
      </div>
      {note && <p className="rounded-lg bg-live-soft px-3 py-2 text-live">{note}</p>}
      <Modal open={open} onClose={() => setOpen(false)} title="Add a player">
        <AddForm
          tournament={tournament}
          events={events}
          onDone={(message) => {
            setOpen(false);
            setNote(message);
            onAdded();
          }}
        />
      </Modal>
    </div>
  );
}

interface Pick {
  partner_name: string;
  partner_email: string;
}

function AddForm({
  tournament: t,
  events,
  onDone,
}: {
  tournament: Tournament;
  events: TournamentEvent[];
  onDone: (message: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [match, setMatch] = useState<{ email: string; account: PlayerAccountMatch } | null>(null);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [waiverOk, setWaiverOk] = useState(false);
  const [payLink, setPayLink] = useState(true);
  const find = useAction();
  const add = useAction();
  const address = email.trim().toLowerCase();
  // A lookup is for the email it was made with.
  const account = match && match.email === address ? match.account : null;
  const needsWaiver = !!t.waiver_text?.trim();

  const toggle = (eventId: string) =>
    setPicks((p) => {
      const next = { ...p };
      if (next[eventId]) delete next[eventId];
      else next[eventId] = { partner_name: '', partner_email: '' };
      return next;
    });
  const setPartner = (eventId: string, field: keyof Pick, value: string) =>
    setPicks((p) => ({ ...p, [eventId]: { ...p[eventId], [field]: value } }));

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted">
        For players with an account, so their email is confirmed. Their details come from their profile. No account? Use
        the{' '}
        <Link href={`/t/${t.id}/register`} className="font-medium text-text underline underline-offset-4">
          full registration form
        </Link>
        .
      </p>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          find.run(async () => {
            if (!emailPattern.test(address)) throw new Error('Enter a valid email address');
            setMatch({ email: address, account: await findPlayerAccount(t.id, address) });
          });
        }}
      >
        <Field label="Their email">
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Button type="submit" disabled={find.busy}>
          {find.busy ? 'Looking…' : 'Find'}
        </Button>
      </form>
      <ErrorText>{find.error}</ErrorText>

      {account && !account.found && (
        <p className="rounded-lg bg-surface-2 px-3 py-2">
          No account with that email. They can sign up on their phone (it takes a minute: an emailed code, no password), or
          register them with the full form.
        </p>
      )}
      {account?.found && !account.complete && (
        <p className="rounded-lg bg-surface-2 px-3 py-2">
          They have an account but haven’t added their name yet. Ask them to fill in their profile, or use the full form.
        </p>
      )}
      {account?.found && account.complete && (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            add.run(async () => {
              const entries = Object.entries(picks).map(([event_id, p]) => ({ event_id, ...p }));
              if (entries.length === 0) throw new Error('Choose a division');
              const r = await addPlayerByEmail(t.id, address, entries, { waiver_accepted: waiverOk, send_pay_link: payLink });
              const name = `${account.first_name} ${account.last_name}`;
              if (r.status === 'pending' && !payLink) {
                await goToCheckout('/api/checkout', { registrationId: r.registration_id });
                return;
              }
              onDone(
                r.status === 'paid'
                  ? `${name} is registered. We emailed them their confirmation.`
                  : r.status === 'waitlisted'
                    ? `${name} is on the waitlist. We emailed them.`
                    : `${name} is added. We emailed them a link to pay ${formatMoney(r.amount_cents)}; they’re entered once they pay.`,
              );
            });
          }}
        >
          <div className="rounded-xl border border-border p-3">
            <p className="text-xl font-semibold">
              {account.first_name} {account.last_name}
            </p>
            <p className="text-sm text-muted">
              {[
                account.dupr_doubles !== null && `DUPR doubles ${Number(account.dupr_doubles)}`,
                account.dupr_singles !== null && `singles ${Number(account.dupr_singles)}`,
                account.dupr_doubles === null && account.self_rating !== null && `self-rated ${Number(account.self_rating)}`,
              ]
                .filter(Boolean)
                .join(' · ') || 'No rating on their profile'}
            </p>
            {(!account.has_gender || !account.has_birth_date) && (
              <p className="text-sm text-muted">
                Their profile has no {[!account.has_gender && 'gender', !account.has_birth_date && 'birth date'].filter(Boolean).join(' or ')},
                so gender and age divisions will refuse them.
              </p>
            )}
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 font-medium">Divisions</legend>
            {events.map((e) => {
              const picked = picks[e.id];
              return (
                <div key={e.id} className={`rounded-xl border p-3 ${picked ? 'border-text bg-surface' : 'border-border'}`}>
                  <label className="flex items-start gap-3">
                    <input type="checkbox" className="mt-0.5 h-5 w-5 accent-[var(--accent)]" checked={!!picked} onChange={() => toggle(e.id)} />
                    <span>
                      <span className="font-medium">{e.name}</span>
                      <span className="block text-sm text-muted">
                        {describeDivision(e)}
                        {e.started_at ? ' · already started: joins as an alternate' : ''}
                      </span>
                    </span>
                  </label>
                  {picked && e.kind === 'doubles' && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <Field label={e.partner_required ? 'Partner’s name' : 'Partner’s name (optional)'}>
                        <Input required={e.partner_required} value={picked.partner_name} onChange={(ev) => setPartner(e.id, 'partner_name', ev.target.value)} />
                      </Field>
                      <Field label={e.partner_required ? 'Partner’s email' : 'Partner’s email (optional)'} hint="The team forms once the partner is entered too">
                        <Input
                          type="email"
                          required={e.partner_required}
                          value={picked.partner_email}
                          onChange={(ev) => setPartner(e.id, 'partner_email', ev.target.value)}
                        />
                      </Field>
                    </div>
                  )}
                </div>
              );
            })}
          </fieldset>

          {needsWaiver && (
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                className="mt-0.5 h-6 w-6 accent-[var(--accent)]"
                checked={waiverOk}
                onChange={(e) => setWaiverOk(e.target.checked)}
              />
              <span className="font-medium">They’ve read and agreed to the waiver</span>
            </label>
          )}

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 font-medium">If there’s an amount due</legend>
            <label className="flex min-h-11 items-start gap-3">
              <input type="radio" name="pay" className="mt-1 h-5 w-5 accent-[var(--accent)]" checked={payLink} onChange={() => setPayLink(true)} />
              <span>
                Email them a link to pay
                <span className="block text-sm text-muted">They’re entered once they pay.</span>
              </span>
            </label>
            <label className="flex min-h-11 items-start gap-3">
              <input type="radio" name="pay" className="mt-1 h-5 w-5 accent-[var(--accent)]" checked={!payLink} onChange={() => setPayLink(false)} />
              <span>
                Take their card now
                <span className="block text-sm text-muted">Opens checkout here, for them to pay at the desk.</span>
              </span>
            </label>
          </fieldset>

          <ErrorText>{add.error}</ErrorText>
          <Button variant="primary" type="submit" className="h-14" disabled={add.busy || (needsWaiver && !waiverOk)}>
            {add.busy ? 'Adding…' : `Add ${account.first_name}`}
          </Button>
        </form>
      )}
    </div>
  );
}
