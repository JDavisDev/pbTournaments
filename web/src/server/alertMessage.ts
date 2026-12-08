// An alert's words, from the queued text (server/texts.ts sends it to phones).

/** A text's wording for an alert: the link is the tap, so it comes out of the words. */
export const alertText = (body: string) => body.replace(/:?\s*\{url\}/g, '').replace(/\s+/g, ' ').trim();

/** What an alert needs to lead with the court (claim_notifications). */
export interface AlertSource {
  kind: string;
  body: string;
  tournament_name?: string | null;
  court_name?: string | null;
  event_name?: string | null;
  opponent?: string | null;
}

/**
 * An alert's title and body. Court calls lead with the court ("Court 3 · You're
 * up"), so the lock screen or a watch shows where to go at a glance; the rest
 * keep the text's wording under the tournament's name.
 */
export function alertMessage(n: AlertSource, fallbackTitle: string): { title: string; body: string } {
  const court = n.court_name?.trim();
  const versus = [n.opponent ? `vs ${n.opponent}` : null, n.event_name].filter(Boolean).join(' · ');
  if (court && n.kind === 'court_assigned') {
    return { title: `${court} · You’re up`, body: `${versus ? `${versus}. ` : ''}Tap to enter the score when you finish.` };
  }
  if (court && n.kind === 'court_changed') {
    return { title: `Court change: now ${court}`, body: `${versus ? `${versus}. ` : ''}Tap to enter the score when you finish.` };
  }
  const title = n.kind === 'match_called_off' ? 'Match called off' : n.tournament_name || fallbackTitle;
  return { title, body: alertText(n.body) };
}
