'use client';

// The Planner's screens, shared by the tournament Planner (saved divisions)
// and the public one (/planner, nothing saved): the division table with each
// division's format, the summary tiles, and the courts timeline.
import { Fragment, type ReactNode, useState } from 'react';
import { Badge, Card, Check, Empty, Field, Input, Select } from '@/components/ui';
import { advanceRule, formatSummary, formatTime, fromZonedInput, roundRobinName, toZonedInput } from '@/lib/format';
import type { Plan } from '@/lib/planner';
import type { BracketType, EventFormat, PoolPlay } from '@/lib/types';
import { type Draft, formatOf, MIN, medalMatches, teamsOf } from '@/lib/planDraft';

export interface PlanRow {
  id: string;
  name: string;
  draft: Draft;
  /** The schedule is built: the format is set (the bracket size can change until it's seeded). */
  scheduled?: boolean;
  seeded?: boolean;
  /** Tooltip on the Teams box. */
  teamsTitle?: string;
}

/** The plan's day ("2026-12-05") of an instant. */
export const dayKeyIn = (timeZone: string) => (ms: number) => toZonedInput(ms, timeZone).slice(0, 10);

/** Closing time on the day of an instant. */
export const closesAtIn = (timeZone: string, closes: string) => (ms: number) =>
  fromZonedInput(`${dayKeyIn(timeZone)(ms)}T${closes || '23:59'}`, timeZone);

const time = (ms: number | null, timeZone: string) => (ms ? formatTime(new Date(ms).toISOString(), timeZone) : '—');

/** Matches, first match, last match and how busy the courts are. */
export function PlanSummary({ plan, courts, timeZone, closes }: { plan: Plan; courts: number; timeZone: string; closes: string }) {
  const busyMinutes = plan.matches.reduce((sum, m) => sum + (m.end - m.start) / MIN, 0);
  const span = (plan.end - plan.start) / MIN;
  const usage = span > 0 ? Math.round((busyMinutes / (span * courts)) * 100) : 0;
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Tile label="Matches" value={plan.matches.filter((m) => !m.optional).length} />
      <Tile label="First match" value={time(plan.start, timeZone)} />
      <Tile
        label="Last match ends"
        value={time(plan.end, timeZone)}
        tone={plan.end > closesAtIn(timeZone, closes)(plan.end) ? 'text-late' : ''}
      />
      <Tile label="Courts busy" value={`${usage}%`} />
    </dl>
  );
}

function Tile({ label, value, tone = '' }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="rounded-2xl bg-surface-2 p-3">
      <dt className="text-xs font-semibold tracking-widest text-muted uppercase">{label}</dt>
      <dd className={`tnum mt-1 font-display text-3xl leading-none font-bold ${tone}`}>{value}</dd>
    </div>
  );
}

/**
 * One row per division: start, teams and match lengths to edit, and when it
 * plays according to the plan. Format opens the division's format settings.
 * `renderName` replaces the division's name (the public Planner edits it there).
 */
export function DivisionTable({
  rows,
  plan,
  timeZone,
  closes,
  color,
  onChange,
  renderName,
}: {
  rows: PlanRow[];
  plan: Plan;
  timeZone: string;
  closes: string;
  color: Map<string, string>;
  onChange: (id: string, patch: Partial<Draft>) => void;
  renderName?: (row: PlanRow) => ReactNode;
}) {
  // The division whose format settings are open.
  const [open, setOpen] = useState<string | null>(null);
  const closesAt = closesAtIn(timeZone, closes);
  return (
    <div className="overflow-x-auto rounded-2xl border border-border">
      <table className="tnum w-full min-w-[70rem] text-sm">
        <thead>
          <tr className="border-b border-border bg-surface-2 text-left text-xs text-muted">
            <th className="px-3 py-2 font-semibold">Division</th>
            <th className="px-2 py-2 font-semibold">Starts</th>
            <th className="px-2 py-2 font-semibold">Teams</th>
            <th className="px-2 py-2 font-semibold" title="Minutes per pool match, changeover included">Pool min</th>
            <th className="px-2 py-2 font-semibold" title="Minutes per bracket match, changeover included">Bracket min</th>
            <th className="px-2 py-2 font-semibold" title="Minutes for the gold match (the final), changeover included">Gold min</th>
            <th className="px-2 py-2 font-semibold" title="Minutes for the bronze match, changeover included">Bronze min</th>
            <th className="px-2 py-2 text-right font-semibold">Matches</th>
            <th className="px-2 py-2 font-semibold">First match</th>
            <th className="px-2 py-2 font-semibold">Pools done</th>
            <th className="px-3 py-2 font-semibold">Done by</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const { id, name, draft: d } = row;
            const set = (patch: Partial<Draft>) => onChange(id, patch);
            const f = formatOf(d);
            const medals = medalMatches(f);
            const p = plan.divisions.find((x) => x.id === id)!;
            const late = p.end !== null && p.end > closesAt(p.end);
            const isOpen = open === id;
            return (
              <Fragment key={id}>
                <tr className={`border-b border-border ${isOpen ? 'bg-surface-2' : ''}`}>
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-2 font-semibold">
                      <span className="h-3.5 w-3.5 shrink-0 rounded-sm" style={{ background: color.get(id) }} aria-hidden />
                      {renderName ? renderName(row) : name}
                    </span>
                    <span className="mt-1 flex items-center gap-2">
                      <span className="text-xs text-muted">{formatSummary(f)}</span>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={`format-${id}`}
                        onClick={() => setOpen(isOpen ? null : id)}
                        className="shrink-0 rounded-full border border-border px-2.5 py-0.5 text-xs font-medium hover:border-text"
                      >
                        {isOpen ? 'Close' : 'Format'}
                      </button>
                    </span>
                  </td>
                  <td className="px-2 py-2">
                    <Input type="datetime-local" className="h-10 w-52" aria-label={`${name} start`} value={d.start} onChange={(ev) => set({ start: ev.target.value })} />
                  </td>
                  <td className="px-2 py-2">
                    <Input
                      type="number"
                      min={2}
                      className="h-10 w-20"
                      aria-label={`${name} teams`}
                      value={d.teams}
                      title={row.teamsTitle ?? 'Expected teams'}
                      onChange={(ev) => set({ teams: ev.target.value })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <Input type="number" min={5} max={180} className="h-10 w-20" aria-label={`${name} pool match minutes`} value={d.poolMinutes} disabled={f.format === 'single_elim'} onChange={(ev) => set({ poolMinutes: ev.target.value })} />
                  </td>
                  <td className="px-2 py-2">
                    <Input type="number" min={5} max={180} className="h-10 w-20" aria-label={`${name} bracket match minutes`} value={d.bracketMinutes} disabled={f.format === 'round_robin'} onChange={(ev) => set({ bracketMinutes: ev.target.value })} />
                  </td>
                  <td className="px-2 py-2">
                    <Input type="number" min={5} max={180} className="h-10 w-20" aria-label={`${name} gold match minutes`} value={medals.gold ? d.goldMinutes : ''} placeholder="—" disabled={!medals.gold} onChange={(ev) => set({ goldMinutes: ev.target.value })} />
                  </td>
                  <td className="px-2 py-2">
                    <Input type="number" min={5} max={180} className="h-10 w-20" aria-label={`${name} bronze match minutes`} value={medals.bronze ? d.bronzeMinutes : ''} placeholder="—" disabled={!medals.bronze} onChange={(ev) => set({ bronzeMinutes: ev.target.value })} />
                  </td>
                  <td className="px-2 py-2 text-right">{p.matches}</td>
                  <td className="px-2 py-2">
                    {time(p.firstStart, timeZone)}
                    {p.startDelayMinutes > 10 && (
                      <span className="mt-0.5 block">
                        <Badge tone="called">Waits {p.startDelayMinutes} min</Badge>
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-2">{time(p.poolsEnd, timeZone)}</td>
                  <td className={`px-3 py-2 font-semibold ${late ? 'text-late' : ''}`}>
                    {time(p.end, timeZone)}
                    {late && <span className="block text-xs font-normal">after closing</span>}
                  </td>
                </tr>
                {isOpen && (
                  <tr id={`format-${id}`} className="border-b border-border bg-surface-2">
                    <td colSpan={11} className="px-3 pb-4">
                      <FormatSettings
                        draft={d}
                        scheduled={!!row.scheduled}
                        seeded={!!row.seeded}
                        plan={plan}
                        divisionId={id}
                        timeZone={timeZone}
                        onChange={set}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * A division's format, for trying options against the plan: the timeline and
 * finish times update as it changes. Set once the schedule is built, except
 * the bracket size until the bracket is seeded (as in Setup).
 */
function FormatSettings({
  draft: d,
  scheduled,
  seeded,
  plan,
  divisionId,
  timeZone,
  onChange,
}: {
  draft: Draft;
  scheduled: boolean;
  seeded: boolean;
  plan: Plan;
  divisionId: string;
  timeZone: string;
  onChange: (patch: Partial<Draft>) => void;
}) {
  const f = formatOf(d);
  const teams = teamsOf(d);
  const hasPools = f.format !== 'single_elim';
  const hasBracket = f.format !== 'round_robin';
  const swiss = f.pool_play === 'swiss';
  const stage = (s: 'pool' | 'bracket') => {
    const ms = plan.matches.filter((m) => m.divisionId === divisionId && m.stage === s && !m.optional);
    return ms.length ? `${ms.length} matches, done by ${time(Math.max(...ms.map((m) => m.end)), timeZone)}` : null;
  };
  const smallest = Math.floor(teams / f.pool_count);
  const pools =
    f.pool_count === 1
      ? `One pool of ${teams}`
      : `${f.pool_count} pools of ${teams % f.pool_count ? `${smallest}–${smallest + 1}` : smallest}`;
  const poolPlay = stage('pool');
  const bracket = stage('bracket');
  const problems = [
    hasPools && !swiss && smallest < 2 && 'Some pools would have fewer than 2 teams.',
    hasPools && swiss && !f.max_rounds && 'Set how many Swiss rounds.',
    f.bracket_size !== null && f.bracket_size > teams && `Only ${teams} teams: the bracket is planned with ${teams}.`,
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-3">
      {scheduled && (
        <p className="text-sm text-muted">
          The schedule is built, so the format is set{f.format === 'pools_to_bracket' && !seeded ? ' (the bracket size can still change)' : ''}. Clear
          the schedule in Settings to change it.
        </p>
      )}
      <div className="flex flex-wrap items-start gap-3">
        <Field label="Format">
          <Select
            className="h-10"
            value={d.format}
            disabled={scheduled}
            onChange={(ev) => {
              const format = ev.target.value as EventFormat;
              // Medal matches only follow pool play.
              onChange({ format, bracketType: format !== 'pools_to_bracket' && d.bracketType === 'medal' ? 'single' : d.bracketType });
            }}
          >
            <option value="pools_to_bracket">Pool play, then bracket</option>
            <option value="round_robin">Pool play only</option>
            <option value="single_elim">Bracket only</option>
          </Select>
        </Field>
        {hasPools && (
          <Field label="Pool play">
            <Select
              className="h-10"
              value={d.poolPlay}
              disabled={scheduled}
              onChange={(ev) => {
                const poolPlay = ev.target.value as PoolPlay;
                // Swiss needs a round count; a round robin goes back to everyone playing everyone.
                onChange({ poolPlay, maxRounds: poolPlay === 'swiss' ? d.maxRounds || '4' : '' });
              }}
            >
              <option value="round_robin">Round robin</option>
              <option value="swiss">Swiss rounds</option>
            </Select>
          </Field>
        )}
        {hasPools && !swiss && (
          <Field label="Pools">
            <Input type="number" min={1} max={26} className="h-10 w-20" value={d.pools} disabled={scheduled} onChange={(ev) => onChange({ pools: ev.target.value })} />
          </Field>
        )}
        {hasPools && !swiss && (
          <Field label="Play each other">
            <Select
              className="h-10"
              value={d.roundRobinTimes}
              disabled={scheduled}
              onChange={(ev) => onChange({ roundRobinTimes: Number(ev.target.value) })}
            >
              <option value={1}>Once</option>
              <option value={2}>Twice</option>
              <option value={3}>3 times</option>
            </Select>
          </Field>
        )}
        {hasPools && (
          <Field label={swiss ? 'Swiss rounds' : 'Max rounds'}>
            <Input
              type="number"
              min={1}
              className="h-10 w-28"
              placeholder={swiss ? 'e.g. 4' : 'All'}
              value={d.maxRounds}
              disabled={scheduled}
              onChange={(ev) => onChange({ maxRounds: ev.target.value })}
            />
          </Field>
        )}
        {f.format === 'pools_to_bracket' && (
          <Field label="Teams in the bracket">
            <Input type="number" min={2} className="h-10 w-20" value={d.bracketSize} disabled={seeded} onChange={(ev) => onChange({ bracketSize: ev.target.value })} />
          </Field>
        )}
        {hasBracket && (
          <Field label="Elimination">
            <Select
              className="h-10"
              value={d.bracketType}
              disabled={scheduled}
              onChange={(ev) => {
                const bracketType = ev.target.value as BracketType;
                // Medal matches are 1 v 2 for gold and 3 v 4 for bronze.
                onChange({ bracketType, bracketSize: bracketType === 'medal' && d.bracketSize !== '2' ? '4' : d.bracketSize });
              }}
            >
              <option value="single">Single elimination</option>
              <option value="double">Double elimination</option>
              {f.format === 'pools_to_bracket' && <option value="medal">Straight to medal matches</option>}
            </Select>
          </Field>
        )}
        {hasBracket && d.bracketType === 'single' && (
          <Check label="Bronze match" checked={d.thirdPlace} disabled={scheduled} onChange={(thirdPlace) => onChange({ thirdPlace })} />
        )}
        {hasBracket && d.bracketType === 'double' && (
          <Check label="Reset final" checked={d.gfReset} disabled={scheduled} onChange={(gfReset) => onChange({ gfReset })} />
        )}
      </div>
      <p className="text-sm">
        {[
          `${teams} teams`,
          hasPools && (swiss ? `${f.max_rounds ?? '?'} Swiss rounds` : pools),
          hasPools && !swiss && f.round_robin_times > 1 && roundRobinName(f.round_robin_times),
          poolPlay && `Pool play: ${poolPlay}`,
          f.format === 'pools_to_bracket' && f.bracket_type !== 'medal' && advanceRule(f.pool_count, Math.min(f.bracket_size!, teams)).replace(/\.$/, ''),
          bracket && `Bracket: ${bracket}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {problems.map((p) => (
        <p key={p as string} className="text-sm text-late">
          {p}
        </p>
      ))}
    </div>
  );
}

/** The Courts section: a tab per day and the timeline of that day's matches. */
export function CourtsView({
  plan,
  courts,
  timeZone,
  closes,
  color,
  divisions,
}: {
  plan: Plan;
  courts: number;
  timeZone: string;
  closes: string;
  color: Map<string, string>;
  divisions: { id: string; name: string }[];
}) {
  const [day, setDay] = useState<string | null>(null);
  const dayKey = dayKeyIn(timeZone);
  const days = [...new Set(plan.matches.map((m) => dayKey(m.start)))].sort();
  const shownDay = day && days.includes(day) ? day : days[0];
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-3xl">Courts</h3>
        {days.length > 1 && (
          <div className="flex gap-1 rounded-lg bg-surface-2 p-1" role="tablist">
            {days.map((dk) => (
              <button
                key={dk}
                role="tab"
                aria-selected={dk === shownDay}
                onClick={() => setDay(dk)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium ${dk === shownDay ? 'bg-surface shadow-sm' : 'text-muted'}`}
              >
                {new Date(`${dk}T12:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
              </button>
            ))}
          </div>
        )}
      </div>
      {shownDay ? (
        <Timeline
          plan={plan}
          day={shownDay}
          dayKey={dayKey}
          courts={courts}
          color={color}
          timeZone={timeZone}
          closes={closesAtIn(timeZone, closes)(fromZonedInput(`${shownDay}T12:00`, timeZone))}
          divisions={divisions}
        />
      ) : (
        <Empty>No matches yet. Add teams to a division.</Empty>
      )}
      <p className="text-sm text-muted">
        A plan, not a promise: players entered in two divisions, no-shows and long games add waits. Bracket times assume
        pool play ends on schedule; a striped block is a final that may not be needed.
      </p>
    </section>
  );
}

/** "A3" for Pool A round 3, "SF1", "QF2", "W1", "L3", "GF"…: fits a 15-minute block. */
function shortLabel(label: string) {
  return label
    .replace(/^Pool (\w) · Round (\d+)$/, '$1$2')
    .replace(/^Round (\d+)$/, 'R$1')
    .replace(/^Semifinal (\d+)$/, 'SF$1')
    .replace(/^Quarterfinal (\d+)$/, 'QF$1')
    .replace(/^Round of \d+ #(\d+)$/, 'E$1')
    .replace(/^Winners R(\d+) #\d+$/, 'W$1')
    .replace(/^Losers R(\d+) #\d+$/, 'L$1')
    .replace(/^Winners Final$/, 'WF')
    .replace(/^Losers Final$/, 'LF')
    .replace(/^Grand Final \(if needed\)$/, 'GF2')
    .replace(/^Grand Final$/, 'GF');
}

/** One row per court; each match a block, colored by division. */
function Timeline({
  plan,
  day,
  dayKey,
  courts,
  color,
  timeZone,
  closes,
  divisions,
}: {
  plan: Plan;
  day: string;
  dayKey: (ms: number) => string;
  courts: number;
  color: Map<string, string>;
  timeZone: string;
  closes: number;
  divisions: { id: string; name: string }[];
}) {
  const ms = plan.matches.filter((m) => dayKey(m.start) === day);
  if (ms.length === 0) return <Empty>No matches this day.</Empty>;
  const hour = 60 * MIN;
  const from = Math.floor(Math.min(...ms.map((m) => m.start)) / hour) * hour;
  const to = Math.ceil(Math.max(...ms.map((m) => m.end), from + hour) / hour) * hour;
  const ppm = 3; // pixels per minute
  const width = ((to - from) / MIN) * ppm;
  const x = (t: number) => ((t - from) / MIN) * ppm;
  const name = new Map(divisions.map((e) => [e.id, e.name]));
  const ticks = Array.from({ length: (to - from) / (30 * MIN) + 1 }, (_, i) => from + i * 30 * MIN);

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-b border-border px-4 py-2 text-sm">
        {divisions.map((e) => (
          <span key={e.id} className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm" style={{ background: color.get(e.id) }} aria-hidden />
            {e.name}
          </span>
        ))}
      </div>
      <div className="flex">
        <div className="shrink-0 border-r border-border bg-surface-2">
          <div className="h-8" />
          {Array.from({ length: courts }, (_, i) => (
            <div key={i} className="flex h-11 items-center px-3 font-display text-lg font-bold whitespace-nowrap uppercase">
              Court {i + 1}
            </div>
          ))}
        </div>
        <div className="overflow-x-auto">
          <div className="relative" style={{ width }}>
            <div className="relative h-8 border-b border-border">
              {ticks.map((t) => (
                <span
                  key={t}
                  className={`absolute top-1.5 text-xs whitespace-nowrap text-muted ${t === from ? 'pl-1' : '-translate-x-1/2'}`}
                  style={{ left: x(t) }}
                >
                  {(t - from) % hour === 0 ? formatTime(new Date(t).toISOString(), timeZone) : ''}
                </span>
              ))}
            </div>
            {ticks.map((t) => (
              <span
                key={`line-${t}`}
                className={`absolute top-8 bottom-0 w-px ${(t - from) % hour === 0 ? 'bg-border' : 'bg-border/50'}`}
                style={{ left: x(t) }}
                aria-hidden
              />
            ))}
            {closes > from && closes < to && (
              <span className="absolute top-8 bottom-0 w-0.5 bg-late" style={{ left: x(closes) }} title="Closing time" aria-hidden />
            )}
            {Array.from({ length: courts }, (_, i) => (
              <div key={i} className="relative h-11 border-b border-border/60 last:border-0">
                {ms
                  .filter((m) => m.court === i + 1)
                  .map((m) => {
                    const w = x(m.end) - x(m.start) - 2;
                    return (
                      <div
                        key={m.id}
                        className="absolute top-1 bottom-1 overflow-hidden rounded-md px-1.5 text-xs leading-9 font-semibold whitespace-nowrap text-white"
                        style={{
                          left: x(m.start) + 1,
                          width: w,
                          background: m.optional
                            ? `repeating-linear-gradient(135deg, ${color.get(m.divisionId)}, ${color.get(m.divisionId)} 6px, transparent 6px, transparent 10px)`
                            : color.get(m.divisionId),
                          color: m.optional ? 'var(--text)' : undefined,
                        }}
                        title={`${name.get(m.divisionId)} · ${m.label} · ${formatTime(new Date(m.start).toISOString(), timeZone)}–${formatTime(new Date(m.end).toISOString(), timeZone)}`}
                      >
                        {w > 22 ? shortLabel(m.label) : ''}
                      </div>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}
