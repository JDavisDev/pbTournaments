'use client';

// The Planner for anyone: no account, no tournament. The plan lives in the
// link (to send to a co-organizer) and in this browser; "Create tournament
// from this plan" makes it a draft tournament, through sign-in if needed.
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CourtsView, DivisionTable, PlanSummary } from '@/components/planner/PlanParts';
import { Button, Card, ErrorText, Field, Input, Select, Spinner } from '@/components/ui';
import { getMyOrganizations } from '@/lib/api';
import { auth } from '@/lib/auth';
import { isBackendConfigured, isDemoMode } from '@/lib/config';
import { useAction, useLoad, useSession } from '@/lib/hooks';
import { type Draft, COLORS, shiftStart, toPlanDivision } from '@/lib/planDraft';
import { planDay } from '@/lib/planner';
import {
  clearPendingCreate,
  createTournamentFromPlan,
  decodePlan,
  encodePlan,
  examplePlan,
  loadLocalPlan,
  markCreatePending,
  MAX_DIVISIONS,
  MAX_PLAN_TEAMS,
  newDivision,
  pendingCreate,
  planCourts,
  savePlanLocally,
  type SharedPlan,
  withinLimits,
} from '@/lib/sharedPlan';
import { setViewMode } from '@/lib/viewMode';

type Create = 'full' | 'basic';

const noSubscribe = () => () => {};

/** The plan comes from the link and this browser, so it renders in the browser only. */
export function PublicPlanner() {
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);
  return inBrowser ? <PlannerTool /> : <Spinner />;
}

/** The link's plan, else this browser's, else the example; and a "create" left pending by signing in. */
function fromPage(): { plan: SharedPlan; create: Create | null } {
  const code = new URLSearchParams(window.location.search).get('p');
  const linked = code ? decodePlan(code) : null;
  return { plan: linked ?? loadLocalPlan() ?? examplePlan(), create: pendingCreate() };
}

function PlannerTool() {
  const [initial] = useState(fromPage);
  const [plan, setPlan] = useState(initial.plan);
  const [copied, setCopied] = useState(false);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  /** Edits are kept in this browser; just opening someone's link doesn't replace your own plan. */
  const edit = (next: SharedPlan) => {
    setPlan(next);
    setCopied(false);
    savePlanLocally(next);
  };
  const setDivision = (id: string, patch: Partial<Draft>) =>
    edit({ ...plan, divisions: plan.divisions.map((d) => (d.id === id ? { ...d, draft: { ...d.draft, ...patch } } : d)) });
  /** Several divisions at once (Start every division at, Suggest start times). */
  const setDivisions = (patches: Record<string, Partial<Draft>>) =>
    edit({ ...plan, divisions: plan.divisions.map((d) => (patches[d.id] ? { ...d, draft: { ...d.draft, ...patches[d.id]! } } : d)) });
  const rename = (id: string, name: string) => edit({ ...plan, divisions: plan.divisions.map((d) => (d.id === id ? { ...d, name } : d)) });

  // The link always holds the current plan, so it can be copied from the address bar too.
  useEffect(() => {
    const timer = setTimeout(() => window.history.replaceState(null, '', `${window.location.pathname}?p=${encodePlan(plan)}`), 300);
    return () => clearTimeout(timer);
  }, [plan]);

  const courts = planCourts(plan);
  /** The day laid out for these drafts (the plan's, or ones Suggest start times is trying). */
  const replan = (drafts: Record<string, Draft>) => {
    const firstDay = plan.divisions.map((d) => d.draft.start.slice(0, 10)).sort()[0] || '2026-01-01';
    return planDay(
      plan.divisions.map((d) => {
        const draft = withinLimits(drafts[d.id] ?? d.draft).draft;
        return toPlanDivision(d.id, d.name, draft, timeZone, `${firstDay}T08:00`, draft.courts ?? []);
      }),
      { courts: planCourts(plan) },
    );
  };
  const { result, capped } = useMemo(() => {
    const firstDay = plan.divisions.map((d) => d.draft.start.slice(0, 10)).sort()[0] || '2026-01-01';
    const limited = plan.divisions.map((d) => ({ ...d, ...withinLimits(d.draft) }));
    return {
      result: planDay(
        limited.map((d) => toPlanDivision(d.id, d.name, d.draft, timeZone, `${firstDay}T08:00`, d.draft.courts ?? [])),
        { courts: planCourts(plan) },
      ),
      capped: limited.filter((d) => d.capped).map((d) => d.name || 'Division'),
    };
  }, [plan, timeZone]);
  const color = new Map(plan.divisions.map((d, i) => [d.id, COLORS[i % COLORS.length]]));

  async function share() {
    const url = `${window.location.origin}${window.location.pathname}?p=${encodePlan(plan)}`;
    // Phones: the share sheet (text it to a co-organizer). Elsewhere: copy.
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: 'Tournament plan', url });
        return;
      } catch {
        // Closed the share sheet: nothing to do.
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      window.prompt('Copy this link:', url);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Courts">
            <Input className="h-12 w-24 text-lg" type="number" min={1} max={64} value={plan.courts} onChange={(e) => edit({ ...plan, courts: e.target.value })} />
          </Field>
          <Field label="Closes">
            <Input className="h-12 w-36 text-lg" type="time" value={plan.closes} onChange={(e) => edit({ ...plan, closes: e.target.value })} />
          </Field>
          <Button
            disabled={plan.divisions.length >= MAX_DIVISIONS}
            onClick={() => edit({ ...plan, divisions: [...plan.divisions, newDivision(plan)] })}
          >
            Add division
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {copied && <span className="text-sm text-live" role="status">Link copied</span>}
          <Button onClick={share}>Share plan</Button>
          <Button variant="ghost" onClick={() => confirm('Start over with the example plan? This plan is lost unless you shared its link.') && edit(examplePlan())}>
            Start over
          </Button>
        </div>
      </div>

      <PlanSummary plan={result} courts={courts} timeZone={timeZone} closes={plan.closes} />

      <CourtsView
        plan={result}
        courts={courts}
        timeZone={timeZone}
        closes={plan.closes}
        color={color}
        divisions={plan.divisions.map((d) => ({ id: d.id, name: d.name || 'Division' }))}
        onShift={(id, minutes) => {
          const d = plan.divisions.find((x) => x.id === id);
          if (d) setDivision(id, { start: shiftStart(d.draft.start, minutes, timeZone) });
        }}
      />

      <DivisionTable
        rows={plan.divisions.map((d) => ({ id: d.id, name: d.name || 'Division', draft: d.draft }))}
        plan={result}
        timeZone={timeZone}
        closes={plan.closes}
        color={color}
        onChange={setDivision}
        onChangeAll={setDivisions}
        replan={replan}
        courtNames={Array.from({ length: courts }, (_, i) => `Court ${i + 1}`)}
        renderName={(row) => (
          <>
            <Input
              className="h-11 w-56 text-lg"
              aria-label="Division name"
              value={plan.divisions.find((d) => d.id === row.id)!.name}
              maxLength={80}
              onChange={(e) => rename(row.id, e.target.value)}
            />
            {plan.divisions.length > 1 && (
              <button
                type="button"
                aria-label={`Remove ${row.name}`}
                title="Remove division"
                onClick={() => edit({ ...plan, divisions: plan.divisions.filter((d) => d.id !== row.id) })}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-2xl text-muted hover:bg-surface-2 hover:text-text"
              >
                ×
              </button>
            )}
          </>
        )}
      />

      {capped.length > 0 && (
        <p className="text-sm text-late">
          {capped.join(', ')}: the free planner plans up to {MAX_PLAN_TEAMS} teams, 26 pools and 20 Swiss rounds per
          division, so {capped.length === 1 ? 'this one is' : 'these are'} planned at that size.
        </p>
      )}

      {isBackendConfigured && <MakeItReal plan={plan} pending={initial.create} />}

    </div>
  );
}

/**
 * The plan as a draft tournament: divisions, formats, match lengths, start
 * times and courts carry over; Setup asks for the rest. Signed out, it goes
 * through sign-in and comes back here to finish (`pending`).
 */
function MakeItReal({ plan, pending }: { plan: SharedPlan; pending: Create | null }) {
  const session = useSession();
  const orgs = useLoad(getMyOrganizations, [session?.id]);
  const [orgId, setOrgId] = useState<string | null>(null);
  const create = useAction();
  const router = useRouter();
  const resumed = useRef(false);
  // One tournament per click: set from the click until it fails, and kept once
  // one is made (Setup can take a moment to open; another click mustn't make a second).
  const making = useRef(false);
  const [made, setMade] = useState<{ id: string; problem: string | null } | null>(null);

  const organization = isDemoMode ? null : (orgId ?? orgs.data?.[0]?.id ?? null);
  const make = (kind: Create) => {
    if (!session && !isDemoMode) {
      // Sign in (or sign up), then back here to create it; the plan waits in this browser.
      savePlanLocally(plan);
      markCreatePending(kind);
      router.push(`/profile?mode=login&next=${encodeURIComponent('/planner')}`);
      return;
    }
    if (making.current) return;
    making.current = true;
    create.run(async () => {
      try {
        if (!session) await auth.signInAsGuest();
        setViewMode('admin');
        const { tournament, problem } = await createTournamentFromPlan(plan, kind === 'basic' ? null : organization, kind === 'basic');
        setMade({ id: tournament.id, problem });
        // Made, but not all of the plan carried over: say so and link to it (below) rather than opening Setup.
        if (!problem) router.push(`/t/${tournament.id}/setup`);
      } catch (e) {
        // Nothing was left behind, so they can try again.
        making.current = false;
        throw e;
      }
    });
  };
  const locked = create.busy || !!made || session === undefined;

  // Back from signing in: finish what they started, once.
  useEffect(() => {
    if (!pending || resumed.current || !session || (orgs.data === undefined && !orgs.error)) return;
    resumed.current = true;
    clearPendingCreate();
    make(pending);
  });

  return (
    <Card className="flex flex-col gap-3 p-5">
      <h3 className="text-3xl">Ready to run it?</h3>
      <p className="max-w-prose text-muted">
        Make this plan a tournament: the divisions, formats, match lengths, start times and courts carry over, and you
        finish the details (name, place, skill levels, registration) in Setup. On the day, players are sent to courts in
        this order.
      </p>
      {!!session && (orgs.data?.length ?? 0) > 1 && (
        <Field label="Organization">
          <Select className="max-w-xs" value={organization ?? ''} onChange={(e) => setOrgId(e.target.value)}>
            {orgs.data!.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {!made?.problem && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" disabled={locked} onClick={() => make('full')}>
            {made ? 'Opening Setup…' : create.busy ? 'Creating…' : 'Create tournament from this plan'}
          </Button>
          <Button variant="ghost" disabled={locked} onClick={() => make('basic')}>
            Or a free Basic tournament
          </Button>
        </div>
      )}
      {!session && session !== undefined && !isDemoMode && (
        <p className="text-sm text-muted">You’ll sign in or make an account first. Your plan is kept in this browser.</p>
      )}
      <ErrorText>{create.error}</ErrorText>
      {made?.problem && (
        <p className="text-sm text-late" role="alert">
          Your tournament was made, but not all of the plan carried over ({made.problem}).{' '}
          <Link href={`/t/${made.id}/setup`} className="font-medium underline">
            Finish it in Setup
          </Link>
          .
        </p>
      )}
    </Card>
  );
}
