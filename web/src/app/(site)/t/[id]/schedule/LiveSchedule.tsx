'use client';

// For directors on the day: the Planner's courts timeline, live. Played
// matches where they were played, what's on court now, and the rest of the
// day laid out from the queue and how long matches are actually taking
// (lib/liveSchedule), with when each division should finish, next to when
// the saved plan (the Planner's) had it finishing. It moves as scores come in.
import Link from 'next/link';
import { use, useMemo } from 'react';
import { ConnectNotice } from '@/components/ConnectNotice';
import { CourtsView, Tile } from '@/components/planner/PlanParts';
import { Empty, Spinner } from '@/components/ui';
import { getCourtBoard, getEvents, getMatches, getTeams, getTournament } from '@/lib/api';
import { formatTime } from '@/lib/format';
import { useLiveTournament, useNow, useStaffAccess } from '@/lib/hooks';
import { liveSchedule } from '@/lib/liveSchedule';
import { COLORS, savedPlan } from '@/lib/planDraft';

async function load(id: string) {
  const [tournament, events, courts, matches, teams] = await Promise.all([
    getTournament(id),
    getEvents(id),
    getCourtBoard(id),
    getMatches(id),
    getTeams(id),
  ]);
  return { tournament, events, courts, matches, teams };
}

export function LiveSchedule({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const staff = useStaffAccess(id);
  const { data, error } = useLiveTournament(id, () => load(id), 60_000, ['tournament', 'events', 'teams', 'matches', 'match_deletes', 'courts']);
  // Played forward again each minute, and whenever something changes.
  const now = useNow(60_000);
  const minute = Math.floor(now / 60_000) * 60_000;
  const plan = useMemo(
    () =>
      data &&
      liveSchedule({
        now: minute,
        slotMinutes: data.tournament.match_slot_minutes,
        events: data.events,
        courts: data.courts,
        matches: data.matches,
      }),
    [data, minute],
  );
  // The plan doesn't move with the clock: only when settings or teams change.
  const planned = useMemo(() => data && savedPlan(data.tournament, data.events, data.teams, data.courts), [data]);

  if (error === 'not-configured') return <ConnectNotice />;
  if (error) return <Empty>{error}</Empty>;
  if (!data || !plan || !planned || staff.data === undefined) return <Spinner />;
  if (!staff.data) return <Empty>The live schedule is for this tournament’s directors.</Empty>;

  const { tournament: t, events, courts } = data;
  const at = (ms: number | null) => (ms ? formatTime(new Date(ms).toISOString(), t.time_zone) : '—');
  const color = new Map(events.map((e, i) => [e.id, COLORS[i % COLORS.length]]));
  const left = plan.divisions.reduce((n, d) => n + d.left, 0);
  const playing = plan.matches.filter((m) => m.live === 'playing').length;
  // Compared only where the director saved a start time: otherwise there's no plan to be behind.
  const plannedEnd = (eventId: string) =>
    events.find((e) => e.id === eventId)?.not_before ? (planned.divisions.find((d) => d.id === eventId)?.end ?? null) : null;
  const allPlanned = events.every((e) => e.not_before);
  // Early on, the plan and the live queue differ only in how they lay matches
  // out, not in how the day is going: a division reads "On time" until it has
  // finished a few matches (when lengths switch to actual ones), unless it
  // started (or will start) more than 5 minutes after its start time.
  const showsPace = (eventId: string) => {
    const e = events.find((x) => x.id === eventId);
    const finished = data.matches.filter((m) => m.event_id === eventId && m.status === 'completed' && !m.forfeit && m.assigned_at).length;
    const first = plan.divisions.find((d) => d.id === eventId)?.firstStart;
    const startedLate = !!e?.not_before && !!first && first > Date.parse(e.not_before) + 5 * 60_000;
    return finished >= 3 || startedLate;
  };
  const anyPace = events.some((e) => showsPace(e.id));

  if (data.matches.length === 0)
    return (
      <div className="flex flex-col gap-3">
        <h2 className="text-4xl">Live schedule</h2>
        <Empty>
          It starts once divisions are scheduled. Until then,{' '}
          <Link href={`/t/${id}/planner`} className="underline underline-offset-4">
            plan the day in the Planner
          </Link>
          .
        </Empty>
      </div>
    );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-4xl">Live schedule</h2>
        <p className="max-w-prose text-lg text-muted">
          Where the day stands, and when each division should finish at the pace matches are actually going.
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label="Matches left" value={left} />
        <Tile label="On court" value={playing} />
        <Tile label={left ? 'Last match ends' : 'Finished'} value={at(plan.end)} />
        {allPlanned ? (
          <Tile
            label={`Planned ${at(planned.end)}`}
            value={anyPace ? pace(plan.end, planned.end) : 'On time'}
            tone={anyPace && late(plan.end, planned.end) ? 'text-late' : ''}
          />
        ) : (
          <Tile label="Courts" value={courts.filter((c) => !c.out_of_service).length} />
        )}
      </dl>

      <CourtsView
        plan={plan}
        courts={courts.length}
        courtNames={courts.map((c) => c.court_name)}
        timeZone={t.time_zone}
        closes=""
        color={color}
        divisions={events}
        now={minute}
        note={
          <>
            Faded: played. Outlined: on court now. The rest is an estimate that updates as scores come in; held and
            not-checked-in matches are counted in their turn. A striped block is a final that may not be needed.
            {plan.unplaced > 0 && ` ${plan.unplaced} ${plan.unplaced === 1 ? 'match isn’t' : 'matches aren’t'} shown yet: rounds still to be drawn.`}
          </>
        }
      />

      <section className="flex flex-col gap-3">
        <h3 className="text-3xl">Divisions</h3>
        <ul className="flex flex-col divide-y divide-border rounded-2xl bg-surface-2">
          {events.map((e) => {
            const d = plan.divisions.find((x) => x.id === e.id);
            const done = !d || d.left === 0;
            const pools = d?.poolsEnd && d.poolsEnd > minute && d.end !== d.poolsEnd;
            const plannedAt = plannedEnd(e.id);
            const real = showsPace(e.id);
            const vsPlan = d?.end && plannedAt && (
              <span className={real && late(d.end, plannedAt) ? 'text-late' : ''}>
                {real ? pace(d.end, plannedAt) : 'On time'} · planned {at(plannedAt)}
              </span>
            );
            return (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3">
                <span className="flex items-center gap-3">
                  <span className="h-4 w-4 shrink-0 rounded" style={{ background: color.get(e.id) }} aria-hidden />
                  <span className="text-lg font-semibold">{e.name}</span>
                </span>
                <span className="tnum flex flex-wrap gap-x-6 text-muted">
                  {done ? (
                    <>
                      <span>{d?.matches ? `Done at ${at(d.end)}` : 'No matches'}</span>
                      {vsPlan}
                    </>
                  ) : (
                    <>
                      <span>
                        {d.playing > 0 && `${d.playing} on court · `}
                        {d.left} left
                      </span>
                      {pools && <span>Pools end {at(d.poolsEnd)}</span>}
                      <span className="font-semibold text-text">Finishes {at(d.end)}</span>
                      {vsPlan}
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/** Within 5 minutes counts as on time. */
const minutesOff = (actual: number, plan: number) => Math.round((actual - plan) / 60_000 / 5) * 5;

/** "On time", "25 min behind", "1 hr 10 min ahead". */
function pace(actual: number, plan: number) {
  const off = minutesOff(actual, plan);
  if (off === 0) return 'On time';
  const m = Math.abs(off);
  const span = m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`;
  return `${span} ${off > 0 ? 'behind' : 'ahead'}`;
}

/** 15 minutes behind or more: worth a director's attention. */
const late = (actual: number, plan: number) => minutesOff(actual, plan) >= 15;
