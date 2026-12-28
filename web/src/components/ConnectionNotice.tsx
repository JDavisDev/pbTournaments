'use client';

// While a live screen can't refresh (lib/hooks.ts): it keeps showing what it
// last had, and this says so until it's caught up.
import { useSyncExternalStore } from 'react';
import { anyBehind, onBehindChange } from '@/lib/connection';

export function ConnectionNotice() {
  const behind = useSyncExternalStore(onBehindChange, anyBehind, () => false);
  if (!behind) return null;
  return (
    <p role="status" className="pointer-events-none fixed top-2 left-1/2 z-50 -translate-x-1/2 rounded-full bg-called-soft px-4 py-2 text-sm font-medium whitespace-nowrap text-called shadow-lg">
      Connection lost. Trying again…
    </p>
  );
}
