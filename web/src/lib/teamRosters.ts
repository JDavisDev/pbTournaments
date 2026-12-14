// A team's players as typed in a team event's Setup, a player per line with M
// or F (W) after the name, as add_team_rosters() takes them:
//
//   Pat Davis M
//   Jo Park F

export interface RosterPlayer {
  first_name: string;
  last_name: string;
  gender: 'male' | 'female' | null;
}

// M, F, W, male or female (not "man": it's a surname too).
const GENDER = /^(?:\(?\s*)(m|male|f|female|w)(?:\s*\)?)$/i;

/** "Pat Davis M", "Pat Davis (F)", "Pat Davis - W" or just "Pat Davis". */
export function parseRosterPlayer(text: string): RosterPlayer | null {
  let rest = text.trim().replace(/^[-•*\d.)\s]+(?=\D)/, '');
  let gender: RosterPlayer['gender'] = null;
  const marker = /(?:\s*[-–,]\s*|\s+)(\(?\s*[a-z]+\s*\)?)$/i.exec(rest);
  if (marker && GENDER.test(marker[1])) {
    gender = /^\(?\s*m/i.test(marker[1]) ? 'male' : 'female';
    rest = rest.slice(0, marker.index).trim();
  }
  if (!rest) return null;
  const parts = rest.split(/\s+/);
  const last = parts.pop()!;
  return { first_name: parts.join(' ') || '-', last_name: last, gender };
}

/** One team's players, a player per line ("Pat Davis M"). Blank lines are skipped. */
export function parsePlayerLines(text: string): RosterPlayer[] {
  return text
    .split('\n')
    .map(parseRosterPlayer)
    .filter((p): p is RosterPlayer => !!p);
}

/**
 * What doesn't fit the games yet, for one team: players without M or F, or too
 * few women or men to play its women's, men's and mixed games.
 */
export function rosterNotes(players: RosterPlayer[], games: string[]): string[] {
  const notes: string[] = [];
  if (players.length > 16) notes.push('A team can have up to 16 players.');
  const gendered = games.some((g) => g !== 'open');
  if (!gendered) return notes;
  const unmarked = players.filter((p) => !p.gender).length;
  if (unmarked) notes.push(`Add M or F after ${unmarked === 1 ? 'one player' : `${unmarked} players`}, for the women’s, men’s and mixed games.`);
  const women = players.filter((p) => p.gender === 'female').length;
  const men = players.filter((p) => p.gender === 'male').length;
  const needWomen = games.includes('womens') ? 2 : games.includes('mixed') ? 1 : 0;
  const needMen = games.includes('mens') ? 2 : games.includes('mixed') ? 1 : 0;
  if (players.length > 0 && !unmarked) {
    if (women < needWomen) notes.push(`Needs at least ${needWomen} ${needWomen === 1 ? 'woman' : 'women'} (has ${women}).`);
    if (men < needMen) notes.push(`Needs at least ${needMen} ${needMen === 1 ? 'man' : 'men'} (has ${men}).`);
  }
  return notes;
}
