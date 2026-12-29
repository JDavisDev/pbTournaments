'use client';

// Connecting DUPR: DUPR's own login in a dialog. Only this makes a rating
// official: DUPR doesn't allow typed DUPR IDs.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { disconnectMyDupr, getMyDupr } from '@/lib/api';
import { BRAND } from '@/lib/brand';
import { connectDupr, duprLogin, duprStale, loginTokens, stopDuprUpdates, syncMyDupr } from '@/lib/duprLink';
import { useAction, useLoad } from '@/lib/hooks';
import { reloadProfile } from '@/lib/profile';
import type { DuprLink } from '@/lib/types';
import { toast } from './Toaster';
import { Badge, Button, ErrorText, Modal, Spinner } from './ui';

/** A DUPR rating as DUPR shows it (3.825), or NR for none yet. */
export const duprRating = (v: string | number | null) => (v === null || v === '' ? 'NR' : Number(v).toFixed(3));

const reason = (err: unknown) => (err as Error).message;

/** Opens DUPR's login; once the player logs in, connects that account. */
export function ConnectDuprButton({
  onConnected,
  variant = 'primary',
  size = 'md',
  children = 'Connect DUPR',
}: {
  onConnected: (link: DuprLink) => void;
  variant?: 'primary' | 'secondary';
  size?: 'sm' | 'md';
  children?: ReactNode;
}) {
  const [frame, setFrame] = useState<{ url: string; origin: string } | null>(null);
  const { busy, run } = useAction();

  useEffect(() => {
    if (!frame) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== frame.origin) return;
      const tokens = loginTokens(e.data);
      if (!tokens) return;
      setFrame(null);
      run(async () => {
        try {
          const link = await connectDupr(tokens);
          await reloadProfile().catch(() => null);
          toast(`DUPR connected. Doubles ${duprRating(link.doubles)}, singles ${duprRating(link.singles)}.`);
          onConnected(link);
        } catch (err) {
          toast(`Couldn’t connect DUPR. ${reason(err)}`, 'error');
        }
      });
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [frame, run, onConnected]);

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={busy}
        onClick={() =>
          run(async () => {
            try {
              const login = await duprLogin();
              if (!login.available || !login.url || !login.origin) {
                return toast('Connecting DUPR isn’t available on this site yet.', 'error');
              }
              setFrame({ url: login.url, origin: login.origin });
            } catch (err) {
              toast(`Couldn’t open DUPR’s login. ${reason(err)}`, 'error');
            }
          })
        }
      >
        {busy ? 'Connecting…' : children}
      </Button>
      <Modal open={!!frame} onClose={() => setFrame(null)} title="Connect DUPR">
        {frame && (
          <iframe
            src={frame.url}
            title="DUPR login"
            allow="payment"
            className="h-[min(40rem,72dvh)] w-full rounded-xl border-0 bg-white"
          />
        )}
      </Modal>
    </>
  );
}

/** The profile's DUPR section: the official rating once connected, or a way to connect. */
export function DuprSection() {
  const link = useLoad(() => getMyDupr(), []);
  const { busy, run } = useAction();
  const [confirming, setConfirming] = useState(false);
  const reload = () => link.reload();
  // Ratings over a day old: fetch them from DUPR again, once. Only a problem is worth a message.
  const synced = useRef(false);
  useEffect(() => {
    if (!link.data || synced.current || !duprStale(link.data)) return;
    synced.current = true;
    syncMyDupr()
      .then((fresh) => {
        if (!fresh) return toast('Your DUPR login expired, so your ratings may be out of date. Disconnect DUPR, then connect it again.', 'error');
        link.reload();
        return reloadProfile().catch(() => null);
      })
      .catch((err) => toast(`Couldn’t update your DUPR ratings. ${reason(err)}`, 'error'));
  }, [link]);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-3xl">DUPR</h2>
      {link.error ? (
        <ErrorText>{link.error}</ErrorText>
      ) : link.data === undefined ? (
        <Spinner />
      ) : link.data === null ? (
        <>
          <p className="text-muted">
            Connect your DUPR account to show your official rating. You only need it for tournaments that require DUPR.
          </p>
          <div className="self-start">
            <ConnectDuprButton onConnected={reload} />
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-4 rounded-2xl bg-surface-2 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-muted">DUPR ID</p>
              <p className="font-mono text-lg font-semibold">{link.data.dupr_id}</p>
            </div>
            <Badge tone="live">Connected</Badge>
          </div>
          <dl className="grid grid-cols-2 gap-3">
            <div>
              <dt className="text-sm text-muted">Doubles</dt>
              <dd className="text-3xl font-semibold tabular-nums">{duprRating(link.data.doubles)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Singles</dt>
              <dd className="text-3xl font-semibold tabular-nums">{duprRating(link.data.singles)}</dd>
            </div>
          </dl>
          <p className="text-sm text-muted">Official DUPR ratings, updated {new Date(link.data.checked_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.</p>
          {!link.data.rated_play && (
            <p className="rounded-lg bg-late-soft px-3 py-2 text-sm text-late">
              DUPR has restricted your account from rated play, so you can’t enter divisions whose results go to DUPR.
            </p>
          )}
          {confirming ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm">Disconnect DUPR from this account?</span>
              <Button
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    try {
                      // DUPR stops sending rating changes; not a reason to stay connected.
                      await stopDuprUpdates().catch(() => null);
                      await disconnectMyDupr();
                    } catch (err) {
                      return toast(`Couldn’t disconnect DUPR. ${reason(err)}`, 'error');
                    }
                    await reloadProfile().catch(() => null);
                    toast('DUPR disconnected.');
                    setConfirming(false);
                    reload();
                  })
                }
              >
                Disconnect
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
                Keep
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="ghost" className="self-start" onClick={() => setConfirming(true)}>
              Disconnect DUPR
            </Button>
          )}
        </div>
      )}
      <p className="text-sm text-muted">
        Trouble connecting? Email{' '}
        <a href={`mailto:${BRAND.contactEmail}`} className="font-medium text-text underline">
          {BRAND.contactEmail}
        </a>
        . For your rating, DUPR login or DUPR+, contact DUPR.
      </p>
    </section>
  );
}
