// The time zones a tournament can use, and the one this browser is in. The
// browser's zone comes from Intl, which needs no permission (no location).

export const TIME_ZONES: [zone: string, label: string][] = [
  ['America/New_York', 'Eastern'],
  ['America/Chicago', 'Central'],
  ['America/Denver', 'Mountain'],
  ['America/Phoenix', 'Arizona (no daylight saving)'],
  ['America/Los_Angeles', 'Pacific'],
  ['America/Anchorage', 'Alaska'],
  ['Pacific/Honolulu', 'Hawaii'],
];

/** "-04:00"-style offset of a zone at a moment, or null if the zone is unknown. */
function offsetAt(zone: string, at: Date) {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName');
    return part?.value ?? null;
  } catch {
    return null;
  }
}

/**
 * The listed zone this browser is in, or null (unknown, or outside the list).
 * Zones like America/Detroit or America/Boise match the listed zone with the
 * same clock in winter and summer.
 */
export function localTimeZone(): string | null {
  let zone: string;
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return null;
  }
  if (!zone) return null;
  if (TIME_ZONES.some(([z]) => z === zone)) return zone;
  const year = new Date().getUTCFullYear();
  const moments = [new Date(Date.UTC(year, 0, 15, 12)), new Date(Date.UTC(year, 6, 15, 12))];
  const mine = moments.map((m) => offsetAt(zone, m));
  if (mine.some((o) => o === null)) return null;
  return TIME_ZONES.find(([z]) => moments.every((m, i) => offsetAt(z, m) === mine[i]))?.[0] ?? null;
}
