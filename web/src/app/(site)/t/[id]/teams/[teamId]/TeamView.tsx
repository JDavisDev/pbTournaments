'use client';

import Link from 'next/link';
import { use, useMemo, useState, type ReactNode } from 'react';
import { Bracket } from '@/components/Bracket';
import { ChampionsTakeover, championsFor, type ChampionsMoment } from '@/components/ChampionsTakeover';
import { ConnectNotice } from '@/components/ConnectNotice';
import { textingAvailable } from '@/lib/config';
import { DemoInbox } from '@/components/DemoTools';
import { Expandable } from '@/components/Expandable';
import { QueueStatus } from '@/components/desk/QueuePanel';
import { MatchRow } from '@/components/MatchRow';
import { StandingsTable } from '@/components/StandingsTable';
import { TeamMatchBoard } from '@/components/TeamMatchBoard';
import { rosterNames } from '@/lib/teamPlay';
import { Icon } from '@/components/Icon';
import { CourtSign, FormatLine, MatchSteps, useMyTeam, useScoreCode } from '@/components/MatchDay';
import { ScoreEntry } from '@/components/ScoreEntry';
import { StreamEmbed } from '@/components/StreamEmbed';
import { Button, Card, Empty, Spinner } from '@/components/ui';
import {
  getCourtBoard,
  getEvents,
  getMatches,
  getMyTeams,
  getQueue,
  getStandings,
  getTeams,
  getTournament,
  reportScore,
  reportScoreByCode,
  saveGameScores,
  getTeamRosters,
} from '@/lib/api';
import { bracketSeeds, formatTime, isPlayable, minutesSince, ordinal, poolName } from '@/lib/format';
import { useLiveTournament, useLoad, useNow, useSession, useStaffAccess } from '@/lib/hooks';
import { rulesOf } from '@/lib/scoring';
import { estimateWait, formatWaitRange } from '@/lib/waitTime';
import type { MatchDetails, QueueRow, ScoreEntryMode, Team } from '@/lib/types';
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
  // Team events show the roster and who plays each game.
  const roster = tournament.team_play ? await getTeamRosters(id) : [];
  return { tournament, events, teams, matches, standings, queue, courts, roster };
}

const statusOrder: Record<MatchDetails['status'], number> = {
  in_progress: 0,
  assigned: 0,
  queued: 1,
  waiting: 2,
  completed: 3,
  cancelled: 4,
};

export function TeamView({ params }: { params: Promise<{ id: string; teamId: string }> }) {
  const { id, teamId } = use(params);
  const { data, error } = useLiveTournament(id, () => load(id));
  const now = useNow();

  if (error === 'not-configured') return <ConnectNotice />;
  if (error) return <Empty>{error}</Empty>;
  if (!data) return <Spinner />;
  const team = data.teams.find((t) => t.id === teamId);
  if (!team) return <Empty>Team not found.</Empty>;
  const event = data.events.find((e) => e.id === team.event_id)!;
  const tz = data.tournament.time_zone;
  const guide = `/t/${id}/events/${event.id}/guide?team=${team.id}`;

  const queueById = new Map(data.queue.map((q) => [q.match_id, q]));
  // Live first, then upcoming in queue order, then results (latest first).
  const mine = data.matches
    .filter((m) => (m.team1_id === teamId || m.team2_id === teamId) && isPlayable(m))
    .sort(
      (a, b) =>
        statusOrder[a.status] - statusOrder[b.status] ||
        (a.status === 'completed'
          ? (b.completed_at ?? '').localeCompare(a.completed_at ?? '')
          : Number(a.queue_seq) - Number(b.queue_seq)),
    );
  const onCourt = mine.find((m) => m.status === 'assigned' || m.status === 'in_progress');
  const next = mine.find((m) => m.status === 'queued');
  const nextQueue = next ? queueById.get(next.id) : undefined;
  const wins = mine.filter((m) => m.status === 'completed' && m.winner_team_id === teamId).length;
  const losses = mine.filter((m) => m.status === 'completed' && m.winner_team_id !== teamId).length;

  // Byes: pool rounds this team sits out.
  const poolMatches = data.matches.filter(
    (m) => m.event_id === event.id && m.stage === 'pool' && m.pool === team.pool && isPlayable(m),
  );
  const rounds = [...new Set(poolMatches.map((m) => m.round))].sort((a, b) => a - b);
  const byes = rounds.filter((r) => !poolMatches.some((m) => m.round === r && (m.team1_id === teamId || m.team2_id === teamId)));

  const standings = data.standings.filter((s) => s.event_id === event.id && s.pool === team.pool);
  const myStanding = standings.find((s) => s.team_id === teamId);
  const bracket = data.matches.filter((m) => m.event_id === event.id && m.stage === 'bracket');
  const myBracket = bracket.filter((m) => m.team1_id === teamId || m.team2_id === teamId);
  const inBracket = myBracket.length > 0;
  const nextBracket = myBracket.find((m) => m.status !== 'completed' && m.status !== 'cancelled');
  const played = mine.filter((m) => m.status === 'completed').length;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-3xl sm:text-4xl">{team.name}</h2>
        <p className="text-muted">
          <Link href={`/t/${id}/events/${event.id}`} className="hover:underline">
            {event.name}
          </Link>
          {team.pool ? ` · ${poolName(team.pool)}` : ''}
          {team.seed ? ` · Seed ${team.seed}` : ''} · {wins}–{losses}
          {myStanding ? ` · ${ordinal(myStanding.pool_rank)} in pool` : ''}
          {event.started_at && (
            <>
              {' · '}
              <Link href={guide} className="underline hover:text-text">
                How it runs
              </Link>
            </>
          )}
        </p>
      </div>

      {/* Before play: what to expect, so the morning announcements can be short. */}
      {!event.started_at && (
        <Link href={guide} className="flex items-center justify-between gap-4 rounded-2xl bg-surface-2 p-5 transition hover:bg-border/60">
          <span>
            <span className="block font-display text-2xl leading-tight font-bold uppercase">How {event.name} runs</span>
            <span className="block text-muted">Format, scoring, your pool and what to expect on match day.</span>
          </span>
          <Icon name="arrow" className="h-7 w-7 shrink-0" />
        </Link>
      )}

      <MatchDayPanel
        tournamentId={id}
        names={{ division: event.name, tournament: data.tournament.name }}
        team={team}
        simple={data.tournament.simple}
        checkin={usesCheckin(data.tournament)}
        scoreEntry={data.tournament.score_entry}
        checkInBy={
          event.started_at && data.tournament.checkin_grace_minutes !== null
            ? formatTime(new Date(new Date(event.started_at).getTime() + data.tournament.checkin_grace_minutes * 60_000).toISOString(), tz)
            : null
        }
        started={!!event.started_at}
        mine={mine}
        onCourt={onCourt}
        next={next}
        nextQueue={nextQueue}
        wait={
          // Only while courts are being filled: paused, nobody can say.
          next && nextQueue && data.tournament.status === 'live' && data.tournament.auto_assign ? (
            <EstimatedWait data={data} matchId={next.id} now={now} />
          ) : undefined
        }
        now={now}
      />

      {event.team_games.length > 0 && <TeamRoster players={data.roster.filter((r) => r.team_id === teamId)} />}

      {/* A team match on court: the games so far and who plays each. */}
      {onCourt && onCourt.team_games.length > 0 && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-2xl">On court now</h3>
            <Link href={`/t/${id}/matches/${onCourt.id}`} className="text-sm font-medium underline">
              Match page
            </Link>
          </div>
          <TeamMatchBoard match={onCourt} names={rosterNames(data.roster)} />
        </section>
      )}

      <Expandable
        id="my-schedule"
        title="Your schedule"
        summary={mine.length ? `${played} of ${mine.length} played` : 'No matches yet'}
        defaultOpen
      >
        {byes.length > 0 && (
          <p className="mb-2 text-sm text-muted">
            Bye in round{byes.length > 1 ? 's' : ''} {byes.join(', ')}.
          </p>
        )}
        {mine.length === 0 ? (
          <Empty>No matches yet.</Empty>
        ) : (
          <div className="-mx-1 divide-y divide-border">
            {mine.map((m) =>
              m.team_games.length > 0 || (m.status === 'completed' && !m.is_bye) ? (
                <Link key={m.id} href={`/t/${id}/matches/${m.id}`} className="block hover:bg-surface-2">
                  <MatchRow match={m} queueRow={queueById.get(m.id)} timeZone={tz} perspectiveTeamId={teamId} showStream={false} />
                </Link>
              ) : (
                <MatchRow key={m.id} match={m} queueRow={queueById.get(m.id)} timeZone={tz} perspectiveTeamId={teamId} />
              ),
            )}
          </div>
        )}
      </Expandable>

      {standings.length > 0 && (
        <Expandable
          id="pool-standings"
          title={`${poolName(team.pool) || 'Pool'} standings`}
          summary={myStanding ? `You’re ${ordinal(myStanding.pool_rank)} of ${standings.length}` : `${standings.length} teams`}
        >
          <StandingsTable
            rows={standings}
            tournamentId={id}
            advance={event.format === 'pools_to_bracket' ? Math.floor(bracketSeeds(event) / event.pool_count) : 0}
            highlightTeamId={teamId}
            teamPlay={event.team_games.length > 0}
          />
        </Expandable>
      )}

      {bracket.length > 0 && (inBracket || event.format === 'single_elim') && (
        <Expandable
          id="bracket"
          title="Bracket"
          summary={nextBracket ? `Your next: ${nextBracket.label}` : inBracket ? 'Your bracket matches are done' : 'The full draw'}
        >
          <Bracket matches={bracket} highlightTeamId={teamId} />
        </Expandable>
      )}
      {data.tournament.is_demo && <DemoInbox tournamentId={id} teamId={teamId} timeZone={tz} />}
    </div>
  );
}

/** A team event's roster: everyone on the team. */
function TeamRoster({ players }: { players: { player_id: string; name: string }[] }) {
  if (players.length === 0) return null;
  return (
    <section aria-label="Roster">
      <h3 className="mb-2 text-sm font-medium text-muted">Roster</h3>
      <ul className="flex flex-wrap gap-2">
        {players.map((p) => (
          <li key={p.player_id} className="rounded-full bg-surface-2 px-3 py-1.5">
            {p.name}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "Estimated wait: about 25 minutes" for a queued match (see lib/waitTime). */
function EstimatedWait({ data, matchId, now }: { data: Awaited<ReturnType<typeof load>>; matchId: string; now: number }) {
  const minute = Math.floor(now / 60_000);
  const wait = useMemo(
    () =>
      estimateWait(
        {
          now: minute * 60_000,
          slotMinutes: data.tournament.match_slot_minutes,
          events: data.events,
          courts: data.courts,
          matches: data.matches,
          queue: data.queue,
        },
        matchId,
      ),
    [data, matchId, minute],
  );
  if (!wait) return null;
  return <p className="text-2xl font-semibold">Estimated wait: {formatWaitRange(wait)}</p>;
}

/** What this team should do right now, in the five match-day steps. */
function MatchDayPanel({
  tournamentId,
  names,
  team,
  mine,
  onCourt,
  next,
  nextQueue,
  wait,
  now,
  started,
  checkInBy,
  simple,
  checkin,
  scoreEntry,
}: {
  tournamentId: string;
  /** For the champions' screen: the division and tournament names. */
  names: { division: string; tournament: string };
  team: Team;
  /** A simple (Basic) tournament: no texts. */
  simple: boolean;
  /** Players check in at the desk (not at a Basic tournament, unless turned on). */
  checkin: boolean;
  /** Who may enter the score of a match on court. */
  scoreEntry: ScoreEntryMode;
  /** The division has started (start_event). */
  started: boolean;
  /** When the team forfeits if it hasn't checked in, as a time; null = no deadline. */
  checkInBy: string | null;
  mine: MatchDetails[];
  onCourt?: MatchDetails;
  next?: MatchDetails;
  nextQueue?: QueueRow;
  /** The estimated wait line, when it can be estimated. */
  wait?: ReactNode;
  now: number;
}) {
  const [myTeam, setMyTeam] = useMyTeam(tournamentId);
  const scoreCode = useScoreCode(onCourt?.id);
  const staff = useStaffAccess(tournamentId);
  const session = useSession();
  // Logged in as one of this team's players: they score from here, unless the
  // tournament keeps scores to its directors.
  const mineTeams = useLoad(() => (session ? getMyTeams(tournamentId) : Promise.resolve([])), [tournamentId, session?.id]);
  const myPlayer = !!mineTeams.data?.includes(team.id) && scoreEntry !== 'staff';
  // Scores go in right here: with the code from the player's text link (it
  // proves they're in the match), logged in as one of its players, as
  // tournament staff, or by anyone when the tournament allows it.
  const save =
    onCourt && scoreCode && scoreEntry !== 'staff'
      ? (games: [number, number][]) => reportScoreByCode(scoreCode, games)
      : onCourt && (staff.role || scoreEntry === 'anyone' || myPlayer)
        ? (games: [number, number][]) => reportScore(onCourt.id, games)
        : null;
  // Winning the final, as one of this team (signed in as a player, from their
  // text's link, or this phone's team): the whole screen is theirs for a moment.
  const [champions, setChampions] = useState<ChampionsMoment | null>(null);
  const ours = myPlayer || !!scoreCode || myTeam === team.id;
  const enterScore =
    save && onCourt
      ? async (games: [number, number][]) => {
          await save(games);
          setChampions(championsFor(onCourt, games, ours ? team.id : null, names));
        }
      : null;
  // Team matches can be saved game by game, signed in (a text's link reports the finished score).
  const saveProgress =
    onCourt?.team_games.length && enterScore && !(scoreCode && scoreEntry !== 'staff')
      ? (games: [number, number][]) => saveGameScores(onCourt.id, games)
      : undefined;
  const allDone = mine.length > 0 && mine.every((m) => m.status === 'completed');
  const step = allDone ? 4 : onCourt ? 2 : !team.checked_in_at ? 0 : 1;
  const capitalized = (text: string) => text.replace(/^./, (c) => c.toUpperCase());

  return (
    <section className="flex flex-col gap-4" aria-label="Your match day">
      {champions && <ChampionsTakeover moment={champions} onClose={() => setChampions(null)} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-3xl">Match day</h3>
        {myTeam === team.id ? (
          <Button size="sm" variant="ghost" onClick={() => setMyTeam(null)}>
            <Icon name="check" /> Saved as my team
          </Button>
        ) : (
          <Button size="sm" onClick={() => setMyTeam(team.id)}>
            This is my team
          </Button>
        )}
      </div>

      {mine.length > 0 && (
        <MatchSteps
          current={step}
          simple={!checkin}
          hints={{
            0: team.checked_in_at
              ? undefined
              : started && checkInBy
                ? `Your division has started. Both players check in at the front desk by ${checkInBy}, or your team forfeits its matches.`
                : started
                  ? 'Your division has started. Both players check in at the front desk now.'
                  : 'At the front desk. Both players check in.',
            1: nextQueue
              ? `You’re number ${nextQueue.queue_rank} in line. ${simple || !textingAvailable ? 'Your court shows here when you’re up.' : 'We’ll text you the court.'}`
              : undefined,
            2: onCourt ? `Go to ${onCourt.court_name} now and play. ${capitalized(onCourt.format_text)}.` : undefined,
          }}
        />
      )}

      {team.no_show_at && (
        <Card className="border-2 border-late p-4">
          <p className="font-semibold text-late">You missed check-in</p>
          <p>Your team’s matches were forfeited. If you’re here now, check in at the front desk: matches no one has played on from come back.</p>
        </Card>
      )}

      {onCourt ? (
        <Card className="flex flex-col gap-4 p-5 text-center">
          <p className="text-lg font-semibold">Your match is on</p>
          <CourtSign name={onCourt.court_name ?? ''} />
          <p className="text-xl">
            <span className="font-semibold">{onCourt.team1_name}</span> <span className="text-muted">vs</span>{' '}
            <span className="font-semibold">{onCourt.team2_name}</span>
          </p>
          <FormatLine text={onCourt.format_text} />
          <p className="text-called">
            Called {minutesSince(onCourt.assigned_at, now)} min ago. Head to the court and start; enter the score
            {enterScore ? ' below' : ''} when you finish.
          </p>
          {enterScore ? (
            <div className="border-t border-border pt-4 text-left">
              <h4 className="text-2xl">Enter the score</h4>
              <p className="mb-3 text-muted">When you finish. Only one player needs to do this.</p>
              <ScoreEntry
                key={onCourt.id}
                team1={onCourt.team1_name ?? ''}
                team2={onCourt.team2_name ?? ''}
                rules={rulesOf(onCourt)}
                initial={onCourt.games}
                onSubmit={enterScore}
                onSaveProgress={saveProgress}
              />
            </div>
          ) : (
            <p className="rounded-xl bg-surface-2 px-4 py-3 text-left">
              <b>To enter the score:</b>{' '}
              {simple || scoreEntry === 'staff' ? (
                'tell the tournament director.'
              ) : session ? (
                'tap the link in the text we sent you, or tell the front desk.'
              ) : (
                <>
                  <Link href={`/profile?mode=login&next=${encodeURIComponent(`/t/${tournamentId}/teams/${team.id}`)}`} className="underline">
                    log in
                  </Link>{' '}
                  to enter it here, tap the link in the text we sent you, or tell the front desk.
                </>
              )}
            </p>
          )}
          {onCourt.court_stream_url && <StreamEmbed url={onCourt.court_stream_url} title={`${onCourt.court_name} live`} />}
        </Card>
      ) : next ? (
        <Card className="flex flex-col gap-2 p-5">
          <p className="text-lg font-semibold">Your next match</p>
          {nextQueue && (
            <p className="font-display text-6xl leading-none font-extrabold uppercase">
              {nextQueue.queue_rank === 1 ? 'You’re next' : `#${nextQueue.queue_rank} in line`}
            </p>
          )}
          {wait}
          <p className="text-xl">
            {next.team1_name} <span className="text-muted">vs</span> {next.team2_name}
          </p>
          <p className="text-muted">{next.label}</p>
          <div className="flex flex-wrap items-center gap-3">
            <FormatLine text={next.format_text} />
            {nextQueue && <QueueStatus row={nextQueue} />}
          </div>
          <p className="text-muted">
            {simple || !textingAvailable
              ? 'Stay nearby. Your court shows here and on the court board when it’s your turn.'
              : 'Stay nearby. We’ll text you the court number when it’s your turn.'}
          </p>
        </Card>
      ) : (
        <Card className="p-5">
          <p className="text-lg">
            {mine.some((m) => m.status === 'waiting')
              ? 'Your next match depends on other results. Check back soon.'
              : allDone
                ? 'All your matches are done. Thanks for playing!'
                : 'Your schedule hasn’t been built yet.'}
          </p>
        </Card>
      )}
    </section>
  );
}
