'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ConnectNotice } from '@/components/ConnectNotice';
import { LogoStacked } from '@/components/Logo';
import { Badge, Button, Card, Empty, ErrorText, LinkButton, Spinner } from '@/components/ui';
import { getLiveTournaments, getMyOrganizations, newTeamEvent, newTournament } from '@/lib/api';
import { auth } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { useAction, useLoad, useSession } from '@/lib/hooks';
import { setViewMode } from '@/lib/viewMode';
import { DemoCard } from '@/components/DemoTools';
import { ListingsNearYou } from './ListingsNearYou';
import { PricingBlock } from '@/components/PricingBlock';
import { isBackendConfigured, isDemoMode, textingAvailable } from '@/lib/config';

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

  if (!isBackendConfigured) return <ConnectNotice />;
  const liveNow = (live.data ?? []).filter((t) => t.status === 'live');

  return (
    <>
      <section className="mb-12 pt-6 pb-4 sm:pt-12">
        <h1>
          <LogoStacked className="h-auto w-full max-w-[34rem]" />
        </h1>
        <p className="mt-5 max-w-xl text-lg text-muted">
          Registration, brackets and live court assignment. {textingAvailable ? 'Players get a text when they’re up' : 'Players see their court on their phone the moment they’re up'}, and the next match
          goes out the moment a score comes in.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          {direct ? (
            <Button variant="primary" disabled={create.busy || opening || session === undefined} onClick={() => start('full')}>
              {create.busy || opening ? 'Creating…' : 'Create Tournament'}
            </Button>
          ) : (
            <LinkButton
              variant="primary"
              href={!session ? '/profile?mode=login' : '#your-organizations'}
            >
              Create Tournament
            </LinkButton>
          )}
          <LinkButton href="/tournaments">Find Tournaments</LinkButton>
        </div>
        <p className="mt-4 text-muted">
          Just need pools and brackets?{' '}
          {directBasic ? (
            <button
              type="button"
              disabled={create.busy || opening || session === undefined}
              onClick={() => start('basic')}
              className="font-medium text-text underline underline-offset-4 hover:text-brand"
            >
              Start a Basic tournament for free:
            </button>
          ) : (
            <Link
              href="/profile?mode=login"
              className="font-medium text-text underline underline-offset-4 hover:text-brand"
            >
              Start a Basic tournament for free:
            </Link>
          )}{' '}
          paste in the teams, check players in if you like, and players follow their courts on the tournament page. No registration or payments.
        </p>
        <p className="mt-2 text-muted">
          Running team play?{' '}
          {directBasic ? (
            <button
              type="button"
              disabled={create.busy || opening || session === undefined}
              onClick={() => start('team')}
              className="font-medium text-text underline underline-offset-4 hover:text-brand"
            >
              Start a team event for free:
            </button>
          ) : (
            <Link href="/profile?mode=login" className="font-medium text-text underline underline-offset-4 hover:text-brand">
              Start a team event for free:
            </Link>
          )}{' '}
          teams of four or more play women’s, men’s and mixed doubles games against each other, with a singles tiebreaker when it’s tied.
          Scores update live game by game.
        </p>
        <p className="mt-2 text-muted">
          Taking sign-ups somewhere else?{' '}
          <Link href="/tournaments/new" className="font-medium text-text underline underline-offset-4 hover:text-brand">
            Advertise your tournament with us for no cost.
          </Link>
        </p>
        <p className="mt-2 text-muted">
          Still planning?{' '}
          <Link href="/planner" className="font-medium text-text underline underline-offset-4 hover:text-brand">
            Try the free Tournament Planner:
          </Link>{' '}
          see how many courts you need and when each division finishes. No account needed.
        </p>
        <ErrorText>{create.error}</ErrorText>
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
