'use client';

// Plan the day before it happens: set each division's start time, format and
// how long its matches take, see every match laid onto the courts, and catch
// divisions that would wait for courts or run past closing. Saving writes the
// start times, match lengths and formats to the divisions; the queue uses them
// on the day. The screens are shared with the public Planner (/planner).
import { use, useState } from 'react';
import { ConnectNotice } from '@/components/ConnectNotice';
import { type Draft, COLORS, formatOf, minutesOf, shiftStart, toPlanDivision } from '@/lib/planDraft';
import { CourtsView, DivisionTable, type PlanRow, PlanSummary } from '@/components/planner/PlanParts';
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Spinner } from '@/components/ui';
import {
  getCourtBoard,
  getEvents,
  getMatches,
  getTeams,
  getTournament,
  rebuildQueue,
  saveEvent,
  setBracketSize,
  updateTournament,
} from '@/lib/api';
import { bracketSeeds, formatTime, fromZonedInput, toZonedInput } from '@/lib/format';
import { useAction, useLiveTournament, useStaffAccess } from '@/lib/hooks';
import { planDay, suggestMinutes } from '@/lib/planner';
import type { RoundKey, Tournament, TournamentEvent } from '@/lib/types';

async function load(id: string) {
  const [tournament, events, teams, courts, matches] = await Promise.all([
    getTournament(id),
    getEvents(id),
    getTeams(id),
    getCourtBoard(id),
    getMatches(id),
  ]);
  return { tournament, events, teams, courts, matches };
}

/** courtNumbers: the division's courts as the planner counts them (1 = first court in use). */
function initialDraft(e: TournamentEvent, t: Tournament, teamCount: number, courtNumbers: number[]): Draft {
  return {
    start: e.not_before ? toZonedInput(e.not_before, t.time_zone) : `${t.starts_on}T08:00`,
    teams: String(teamCount || e.max_teams || 8),
    poolMinutes: String(e.pool_match_minutes ?? suggestMinutes(e.games_to, e.best_of)),
    bracketMinutes: String(
      e.bracket_match_minutes ?? suggestMinutes(e.playoff_games_to ?? e.games_to, e.playoff_best_of ?? e.best_of),
    ),
    // From the medal rounds' own formats when they have one (e.g. gold best of 3).
    goldMinutes: String(e.gold_match_minutes ?? roundMinutes(e, e.bracket_type === 'double' ? 'grand_final' : 'final')),
    bronzeMinutes: String(e.bronze_match_minutes ?? roundMinutes(e, 'bronze')),
    format: e.format,
    poolPlay: e.pool_play,
    pools: String(e.pool_count),
    maxRounds: e.max_rounds?.toString() ?? '',
    roundRobinTimes: e.round_robin_times ?? 1,
    bracketSize: String(bracketSeeds(e)),
    bracketType: e.bracket_type,
    thirdPlace: e.third_place_match,
    gfReset: e.grand_final_reset,
    courts: courtNumbers,
  };
}

/** Suggested minutes for a bracket round: its own format, else the bracket's. */
function roundMinutes(e: TournamentEvent, key: RoundKey) {
  const f = e.round_formats.find((r) => r.key === key);
  return suggestMinutes(f?.games_to ?? e.playoff_games_to ?? e.games_to, f?.best_of ?? e.playoff_best_of ?? e.best_of);
}

export function Planner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const staff = useStaffAccess(id);
  const { data, error, reload } = useLiveTournament(id, () => load(id), 60_000);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [settings, setSettings] = useState<{ courts: string; closes: string } | null>(null);
  const save = useAction();
  const [saved, setSaved] = useState(false);

  if (error === 'not-configured') return <ConnectNotice />;
  if (error) return <Empty>{error}</Empty>;
  if (!data || staff.data === undefined) return <Spinner />;
  if (!staff.data) return <Empty>The planner is for this tournament’s directors.</Empty>;

  const { tournament: t, events, teams, courts, matches } = data;
  if (events.length === 0) return <Empty>Add divisions in Settings first, then plan the day here.</Empty>;

  const activeTeams = (eventId: string) => teams.filter((x) => x.event_id === eventId && !x.withdrawn_at).length;
  // Courts in use, in order: the planner's court 1, 2, 3…
  const activeCourts = courts.filter((c) => !c.out_of_service);
  const courtNumber = new Map(activeCourts.map((c, i) => [c.court_id, i + 1]));
  const draftOf = (e: TournamentEvent) =>
    drafts[e.id] ?? initialDraft(e, t, activeTeams(e.id), e.court_ids.flatMap((id) => courtNumber.get(id) ?? []));
  const s = settings ?? {
    courts: String(courts.filter((c) => !c.out_of_service).length || 1),
    closes: '21:00',
  };
  const courtCount = Math.max(1, Number(s.courts) || 1);
  const setDraft = (eventId: string, patch: Partial<Draft>) => {
    const e = events.find((x) => x.id === eventId)!;
    setSaved(false);
    setDrafts((d) => ({ ...d, [eventId]: { ...draftOf(e), ...patch } }));
  };

  /** Several divisions at once (Start every division at, Suggest start times). */
  const setDraftsMany = (patches: Record<string, Partial<Draft>>) => {
    setSaved(false);
    setDrafts((d) => {
      const next = { ...d };
      for (const e of events) if (patches[e.id]) next[e.id] = { ...(d[e.id] ?? draftOf(e)), ...patches[e.id] };
      return next;
    });
  };

  // More courts than the tournament has can be tried: those are "Court 9" and so on.
  const courtNames = Array.from({ length: courtCount }, (_, i) => activeCourts[i]?.court_name ?? `Court ${i + 1}`);
  // Once a division's schedule is built, its format is set (as in Setup).
  const scheduledEvent = (eventId: string) => matches.some((m) => m.event_id === eventId);
  /** The day laid out for these drafts (the ones being edited, or tried by Suggest start times). */
  const replan = (ds: Record<string, Draft>) =>
    planDay(
      events.map((e) =>
        // A half-typed date falls back to the tournament day at 8:00.
        toPlanDivision(e.id, e.name, ds[e.id] ?? draftOf(e), t.time_zone, `${t.starts_on}T08:00`, (ds[e.id] ?? draftOf(e)).courts ?? []),
      ),
      { courts: courtCount },
    );
  const plan = replan(drafts);
  const rows: PlanRow[] = events.map((e) => ({
    id: e.id,
    name: e.name,
    draft: draftOf(e),
    scheduled: scheduledEvent(e.id),
    seeded: !!e.playoffs_seeded_at,
    enteredTeams: activeTeams(e.id),
  }));
  const color = new Map(events.map((e, i) => [e.id, COLORS[i % COLORS.length]]));
  const changed = Object.keys(drafts).length > 0;
  const scheduled = matches.length > 0;

  async function saveAll() {
    for (const e of events) {
      const d = drafts[e.id];
      if (!d) continue;
      const f = formatOf(d);
      const minutes = minutesOf(d);
      const scheduledHere = scheduledEvent(e.id);
      // After the schedule is built, only the bracket size can change, until the bracket is seeded.
      if (scheduledHere && e.format === 'pools_to_bracket' && !e.playoffs_seeded_at && f.bracket_size !== bracketSeeds(e)) {
        await setBracketSize(e.id, f.bracket_size!);
      }
      await saveEvent({
        ...(scheduledHere ? {} : f),
        id: e.id,
        tournament_id: e.tournament_id,
        not_before: new Date(fromZonedInput(d.start, t.time_zone)).toISOString(),
        pool_match_minutes: minutes.pool,
        bracket_match_minutes: minutes.bracket,
        gold_match_minutes: minutes.gold,
        bronze_match_minutes: minutes.bronze,
        // Courts that exist (a tried extra court can't be saved).
        court_ids: (d.courts ?? []).flatMap((n) => activeCourts[n - 1]?.court_id ?? []),
      });
    }
    // Queue order comes from start times and match lengths.
    if (scheduled) await rebuildQueue(id);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-4xl">Planner</h2>
          <p className="max-w-prose text-lg text-muted">
            Try start times, team counts and formats, and see every match on the courts the way the day will run.
          </p>
        </div>
        <div className="flex items-end gap-3">
          <Field label="Courts">
            <Input className="h-12 w-24 text-lg" type="number" min={1} value={s.courts} onChange={(e) => setSettings({ ...s, courts: e.target.value })} />
          </Field>
          <Field label="Closes">
            <Input className="h-12 w-36 text-lg" type="time" value={s.closes} onChange={(e) => setSettings({ ...s, closes: e.target.value })} />
          </Field>
        </div>
      </div>

      <PlanSummary plan={plan} courts={courtCount} timeZone={t.time_zone} closes={s.closes} />

      <CourtsView
        plan={plan}
        courts={courtCount}
        timeZone={t.time_zone}
        closes={s.closes}
        color={color}
        divisions={events}
        courtNames={courtNames}
        onShift={(eventId, minutes) => {
          const e = events.find((x) => x.id === eventId)!;
          setDraft(eventId, { start: shiftStart(draftOf(e).start, minutes, t.time_zone) });
        }}
      />

      <DivisionTable
        rows={rows}
        plan={plan}
        timeZone={t.time_zone}
        closes={s.closes}
        color={color}
        onChange={setDraft}
        onChangeAll={setDraftsMany}
        replan={replan}
        courtNames={courtNames}
      />

      {/* While there are changes, Save stays in reach at the bottom of the screen. */}
      <div
        className={`flex flex-wrap items-center gap-3 ${changed ? 'sticky bottom-0 z-20 -mx-4 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur' : ''}`}
      >
        <Button
          variant="primary"
          disabled={!changed || save.busy}
          onClick={() => {
            if (scheduled && !confirm('Saving puts the queue back in schedule order with these times. Any matches you moved by hand go back to their places. Save?')) return;
            save.run(saveAll, () => (setDrafts({}), setSaved(true), reload()));
          }}
        >
          Save to divisions
        </Button>
        {changed && (
          <Button variant="ghost" onClick={() => setDrafts({})}>
            Undo changes
          </Button>
        )}
        {saved && <span className="text-live">Saved. The queue now uses these times.</span>}
        <ErrorText>{save.error}</ErrorText>
      </div>

      <PublishTimes tournament={t} events={events} unsaved={changed} onChanged={reload} />

    </div>
  );
}

/**
 * Division start times stay hidden from players until the director publishes
 * them, usually close to the tournament once the plan is final.
 */
function PublishTimes({
  tournament: t,
  events,
  unsaved,
  onChanged,
}: {
  tournament: { id: string; time_zone: string; times_published_at: string | null };
  events: TournamentEvent[];
  unsaved: boolean;
  onChanged: () => void;
}) {
  const action = useAction();
  const published = !!t.times_published_at;
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: t.time_zone });
  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-3xl">Start times players see</h3>
        <Badge tone={published ? 'live' : 'neutral'}>
          {published ? `Published ${day(t.times_published_at!)}` : 'Not published: hidden from players'}
        </Badge>
      </div>
      <p className="text-sm text-muted">
        These are the saved start times. Players see them on the tournament page and sign-up form once you publish.
        {published ? ' Changes you save show to players right away.' : ''}
      </p>
      <ul className="grid gap-1 sm:grid-cols-2">
        {events.map((e) => (
          <li key={e.id} className="flex justify-between gap-3 rounded-lg bg-surface px-3 py-2">
            <span className="font-medium">{e.name}</span>
            <span className="tnum">{e.not_before ? `${day(e.not_before)} · ${formatTime(e.not_before, t.time_zone)}` : 'Not set'}</span>
          </li>
        ))}
      </ul>
      {unsaved && <p className="text-sm text-called">You have unsaved changes above. Save them first to publish those times.</p>}
      <div className="flex flex-wrap gap-2">
        {published ? (
          <Button disabled={action.busy} onClick={() => action.run(() => updateTournament(t.id, { times_published_at: null }), onChanged)}>
            Hide from players
          </Button>
        ) : (
          <Button
            variant="primary"
            disabled={action.busy || events.some((e) => !e.not_before)}
            onClick={() =>
              confirm('Show these start times to players?') &&
              action.run(() => updateTournament(t.id, { times_published_at: new Date().toISOString() }), onChanged)
            }
          >
            Publish start times
          </Button>
        )}
        {!published && events.some((e) => !e.not_before) && (
          <span className="self-center text-sm text-muted">Every division needs a saved start time first.</span>
        )}
      </div>
      <ErrorText>{action.error}</ErrorText>
    </Card>
  );
}
