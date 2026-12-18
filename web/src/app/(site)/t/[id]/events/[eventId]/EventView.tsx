'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { use, useState } from 'react';
import { Bracket } from '@/components/Bracket';
import { ConnectNotice } from '@/components/ConnectNotice';
import { DivisionStatus, dayHeading, divisionState } from '@/components/DivisionStatus';
import { AlertButton } from '@/components/DivisionAlert';
import { FinalizeDivision } from '@/components/FinalizeDivision';
import { Icon } from '@/components/Icon';
import { MatchActionsDialog, QueuedMatchDialog } from '@/components/desk/MatchActionsDialog';
import { QueuePanel } from '@/components/desk/QueuePanel';
import { correctionTarget, ScoreDialog, type ScoreTarget } from '@/components/desk/ScoreDialog';
import { MatchRow } from '@/components/MatchRow';
import { Podium } from '@/components/Podium';
import { StandingsTable } from '@/components/StandingsTable';
import { RosterList } from '@/components/TeamRosters';
import { SchedulePreview } from '@/components/SchedulePreview';
import { DivisionPrep } from '@/components/DivisionPrep';
import { StartDivision } from '@/components/StartDivision';
import { WatchChip } from '@/components/StreamEmbed';
import { Badge, Button, Card, Empty, ErrorText, Select, Spinner } from '@/components/ui';
import {
  cancelMatch,
  clearMatches,
  endPoolPlay,
  getCourtBoard,
  getEvents,
  getMatches,
  getQueue,
  getStandings,
  getTeamRoster,
  getTeamRosters,
  getTeams,
  getTournament,
  placeTeamInPool,
  reinstateTeam,
  reopenMatch,
  resetBracket,
  resumePoolPlay,
  startBracket,
  finalizePoolPlay,
  swapBracketTeams,
  swapPoolTeams,
} from '@/lib/api';
import { describeDivision } from '@/lib/eligibility';
import { advanceRule, bracketSeeds, formatSummary, formatTime, isPlayable, podium, poolName, shortFormat, toZonedInput, wasPlayed } from '@/lib/format';
import { useAction, useLiveTournament, useLoad, useNow, useStaffAccess } from '@/lib/hooks';
import { rulesOf } from '@/lib/scoring';
import { isTeamMatch } from '@/lib/teamPlay';
import type { CourtBoardRow, MatchDetails, QueueRow, Team } from '@/lib/types';
import { usesCheckin } from '@/lib/types';

async function load(id: string) {
  const [tournament, events, teams, matches, standings, queue, courts] = await Promise.all([
    getTournament(id),
    getEvents(id),
    getTeams(id),
    getMatches(id),
    getStandings(id),
    getQueue(id),
    getCourtBoard(id),
  ]);
  // Team events show each team's players.
  const roster = tournament.team_play ? await getTeamRosters(id) : [];
  return { tournament, events, teams, matches, standings, queue, courts, roster };
}

type Tab = 'standings' | 'bracket' | 'matches' | 'teams' | 'queue';

/** A division: standings, bracket and matches for everyone; stats and stage controls for directors. */
export function EventView({ params }: { params: Promise<{ id: string; eventId: string }> }) {
  const { id, eventId } = use(params);
  const staff = useStaffAccess(id);
  const { data, error, reload } = useLiveTournament(id, () => load(id));
  const now = useNow(30_000);
  const [tab, setTab] = useState<Tab | null>(null);
  const [arranging, setArranging] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const control = useAction();
  const undo = useAction();
  const [score, setScore] = useState<ScoreTarget | null>(null);
  const [courtActions, setCourtActions] = useState<CourtBoardRow | null>(null);
  const [queuedMatch, setQueuedMatch] = useState<MatchDetails | null>(null);
  const router = useRouter();

  if (error === 'not-configured') return <ConnectNotice />;
  if (error) return <Empty>{error}</Empty>;
  if (!data) return <Spinner />;
  const event = data.events.find((e) => e.id === eventId);
  if (!event) return <Empty>Event not found.</Empty>;
  const isDirector = !!staff.data;

  const all = data.matches.filter((m) => m.event_id === eventId);
  const matches = all.filter(isPlayable);
  const teams = data.teams.filter((t) => t.event_id === eventId && !t.withdrawn_at);
  const teamName = (teamId: string) => data.teams.find((t) => t.id === teamId)?.name ?? '';
  const standings = data.standings.filter((s) => s.event_id === eventId);
  const pools = [...new Set(standings.map((s) => s.pool))].sort((a, b) => a - b);
  const bracket = all.filter((m) => m.stage === 'bracket');
  const poolMatches = all
    .filter((m) => m.stage === 'pool')
    .sort((a, b) => a.pool - b.pool || a.round - b.round || a.position - b.position);
  const queue = data.queue.filter((q) => q.event_id === eventId);
  const queueById = new Map(queue.map((q) => [q.match_id, q]));
  // Marked in each pool's standings: the places that go to the bracket outright.
  const seeds = event.format === 'pools_to_bracket' ? bracketSeeds(event) : 0;
  const advance = Math.floor(seeds / Math.max(1, pools.length));
  const swiss = event.pool_play === 'swiss';
  const swissRound = Math.max(0, ...poolMatches.map((m) => m.round));
  const onCourt = data.courts.filter((c) => c.event_id === eventId && c.match_id);

  // Where the division is.
  const poolLeft = poolMatches.filter((m) => m.status !== 'completed' && m.status !== 'cancelled');
  const poolUnstarted = poolLeft.filter((m) => m.status === 'waiting' || m.status === 'queued');
  const finished = matches.length > 0 && matches.every((m) => m.status === 'completed');
  // A finished single-pool round robin gives medals by final standings.
  const byRank = (rank: number) => standings.find((s) => s.pool_rank === rank)?.team_id ?? null;
  const medals =
    podium(bracket) ??
    (event.format === 'round_robin' && finished && pools.length === 1
      ? {
          gold: byRank(1),
          silver: byRank(2),
          bronze: [byRank(3)].filter((t): t is string => !!t),
        }
      : null);
  const bracketNotStarted =
    bracket.length > 0 &&
    !bracket.some((m) => isPlayable(m) && (m.status === 'assigned' || m.status === 'in_progress' || m.status === 'completed'));
  const held = bracket.some((m) => m.on_hold && (m.status === 'waiting' || m.status === 'queued'));
  const seeded = event.format !== 'pools_to_bracket' || !!event.playoffs_seeded_at;
  // Pool play is over and waits for the director to review and finalize it.
  const reviewing = event.format === 'pools_to_bracket' && poolMatches.length > 0 && poolLeft.length === 0 && !event.pools_finalized_at;
  const stage =
    all.length === 0
      ? 'Not scheduled'
      : !event.started_at
        ? 'Schedule built'
        : medals || finished
        ? 'Complete'
        : poolLeft.length > 0
          ? 'Pool play'
          : reviewing
            ? 'Reviewing pool play'
            : held
            ? 'Seeds under review'
            : 'Bracket';

  const state = divisionState(event, all);
  // Directors open a match from the bracket or the Matches tab: fix it if it's
  // finished, score it if it's on a court, send it out or hold it if it's queued.
  const openMatch = (m: MatchDetails) => {
    // A team match opens its own page: its games, lineups and scores.
    if (isTeamMatch(m)) return router.push(`/t/${id}/matches/${m.id}`);
    if (m.status === 'completed') return setScore(correctionTarget(m, data.matches));
    if (m.status === 'queued') return setQueuedMatch(m);
    const court = data.courts.find((c) => c.match_id === m.id);
    if (!court) return;
    setScore({
      matchId: m.id,
      team1: m.team1_name,
      team2: m.team2_name,
      rules: rulesOf(m),
      mode: 'report',
      onMore: () => (setScore(null), setCourtActions(court)),
    });
  };
  const teamPlay = event.team_games.length > 0;
  const onOpen = isDirector || teamPlay ? openMatch : undefined;
  // What can still be backed out of. A bracket can be reset until its second round starts.
  const open = !!event.started_at && !event.finalized_at;
  const canUnstart = open && !all.some((m) => m.status === 'completed' && wasPlayed(m));
  const canResume = open && !event.pools_finalized_at && (poolMatches.some((m) => m.status === 'cancelled') || event.rounds_before_end !== null);
  const bracketPlayed = bracket.filter(wasPlayed);
  const firstWave = Math.min(...bracket.filter((m) => !m.is_bye && !m.team1_bye && !m.team2_bye).map((m) => m.wave));
  const pastFirstRound = bracketPlayed.some((m) => m.wave > firstWave);
  const canReset = open && bracket.length > 0 && !pastFirstRound && (event.format === 'single_elim' || !!event.pools_finalized_at);
  const canChangePools = open && event.format !== 'single_elim' && poolMatches.length > 0 && !event.pools_finalized_at;
  const grace = data.tournament.checkin_grace_minutes;
  const forfeitAt = event.started_at && grace !== null ? new Date(event.started_at).getTime() + grace * 60_000 : null;
  const absent = teams.filter((t) => !t.checked_in_at && !t.no_show_at);
  const noShows = teams.filter((t) => t.no_show_at);

  const played = matches.filter((m) => m.status === 'completed').length;
  const lengths = matches
    .filter((m) => m.status === 'completed' && m.started_at && m.completed_at && !m.forfeit)
    .map((m) => (new Date(m.completed_at!).getTime() - new Date(m.started_at!).getTime()) / 60_000);
  const avgLength = lengths.length ? Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length) : null;
  const ready = queue.filter((q) => !q.blocked_reason).length;

  const tabs: [Tab, string][] = [
    ...(pools.length ? ([['standings', 'Standings']] as [Tab, string][]) : []),
    ...(bracket.length ? ([['bracket', 'Bracket']] as [Tab, string][]) : []),
    ['matches', `Matches ${matches.length ? `${played}/${matches.length}` : ''}`.trim()],
    ['teams', `Teams ${teams.length}`],
    ...(isDirector && all.length > 0 ? ([['queue', `${state === 'not_started' ? 'Order' : 'Queue'} ${queue.length}`]] as [Tab, string][]) : []),
  ];
  const defaultTab: Tab =
    all.length === 0
      ? 'teams'
      : isDirector && state === 'not_started'
        ? 'queue'
      : bracket.length && (poolLeft.length === 0 || !pools.length)
        ? 'bracket'
        : pools.length
          ? 'standings'
          : 'matches';
  const active = tab && tabs.some(([k]) => k === tab) ? tab : defaultTab;

  const pick = (teamId: string) => {
    if (!picked) return setPicked(teamId);
    if (picked === teamId) return setPicked(null);
    const [a, b] = [picked, teamId];
    setPicked(null);
    control.run(() => swapBracketTeams(eventId, a, b), reload);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <DivisionStatus state={state} startedAt={event.started_at} timeZone={data.tournament.time_zone} />
            {state === 'live' && (
              <Badge tone={stage === 'Seeds under review' ? 'called' : 'neutral'}>
                {stage === 'Pool play' && swiss ? 'Swiss rounds' : stage}
              </Badge>
            )}
            {state === 'not_started' && all.length > 0 && <Badge>Schedule built</Badge>}
            {onCourt.length > 0 && <Badge tone="live">{onCourt.length} on court</Badge>}
          </div>
          <h2 className="mt-2 text-3xl sm:text-5xl">{event.name}</h2>
          <p className="text-muted">
            {describeDivision(event)} · {formatSummary(event)}
          </p>
          {/* The start time: players see it once the director publishes times; directors see the plan before that. */}
          {!event.started_at && event.not_before && (data.tournament.times_published_at || isDirector) && (
            <p className="mt-1 font-semibold">
              Starts {dayHeading(toZonedInput(event.not_before, data.tournament.time_zone).slice(0, 10))} at{' '}
              {formatTime(event.not_before, data.tournament.time_zone)}
              {!data.tournament.times_published_at && <span className="font-normal text-muted"> · not published to players yet</span>}
            </p>
          )}
        </div>
        {isDirector && (
          <div className="flex flex-wrap items-center gap-4">
            {data.tournament.status === 'live' && !event.finalized_at && (
              <AlertButton tournament={data.tournament} events={data.events} division={event} onSent={reload} />
            )}
            <a href={`/print/${id}?event=${eventId}`} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-muted underline hover:text-text">
              Print sheets
            </a>
            <Link href={`/t/${id}/setup?step=divisions`} className="text-sm font-medium text-muted underline hover:text-text">
              Division settings
            </Link>
          </div>
        )}
      </div>

      <StageTrack event={event} pools={pools.length > 0} stage={stage} />

      {state === 'not_started' &&
        (isDirector ? (
          <>
          <DivisionPrep
            event={event}
            teams={teams}
            matches={all}
            onEditOrder={() => {
              setTab('queue');
              document.getElementById('division-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            onChanged={reload}
          />
          <StartDivision
            built={all.length > 0}
            eventId={event.id}
            eventName={event.name}
            teams={teams.length}
            teamsReady={teams.filter((t) => t.checked_in_at).length}
            graceMinutes={grace}
            simple={!usesCheckin(data.tournament)}
            scheduledFor={event.not_before}
            timeZone={data.tournament.time_zone}
            onStarted={reload}
          />
          </>
        ) : (
          <p className="text-muted">This division hasn’t started yet. Matches go on court once the director starts it.</p>
        ))}

      {isDirector && (state === 'finished' || state === 'final') && (
        <FinalizeDivision tournament={data.tournament} event={event} matches={all} onChanged={reload} />
      )}

      {/* Players on phones skip the numbers: standings and matches come straight after the title. */}
      <dl className={`grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 ${isDirector ? '' : 'max-sm:hidden'}`}>
        <Tile label="Teams" value={teams.length} />
        <Tile
          label="Played"
          value={matches.length ? `${played}/${matches.length}` : '—'}
          bar={matches.length ? played / matches.length : 0}
        />
        <Tile label="On court" value={onCourt.length} tone="text-live" />
        <Tile label="Next up" value={ready} />
        <Tile label="Avg match" value={avgLength !== null ? `${avgLength}m` : '—'} />
        <Tile label={event.format === 'round_robin' ? 'Format' : 'Bracket'} value={formatShort(event, matches)} small />
      </dl>

      {state === 'not_started' && all.length === 0 && <SchedulePreview event={event} teams={teams} director={isDirector} />}

      {medals && (
        <section>
          <h3 className="mb-3 text-3xl">Medals</h3>
          <Podium result={medals} teamName={teamName} tournamentId={id} />
        </section>
      )}


      {state === 'live' && (absent.length > 0 || noShows.length > 0) && (
        <Card className="flex flex-col gap-1 p-4">
          {absent.length > 0 && (
            <p>
              <strong>Not checked in:</strong> {absent.map((t) => t.name).join(', ')}.{' '}
              {forfeitAt !== null &&
                (forfeitAt > now
                  ? `Unless they check in by ${formatTime(new Date(forfeitAt).toISOString(), data.tournament.time_zone)}, they forfeit their matches.`
                  : 'Their matches are being forfeited.')}
            </p>
          )}
          {noShows.length > 0 && (
            <p className="text-late">
              <strong>Missed check-in:</strong> {noShows.map((t) => t.name).join(', ')}. Their matches are forfeited until they
              check in.
            </p>
          )}
        </Card>
      )}

      {isDirector && state === 'live' && reviewing && (
        <Card className="flex flex-col gap-3 border-2 border-called p-4">
          <div>
            <p className="font-semibold">Pool play is done</p>
            <p className="text-muted">
              Check the scores and standings; to fix a score, click the match under Matches. Then finalize pool play to seed the
              bracket. You can still arrange the seeds before you start it.
            </p>
          </div>
          <Button
            variant="primary"
            className="self-start"
            disabled={control.busy}
            onClick={() =>
              confirm('Finalize pool play? The bracket is seeded from these standings.') && control.run(() => finalizePoolPlay(eventId), reload)
            }
          >
            Finalize pool play
          </Button>
          <ErrorText>{control.error}</ErrorText>
        </Card>
      )}

      {isDirector && !medals && state === 'live' && (poolUnstarted.length > 0 || (bracketNotStarted && seeded) || held) && (
        <Card className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-auto text-sm font-semibold tracking-widest text-muted uppercase">Division controls</span>
            {poolUnstarted.length > 0 && (
              <Button
                size="sm"
                disabled={control.busy}
                onClick={() => {
                  const msg =
                    `End pool play now? ${poolUnstarted.length} unplayed pool match${poolUnstarted.length === 1 ? '' : 'es'} will be cancelled. ` +
                    `Standings use win percentage over the matches played.` +
                    (poolLeft.length > poolUnstarted.length ? ' Matches on court now finish first.' : '') +
                    (swiss ? ' No more Swiss rounds are drawn.' : '') +
                    (event.format === 'pools_to_bracket' ? ' Then you review the results and finalize pool play to seed the bracket.' : '');
                  if (confirm(msg)) control.run(() => endPoolPlay(eventId), reload);
                }}
              >
                End pool play
              </Button>
            )}
            {bracketNotStarted && seeded && (
              <Button
                size="sm"
                variant={arranging ? 'primary' : 'secondary'}
                onClick={() => (setArranging(!arranging), setPicked(null))}
              >
                {arranging ? 'Done arranging' : 'Arrange seeds'}
              </Button>
            )}
            {held && (
              <Button
                size="sm"
                variant="primary"
                disabled={control.busy}
                onClick={() =>
                  control.run(
                    () => startBracket(eventId),
                    () => (setArranging(false), reload()),
                  )
                }
              >
                <Icon name="play" /> Start bracket
              </Button>
            )}
          </div>
          {held && !arranging && (
            <p className="text-sm text-called">
              The bracket is held so you can check the seeds. Arrange them if needed, then start it.
            </p>
          )}
          {arranging && (
            <p className="text-sm text-info">
              {picked
                ? `Now click the team to swap with ${teamName(picked)}.`
                : 'Click a team, then another, to swap their places in the bracket.'}
            </p>
          )}
          <ErrorText>{control.error}</ErrorText>
        </Card>
      )}

      {isDirector && (canUnstart || canResume || canReset || (open && pastFirstRound)) && (
        <Card className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-auto text-sm font-semibold tracking-widest text-muted uppercase">Undo</span>
            {canUnstart && (
              <Button
                size="sm"
                disabled={undo.busy}
                onClick={() =>
                  confirm(
                    `Undo starting ${event.name}? Its schedule is cleared${onCourt.length ? ` and ${onCourt.length} match${onCourt.length === 1 ? '' : 'es'} on court ${onCourt.length === 1 ? 'is' : 'are'} called off` : ''}. You can change teams and format, and start it again.`,
                  ) && undo.run(() => clearMatches(eventId), reload)
                }
              >
                Undo start
              </Button>
            )}
            {canResume && (
              <Button size="sm" disabled={undo.busy} onClick={() => undo.run(() => resumePoolPlay(eventId), reload)}>
                Resume pool play
              </Button>
            )}
            {canReset && (
              <Button
                size="sm"
                variant="danger"
                disabled={undo.busy}
                onClick={() =>
                  confirm(
                    `Reset the bracket?${bracketPlayed.length ? ` ${bracketPlayed.length} match${bracketPlayed.length === 1 ? '' : 'es'} played or on court ${bracketPlayed.length === 1 ? 'is' : 'are'} discarded${data.tournament.simple ? '' : ', and players on court get a text'}.` : ''} ` +
                      (event.format === 'single_elim'
                        ? 'It’s built again from the current seeds, and held until you start it.'
                        : 'You go back to reviewing pool play, and seed it again when you finalize.'),
                  ) && undo.run(() => resetBracket(eventId), () => (setArranging(false), reload()))
                }
              >
                Reset bracket
              </Button>
            )}
          </div>
          {pastFirstRound && (
            <p className="text-sm text-muted">The second round has started, so the bracket stands. Scores can still be fixed from Matches.</p>
          )}
          <ErrorText>{undo.error}</ErrorText>
        </Card>
      )}

      {onCourt.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {onCourt.map((c) => (
            <div key={c.court_id} className="flex items-center gap-2 rounded-full bg-surface-2 py-1 pr-1 pl-3 text-sm">
              <span className="font-display font-bold uppercase">{c.court_name}</span>
              <span className="text-muted">
                {c.team1_name} v {c.team2_name}
              </span>
              {c.stream_url ? <WatchChip url={c.stream_url} /> : <span className="w-1" />}
            </div>
          ))}
        </div>
      )}

      {all.length === 0 && state !== 'not_started' && <Empty>The schedule for this event hasn’t been built yet.</Empty>}
      <>
        <div id="division-tabs" className="flex scroll-mt-4 gap-1 overflow-x-auto rounded-lg bg-surface-2 p-1" role="tablist">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={active === key}
              onClick={() => setTab(key)}
              className={`flex-1 rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap ${
                active === key ? 'bg-surface shadow-sm' : 'text-muted hover:text-text'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {swiss && (active === 'standings' || active === 'matches') && (
          <p className="text-muted">
            Swiss round {swissRound} of {event.max_rounds}.
            {swissRound < (event.max_rounds ?? 0) ? ' The next round is drawn from the standings when this one finishes.' : ''}
          </p>
        )}

        {active === 'standings' && (
          <section>
            <div className="grid gap-4 lg:grid-cols-2">
              {pools.map((pool) => (
                <div key={pool}>
                  {pools.length > 1 && <h4 className="mb-2 font-display text-xl font-bold uppercase">{poolName(pool)}</h4>}
                  <StandingsTable rows={standings.filter((s) => s.pool === pool)} tournamentId={id} advance={advance} teamPlay={teamPlay} />
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">
              {seeds > 0 ? `${advanceRule(pools.length, seeds)} ` : ''}
              Ranked by win percentage, then head-to-head, point differential and points scored.
            </p>
          </section>
        )}

        {active === 'bracket' && (
          <section>
            {event.format === 'pools_to_bracket' && !event.playoffs_seeded_at && (
              <p className="mb-3 text-sm text-muted">Seeds are filled in when pool play finishes.</p>
            )}
            {isDirector && !arranging && <p className="mb-3 text-sm text-muted">Click a match to score or change it.</p>}
            <Bracket matches={bracket} picking={arranging ? { pickedTeamId: picked, onPick: pick } : undefined} onOpen={onOpen} />
          </section>
        )}

        {active === 'matches' && <ErrorText>{undo.error}</ErrorText>}
        {active === 'matches' && (
          <section className="grid gap-4 lg:grid-cols-2">
            {pools.map((pool) => (
              <MatchList
                key={pool}
                title={pools.length > 1 ? poolName(pool) : swiss ? 'Swiss rounds' : 'Pool play'}
                matches={poolMatches.filter((m) => m.pool === pool && (isPlayable(m) || (isDirector && m.status === 'cancelled')))}
                queueById={queueById}
                timeZone={data.tournament.time_zone}
                onOpen={onOpen}
                onCancel={isDirector && canChangePools ? (m) => undo.run(() => cancelMatch(m.id), reload) : undefined}
                onRestore={isDirector && !event.finalized_at ? (m) => undo.run(() => reopenMatch(m.id), reload) : undefined}
              />
            ))}
            {bracket.some(isPlayable) && (
              <MatchList
                title="Bracket"
                matches={bracket.filter(isPlayable).sort((a, b) => Number(a.queue_seq) - Number(b.queue_seq))}
                queueById={queueById}
                timeZone={data.tournament.time_zone}
                onOpen={onOpen}
              />
            )}
          </section>
        )}

        {active === 'teams' && (
          <>
            {isDirector && canChangePools && (
              <PoolChanges eventId={eventId} poolCount={event.pool_count} teams={teams} onChanged={reload} />
            )}
            {teamPlay ? (
              <RosterList tournamentId={id} teams={teams} roster={data.roster} director={isDirector} locked={all.length > 0} onChanged={reload} />
            ) : (
              <TeamList tournamentId={id} eventId={eventId} teams={teams} director={isDirector} started={!!event.started_at} onChanged={reload} />
            )}
          </>
        )}

        {active === 'queue' && isDirector && (
          <QueuePanel queue={queue} staff now={now} beforeStart={state === 'not_started'} onChanged={reload} />
        )}
      </>
      <ScoreDialog target={score} onClose={() => setScore(null)} onDone={reload} />
      <MatchActionsDialog court={courtActions} courts={data.courts} onClose={() => setCourtActions(null)} onDone={reload} />
      <QueuedMatchDialog
        match={queuedMatch}
        courts={data.courts}
        onScore={(m) => {
          setQueuedMatch(null);
          setScore({ matchId: m.id, team1: m.team1_name, team2: m.team2_name, rules: rulesOf(m), mode: 'report' });
        }}
        onClose={() => setQueuedMatch(null)}
        onDone={reload}
      />
    </div>
  );
}

/** Directors change who plays where once pool play is under way: late entries, moves and swaps. */
function PoolChanges({
  eventId,
  poolCount,
  teams,
  onChanged,
}: {
  eventId: string;
  poolCount: number;
  teams: Team[];
  onChanged: () => void;
}) {
  const [team, setTeam] = useState('');
  const [pool, setPool] = useState('1');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const { busy, error, run } = useAction();
  const placedOptions = teams
    .filter((t) => t.pool)
    .map((t) => (
      <option key={t.id} value={t.id}>
        {t.name} ({poolName(t.pool!)})
      </option>
    ));
  const movable = poolCount > 1 ? teams : teams.filter((t) => !t.pool);
  return (
    <Card className="mb-3 flex flex-col gap-4 p-4">
      <div className="flex flex-col gap-2">
        <h3 className="text-lg">{poolCount > 1 ? 'Add a team or move it to a pool' : 'Add a late team'}</h3>
        <p className="text-sm text-muted">
          It gets a match against each team in the pool, after what’s scheduled. Add new teams in Division settings first. A team that’s
          already played can’t move.
        </p>
        <div className="flex flex-wrap gap-2">
          <Select className="min-w-48 flex-1" aria-label="Team" value={team} onChange={(e) => setTeam(e.target.value)}>
            <option value="">Choose a team…</option>
            {movable.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.pool ? ` (${poolName(t.pool)})` : ' (not scheduled)'}
              </option>
            ))}
          </Select>
          {poolCount > 1 && (
            <Select aria-label="Pool" value={pool} onChange={(e) => setPool(e.target.value)}>
              {Array.from({ length: poolCount }, (_, i) => (
                <option key={i} value={i + 1}>
                  {poolName(i + 1)}
                </option>
              ))}
            </Select>
          )}
          <Button disabled={busy || !team} onClick={() => run(() => placeTeamInPool(team, Number(pool)), () => (setTeam(''), onChanged()))}>
            Put in pool
          </Button>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-lg">Swap two teams’ places</h3>
        <p className="text-sm text-muted">They trade pools and schedules. Neither can have played yet.</p>
        <div className="flex flex-wrap gap-2">
          <Select className="min-w-48 flex-1" aria-label="First team" value={a} onChange={(e) => setA(e.target.value)}>
            <option value="">First team…</option>
            {placedOptions}
          </Select>
          <Select className="min-w-48 flex-1" aria-label="Second team" value={b} onChange={(e) => setB(e.target.value)}>
            <option value="">Second team…</option>
            {placedOptions}
          </Select>
          <Button disabled={busy || !a || !b || a === b} onClick={() => run(() => swapPoolTeams(eventId, a, b), () => (setA(''), setB(''), onChanged()))}>
            Swap
          </Button>
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

/** The division's teams and whether they're here; directors also see the players and their ratings. */
function TeamList({
  tournamentId,
  eventId,
  teams,
  director,
  started,
  onChanged,
}: {
  tournamentId: string;
  eventId: string;
  teams: Team[];
  director: boolean;
  started: boolean;
  onChanged: () => void;
}) {
  const bringBack = useAction();
  const roster = useLoad(
    () => (director ? getTeamRoster(tournamentId) : Promise.resolve([])),
    [tournamentId, director, teams.length],
  );
  const players = new Map((roster.data ?? []).filter((r) => r.event_id === eventId).map((r) => [r.team_id, r.players]));
  if (teams.length === 0) return <Empty>No teams yet.</Empty>;
  const sorted = [...teams].sort((a, b) => (a.seed ?? 999) - (b.seed ?? 999) || a.name.localeCompare(b.name));
  return (
    <section className="flex flex-col gap-2">
      <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-surface">
        {sorted.map((t) => (
          <li key={t.id} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-4 py-3">
            <div className="min-w-0">
              <Link
                href={`/t/${tournamentId}/teams/${t.id}`}
                className="text-lg font-semibold underline-offset-4 hover:underline"
              >
                {t.name}
              </Link>
              <p className="text-sm text-muted">
                {[t.seed ? `Seed ${t.seed}` : '', t.pool ? poolName(t.pool) : ''].filter(Boolean).join(' · ')}
              </p>
              {director &&
                players.get(t.id)?.map((p) => (
                  <p key={p.player_id} className="text-sm">
                    {p.first_name} {p.last_name}
                    <span className="text-muted">
                      {p.dupr_doubles != null
                        ? ` · ${Number(p.dupr_doubles).toFixed(2)}`
                        : p.self_rating != null
                          ? ` · ${Number(p.self_rating).toFixed(1)} self`
                          : ''}
                      {p.dupr_id ? ` · ${p.dupr_id}` : ''}
                    </span>
                  </p>
                ))}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {t.no_show_at ? (
                <Badge tone="late">Missed check-in</Badge>
              ) : t.checked_in_at ? (
                <Badge tone="live">Here</Badge>
              ) : (
                <Badge tone={started ? 'called' : 'neutral'}>Not here</Badge>
              )}
              {director && t.no_show_at && (
                <Button size="sm" disabled={bringBack.busy} onClick={() => bringBack.run(() => reinstateTeam(t.id), onChanged)}>
                  Give more time
                </Button>
              )}
              {director && (
                <Link
                  href={`/t/${tournamentId}/players?q=${encodeURIComponent(t.name)}`}
                  className="text-sm font-medium text-muted underline hover:text-text"
                >
                  Manage
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
      <ErrorText>{bringBack.error}</ErrorText>
    </section>
  );
}

function MatchList({
  title,
  matches,
  queueById,
  timeZone,
  onOpen,
  onCancel,
  onRestore,
}: {
  title: string;
  matches: MatchDetails[];
  queueById: Map<string, QueueRow>;
  timeZone: string;
  /** Directors: open a match to score or change it. */
  onOpen?: (m: MatchDetails) => void;
  /** Directors: take an unplayed pool match off the schedule. */
  onCancel?: (m: MatchDetails) => void;
  /** Directors: bring a cancelled one back. */
  onRestore?: (m: MatchDetails) => void;
}) {
  return (
    <div className="divide-y divide-border rounded-xl border border-border bg-surface">
      <h4 className="px-3 py-2 font-display text-lg font-bold uppercase">{title}</h4>
      {matches.map((m) => {
        // A team match has its own page (games, lineups, and staff tools there).
        const teamPage = isTeamMatch(m) && !m.is_bye && m.status !== 'cancelled';
        const opens = !teamPage && onOpen && m.status !== 'waiting' && m.status !== 'cancelled';
        const row = <MatchRow match={m} queueRow={queueById.get(m.id)} timeZone={timeZone} showStream={!opens && !teamPage} />;
        const cancels = onCancel && m.stage === 'pool' && (m.status === 'waiting' || m.status === 'queued');
        const restores = onRestore && m.status === 'cancelled';
        return (
          <div key={m.id}>
            {teamPage ? (
              <Link href={`/t/${m.tournament_id}/matches/${m.id}`} className="block hover:bg-surface-2">
                {row}
              </Link>
            ) : opens ? (
              <button type="button" title="Score or change this match" className="block w-full text-left hover:bg-surface-2" onClick={() => onOpen(m)}>
                {row}
              </button>
            ) : (
              row
            )}
            {(cancels || restores) && (
              <div className="flex justify-end px-3 pb-2">
                {restores ? (
                  <Button size="sm" variant="ghost" onClick={() => onRestore(m)}>
                    Restore
                  </Button>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => confirm('Cancel this match? It won’t be played or count in the standings. You can restore it.') && onCancel?.(m)}>
                    Cancel match
                  </Button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function formatShort(
  event: {
    format: string;
    bracket_type: string;
    games_to: number;
    best_of: number;
    point_cap: number | null;
  },
  matches: MatchDetails[],
) {
  if (event.format === 'round_robin') return shortFormat(event);
  const final = matches.find((m) => m.round_key === 'final' || m.round_key === 'grand_final');
  const kind = event.bracket_type === 'medal' ? 'Medal matches' : `${event.bracket_type === 'double' ? 'Double' : 'Single'} elim`;
  return `${kind}${final ? ` · final ${shortFormat(final)}` : ''}`;
}

function Tile({
  label,
  value,
  tone = '',
  bar,
  small,
}: {
  label: string;
  value: number | string;
  tone?: string;
  bar?: number;
  small?: boolean;
}) {
  return (
    <div className="flex flex-col justify-between gap-1 rounded-2xl bg-surface-2 p-3">
      <dt className="text-xs font-semibold tracking-widest text-muted uppercase">{label}</dt>
      <dd className={`tnum font-display leading-none font-bold ${small ? 'text-lg' : 'text-4xl'} ${tone}`}>{value}</dd>
      {bar !== undefined && (
        <div className="mt-1 h-1 overflow-hidden rounded-full bg-border">
          <div className="h-full bg-brand transition-all" style={{ width: `${Math.round(bar * 100)}%` }} />
        </div>
      )}
    </div>
  );
}

/** Teams → order of play → pool play → bracket → complete, with the current step lit. */
function StageTrack({
  event,
  pools,
  stage,
}: {
  event: { format: string; bracket_type: string; pool_play: string };
  pools: boolean;
  stage: string;
}) {
  const bracket =
    event.bracket_type === 'double' ? 'Double-elim bracket' : event.bracket_type === 'medal' ? 'Medal matches' : 'Bracket';
  // Before the start: teams can change, then the schedule is built and its order can be edited.
  const setup = ['Teams', 'Order of play'];
  const steps = [
    ...setup,
    ...(pools || event.format !== 'single_elim' ? [event.pool_play === 'swiss' ? 'Swiss rounds' : 'Pool play'] : []),
    ...(event.format !== 'round_robin' ? [bracket] : []),
    'Complete',
  ];
  const current =
    stage === 'Not scheduled'
      ? 0
      : stage === 'Schedule built'
        ? 1
        : stage === 'Complete'
          ? steps.length - 1
          : stage === 'Pool play'
            ? setup.length
            : steps.length - 2;
  return (
    <ol className="flex items-center gap-2 text-sm">
      {steps.map((s, i) => (
        <li key={s} className={`flex min-w-0 flex-1 items-center gap-2 ${i === current ? 'max-sm:flex-auto max-sm:shrink-0' : ''}`}>
          <span
            className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${
              i < current || stage === 'Complete'
                ? 'bg-brand text-white'
                : i === current
                  ? 'bg-accent text-accent-text'
                  : 'bg-surface-2 text-muted'
            }`}
          >
            {i < current || stage === 'Complete' ? <Icon name="check" className="h-4 w-4" /> : i + 1}
          </span>
          {/* On phones only the current step is named, so five steps fit. */}
          <span className={`leading-tight sm:whitespace-nowrap ${i === current ? 'font-semibold' : 'text-muted max-sm:hidden'}`}>{s}</span>
          {i < steps.length - 1 && <span className="h-px flex-1 bg-border" />}
        </li>
      ))}
    </ol>
  );
}
