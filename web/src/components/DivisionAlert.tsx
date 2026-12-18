'use client';

// Division alerts: a short call from the desk to one division's players
// ("Please come to the tournament desk"), in place of a gym-wide
// announcement. It goes to their phones as an alert (never an email; a text
// only with texting on and no phone for alerts) and shows on the tournament's
// pages for ALERT_MINUTES. send_division_alert keeps it quiet: short, one
// alert per player, and each division at most once every 2 minutes.
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Button, ErrorText, Input, Modal } from '@/components/ui';
import { clearDivisionAlert, sendDivisionAlert } from '@/lib/api';
import { formatTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import type { Tournament, TournamentEvent } from '@/lib/types';

export const ALERT_MINUTES = 30;
const ALERT_MAX = 140;

const PRESETS = [
  'Please come to the tournament desk.',
  'Please gather at the tournament desk for an announcement.',
  'Bracket play starts soon. Please stay close to the courts.',
  'Please check the bracket for your next match.',
];

/** Divisions with an alert still up (sent in the last ALERT_MINUTES), newest first. */
export function activeAlerts(events: TournamentEvent[], now: number) {
  return events
    .filter((e) => e.alert && e.alert_at && now - new Date(e.alert_at).getTime() < ALERT_MINUTES * 60_000)
    .sort((a, b) => b.alert_at!.localeCompare(a.alert_at!));
}

/** The alerts still up, each labelled with its division. Directors can take one down. */
export function DivisionAlerts({
  events,
  now,
  timeZone,
  editable = false,
  onChanged,
}: {
  events: TournamentEvent[];
  now: number;
  timeZone: string;
  editable?: boolean;
  onChanged?: () => void;
}) {
  const { busy, run } = useAction();
  const alerts = activeAlerts(events, now);
  if (alerts.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2">
      {alerts.map((e) => (
        <li key={e.id} role="status" className="flex items-start gap-3 rounded-2xl border border-live bg-live-soft px-4 py-3">
          <Icon name="bell" className="mt-0.5 h-5 w-5 shrink-0 text-live" />
          <p className="min-w-0 flex-1">
            <span className="font-semibold">{e.name}:</span> {e.alert}
            <span className="ml-2 text-sm whitespace-nowrap text-muted">{formatTime(e.alert_at, timeZone)}</span>
          </p>
          {editable && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => clearDivisionAlert(e.id), onChanged)}>
              Clear
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Directors: a button that opens the alert dialog, for one division or a choice of them. */
export function AlertButton({
  tournament: t,
  events,
  division,
  onSent,
  labelClass = '',
}: {
  tournament: Tournament;
  events: TournamentEvent[];
  /** Fixed to this division (its page); otherwise the director picks. */
  division?: TournamentEvent;
  onSent?: () => void;
  labelClass?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)} title="Alert a division's players">
        <Icon name="bell" /> <span className={labelClass}>Alert players</span>
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={division ? `Alert ${division.name}` : 'Alert a division'}>
        {open && <AlertForm tournament={t} events={events} division={division} onSent={onSent} onClose={() => setOpen(false)} />}
      </Modal>
    </>
  );
}

function AlertForm({
  tournament: t,
  events,
  division,
  onSent,
  onClose,
}: {
  tournament: Tournament;
  events: TournamentEvent[];
  division?: TournamentEvent;
  onSent?: () => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<Set<string>>(new Set(division ? [division.id] : []));
  const [text, setText] = useState('');
  const [sent, setSent] = useState<number | null>(null);
  const { busy, error, run } = useAction();
  const toggle = (id: string) =>
    setChosen((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (sent !== null) {
    return (
      <div className="flex flex-col gap-4">
        <p>
          Posted on the division’s pages for {ALERT_MINUTES} minutes.{' '}
          {t.simple
            ? ''
            : sent === 0
              ? 'No one in it has alerts on their phone, so nothing else went out.'
              : `${sent} player${sent === 1 ? '' : 's'} got it on their phone.`}
        </p>
        <Button onClick={onClose}>Done</Button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          async () => setSent(await sendDivisionAlert(t.id, [...chosen], text)),
          onSent,
        );
      }}
    >
      {!division && (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="mb-2 font-semibold">Division</legend>
          {events.map((e) => (
            <button
              key={e.id}
              type="button"
              aria-pressed={chosen.has(e.id)}
              onClick={() => toggle(e.id)}
              className={`rounded-full border px-3 py-1.5 text-sm font-medium ${chosen.has(e.id) ? 'border-text bg-text text-bg' : 'border-border hover:border-text'}`}
            >
              {e.name}
            </button>
          ))}
        </fieldset>
      )}
      <div className="flex flex-col gap-2">
        <label htmlFor="division-alert" className="font-semibold">
          Alert
        </label>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setText(p)}
              className="rounded-full bg-surface-2 px-3 py-1.5 text-left text-sm hover:bg-border"
            >
              {p}
            </button>
          ))}
        </div>
        <Input id="division-alert" value={text} maxLength={ALERT_MAX} onChange={(e) => setText(e.target.value)} placeholder="Or write your own" />
        <p className="text-sm text-muted">
          {t.simple
            ? `Shows on the division’s pages for ${ALERT_MINUTES} minutes.`
            : `Goes to their phones as one alert, not an email, and shows on the division’s pages for ${ALERT_MINUTES} minutes.`}{' '}
          {text.length > ALERT_MAX - 30 && `${ALERT_MAX - text.length} characters left.`}
        </p>
      </div>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={busy || !text.trim() || chosen.size === 0}>
          Send alert
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
