'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ConnectNotice } from '@/components/ConnectNotice';
import { Icon, type IconName } from '@/components/Icon';
import { Badge, Button, Card, Empty, ErrorText, LinkButton, Spinner } from '@/components/ui';
import { getLiveTournaments, getMyOrganizations, newTeamEvent, newTournament } from '@/lib/api';
import { auth } from '@/lib/auth';
import { BRAND } from '@/lib/brand';
import { formatDate } from '@/lib/format';
import { useAction, useLoad, useSession } from '@/lib/hooks';
import { setViewMode } from '@/lib/viewMode';
import { DemoCard } from '@/components/DemoTools';
import { ListingsNearYou } from './ListingsNearYou';
import { PricingBlock } from '@/components/PricingBlock';
import { isBackendConfigured, isDemoMode, textingAvailable } from '@/lib/config';

const features: [IconName, string][] = [
  ['calendar', 'Pools & brackets'],
  ['whistle', 'Auto court calls'],
  ['phone', textingAvailable ? 'Texts when they’re up' : 'Live scores'],
  ['money', 'Sign-ups & payments'],
];

const steps: [string, string][] = [
  ['Set it up', 'Divisions, formats, prices and start times. The Planner shows when each one finishes.'],
  ['Take sign-ups', 'Players register and pay online, find partners, and check in with a QR code on the day.'],
  ['Run it live', 'A free court takes the next match. Players see where to go and enter their own scores.'],
];

export default function Home() {
  const session = useSession();
  const orgs = useLoad(getMyOrganizations, [session?.id]);
  const live = useLoad(getLiveTournaments, []);
  const create = useAction();
  const router = useRouter();
  // Set once the tournament is made: Setup can take a moment to open, and another click would make a second one.
  const [opening, setOpening] = useState(false);

  // One organization or none (the account gets its own), or a demo site: straight to Setup.
  const direct = isDemoMode || (session && orgs.data && orgs.data.length <= 1);
  // Basic tournaments need no organization, so any signed-in account can start one.
  const directBasic = isDemoMode || !!session;
  const start = (kind: 'full' | 'basic' | 'team') =>
    create.run(async () => {
      if (!session) await auth.signInAsGuest();
      setViewMode('admin');
      // Basic and team events: standalone (no organization); their Setup can't take payments anyway.
      const t =
        kind === 'team'
          ? await newTeamEvent(null)
          : await newTournament(isDemoMode || kind === 'basic' ? null : (orgs.data?.[0]?.id ?? null), kind === 'basic');
      setOpening(true);
      router.push(`/t/${t.id}/setup`);
    });

  const busy = create.busy || opening || session === undefined;

  if (!isBackendConfigured) return <ConnectNotice />;
  const liveNow = (live.data ?? []).filter((t) => t.status === 'live');

  return (
    <>
      <section className="mb-14 pt-2 pb-4 sm:pt-6">
        {/* The header shows the logo; the page's heading is for screen readers. */}
        <h1 className="sr-only">{BRAND.name}</h1>
        <p className="max-w-xl text-xl text-muted">
          Sign-ups, pools and brackets, and courts called the moment one frees up. All in one place.
        </p>
        <ul className="mt-5 flex flex-wrap gap-2" aria-label="Features">
          {features.map(([icon, label]) => (
            <li key={label} className="flex items-center gap-1.5 rounded-full bg-surface-2 py-1 pr-3 pl-2.5 text-sm font-medium sm:gap-2 sm:py-1.5 sm:pr-4 sm:pl-3 sm:text-base">
              <Icon name={icon} className="h-4 w-4 text-brand" />
              {label}
            </li>
          ))}
        </ul>
        <div className="mt-7 flex flex-wrap gap-3">
          {direct ? (
            <Button variant="primary" disabled={busy} onClick={() => start('full')}>
              {create.busy || opening ? 'Creating…' : 'Create Tournament'}
            </Button>
          ) : (
            <LinkButton variant="primary" href={!session ? '/profile?mode=login' : '#your-organizations'}>
              Create Tournament
            </LinkButton>
          )}
          <LinkButton href="/tournaments">Find Tournaments</LinkButton>
        </div>
        <ErrorText>{create.error}</ErrorText>

        {/* The free ways in: one line each. */}
        <p className="mt-10 mb-3 font-semibold">Or start for free</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StartCard
            title="Basic tournament"
            text="Paste in teams and run pools and brackets."
            onClick={directBasic ? () => start('basic') : undefined}
            href={directBasic ? undefined : '/profile?mode=login'}
            disabled={busy}
          />
          <StartCard
            title="Team event"
            text="Teams play a set of doubles games, scored live."
            onClick={directBasic ? () => start('team') : undefined}
            href={directBasic ? undefined : '/profile?mode=login'}
            disabled={busy}
          />
          <StartCard title="Tournament Planner" text="Courts needed and finish times. No account." href="/planner" />
          <StartCard title="List your tournament" text="Taking sign-ups elsewhere? Get found here." href="/tournaments/new" />
        </div>
      </section>

      <section className="mb-14">
        <h2 className="mb-4 text-3xl">How the day runs</h2>
        <ol className="grid gap-3 sm:grid-cols-3">
          {steps.map(([title, text], i) => (
            <li key={title} className="rounded-2xl bg-surface-2 p-5">
              <span className="tnum font-display text-sm font-bold text-brand">0{i + 1}</span>
              <p className="mt-1 text-xl font-semibold">{title}</p>
              <p className="mt-1 text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>
      {liveNow.length > 0 && (
        <section id="live" className="mb-12">
          <h2 className="mb-3 text-3xl">Live</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {liveNow.map((t) => (
              <Link
                key={t.id}
                href={`/t/${t.id}`}
                className="flex items-start justify-between gap-2 rounded-2xl border border-border p-4 transition hover:border-text"
              >
                <span>
                  <span className="block font-semibold">{t.name}</span>
                  <span className="block text-sm text-muted">{formatDate(t.starts_on)}</span>
                </span>
                <Badge tone="live">Live</Badge>
              </Link>
            ))}
          </div>
        </section>
      )}
      {/* Tournaments run here with registration open are upcoming too. */}
      <ListingsNearYou hosted={live.data} />
      {isDemoMode && session !== undefined && (
        <div id="practice" className="scroll-mt-6">
          <DemoCard signedIn={!!session} />
        </div>
      )}
      <PricingBlock />

      {session && !isDemoMode && (
        <section id="your-organizations" className="mb-10 scroll-mt-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-3xl">Your organizations</h2>
            <LinkButton href="/orgs/new">New organization</LinkButton>
          </div>
          {orgs.data === undefined ? (
            <Spinner />
          ) : orgs.data.length === 0 ? (
            <Empty>Create an organization for your club or gym to start running tournaments.</Empty>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {orgs.data.map((o) => (
                <Link key={o.id} href={`/o/${o.slug}`}>
                  <Card className="p-4 transition hover:border-accent">
                    <div className="font-semibold">{o.name}</div>
                    <div className="text-sm text-muted">/{o.slug}</div>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}

/** A free way to start: a title and one line. Acts (a button) or links. */
function StartCard({ title, text, href, onClick, disabled }: { title: string; text: string; href?: string; onClick?: () => void; disabled?: boolean }) {
  const body = (
    <>
      <span className="flex items-center justify-between gap-2 font-semibold">
        {title}
        <Icon name="arrow" className="h-4 w-4 text-muted" />
      </span>
      <span className="mt-1 block text-sm text-muted">{text}</span>
    </>
  );
  const className = 'block rounded-2xl border border-border p-4 text-left transition hover:border-text disabled:opacity-60';
  return onClick ? (
    <button type="button" onClick={onClick} disabled={disabled} className={className}>
      {body}
    </button>
  ) : (
    <Link href={href!} className={className}>
      {body}
    </Link>
  );
}
