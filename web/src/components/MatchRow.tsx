import { formatScore, formatTime } from '@/lib/format';
import { isTeamMatch, teamGameShort } from '@/lib/teamPlay';
import type { MatchDetails, QueueRow } from '@/lib/types';
import { QueueStatus } from './desk/QueuePanel';
import { MatchTags } from './MatchTag';
import { Rolling } from './Motion';
import { WatchChip } from './StreamEmbed';
import { Badge } from './ui';

/** One match with whatever matters for its state: score, court, or place in line. */
export function MatchRow({
  match: m,
  queueRow,
  timeZone,
  perspectiveTeamId,
  showEvent = false,
  showStream = true,
}: {
  match: MatchDetails;
  queueRow?: QueueRow;
  timeZone: string;
  perspectiveTeamId?: string;
  showEvent?: boolean;
  /** Off when the row sits inside a button (a link can't go in one). */
  showStream?: boolean;
}) {
  const won = perspectiveTeamId && m.winner_team_id ? m.winner_team_id === perspectiveTeamId : null;
  return (
    <div className="flex items-start justify-between gap-3 px-3 py-2.5">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-xs">
          <MatchTags stage={m.stage} roundKey={m.round_key} championship={queueRow?.championship} />
          <p className="truncate text-muted">
            {showEvent ? `${m.event_name} · ` : ''}
            {m.label}
          </p>
        </div>
        <p className="text-sm">
          <span className={m.winner_team_id === m.team1_id ? 'font-semibold' : ''}>{m.team1_name}</span>
          <span className="text-muted"> v </span>
          <span className={m.winner_team_id === m.team2_id ? 'font-semibold' : ''}>{m.team2_name}</span>
        </p>
        {isTeamMatch(m) && !!m.games?.length && <TeamGamesLine match={m} />}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 text-right">
        {m.status === 'completed' ? (
          <>
            {won !== null && <Badge tone={won ? 'live' : 'neutral'}>{won ? 'Won' : 'Lost'}</Badge>}
            <span className="tnum text-sm">
              <Rolling value={formatScore(m)} />
            </span>
            <span className="text-xs text-muted">{formatTime(m.completed_at, timeZone)}</span>
          </>
        ) : m.status === 'in_progress' || m.status === 'assigned' ? (
          <>
            {isTeamMatch(m) && !!m.games?.length && (
              <span className="tnum text-sm font-semibold">
                <Rolling value={formatScore(m)} />
              </span>
            )}
            {m.status === 'in_progress' ? (
              <Badge tone="live">Playing · {m.court_name}</Badge>
            ) : (
              <Badge tone="called">Go to {m.court_name}</Badge>
            )}
            {showStream && m.court_stream_url && <WatchChip url={m.court_stream_url} label="Live" size="sm" />}
          </>
        ) : m.status === 'cancelled' ? (
          <Badge>Cancelled</Badge>
        ) : queueRow ? (
          <>
            <span className="text-xs text-muted">#{queueRow.queue_rank} in line</span>
            <QueueStatus row={queueRow} />
          </>
        ) : (
          <Badge>Waiting on earlier results</Badge>
        )}
      </div>
    </div>
  );
}

/** A team match's games so far: "WD 11–7 · MD 9–11 · MX1 11–5", team 1 first. */
function TeamGamesLine({ match: m }: { match: MatchDetails }) {
  return (
    <p className="tnum mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted">
      {(m.games ?? []).map(([a, b], i) => (
        <span key={i} className="whitespace-nowrap">
          {i < m.team_games.length ? teamGameShort(m.team_games, i) : 'TB'} <Rolling value={`${a}–${b}`} />
        </span>
      ))}
    </p>
  );
}
