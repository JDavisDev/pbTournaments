'use client';

// One division's results for DUPR: Send to DUPR (its API, on a site with DUPR
// keys) or the file for DUPR's club CSV import, what's holding matches back,
// and taking a match out of DUPR.
// Only final divisions have results here.
import Link from 'next/link';
import { useState } from 'react';
import { toast } from '@/components/Toaster';
import { Badge, Button, Card, ErrorText } from '@/components/ui';
import { markDuprExported } from '@/lib/api';
import { downloadText, duprCsv } from '@/lib/dupr';
import { duprLogin, holdFromDupr, sendDivisionToDupr } from '@/lib/duprLink';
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
  // Send to DUPR needs the site's DUPR keys; without them, the file. Practice results never go.
  const api = useLoad(() => (t.is_demo ? Promise.resolve(false) : duprLogin().then((l) => l.available).catch(() => false)), [t.is_demo]);
  const [result, setResult] = useState<DuprSendResult | null>(null);
  const [listing, setListing] = useState(false);
  const waiting = rows.filter((r) => !r.exported_at);
  const ready = waiting.filter((r) => !r.missing_ids.length && !r.restricted.length && !r.disputed && !r.hold);
  const changed = rows.filter((r) => r.changed).length;
  const sent = rows.length - waiting.length;
  const people = (pick: (r: DuprResultRow) => string[]) => [...new Set(waiting.flatMap(pick))].sort().join(', ');
  const missing = people((r) => r.missing_ids);
  const restricted = people((r) => r.restricted);
  const disputed = rows.filter((r) => r.disputed).length;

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

  const hold = (r: DuprResultRow, out: boolean) =>
    action.run(async () => {
      await holdFromDupr(t.id, r.match_id, out);
      toast(out ? 'Taken out of DUPR.' : 'It goes to DUPR next time you send.');
    }, onChanged);

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {showName ? <h3 className="text-2xl">{event.name}</h3> : <h3 className="text-xl">Results to DUPR</h3>}
          <p className="text-sm text-muted">
            {rows.length === 0
              ? 'No matches to send (forfeits and byes are left out).'
              : [
                  `${rows.length} played`,
                  `${sent} sent`,
                  changed && `${changed} to correct`,
                  waiting.length > ready.length && `${waiting.length - ready.length} held back`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </p>
        </div>
        {(rows.length > 0 || api.data) && (
          <div className="flex items-center gap-2">
            {api.data ? (
              <>
                {rows.length > 0 && sent === rows.length && !changed && <Badge tone="live">All sent</Badge>}
                {/* Always there: it also takes out matches that no longer count. */}
                <Button
                  variant={ready.length || changed ? 'primary' : 'ghost'}
                  size={ready.length || changed ? 'md' : 'sm'}
                  disabled={action.busy}
                  onClick={send}
                >
                  {action.busy
                    ? 'Sending…'
                    : ready.length
                      ? `Send ${ready.length} to DUPR`
                      : changed
                        ? `Send ${changed} correction${changed === 1 ? '' : 's'}`
                        : 'Check again'}
                </Button>
              </>
            ) : sent === rows.length ? (
              <Badge tone="live">All sent</Badge>
            ) : (
              <Button variant="primary" disabled={action.busy || ready.length === 0} onClick={() => download(ready)}>
                Download {ready.length} for DUPR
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
      {(missing || restricted || disputed > 0) && (
        <div className="flex flex-col gap-1 rounded-lg bg-called-soft px-3 py-2 text-sm text-called">
          {missing && <p>No DUPR connected: {missing}. Their matches wait until they connect DUPR on their profile.</p>}
          {restricted && <p>Restricted by DUPR from rated play: {restricted}. DUPR won’t take their matches.</p>}
          {disputed > 0 && (
            <p>
              {disputed} score{disputed === 1 ? '' : 's'} reported as wrong. Fix {disputed === 1 ? 'it' : 'them'} or say{' '}
              {disputed === 1 ? 'it’s' : 'they’re'} right on the{' '}
              <Link href={`/t/${t.id}/dupr`} className="font-semibold underline">
                DUPR page
              </Link>
              .
            </p>
          )}
        </div>
      )}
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
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        {api.data && rows.some((r) => r.in_dupr || r.hold) && (
          <button type="button" className="text-sm text-muted underline underline-offset-4" onClick={() => setListing(!listing)}>
            {listing ? 'Hide matches' : 'Take a match out of DUPR'}
          </button>
        )}
        {api.data && ready.length > 0 && (
          <button
            type="button"
            className="text-sm text-muted underline underline-offset-4"
            disabled={action.busy}
            onClick={() => download(ready)}
          >
            Or download the file for DUPR’s club import
          </button>
        )}
      </div>
      {listing && (
        <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
          {rows
            .filter((r) => r.in_dupr || r.hold)
            .map((r) => (
              <li key={r.match_id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-medium">
                    {[r.player_a1, r.player_a2].filter(Boolean).join(' / ')} v {[r.player_b1, r.player_b2].filter(Boolean).join(' / ')}
                  </span>{' '}
                  <span className="tnum text-muted">
                    {r.games.map(([a, b]) => `${a}–${b}`).join(', ')} · {r.label}
                  </span>
                </span>
                {r.hold ? (
                  <Button size="sm" disabled={action.busy} onClick={() => hold(r, false)}>
                    Send it again
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={action.busy}
                    onClick={() => confirm('Take this match out of DUPR? It no longer counts toward the players’ ratings.') && hold(r, true)}
                  >
                    Take out
                  </Button>
                )}
              </li>
            ))}
        </ul>
      )}
    </Card>
  );
}

/** What Send to DUPR did. */
function SendSummary({ result: r }: { result: DuprSendResult }) {
  const done = [
    r.sent && `${r.sent} sent`,
    r.updated && `${r.updated} corrected`,
    r.removed && `${r.removed} taken out`,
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
