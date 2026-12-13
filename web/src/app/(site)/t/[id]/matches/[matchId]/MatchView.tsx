'use client';

// One team match: the score game by game, who plays each game, and for staff
// the lineups and scores. Other matches have everything on their row, so this
// page is for team events.
import Link from 'next/link';
import { use, useState } from 'react';
import { ConnectNotice } from '@/components/ConnectNotice';
import { LineupDialog } from '@/components/LineupDialog';
import { ScoreDialog, correctionTarget, type ScoreTarget } from '@/components/desk/ScoreDialog';
import { TeamMatchBoard } from '@/components/TeamMatchBoard';
import { WatchChip } from '@/components/StreamEmbed';
import { Button, Empty, Spinner } from '@/components/ui';
import { getEvents, getMatches, getTeamRosters, getTournament } from '@/lib/api';
import { formatTime, poolName } from '@/lib/format';
import { useLiveTournament, useStaffAccess } from '@/lib/hooks';
import { rulesOf } from '@/lib/scoring';
import { isTeamMatch, rosterNames } from '@/lib/teamPlay';

async function load(id: string) {
  const [tournament, events, matches, roster] = await Promise.all([getTournament(id), getEvents(id), getMatches(id), getTeamRosters(id)]);
  return { tournament, events, matches, roster };
}

export function MatchView({ params }: { params: Promise<{ id: string; matchId: string }> }) {
  const { id, matchId } = use(params);
  const { data, error, reload } = useLiveTournament(id, () => load(id));
  const staff = useStaffAccess(id);
  const [lineupFor, setLineupFor] = useState<1 | 2 | null>(null);
  const [score, setScore] = useState<ScoreTarget | null>(null);

  if (error === 'not-configured') return <ConnectNotice />;
  if (error) return <Empty>{error}</Empty>;
  if (!data) return <Spinner />;
  const m = data.matches.find((x) => x.id === matchId);
  if (!m) return <Empty>Match not found.</Empty>;
  const event = data.events.find((e) => e.id === m.event_id);
  const names = rosterNames(data.roster);
  const tz = data.tournament.time_zone;
  const live = m.status === 'assigned' || m.status === 'in_progress';
  const canEdit = !!staff.monitor && !!m.team1_id && !!m.team2_id && !m.is_bye;
  // Lineups are set by directors (set_lineup); court monitors enter scores.
  const canLineup = !!staff.data && canEdit && m.status !== 'cancelled';

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div>
        <p className="text-muted">
          <Link href={`/t/${id}/events/${m.event_id}`} className="hover:underline">
            {m.event_name}
          </Link>
          {' · '}
          {m.stage === 'pool' && m.pool ? `${poolName(m.pool)} · ` : ''}
          {m.label}
        </p>
        <h2 className="text-3xl sm:text-4xl">
          {m.team1_id ? (
            <Link href={`/t/${id}/teams/${m.team1_id}`} className="hover:underline">
              {m.team1_name}
            </Link>
          ) : (
            m.team1_name
          )}{' '}
          <span className="text-muted">v</span>{' '}
          {m.team2_id ? (
            <Link href={`/t/${id}/teams/${m.team2_id}`} className="hover:underline">
              {m.team2_name}
            </Link>
          ) : (
            m.team2_name
          )}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {m.format_text.replace(/^./, (c) => c.toUpperCase())}.
          {m.status === 'completed' && m.completed_at ? ` Finished ${formatTime(m.completed_at, tz)}.` : ''}
          {m.status === 'queued' ? ' Waiting for a court.' : ''}
          {m.status === 'waiting' ? ' Waiting on earlier results.' : ''}
        </p>
        {live && m.court_stream_url && (
          <div className="mt-2">
            <WatchChip url={m.court_stream_url} label="Watch live" />
          </div>
        )}
      </div>

      {isTeamMatch(m) ? <TeamMatchBoard match={m} names={names} /> : <Empty>This isn’t a team match.</Empty>}

      {isTeamMatch(m) && canEdit && (
        <div className="flex flex-wrap gap-2">
          {live && (
            <Button
              variant="primary"
              onClick={() =>
                setScore({ matchId: m.id, team1: m.team1_name, team2: m.team2_name, rules: rulesOf(m), games: m.games, mode: 'report' })
              }
            >
              {m.games?.length ? 'Update scores' : 'Enter scores'}
            </Button>
          )}
          {m.status === 'completed' && !event?.finalized_at && (
            <Button onClick={() => setScore(correctionTarget(m, data.matches))}>Correct score</Button>
          )}
          {canLineup && (
            <>
              <Button onClick={() => setLineupFor(1)}>{m.team1_name} lineup</Button>
              <Button onClick={() => setLineupFor(2)}>{m.team2_name} lineup</Button>
            </>
          )}
        </div>
      )}
      {isTeamMatch(m) && canEdit && live && (
        <p className="text-sm text-muted">
          Save each game as it finishes and everyone following along sees it. Once the games decide the match, it finishes and the
          court goes to the next match.
        </p>
      )}

      <LineupDialog match={m} slot={lineupFor} roster={data.roster} onClose={() => setLineupFor(null)} onDone={reload} />
      <ScoreDialog target={score} onClose={() => setScore(null)} onDone={reload} />
    </div>
  );
}
