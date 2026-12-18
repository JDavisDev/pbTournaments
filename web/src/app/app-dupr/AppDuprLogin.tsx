'use client';

// DUPR's login for the mobile app. The app opens this page in a web view;
// once the player logs in to DUPR, the page hands DUPR's tokens to the app
// (its own bridge: window.HyperDupr on Android, a "dupr" message handler on
// iOS), and the app saves the connection with its own sign-in
// (/api/dupr/connect). Reading DUPR's message stays here, in loginTokens, so
// it can change without an app release.
import { useEffect, useState } from 'react';
import { duprLogin, loginTokens } from '@/lib/duprLink';

declare global {
  interface Window {
    HyperDupr?: { tokens: (json: string) => void };
    webkit?: { messageHandlers?: { dupr?: { postMessage: (json: string) => void } } };
  }
}

const toApp = (json: string) => {
  if (window.HyperDupr) window.HyperDupr.tokens(json);
  else if (window.webkit?.messageHandlers?.dupr) window.webkit.messageHandlers.dupr.postMessage(json);
  else return false;
  return true;
};

export function AppDuprLogin() {
  const [frame, setFrame] = useState<{ url: string; origin: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    duprLogin()
      .then((l) => (l.available && l.url && l.origin ? setFrame({ url: l.url, origin: l.origin }) : setNote('Connecting DUPR isn’t available yet.')))
      .catch(() => setNote('Couldn’t reach the site. Check your connection and try again.'));
  }, []);

  useEffect(() => {
    if (!frame) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== frame.origin) return;
      const tokens = loginTokens(e.data);
      if (!tokens) return;
      setFrame(null);
      setNote(toApp(JSON.stringify(tokens)) ? 'Connecting…' : 'Open this from the HyperTournaments app.');
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [frame]);

  if (frame) return <iframe src={frame.url} title="DUPR login" allow="payment" className="w-full flex-1 border-0 bg-white" />;
  return <p className="m-auto p-6 text-center text-muted">{note ?? 'Loading…'}</p>;
}
