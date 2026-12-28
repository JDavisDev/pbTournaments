import Link from 'next/link';
import { HelpButton } from '@/components/Help';
import { AppBadges, hasAppLinks } from '@/components/AppBadges';
import { AppHeader } from '@/components/AppHeader';
import { KeyboardShortcuts, ShortcutsLink } from '@/components/KeyboardShortcuts';
import { ConnectionNotice } from '@/components/ConnectionNotice';
import { Toaster } from '@/components/Toaster';
import { BRAND } from '@/lib/brand';

export default function SiteLayout({ children }: LayoutProps<'/'>) {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip">
      <AppHeader />
      <KeyboardShortcuts />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
      <footer className="border-t border-border">
        {hasAppLinks && (
          <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-4 pt-6">
            <p className="font-display text-xl font-bold uppercase">Get the app</p>
            <AppBadges />
          </div>
        )}
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted">
          <p>
            {BRAND.name} © {BRAND.since} {BRAND.owner}. All rights reserved.
          </p>
          <nav className="flex flex-wrap gap-x-5 gap-y-2">
            <HelpButton link />
            <Link href="/docs" className="hover:text-text hover:underline">
              Guides
            </Link>
            <Link href="/planner" className="hover:text-text hover:underline">
              Tournament Planner
            </Link>
            <a href={BRAND.shopUrl} target="_blank" rel="noopener" className="hover:text-text hover:underline">
              Shop
            </a>
            <Link href="/terms" className="hover:text-text hover:underline">
              Terms of Service
            </Link>
            <Link href="/privacy" className="hover:text-text hover:underline">
              Privacy Policy
            </Link>
            <ShortcutsLink />
          </nav>
        </div>
      </footer>
      <ConnectionNotice />
      <Toaster />
    </div>
  );
}
