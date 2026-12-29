'use client';

// Disputed scores. A player in a finished match reports it (the match page);
// the directors see it on the overview and the DUPR page, then fix the score
// or say it was right. Until then the match isn't sent to DUPR.
import Link from 'next/link';
import { useState } from 'react';
import { toast } from '@/components/Toaster';
import { Badge, Button, Card, ErrorText, Input, LinkButton, Textarea } from '@/components/ui';
import { closeDispute, getMyScoreReports, getOpenDisputes, reportWrongScore } from '@/lib/api';
import { useAction, useLiveTournament, useLoad, useSession, useStaffAccess } from '@/lib/hooks';
import type { MatchDetails, OpenDispute } from '@/lib/types';

/** On a finished match's page, for its players. */
export function ReportWrongScore({ match }: { match: MatchDetails }) {
  const session = useSession();
  const mine = useLoad(() => getMyScoreReports(match.id), [match.id, session?.id, match.updated_at]);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const { busy, error, run } = useAction();

  if (!session) {
    return (
      <p className="text-sm text-muted">
        Played in this match and the score is wrong?{' '}
        <Link href={`/profile?mode=login&next=${encodeURIComponent(`/t/${match.tournament_id}/matches/${match.id}`)}`} className="font-medium text-text underline">
          Log in to report it
        </Link>
      </p>
    );
  }
  if (!mine.data?.plays) return null;
  const waiting = mine.data.reports.some((r) => !r.outcome);

  return (
    <section className="flex flex-col gap-3">
      {mine.data.reports.map((r) => (
        <div key={r.id} className="rounded-xl bg-surface-2 px-4 py-3 text-sm">
          <p className="font-semibold">
            {r.outcome === 'corrected'
              ? 'You reported this score, and the directors changed it.'
              : r.outcome === 'stands'
                ? 'You reported this score. The directors checked it, and it stands.'
                : 'You reported this score. The directors will look at it.'}
          </p>
          <p className="text-muted">You wrote: {r.reason}</p>
          {r.note && <p className="text-muted">They wrote: {r.note}</p>}
        </div>
      ))}
      {!waiting &&
        (open ? (
          <form
            className="flex flex-col gap-3 rounded-xl bg-surface-2 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                async () => {
                  await reportWrongScore(match.id, reason);
                  setOpen(false);
                  setReason('');
                  toast('Sent to the tournament’s directors.');
                },
                () => mine.reload(),
              );
            }}
          >
            <label className="flex flex-col gap-1.5">
              <span className="font-semibold">What should the score be?</span>
              <Textarea required rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Game 2 was 11–8 to us, not 8–11" />
            </label>
            <div className="flex gap-2">
              <Button type="submit" variant="primary" disabled={busy || !reason.trim()}>
                Send to the directors
              </Button>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
            <ErrorText>{error}</ErrorText>
          </form>
        ) : (
          <Button className="self-start" onClick={() => setOpen(true)}>
            Report a wrong score
          </Button>
        ))}
    </section>
  );
}

/** Directors: scores players reported as wrong. Nothing when there are none. */
export function ReportedScores({ tournamentId }: { tournamentId: string }) {
  const staff = useStaffAccess(tournamentId);
  return staff.data ? <OpenReports tournamentId={tournamentId} /> : null;
}

function OpenReports({ tournamentId }: { tournamentId: string }) {
  const { data, reload } = useLiveTournament(tournamentId, () => getOpenDisputes(tournamentId), undefined, ['tournament', 'matches', 'events']);
  if (!data?.length) return null;
  return (
    <Card className="flex flex-col gap-3 p-5">
      <h2 className="flex flex-wrap items-center gap-2 text-xl">
        Scores reported as wrong <Badge tone="late">{data.length}</Badge>
      </h2>
      <ul className="flex flex-col divide-y divide-border">
        {data.map((d) => (
          <Report key={d.id} dispute={d} tournamentId={tournamentId} onDone={reload} />
        ))}
      </ul>
    </Card>
  );
}

function Report({ dispute: d, tournamentId, onDone }: { dispute: OpenDispute; tournamentId: string; onDone: () => void }) {
  const [closing, setClosing] = useState(false);
  const [note, setNote] = useState('');
  const { busy, error, run } = useAction();
  return (
    <li className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <div>
        <p className="font-semibold">
          {d.team1_name} v {d.team2_name} <span className="tnum font-normal">{d.games?.map(([a, b]) => `${a}–${b}`).join(', ')}</span>
        </p>
        <p className="text-sm text-muted">
          {d.event_name} · {d.label}
        </p>
        <p className="mt-1 text-sm">
          {d.player_name}: “{d.reason}”
        </p>
        <p className="mt-1 text-sm text-muted">
          {d.final ? 'This division is final: reopen it to change the score. ' : ''}
          {d.in_dupr ? 'DUPR has this match: after changing the score, finalize again and send corrections.' : ''}
        </p>
      </div>
      {closing ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await closeDispute(d.id, note);
              toast('Report closed. The score stands.');
            }, onDone);
          }}
        >
          <Input className="min-w-0 flex-1 basis-60" aria-label="Note to the player" placeholder="Note to the player (optional)" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          <Button type="submit" size="sm" variant="primary" disabled={busy}>
            Score stands
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setClosing(false)}>
            Cancel
          </Button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <LinkButton
            href={d.final ? `/t/${tournamentId}/events/${d.event_id}` : `/t/${tournamentId}/matches/${d.match_id}`}
            className="h-10! px-4! text-sm"
          >
            {d.final ? 'Open the division' : 'Change the score'}
          </LinkButton>
          <Button size="sm" variant="ghost" onClick={() => setClosing(true)}>
            The score is right
          </Button>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </li>
  );
}
