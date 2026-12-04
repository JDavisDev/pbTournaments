'use client';

// A message from the director to the whole tournament, any set of divisions,
// or everyone not checked in yet. For divisions, it can end with each player's
// own start times (send_division_message adds them per player).
import { useState } from 'react';
import { Button, ErrorText, Field, Input, Textarea } from '@/components/ui';
import { sendDivisionMessage, sendMessage } from '@/lib/api';
import { textingAvailable } from '@/lib/config';
import { useAction } from '@/lib/hooks';
import type { Tournament, TournamentEvent } from '@/lib/types';

type To = 'all' | 'divisions' | 'not_checked_in';

/** "Sat, Dec 5 at 8:00 AM", as the email writes it. */
function startText(iso: string, timeZone: string) {
  const d = new Date(iso);
  const day = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone });
  return `${day} at ${time}`;
}

export function DivisionMessage({ tournament: t, events, onSent }: { tournament: Tournament; events: TournamentEvent[]; onSent: () => void }) {
  const [to, setTo] = useState<To>('all');
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [via, setVia] = useState({ sms: textingAvailable, email: !textingAvailable });
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [startTimes, setStartTimes] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const { busy, error, run } = useAction();

  const targets = to === 'all' ? events : to === 'divisions' ? events.filter((e) => chosen.has(e.id)) : [];
  const withTimes = startTimes && to !== 'not_checked_in';
  const untimed = targets.filter((e) => !e.not_before);
  const example = targets.find((e) => e.not_before);
  const label =
    to === 'all' ? 'the whole tournament' : to === 'not_checked_in' ? 'everyone not checked in' : `${targets.length} division${targets.length === 1 ? '' : 's'}`;
  const channels = (['sms', 'email'] as const).filter((c) => via[c]);
  const toggle = (id: string) =>
    setChosen((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const choice = (value: To, text: string) => (
    <button
      type="button"
      onClick={() => (setTo(value), setSent(null))}
      aria-pressed={to === value}
      className={`h-12 flex-1 rounded-xl border px-3 font-medium ${to === value ? 'border-text bg-text text-bg' : 'border-border bg-surface hover:border-text'}`}
    >
      {text}
    </button>
  );

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const count =
            to === 'not_checked_in'
              ? await sendMessage(t.id, 'not_checked_in', null, body, [...channels], subject || undefined)
              : await sendDivisionMessage(t.id, to === 'all' ? null : targets.map((x) => x.id), body, [...channels], subject || undefined, withTimes);
          setSent(`Queued ${count} message${count === 1 ? '' : 's'} to ${label}.`);
          setBody('');
          onSent();
        });
      }}
    >
      <div className="flex flex-col gap-2">
        <span className="font-medium">Send to</span>
        <div className="flex flex-col gap-2 sm:flex-row">
          {choice('all', 'Whole tournament')}
          {choice('divisions', 'Choose divisions')}
          {choice('not_checked_in', 'Not checked in')}
        </div>
      </div>

      {to === 'divisions' && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">Divisions</span>
            <span className="flex gap-3 text-sm">
              <button type="button" className="min-h-11 font-medium underline" onClick={() => setChosen(new Set(events.map((e) => e.id)))}>
                All
              </button>
              <button type="button" className="min-h-11 font-medium underline" onClick={() => setChosen(new Set())}>
                None
              </button>
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            {events.map((e) => (
              <label
                key={e.id}
                className={`flex min-h-12 items-center gap-3 rounded-xl border px-3 ${chosen.has(e.id) ? 'border-text bg-surface-2' : 'border-border'}`}
              >
                <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={chosen.has(e.id)} onChange={() => toggle(e.id)} />
                <span className="flex-1 font-medium">{e.name}</span>
                {e.not_before && <span className="tnum text-sm text-muted">{startText(e.not_before, t.time_zone)}</span>}
              </label>
            ))}
          </div>
        </div>
      )}

      {textingAvailable && (
        <div className="flex gap-4">
          {(['sms', 'email'] as const).map((c) => (
            <label key={c} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={via[c]} onChange={(e) => setVia({ ...via, [c]: e.target.checked })} />
              {c === 'sms' ? 'Text' : 'Email'}
            </label>
          ))}
        </div>
      )}
      {via.email && (
        <Field label="Email subject">
          <Input className="h-12" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Tournament update" />
        </Field>
      )}
      <Field label="Message">
        <Textarea rows={5} required value={body} onChange={(e) => setBody(e.target.value)} placeholder="See you Saturday! Parking is behind the north gym." />
      </Field>

      {to !== 'not_checked_in' && (
        <div className="flex flex-col gap-2 rounded-xl border border-border p-3">
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={startTimes} onChange={(e) => setStartTimes(e.target.checked)} />
            <span className="font-medium">Add each player’s start times</span>
          </label>
          {startTimes && (
            <>
              {example ? (
                <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm whitespace-pre-line">
                  {`Each player gets their own divisions, like:\nYour start time:\n• ${example.name}: ${startText(example.not_before!, t.time_zone)}`}
                </p>
              ) : (
                <p className="text-sm text-late">None of these divisions has a start time saved yet. Set them in the Planner.</p>
              )}
              {example && untimed.length > 0 && (
                <p className="text-sm text-called">No start time saved for {untimed.map((e) => e.name).join(', ')}: those are left out.</p>
              )}
              {!t.times_published_at && example && (
                <p className="text-sm text-muted">These times aren’t on the tournament page yet. Publish them in the Planner if players should see them there too.</p>
              )}
            </>
          )}
        </div>
      )}

      <ErrorText>{error}</ErrorText>
      {sent && <p className="text-live">{sent}</p>}
      <Button
        variant="primary"
        type="submit"
        className="h-14"
        disabled={busy || !body.trim() || channels.length === 0 || (to === 'divisions' && targets.length === 0)}
      >
        {busy ? 'Sending…' : `Send to ${label}`}
      </Button>
    </form>
  );
}
