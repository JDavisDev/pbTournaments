'use client';

// Results to DUPR, division by division: each one goes once a director has
// reviewed its results and made them final (on the division's page).
import Link from 'next/link';
import { use } from 'react';
import { ConnectNotice } from '@/components/ConnectNotice';
import { DivisionDupr } from '@/components/DivisionDupr';
import { DivisionStatus, divisionState } from '@/components/DivisionStatus';
import { Icon } from '@/components/Icon';
import { ReportedScores } from '@/components/WrongScore';
import { Card, Empty, Spinner } from '@/components/ui';
import { BRAND } from '@/lib/brand';
import { getDuprResults, getEvents, getMatches, getTournament } from '@/lib/api';
import { useLiveTournament, useStaffAccess } from '@/lib/hooks';

async function load(id: string) {
  const [tournament, events, matches, results] = await Promise.all([
    getTournament(id),
    getEvents(id),
    getMatches(id),
    getDuprResults(id),
  ]);
  return { tournament, events, matches, results };
}

export function DuprResults({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const staff = useStaffAccess(id);
  const { data, error, reload } = useLiveTournament(id, () => load(id), undefined, ['tournament', 'events', 'matches', 'team_names']);

  if (error === 'not-configured') return <ConnectNotice />;
  if (error) return <Empty>{error}</Empty>;
  if (!data || staff.data === undefined) return <Spinner />;
  if (!staff.data) return <Empty>DUPR results are for this tournament’s directors.</Empty>;

  const { tournament: t, events, matches, results } = data;
  const rated = events.filter((e) => e.dupr_rated);
  const final = rated.filter((e) => e.finalized_at);
  const missing = [...new Set(results.flatMap((r) => r.missing_ids))].sort();

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
      <section className="flex flex-col gap-5">
        <div>
          <h2 className="text-4xl">Results to DUPR</h2>
          <p className="mt-1 max-w-prose text-muted">
            Review a division’s results, make them final on its page, then send them to DUPR. If a score changes later, finalize
            again and send corrections. Forfeits and byes are left out.
          </p>
        </div>

        <ReportedScores tournamentId={id} />

        <ol className="grid gap-2 sm:grid-cols-3">
          <Step n={1} done={rated.length > 0 && final.length === rated.length} title="Divisions final">
            {final.length} of {rated.length}
          </Step>
          <Step n={2} done={missing.length === 0} title="Every player connected DUPR">
            {missing.length ? `${missing.length} haven’t` : 'All set'}
          </Step>
          <Step n={3} done={!!t.location} title="Venue and scoring set">
            {t.location ? (
              `${t.dupr_score_type === 'RALLY' ? 'Rally' : 'Side-out'} · ${t.location}`
            ) : (
              <Link href={`/t/${id}/setup`} className="underline">
                Add the venue in Settings
              </Link>
            )}
          </Step>
        </ol>

        {rated.length === 0 ? (
          <Empty>No division’s results go to DUPR. Turn on “DUPR rated” for a division in Settings.</Empty>
        ) : (
          <div className="flex flex-col gap-3">
            {rated.map((e) =>
              e.finalized_at ? (
                <DivisionDupr
                  key={e.id}
                  tournament={t}
                  event={e}
                  rows={results.filter((r) => r.event_id === e.id)}
                  onChanged={reload}
                />
              ) : (
                <Card key={e.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <h3 className="text-2xl">{e.name}</h3>
                    <div className="mt-1">
                      <DivisionStatus
                        state={divisionState(
                          e,
                          matches.filter((m) => m.event_id === e.id),
                        )}
                        startedAt={e.started_at}
                        timeZone={t.time_zone}
                      />
                    </div>
                  </div>
                  <Link href={`/t/${id}/events/${e.id}`} className="font-medium underline">
                    {divisionState(
                      e,
                      matches.filter((m) => m.event_id === e.id),
                    ) === 'finished'
                      ? 'Review and finalize'
                      : 'Open division'}
                  </Link>
                </Card>
              ),
            )}
          </div>
        )}
      </section>

      <aside className="flex flex-col gap-4">
        <Card className="flex flex-col gap-2 p-5 text-sm">
          <h2 className="text-xl">Who can go to DUPR</h2>
          <p className="text-muted">
            Every player in a match needs their own DUPR account connected, on their profile. Someone who connects after the
            tournament counts too: send again and their matches go.
          </p>
          <p className="text-muted">
            DUPR won’t take a match with a player it has restricted, or a game won with fewer than 6 points.
          </p>
        </Card>
        <Card className="flex flex-col gap-2 p-5 text-sm">
          <h2 className="text-xl">Problems</h2>
          <p className="text-muted">
            <b className="text-text">A wrong score:</b> players report it on the match’s page, and it shows here. It isn’t sent
            until you fix it or say it’s right.
          </p>
          <p className="text-muted">
            <b className="text-text">Sending to DUPR, or connecting an account:</b>{' '}
            <a href={`mailto:${BRAND.contactEmail}`} className="font-medium text-text underline">
              {BRAND.contactEmail}
            </a>
          </p>
          <p className="text-muted">
            <b className="text-text">A player’s rating, login or restriction:</b> the player contacts DUPR.
          </p>
        </Card>
      </aside>
    </div>
  );
}

function Step({ n, done, title, children }: { n: number; done: boolean; title: string; children: React.ReactNode }) {
  return (
    <li className={`flex gap-3 rounded-2xl p-3 ${done ? 'bg-live-soft' : 'bg-surface-2'}`}>
      <span
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full font-display text-lg font-bold ${
          done ? 'bg-live text-white' : 'bg-surface text-text'
        }`}
        aria-hidden
      >
        {done ? <Icon name="check" /> : n}
      </span>
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="text-sm text-muted">{children}</span>
      </span>
    </li>
  );
}
