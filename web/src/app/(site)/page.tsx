'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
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
  ['Set it up', 'Divisions, formats, prices and start times.'],
  ['Take sign-ups', 'Players register, pay, and check in with a QR code.'],
  ['Run it live', 'Free courts call the next match. Players enter scores.'],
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
      {/* The opening band: green, the width of the window. */}
      <Band className="-mt-6 mb-12 bg-hero text-white">
        <div className="grid items-center gap-10 py-14 sm:py-20 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <h1 className="max-w-3xl text-5xl text-white sm:text-7xl">{BRAND.tagline}</h1>
            <p className="mt-5 max-w-xl text-lg text-white/85 sm:text-xl">
              Sign-ups, pools and brackets, and courts called the moment one frees up.
            </p>
            <ul className="mt-6 flex flex-wrap gap-2" aria-label="Features">
              {features.map(([icon, label]) => (
                <li key={label} className="flex items-center gap-1.5 rounded-full bg-white/12 py-1 pr-3 pl-2.5 text-sm font-medium sm:gap-2 sm:py-1.5 sm:pr-4 sm:pl-3 sm:text-base">
                  <Icon name={icon} className="h-4 w-4 text-white/80" />
                  {label}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap gap-3">
              {direct ? (
                <Button variant="onHero" disabled={busy} onClick={() => start('full')}>
                  {create.busy || opening ? 'Creating…' : 'Create Tournament'}
                </Button>
              ) : (
                <LinkButton variant="onHero" href={!session ? '/profile?mode=login' : '#your-organizations'}>
                  Create Tournament
                </LinkButton>
              )}
              <LinkButton variant="onHeroOutline" href="/tournaments">
                Find Tournaments
              </LinkButton>
            </div>
            <div className="mt-3 max-w-xl">
              <ErrorText>{create.error}</ErrorText>
            </div>
          </div>
          <BracketArt className="hidden w-80 lg:block xl:w-96" />
        </div>
      </Band>

      {/* The free ways in: one line each. */}
      <section className="mb-14">
        <h2 className="mb-4 text-3xl">Start for free</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StartCard
            icon="pen"
            title="Basic tournament"
            text="Paste in teams and run pools and brackets."
            onClick={directBasic ? () => start('basic') : undefined}
            href={directBasic ? undefined : '/profile?mode=login'}
            disabled={busy}
          />
          <StartCard
            icon="people"
            title="Team event"
            text="Teams play a set of doubles games, scored live."
            onClick={directBasic ? () => start('team') : undefined}
            href={directBasic ? undefined : '/profile?mode=login'}
            disabled={busy}
          />
          <StartCard icon="clock" title="Tournament Planner" text="Courts needed and finish times. No account." href="/planner" />
          <StartCard icon="megaphone" title="List your tournament" text="Taking sign-ups elsewhere? Get found here." href="/tournaments/new" />
        </div>
      </section>

      <Band className="mb-14 bg-surface-2">
        <section className="py-14">
          <h2 className="mb-6 text-3xl">How the day runs</h2>
          <ol className="grid gap-3 sm:grid-cols-3">
            {steps.map(([title, text], i) => (
              <li key={title} className="rounded-2xl bg-surface p-6">
                <span className="tnum font-display text-5xl leading-none font-extrabold text-brand">0{i + 1}</span>
                <p className="mt-3 text-xl font-semibold">{title}</p>
                <p className="mt-1 text-muted">{text}</p>
              </li>
            ))}
          </ol>
        </section>
      </Band>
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

/** A band the width of the window, its content lined up with the page's. */
function Band({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`mx-[calc(50%-50vw)] ${className}`}>
      <div className="mx-auto max-w-7xl px-4">{children}</div>
    </div>
  );
}

/** An eight-team bracket, drawn in faint lines, with one team's way to the final in white. */
function BracketArt({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 336 300" fill="none" strokeWidth="6" aria-hidden className={className}>
      <path
        className="stroke-white/20"
        d="M0 30H80V64H0M0 98H80V132H0M0 166H80V200H0M0 234H80V268H0M80 47H160M80 115H160M80 183H160M80 251H160M160 47V115M160 183V251M160 81H240M160 217H240M240 81V217M240 149H330"
      />
      <path className="stroke-white" d="M0 98H80V115H160V81H240V149H330" />
    </svg>
  );
}

/** A free way to start: an icon, a title and one line. Acts (a button) or links. */
function StartCard({
  icon,
  title,
  text,
  href,
  onClick,
  disabled,
}: {
  icon: IconName;
  title: string;
  text: string;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const body = (
    <>
      <span className="mb-3 flex items-center justify-between gap-2">
        <span className="grid h-10 w-10 place-items-center rounded-full bg-live-soft text-brand">
          <Icon name={icon} className="h-5 w-5" />
        </span>
        <Icon name="arrow" className="h-4 w-4 text-muted" />
      </span>
      <span className="block font-semibold">{title}</span>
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
