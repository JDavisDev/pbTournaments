'use client';

// The Planner's screens, shared by the tournament Planner (saved divisions)
// and the public one (/planner, nothing saved): a card per division with big
// − / + controls, the quick tools (start everyone at one time, suggest start
// times), the summary tiles, and the courts timeline, where a division's
// matches can be dragged earlier or later.
import { type ReactNode, useRef, useState, useSyncExternalStore } from 'react';
import { Badge, Button, Card, Check, Empty, Field, Input, Select } from '@/components/ui';
import { advanceRule, formatSummary, formatTime, fromZonedInput, roundRobinName, toZonedInput } from '@/lib/format';
import type { Plan } from '@/lib/planner';
import type { BracketType, EventFormat, PoolPlay } from '@/lib/types';
import { type Draft, formatOf, MIN, medalMatches, shiftStart, teamsOf } from '@/lib/planDraft';

export interface PlanRow {
  id: string;
  name: string;
  draft: Draft;
  /** The schedule is built: the format is set (the bracket size can change until it's seeded). */
  scheduled?: boolean;
  seeded?: boolean;
  /** Teams entered so far (the tournament Planner), to plan with the real count. */
  enteredTeams?: number;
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

export function Tile({ label, value, tone = '' }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="rounded-2xl bg-surface-2 p-4">
      <dt className="text-sm font-medium text-muted">{label}</dt>
      <dd className={`tnum mt-1 font-display text-3xl leading-none font-bold ${tone}`}>{value}</dd>
    </div>
  );
}

/** A number with big − and + buttons either side. */
function Stepper({
  label,
  value,
  onChange,
  step,
  min,
  max,
  unit,
  disabled,
  title,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  step: number;
  min: number;
  max: number;
  unit?: string;
  disabled?: boolean;
  title?: string;
}) {
  const n = Number(value) || 0;
  const set = (v: number) => onChange(String(Math.min(max, Math.max(min, v))));
  const button = 'h-12 w-12 shrink-0 bg-surface text-2xl leading-none font-semibold hover:bg-surface-2 disabled:opacity-30';
  return (
    <div className="flex flex-col gap-1" title={title}>
      <span className="font-medium">{label}</span>
      <div className={`flex items-stretch overflow-hidden rounded-xl border border-border ${disabled ? 'opacity-50' : ''}`}>
        <button type="button" className={button} aria-label={`${label}: less`} disabled={disabled || n <= min} onClick={() => set(n - step)}>
          −
        </button>
        <label className="flex items-center border-x border-border bg-surface px-1">
          <input
            inputMode="numeric"
            aria-label={label}
            className="tnum h-12 w-12 bg-transparent text-center text-xl font-semibold outline-none"
            value={disabled ? '' : value}
            placeholder={disabled ? '—' : ''}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
          {unit && !disabled && <span className="pr-1 text-muted">{unit}</span>}
        </label>
        <button type="button" className={button} aria-label={`${label}: more`} disabled={disabled || n >= max} onClick={() => set(n + step)}>
          +
        </button>
      </div>
    </div>
  );
}

/** The start time: −15 and +15 either side of the date and time. */
function StartControl({ label, value, onChange, timeZone }: { label: string; value: string; onChange: (v: string) => void; timeZone: string }) {
  const button = 'h-12 shrink-0 bg-surface px-3 text-lg font-semibold hover:bg-surface-2';
  return (
    <div className="flex flex-col gap-1">
      <span className="font-medium">Starts</span>
      <div className="flex items-stretch overflow-hidden rounded-xl border border-border">
        <button type="button" className={button} aria-label={`${label} start: 15 minutes earlier`} onClick={() => onChange(shiftStart(value, -15, timeZone))}>
          −15
        </button>
        <input
          type="datetime-local"
          aria-label={`${label} start`}
          className="tnum h-12 w-56 border-x border-border bg-surface px-2 text-lg outline-none"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button type="button" className={button} aria-label={`${label} start: 15 minutes later`} onClick={() => onChange(shiftStart(value, 15, timeZone))}>
          +15
        </button>
      </div>
    </div>
  );
}

/**
 * Which courts a division plays on: any free court, or only the ones picked
 * (which nobody else uses until it's done). Big toggle buttons, one per court.
 */
function CourtPicker({ names, value, onChange }: { names: string[]; value: number[]; onChange: (courts: number[]) => void }) {
  const picked = new Set(value.filter((n) => n >= 1 && n <= names.length));
  const toggle = (n: number) => {
    const next = new Set(picked);
    if (next.has(n)) next.delete(n);
    else next.add(n);
    onChange([...next].sort((a, b) => a - b));
  };
  const chip = (on: boolean) =>
    `h-12 min-w-12 rounded-xl border px-3 font-medium ${on ? 'border-text bg-text text-bg' : 'border-border bg-surface hover:border-text'}`;
  return (
    <div className="flex flex-col gap-1">
      <span className="font-medium">Courts</span>
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={picked.size === 0} className={chip(picked.size === 0)} onClick={() => onChange([])}>
          Any court
        </button>
        {names.map((name, i) => (
          <button key={i} type="button" aria-pressed={picked.has(i + 1)} className={chip(picked.has(i + 1))} onClick={() => toggle(i + 1)}>
            {name}
          </button>
        ))}
      </div>
      {picked.size > 0 && <p className="text-sm text-muted">Plays only on these, and no other division uses them until it’s done.</p>}
    </div>
  );
}

/**
 * The courts each round of a division needs to play all at once: its planned
 * matches grouped by round (every pool's round 1 together, then the bracket
 * round by round; the final and bronze together). Pool rounds that need the
 * same number in a row read as one ("Rounds 1–5"). A final that may not be
 * needed is left out.
 */
function courtsPerRound(plan: Plan, divisionId: string): { title: string; courts: number }[] {
  const groups = new Map<string, { title: string; courts: number; first: number; pool: number | null }>();
  for (const m of plan.matches) {
    if (m.divisionId !== divisionId || m.optional) continue;
    let key: string;
    let title: string;
    let pool: number | null = null;
    const round = m.label.match(/Round (\d+)$/);
    if (m.stage === 'pool' && round) {
      pool = Number(round[1]);
      key = `pool ${pool}`;
      title = `Round ${pool}`;
    } else if (m.label === 'Final' || m.label === 'Bronze') {
      key = 'medals';
      title = 'Final & bronze';
    } else {
      title = m.label.replace(/ #\d+$/, '').replace(/^(Semifinal|Quarterfinal) \d+$/, '$1');
      key = title;
    }
    const g = groups.get(key) ?? { title, courts: 0, first: m.start, pool };
    g.courts++;
    g.first = Math.min(g.first, m.start);
    groups.set(key, g);
  }
  // A final alone is just "Final".
  const medals = groups.get('medals');
  if (medals && medals.courts === 1) medals.title = 'Final';
  const ordered = [...groups.values()].sort((a, b) => (a.pool ?? Infinity) - (b.pool ?? Infinity) || a.first - b.first);
  // Pool rounds in a row needing the same courts read as one.
  const out: { title: string; courts: number }[] = [];
  let run: { from: number; to: number; courts: number } | null = null;
  const flush = () => {
    if (run) out.push({ title: run.from === run.to ? `Round ${run.from}` : `Rounds ${run.from}–${run.to}`, courts: run.courts });
    run = null;
  };
  for (const g of ordered) {
    if (g.pool !== null) {
      if (run && run.courts === g.courts && run.to === g.pool - 1) run.to = g.pool;
      else {
        flush();
        run = { from: g.pool, to: g.pool, courts: g.courts };
      }
    } else {
      flush();
      out.push({ title: g.title, courts: g.courts });
    }
  }
  flush();
  return out;
}

/** Courts each round needs, as boxes; rounds needing more than the division has are marked. */
function RoundCourts({ rounds, available }: { rounds: { title: string; courts: number }[]; available: number }) {
  if (rounds.length === 0) return null;
  const over = rounds.some((r) => r.courts > available);
  return (
    <div className="flex flex-col gap-2">
      <span className="font-medium">Courts each round needs</span>
      <div className="flex flex-wrap gap-2">
        {rounds.map((r) => (
          <span
            key={r.title}
            className={`rounded-xl border px-3 py-2 ${r.courts > available ? 'border-called bg-called-soft text-called' : 'border-border bg-surface'}`}
          >
            <span className="font-semibold">{r.title}</span>
            <span className="tnum"> · {r.courts} court{r.courts === 1 ? '' : 's'}</span>
          </span>
        ))}
      </div>
      {over && (
        <p className="text-sm text-called">
          More than its {available} court{available === 1 ? '' : 's'}: those rounds play in waves, which takes longer.
        </p>
      )}
    </div>
  );
}

/** A result box: label over a big value. */
function Outcome({ label, value, note, late }: { label: string; value: string; note?: ReactNode; late?: boolean }) {
  return (
    <div className="rounded-xl bg-surface-2 px-4 py-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`tnum text-2xl font-semibold ${late ? 'text-late' : ''}`}>{value}</dd>
      {note}
    </div>
  );
}

/**
 * Everyone as early as the courts allow, without waiting around: start every
 * division when its day opens (its day's earliest start), then move each start
 * to when its first match can really go on, a few times over (moving one can
 * move another). Starts only ever move later, so it settles.
 */
function suggestStarts(rows: PlanRow[], replan: (drafts: Record<string, Draft>) => Plan, timeZone: string) {
  const opens = new Map<string, string>();
  for (const r of rows) {
    const day = r.draft.start.slice(0, 10);
    const earliest = opens.get(day);
    if (!earliest || r.draft.start < earliest) opens.set(day, r.draft.start);
  }
  const starts: Record<string, string> = Object.fromEntries(rows.map((r) => [r.id, opens.get(r.draft.start.slice(0, 10)) ?? r.draft.start]));
  for (let pass = 0; pass < 6; pass++) {
    const plan = replan(Object.fromEntries(rows.map((r) => [r.id, { ...r.draft, start: starts[r.id] }])));
    let moved = false;
    for (const r of rows) {
      const first = plan.divisions.find((p) => p.id === r.id)?.firstStart;
      if (!first) continue;
      // On a 5-minute mark, not after the first match.
      const at = Math.floor(first / (5 * MIN)) * 5 * MIN;
      if (at > fromZonedInput(starts[r.id], timeZone)) {
        starts[r.id] = toZonedInput(at, timeZone);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return starts;
}

/** Quick tools: start every division at one time, and suggest start times. */
function PlanTools({
  rows,
  timeZone,
  replan,
  onChangeAll,
}: {
  rows: PlanRow[];
  timeZone: string;
  replan?: (drafts: Record<string, Draft>) => Plan;
  onChangeAll: (patches: Record<string, Partial<Draft>>) => void;
}) {
  const [at, setAt] = useState('08:00');
  const [note, setNote] = useState<string | null>(null);
  if (rows.length === 0) return null;
  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Start every division at">
          <Input type="time" className="h-12 w-40 text-lg" value={at} onChange={(e) => setAt(e.target.value)} />
        </Field>
        <Button
          disabled={!at}
          onClick={() => {
            // Each division keeps its own day.
            onChangeAll(Object.fromEntries(rows.map((r) => [r.id, { start: `${r.draft.start.slice(0, 10)}T${at}` }])));
            setNote(null);
          }}
        >
          Apply to all
        </Button>
        {replan && (
          <Button
            variant="primary"
            onClick={() => {
              const starts = suggestStarts(rows, replan, timeZone);
              onChangeAll(Object.fromEntries(rows.map((r) => [r.id, { start: starts[r.id] }])));
              setNote('Each division now starts when its first court is free. Adjust any of them, or drag them on the timeline.');
            }}
          >
            Suggest start times
          </Button>
        )}
      </div>
      <p className="text-muted">
        {note ?? 'Suggest start times starts every division as early as the courts allow, without anyone waiting for a court.'}
      </p>
    </Card>
  );
}

/**
 * A card per division: start, teams and match lengths with big − / +
 * controls, and when it plays according to the plan. Format opens the
 * division's format settings. `renderName` replaces the division's name (the
 * public Planner edits it there). `replan` lays out the day for given drafts,
 * for Suggest start times.
 */
export function DivisionTable({
  rows,
  plan,
  timeZone,
  closes,
  color,
  onChange,
  onChangeAll,
  replan,
  renderName,
  courtNames,
}: {
  rows: PlanRow[];
  plan: Plan;
  timeZone: string;
  closes: string;
  color: Map<string, string>;
  onChange: (id: string, patch: Partial<Draft>) => void;
  onChangeAll: (patches: Record<string, Partial<Draft>>) => void;
  replan?: (drafts: Record<string, Draft>) => Plan;
  renderName?: (row: PlanRow) => ReactNode;
  /** The courts, in order (court 1 first). */
  courtNames: string[];
}) {
  // The division whose format settings are open.
  const [open, setOpen] = useState<string | null>(null);
  const closesAt = closesAtIn(timeZone, closes);
  return (
    <div className="flex flex-col gap-4">
      <PlanTools rows={rows} timeZone={timeZone} replan={replan} onChangeAll={onChangeAll} />
      {rows.map((row) => {
        const { id, name, draft: d } = row;
        const set = (patch: Partial<Draft>) => onChange(id, patch);
        const f = formatOf(d);
        const medals = medalMatches(f);
        const p = plan.divisions.find((x) => x.id === id);
        const late = !!p?.end && p.end > closesAt(p.end);
        const isOpen = open === id;
        const hasPools = f.format !== 'single_elim';
        const hasBracket = f.format !== 'round_robin';
        return (
          <Card key={id} className="flex flex-col gap-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2 text-xl font-semibold">
                <span className="h-4 w-4 shrink-0 rounded" style={{ background: color.get(id) }} aria-hidden />
                {renderName ? renderName(row) : name}
              </div>
              <Button size="sm" aria-expanded={isOpen} aria-controls={`format-${id}`} onClick={() => setOpen(isOpen ? null : id)}>
                {isOpen ? 'Close format' : 'Format'}
              </Button>
            </div>
            <p className="-mt-2 text-muted">{formatSummary(f)}</p>

            <div className="flex flex-wrap items-end gap-x-5 gap-y-4">
              <StartControl label={name} value={d.start} timeZone={timeZone} onChange={(start) => set({ start })} />
              <div className="flex flex-col gap-1">
                <Stepper label="Teams" value={d.teams} step={1} min={2} max={999} onChange={(teams) => set({ teams })} />
                {row.enteredTeams !== undefined && row.enteredTeams > 0 && String(row.enteredTeams) !== d.teams && (
                  <button type="button" className="text-left text-sm font-medium underline" onClick={() => set({ teams: String(row.enteredTeams) })}>
                    Use the {row.enteredTeams} entered
                  </button>
                )}
              </div>
              {hasPools && <Stepper label="Pool match" unit="min" value={d.poolMinutes} step={5} min={5} max={180} onChange={(poolMinutes) => set({ poolMinutes })} />}
              {hasBracket && (
                <Stepper label="Bracket match" unit="min" value={d.bracketMinutes} step={5} min={5} max={180} onChange={(bracketMinutes) => set({ bracketMinutes })} />
              )}
              {medals.gold && <Stepper label="Gold match" unit="min" value={d.goldMinutes} step={5} min={5} max={180} onChange={(goldMinutes) => set({ goldMinutes })} />}
              {medals.bronze && (
                <Stepper label="Bronze match" unit="min" value={d.bronzeMinutes} step={5} min={5} max={180} onChange={(bronzeMinutes) => set({ bronzeMinutes })} />
              )}
            </div>

            <CourtPicker names={courtNames} value={d.courts ?? []} onChange={(courts) => set({ courts })} />

            <RoundCourts
              rounds={courtsPerRound(plan, id)}
              available={(d.courts ?? []).filter((n) => n >= 1 && n <= courtNames.length).length || courtNames.length}
            />

            {p && (
              <dl className={`grid gap-2 ${f.format === 'pools_to_bracket' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3'}`}>
                <Outcome
                  label="First match"
                  value={time(p.firstStart, timeZone)}
                  note={p.startDelayMinutes > 10 && <Badge tone="called">Waits {p.startDelayMinutes} min for a court</Badge>}
                />
                {f.format === 'pools_to_bracket' && <Outcome label="Pools done" value={time(p.poolsEnd, timeZone)} />}
                <Outcome label="Done by" value={time(p.end, timeZone)} late={late} note={late && <span className="text-sm text-late">After closing</span>} />
                <Outcome label="Matches" value={String(p.matches)} />
              </dl>
            )}

            {isOpen && (
              <div id={`format-${id}`} className="border-t border-border pt-4">
                <FormatSettings draft={d} scheduled={!!row.scheduled} seeded={!!row.seeded} plan={plan} divisionId={id} timeZone={timeZone} onChange={set} />
              </div>
            )}
          </Card>
        );
      })}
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
    <div className="flex flex-col gap-4">
      {scheduled && (
        <p className="text-muted">
          The schedule is built, so the format is set{f.format === 'pools_to_bracket' && !seeded ? ' (the bracket size can still change)' : ''}. Clear
          the schedule in Settings to change it.
        </p>
      )}
      <div className="flex flex-wrap items-end gap-x-5 gap-y-4">
        <Field label="Format">
          <Select
            className="h-12 text-lg"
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
              className="h-12 text-lg"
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
          <Stepper label="Pools" value={d.pools} step={1} min={1} max={26} disabled={scheduled} onChange={(pools) => onChange({ pools })} />
        )}
        {hasPools && !swiss && (
          <Field label="Play each other">
            <Select className="h-12 text-lg" value={d.roundRobinTimes} disabled={scheduled} onChange={(ev) => onChange({ roundRobinTimes: Number(ev.target.value) })}>
              <option value={1}>Once</option>
              <option value={2}>Twice</option>
              <option value={3}>3 times</option>
            </Select>
          </Field>
        )}
        {hasPools && swiss && (
          <Stepper label="Swiss rounds" value={d.maxRounds} step={1} min={1} max={20} disabled={scheduled} onChange={(maxRounds) => onChange({ maxRounds })} />
        )}
        {hasPools && !swiss && (
          <Field label="Max rounds">
            <Input type="number" min={1} className="h-12 w-28 text-lg" placeholder="All" value={d.maxRounds} disabled={scheduled} onChange={(ev) => onChange({ maxRounds: ev.target.value })} />
          </Field>
        )}
        {f.format === 'pools_to_bracket' && (
          <Stepper label="Teams in the bracket" value={d.bracketSize} step={1} min={2} max={64} disabled={seeded} onChange={(bracketSize) => onChange({ bracketSize })} />
        )}
        {hasBracket && (
          <Field label="Elimination">
            <Select
              className="h-12 text-lg"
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
        {hasBracket && d.bracketType === 'double' && <Check label="Reset final" checked={d.gfReset} disabled={scheduled} onChange={(gfReset) => onChange({ gfReset })} />}
      </div>
      <p>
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
        <p key={p as string} className="text-late">
          {p}
        </p>
      ))}
    </div>
  );
}

/** A mouse or trackpad (not a touch screen): where dragging on the timeline is easy. */
const finePointer = '(pointer: fine)';
const onPointerKindChange = (change: () => void) => {
  const query = matchMedia(finePointer);
  query.addEventListener('change', change);
  return () => query.removeEventListener('change', change);
};
const useFinePointer = () => useSyncExternalStore(onPointerKindChange, () => matchMedia(finePointer).matches, () => false);

/**
 * The Courts section: a tab per day and the timeline of that day's matches.
 * With `onShift`, a division's matches can be dragged earlier or later, which
 * moves its start time by that much: with a mouse or trackpad only. On touch
 * screens the timeline is to look at (and scroll), and the − / + buttons move
 * start times.
 *
 * With `now` (the live schedule), it opens on today, marks the time with a
 * line and scrolls to it; played matches are faded and those on court ringed.
 */
export function CourtsView({
  plan,
  courts,
  timeZone,
  closes,
  color,
  divisions,
  onShift,
  courtNames,
  now,
  note,
}: {
  plan: Plan;
  courts: number;
  timeZone: string;
  closes: string;
  color: Map<string, string>;
  divisions: { id: string; name: string }[];
  onShift?: (divisionId: string, minutes: number) => void;
  /** The courts' names, in order; default "Court 1", "Court 2"… */
  courtNames?: string[];
  /** The live schedule: the time now. */
  now?: number;
  /** In place of the planner's note under the timeline. */
  note?: ReactNode;
}) {
  const [day, setDay] = useState<string | null>(null);
  const draggable = useFinePointer() && !!onShift;
  const dayKey = dayKeyIn(timeZone);
  const days = [...new Set(plan.matches.map((m) => dayKey(m.start)))].sort();
  const today = now !== undefined && days.includes(dayKey(now)) ? dayKey(now) : null;
  const shownDay = day && days.includes(day) ? day : (today ?? days[0]);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-3xl">Courts</h3>
        {days.length > 1 && (
          <div className="flex gap-1 rounded-xl bg-surface-2 p-1" role="tablist">
            {days.map((dk) => (
              <button
                key={dk}
                role="tab"
                aria-selected={dk === shownDay}
                onClick={() => setDay(dk)}
                className={`h-11 rounded-lg px-4 font-medium ${dk === shownDay ? 'bg-surface shadow-sm' : 'text-muted'}`}
              >
                {new Date(`${dk}T12:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
              </button>
            ))}
          </div>
        )}
      </div>
      {onShift && (
        <p className="text-muted">
          {draggable
            ? 'Drag a division’s matches left or right to start it earlier or later.'
            : 'Move a division’s start with its −15 and +15 buttons below.'}
        </p>
      )}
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
          onShift={draggable ? onShift : undefined}
          courtNames={courtNames}
          now={now}
        />
      ) : (
        <Empty>No matches yet. Add teams to a division.</Empty>
      )}
      <p className="text-muted">
        {note ??
          'A plan, not a promise: players in two divisions, no-shows and long games add waits. A striped block is a final that may not be needed.'}
      </p>
    </section>
  );
}

/** "A3" for Pool A round 3, "SF1", "QF2", "W1", "L3", "GF"…: fits a short block. */
function shortLabel(label: string) {
  return label
    .replace(/^Pool (\w) · Round (\d+)$/, '$1$2')
    .replace(/^Round (\d+)$/, 'R$1')
    .replace(/^Semifinal (\d+)$/, 'SF$1')
    .replace(/^Quarterfinal (\d+)$/, 'QF$1')
    .replace(/^Round of \d+ #(\d+)$/, 'E$1')
    .replace(/^Winners R(\d+) #\d+$/, 'W$1')
    .replace(/^Losers R(\d+) #\d+$/, 'L$1')
    .replace(/^Winners Semifinal (\d+)$/, 'WS$1')
    .replace(/^Losers Semifinal (\d+)$/, 'LS$1')
    .replace(/^Winners Final$/, 'WF')
    .replace(/^Losers Final$/, 'LF')
    .replace(/^Grand Final \(if needed\)$/, 'GF2')
    .replace(/^Grand Final$/, 'GF');
}

/** Pixels per minute: a 20-minute match is 100px wide. */
const PPM = 5;
/** Dragged starts snap to this many minutes. */
const SNAP = 5;

/** One row per court; each match a block, colored by division. Blocks drag their division earlier or later. */
function Timeline({
  plan,
  day,
  dayKey,
  courts,
  color,
  timeZone,
  closes,
  divisions,
  onShift,
  courtNames,
  now,
}: {
  plan: Plan;
  day: string;
  dayKey: (ms: number) => string;
  courts: number;
  color: Map<string, string>;
  timeZone: string;
  closes: number;
  divisions: { id: string; name: string }[];
  onShift?: (divisionId: string, minutes: number) => void;
  courtNames?: string[];
  now?: number;
}) {
  // The division being dragged, and how far (pixels).
  const [drag, setDrag] = useState<{ id: string; x0: number; dx: number } | null>(null);
  // The live schedule opens scrolled to now (once: then it's the director's to scroll).
  const scrolled = useRef(false);
  const ms = plan.matches.filter((m) => dayKey(m.start) === day);
  if (ms.length === 0) return <Empty>No matches this day.</Empty>;
  const hour = 60 * MIN;
  const from = Math.floor(Math.min(...ms.map((m) => m.start)) / hour) * hour;
  const to = Math.ceil(Math.max(...ms.map((m) => m.end), from + hour) / hour) * hour;
  const width = ((to - from) / MIN) * PPM;
  const x = (t: number) => ((t - from) / MIN) * PPM;
  const name = new Map(divisions.map((e) => [e.id, e.name]));
  const ticks = Array.from({ length: (to - from) / (30 * MIN) + 1 }, (_, i) => from + i * 30 * MIN);
  const dragMinutes = drag ? Math.round(drag.dx / PPM / SNAP) * SNAP : 0;
  const nowShown = now !== undefined && now > from && now < to;

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border px-4 py-3">
        {drag ? (
          <span className="text-lg font-semibold">
            {name.get(drag.id)}: {dragMinutes === 0 ? 'no change' : `${Math.abs(dragMinutes)} min ${dragMinutes < 0 ? 'earlier' : 'later'}`}
          </span>
        ) : (
          divisions.map((e) => (
            <span key={e.id} className="flex items-center gap-2">
              <span className="h-4 w-4 rounded" style={{ background: color.get(e.id) }} aria-hidden />
              {e.name}
            </span>
          ))
        )}
      </div>
      <div className="flex">
        <div className="shrink-0 border-r border-border bg-surface-2">
          <div className="h-10" />
          {Array.from({ length: courts }, (_, i) => (
            <div key={i} className="flex h-16 items-center px-4 font-display text-xl font-bold whitespace-nowrap uppercase">
              {courtNames?.[i] ?? `Court ${i + 1}`}
            </div>
          ))}
        </div>
        <div
          className="overflow-x-auto"
          ref={(el) => {
            if (!el || scrolled.current || !nowShown) return;
            scrolled.current = true;
            el.scrollLeft = Math.max(0, x(now!) - el.clientWidth / 3);
          }}
        >
          <div className="relative" style={{ width }}>
            <div className="relative h-10 border-b border-border">
              {ticks.map((t) => (
                <span
                  key={t}
                  className={`absolute top-2 text-sm whitespace-nowrap text-muted ${t === from ? 'pl-1' : '-translate-x-1/2'}`}
                  style={{ left: x(t) }}
                >
                  {formatTime(new Date(t).toISOString(), timeZone)}
                </span>
              ))}
            </div>
            {ticks.map((t) => (
              <span
                key={`line-${t}`}
                className={`absolute top-10 bottom-0 w-px ${(t - from) % hour === 0 ? 'bg-border' : 'bg-border/50'}`}
                style={{ left: x(t) }}
                aria-hidden
              />
            ))}
            {closes > from && closes < to && (
              <span className="absolute top-10 bottom-0 w-0.5 bg-late" style={{ left: x(closes) }} title="Closing time" aria-hidden />
            )}
            {nowShown && (
              <span className="absolute top-0 bottom-0 z-10 w-0.5 bg-text" style={{ left: x(now) }} title="Now" aria-hidden>
                <span className="absolute top-7 -left-[5px] h-3 w-3 rounded-full bg-text" />
              </span>
            )}
            {Array.from({ length: courts }, (_, i) => (
              <div key={i} className="relative h-16 border-b border-border/60 last:border-0">
                {ms
                  .filter((m) => m.court === i + 1)
                  .map((m) => {
                    const w = x(m.end) - x(m.start) - 3;
                    const dragging = drag?.id === m.divisionId;
                    return (
                      <div
                        key={m.id}
                        role={onShift ? 'button' : undefined}
                        aria-label={onShift ? `${name.get(m.divisionId)} ${m.label}: drag to start the division earlier or later` : undefined}
                        className={`absolute top-1.5 bottom-1.5 flex items-center overflow-hidden rounded-lg px-2 text-sm font-semibold whitespace-nowrap text-white select-none ${
                          onShift ? (dragging ? 'z-10 cursor-grabbing opacity-90 shadow-sm' : 'cursor-grab') : ''
                        } ${m.live === 'done' ? 'opacity-35' : m.live === 'playing' ? 'ring-2 ring-text ring-offset-1 ring-offset-bg' : ''}`}
                        style={{
                          left: x(m.start) + 1.5,
                          width: w,
                          transform: dragging ? `translateX(${dragMinutes * PPM}px)` : undefined,
                          touchAction: onShift ? 'none' : undefined,
                          background: m.optional
                            ? `repeating-linear-gradient(135deg, ${color.get(m.divisionId)}, ${color.get(m.divisionId)} 6px, transparent 6px, transparent 10px)`
                            : color.get(m.divisionId),
                          color: m.optional ? 'var(--text)' : undefined,
                        }}
                        title={`${name.get(m.divisionId)} · ${m.label}${m.detail ? ` · ${m.detail}` : ''} · ${formatTime(new Date(m.start).toISOString(), timeZone)}–${formatTime(new Date(m.end).toISOString(), timeZone)}${m.live === 'done' ? ' (played)' : m.live === 'playing' ? ' (on court)' : ''}`}
                        onPointerDown={
                          onShift
                            ? (e) => {
                                e.currentTarget.setPointerCapture(e.pointerId);
                                setDrag({ id: m.divisionId, x0: e.clientX, dx: 0 });
                              }
                            : undefined
                        }
                        onPointerMove={onShift ? (e) => drag && setDrag({ ...drag, dx: e.clientX - drag.x0 }) : undefined}
                        onPointerUp={
                          onShift
                            ? () => {
                                if (drag && dragMinutes !== 0) onShift(drag.id, dragMinutes);
                                setDrag(null);
                              }
                            : undefined
                        }
                        onPointerCancel={() => setDrag(null)}
                      >
                        {w > 26 ? shortLabel(m.label) : ''}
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
