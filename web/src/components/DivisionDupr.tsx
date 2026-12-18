'use client';

// One division's results for DUPR: Send to DUPR (its API, on a site with DUPR
// keys) or the file for DUPR's club CSV import, and who's missing a DUPR ID.
// Only final divisions have results here.
import Link from 'next/link';
import { useState } from 'react';
import { Badge, Button, Card, ErrorText } from '@/components/ui';
import { markDuprExported } from '@/lib/api';
import { downloadText, duprCsv } from '@/lib/dupr';
import { duprLogin, sendDivisionToDupr } from '@/lib/duprLink';
import type { DuprSendResult } from '@/lib/duprUpload';
import { useAction, useLoad } from '@/lib/hooks';
import type { DuprResultRow, Tournament, TournamentEvent } from '@/lib/types';

const slug = (s: string) => s.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();

export function DivisionDupr({
  tournament: t,
  event,
  rows,
  showName = true,
  onChanged,
}: {
  tournament: Tournament;
  event: Pick<TournamentEvent, 'id' | 'name'>;
  /** dupr_results() for this division. */
  rows: DuprResultRow[];
  showName?: boolean;
  onChanged: () => void;
}) {
  const action = useAction();
  // Send to DUPR needs the site's DUPR keys; without them, the file.
  const api = useLoad(() => duprLogin().then((l) => l.available).catch(() => false), []);
  const [result, setResult] = useState<DuprSendResult | null>(null);
  const ready = rows.filter((r) => r.missing_ids.length === 0);
  const toSend = ready.filter((r) => !r.exported_at);
  const sent = rows.filter((r) => r.exported_at).length;
  const missing = [...new Set(rows.flatMap((r) => r.missing_ids))].sort();

  async function download(list: DuprResultRow[]) {
    if (list.length === 0) return;
    downloadText(`${slug(t.name)}-${slug(event.name)}-dupr.csv`, duprCsv(list));
    if (confirm(`Mark these ${list.length} matches as sent to DUPR? Do this once the upload in DUPR worked.`)) {
      await action.run(() => markDuprExported(t.id, list.map((r) => r.match_id)), onChanged);
    }
  }

  const send = () =>
    action.run(async () => {
      setResult(null);
      setResult(await sendDivisionToDupr(t.id, event.id));
    }, onChanged);

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {showName ? <h3 className="text-2xl">{event.name}</h3> : <h3 className="text-xl">Results to DUPR</h3>}
          <p className="text-sm text-muted">
            {rows.length === 0
              ? 'No matches to send (forfeits and byes are left out).'
              : `${rows.length} played · ${sent} sent${missing.length ? ` · ${rows.length - ready.length} waiting on DUPR IDs` : ''}`}
          </p>
        </div>
        {rows.length > 0 && (
          <div className="flex items-center gap-2">
            {api.data && sent === rows.length ? (
              <>
                <Badge tone="live">All sent</Badge>
                <Button variant="ghost" size="sm" disabled={action.busy} onClick={send}>
                  Send corrections
                </Button>
              </>
            ) : api.data ? (
              <Button variant="primary" disabled={action.busy} onClick={send}>
                {action.busy ? 'Sending…' : toSend.length ? `Send ${toSend.length} to DUPR` : 'Send to DUPR'}
              </Button>
            ) : sent === rows.length ? (
              <Badge tone="live">All sent</Badge>
            ) : (
              <Button variant="primary" disabled={action.busy || toSend.length === 0} onClick={() => download(toSend)}>
                Download {toSend.length} for DUPR
              </Button>
            )}
            {api.data === false && sent > 0 && (
              <Button
                variant="ghost"
                size="sm"
                disabled={action.busy}
                onClick={() =>
                  confirm(`Clear the “sent” mark on ${event.name}’s matches?`) &&
                  action.run(() => markDuprExported(t.id, rows.map((r) => r.match_id), false), onChanged)
                }
              >
                Clear sent
              </Button>
            )}
          </div>
        )}
      </div>
      {result && <SendSummary result={result} />}
      {missing.length > 0 &&
        (api.data ? (
          <p className="rounded-lg bg-called-soft px-3 py-2 text-sm text-called">
            No DUPR ID: {missing.join(', ')}. Their matches can’t go to DUPR until they connect DUPR on their profile.
          </p>
        ) : (
          <p className="rounded-lg bg-called-soft px-3 py-2 text-sm text-called">
            No DUPR ID: {missing.join(', ')}. Add them on the{' '}
            <Link href={`/t/${t.id}/players`} className="font-semibold underline">
              Players
            </Link>{' '}
            page.
          </p>
        ))}
      {!t.location && (
        <p className="text-sm text-muted">
          DUPR needs the venue:{' '}
          <Link href={`/t/${t.id}/setup`} className="underline">
            add it in Settings
          </Link>
          .
        </p>
      )}
      <ErrorText>{action.error}</ErrorText>
      {api.data && toSend.length > 0 && (
        <button
          type="button"
          className="self-start text-sm text-muted underline underline-offset-4"
          disabled={action.busy}
          onClick={() => download(toSend)}
        >
          Or download the file for DUPR’s club import
        </button>
      )}
    </Card>
  );
}

/** What Send to DUPR did. */
function SendSummary({ result: r }: { result: DuprSendResult }) {
  const done = [
    r.sent && `${r.sent} sent`,
    r.updated && `${r.updated} corrected`,
    r.unchanged && `${r.unchanged} already in DUPR`,
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className={r.failed.length ? '' : 'text-live'}>
        {done.length ? done.join(' · ') : 'Nothing new to send'}
        {r.failed.length > 0 && ` · ${r.failed.length} turned down`}
      </p>
      {[...r.failed.map((f) => ({ label: f.label, why: f.error })), ...r.skipped.map((s) => ({ label: s.label, why: s.reason }))].length > 0 && (
        <ul className="flex flex-col gap-1 rounded-lg bg-late-soft px-3 py-2 text-late">
          {r.failed.map((f, i) => (
            <li key={`f${i}`}>
              <span className="font-semibold">{f.label}:</span> {f.error}
            </li>
          ))}
          {r.skipped.map((s, i) => (
            <li key={`s${i}`}>
              <span className="font-semibold">{s.label}:</span> {s.reason}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
