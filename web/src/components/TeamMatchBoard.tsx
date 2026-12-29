// A team match at a glance: games won by each team, then each game with who
// played it and its score, the game being played now marked. Used on the
// match's page and the team page. MatchScore is an ordinary match's.
import { currentTeamGame, lineupText, teamGameLabel, teamTally } from '@/lib/teamPlay';
import type { MatchDetails } from '@/lib/types';
import { Badge } from './ui';

export function TeamMatchBoard({ match: m, names }: { match: MatchDetails; names: Map<string, string> }) {
  const { wins, tiebreaker } = teamTally(m);
  const now = currentTeamGame(m);
  const live = m.status === 'in_progress' || m.status === 'assigned';
  const done = m.status === 'completed';
  const rows = m.team_games.length + (m.tiebreaker_to && (tiebreaker || now === m.team_games.length) ? 1 : 0);
  const teams: [string, string | null][] = [
    [m.team1_name, m.team1_id],
    [m.team2_name, m.team2_id],
  ];

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-4 py-5 sm:px-6">
        {teams.map(([name, id], t) => (
          <div key={t} className={`min-w-0 ${t === 1 ? 'order-3 text-right' : ''}`}>
            <p
              className={`font-display text-2xl leading-tight font-bold break-words uppercase sm:text-3xl ${
                done && m.winner_team_id !== id ? 'text-muted' : ''
              }`}
            >
              {name}
            </p>
            {done && m.winner_team_id === id && <Badge tone="live">{m.forfeit ? 'Won by forfeit' : 'Won'}</Badge>}
          </div>
        ))}
        <div className="order-2 text-center">
          <p className="tnum font-display text-5xl leading-none font-extrabold sm:text-6xl">
            {wins[0]}
            <span className="px-1 text-muted">–</span>
            {wins[1]}
          </p>
          <p className="mt-1 text-xs font-medium tracking-wide text-muted uppercase">
            {live ? (m.status === 'assigned' ? `Called · ${m.court_name}` : `Live · ${m.court_name}`) : done ? 'Final' : 'Games'}
          </p>
        </div>
      </div>
      <ol className="border-t border-border">
        {Array.from({ length: rows }, (_, g) => {
          const isTiebreaker = g === m.team_games.length;
          const score = m.games?.[g];
          const playing = live && now === g;
          const lineups: [string | null, string | null] = [
            lineupText(m.lineups, 1, g, names, isTiebreaker ? ', ' : ' & '),
            lineupText(m.lineups, 2, g, names, isTiebreaker ? ', ' : ' & '),
          ];
          return (
            <li
              key={g}
              className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-3 last:border-0 sm:px-6 ${
                playing ? 'bg-live-soft' : ''
              }`}
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {isTiebreaker ? `Tiebreaker · singles to ${m.tiebreaker_to}` : teamGameLabel(m.team_games, g)}
                  {playing && <Badge tone="live">Playing now</Badge>}
                </p>
                {(lineups[0] || lineups[1]) && (
                  <p className="text-sm text-muted">
                    {isTiebreaker ? 'Order: ' : ''}
                    {lineups[0] ?? 'Not set'} <span className="px-1">v</span> {lineups[1] ?? 'Not set'}
                  </p>
                )}
              </div>
              <p className="tnum text-right font-display text-2xl font-bold">
                {score ? (
                  <>
                    <span className={score[0] > score[1] ? '' : 'text-muted'}>{score[0]}</span>
                    <span className="px-1 text-muted">–</span>
                    <span className={score[1] > score[0] ? '' : 'text-muted'}>{score[1]}</span>
                  </>
                ) : (
                  <span className="text-base font-normal text-muted">{done ? '—' : playing ? 'Now' : 'To play'}</span>
                )}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** An ordinary match: both teams and their points in each game. */
export function MatchScore({ match: m }: { match: MatchDetails }) {
  const done = m.status === 'completed';
  const teams: [string, string | null, 0 | 1][] = [
    [m.team1_name, m.team1_id, 0],
    [m.team2_name, m.team2_id, 1],
  ];
  return (
    <div className="divide-y divide-border rounded-2xl border border-border bg-surface">
      {teams.map(([name, id, side]) => {
        const won = done && !!id && m.winner_team_id === id;
        return (
          <div key={side} className="flex items-center gap-4 px-4 py-4 sm:px-6">
            <p className={`min-w-0 flex-1 font-display text-2xl leading-tight font-bold break-words uppercase ${done && !won ? 'text-muted' : ''}`}>
              {name} {won && <Badge tone="live">{m.forfeit ? 'Won by forfeit' : 'Won'}</Badge>}
            </p>
            {m.games?.map((g, i) => (
              <span key={i} className={`tnum w-9 text-right font-display text-3xl font-extrabold ${g[side] < g[side ? 0 : 1] ? 'text-muted' : ''}`}>
                {g[side]}
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}
