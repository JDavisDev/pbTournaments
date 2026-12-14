// Rosters pasted into a team event's Setup, as add_team_rosters() takes them.
//
// A team per block (blank line between teams): its name, then a player per line
// with M or F (W) after the name.
//
//   Kitchen Kings
//   Pat Davis M
//   Jo Park F
//
// Or a team per line: "Kitchen Kings: Pat Davis (M), Jo Park (F)".

export interface RosterPlayer {
  first_name: string;
  last_name: string;
  gender: 'male' | 'female' | null;
}

export interface PastedRoster {
  name: string;
  players: RosterPlayer[];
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

export function parseRosters(text: string): PastedRoster[] {
  const teams: PastedRoster[] = [];
  for (const block of text.split(/\n\s*\n/)) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    if (lines.every((l) => l.includes(':'))) {
      for (const line of lines) {
        const [name, list] = [line.slice(0, line.indexOf(':')).trim(), line.slice(line.indexOf(':') + 1)];
        const players = list
          .split(/\s*[,/;]\s*/)
          .map(parseRosterPlayer)
          .filter((p): p is RosterPlayer => !!p);
        teams.push({ name, players });
      }
      continue;
    }
    const [name, ...rest] = lines;
    teams.push({
      name: name.replace(/:$/, '').trim(),
      players: rest.map(parseRosterPlayer).filter((p): p is RosterPlayer => !!p),
    });
  }
  return teams;
}

/** What's worth a second look before adding: no players, or genders that don't fit the games. */
export function rosterWarnings(teams: PastedRoster[], needsGender: boolean): string[] {
  const warnings: string[] = [];
  for (const t of teams) {
    if (t.players.length === 0) warnings.push(`${t.name || 'A team'} has no players.`);
    else if (needsGender && t.players.some((p) => !p.gender)) warnings.push(`${t.name}: add M or F after each player, for the women’s, men’s and mixed games.`);
  }
  return warnings;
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
