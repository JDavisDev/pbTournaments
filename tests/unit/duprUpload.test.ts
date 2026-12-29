import { describe, expect, it } from 'vitest';
import { planDuprUpload, type DuprUploadList, type DuprUploadMatch } from '../../web/src/lib/duprUpload';

const match = (over: Partial<DuprUploadMatch> = {}): DuprUploadMatch => ({
  match_id: 'm1',
  label: 'Pool A',
  date: '2026-11-07',
  games: [
    [11, 7],
    [9, 11],
    [11, 5],
  ],
  a_names: ['Pat Lee', 'Sam Cho'],
  a_ids: ['AAAA11', 'BBBB22'],
  a_states: ['ok', 'ok'],
  b_names: ['Jo Park', 'Ty Kim'],
  b_ids: ['CCCC33', 'DDDD44'],
  b_states: ['ok', 'ok'],
  exported_at: null,
  identifier: null,
  match_code: null,
  sent_games: null,
  played: true,
  hold: false,
  disputed: false,
  ...over,
});

const list = (matches: DuprUploadMatch[]): DuprUploadList => ({
  event: 'Fall Open - Mixed 3.5',
  format: 'DOUBLES',
  location: 'Newport Beach, CA',
  score_type: 'RALLY',
  old_users: [],
  matches,
});

const plan = (matches: DuprUploadMatch[]) => planDuprUpload(list(matches), (id) => `${id}.new`);

describe('Send to DUPR', () => {
  it('builds DUPR’s match from ours', () => {
    const { create } = plan([match()]);
    expect(create[0].body).toEqual({
      identifier: 'm1.new',
      event: 'Fall Open - Mixed 3.5',
      bracket: 'Pool A',
      matchDate: '2026-11-07',
      location: 'Newport Beach, CA',
      format: 'DOUBLES',
      matchType: 'RALLY',
      matchSource: 'PARTNER',
      matchPlayType: 'TOURNAMENT',
      matchCompletionType: 'COMPLETED',
      teamA: { player1: 'AAAA11', player2: 'BBBB22', game1: 11, game2: 9, game3: 11 },
      teamB: { player1: 'CCCC33', player2: 'DDDD44', game1: 7, game2: 11, game3: 5 },
    });
  });

  it('leaves out singles’ second player', () => {
    const { create } = plan([match({ a_names: ['Pat Lee'], a_ids: ['AAAA11'], b_names: ['Jo Park'], b_ids: ['CCCC33'], games: [[11, 4]] })]);
    expect(create[0].body.teamA).toEqual({ player1: 'AAAA11', game1: 11 });
  });

  it('updates a corrected score under its own identifier, takes out what no longer counts and leaves the rest', () => {
    const sent = { identifier: 'm.old', match_code: '1001', exported_at: '2026-11-08T00:00:00Z' };
    const p = plan([
      match({ match_id: 'same', ...sent, sent_games: match().games }),
      match({ match_id: 'fixed', ...sent, sent_games: [[11, 7], [9, 11], [11, 9]] }),
      match({ match_id: 'forfeited', ...sent, played: false }),
      match({ match_id: 'by-file', exported_at: '2026-11-08T00:00:00Z' }),
    ]);
    expect(p.unchanged.map((m) => m.match_id)).toEqual(['same', 'by-file']);
    expect(p.update.map((r) => [r.match.match_id, r.body.identifier])).toEqual([['fixed', 'm.old']]);
    expect(p.remove.map((m) => m.match_id)).toEqual(['forfeited']);
    expect(p.create).toEqual([]);
  });

  it('holds back what DUPR would turn down', () => {
    const p = plan([
      match({ match_id: 'none', b_ids: ['CCCC33', null], b_states: ['ok', 'none'] }),
      match({ match_id: 'restricted', a_states: ['restricted', 'ok'] }),
      match({ match_id: 'old', a_states: ['old', 'ok'] }),
      match({ match_id: 'disputed', disputed: true }),
      match({ match_id: 'hold', hold: true }),
      match({ match_id: 'short', games: [[5, 3]] }),
      match({ match_id: 'tie', games: [[10, 10]] }),
      match({ match_id: 'twice', b_ids: ['AAAA11', 'DDDD44'] }),
    ]);
    expect(p.skipped.map((s) => s.reason)).toEqual([
      'No DUPR connected: Ty Kim',
      'Restricted by DUPR from rated play: Pat Lee',
      'DUPR couldn’t confirm rated play for Pat Lee. They need to connect DUPR again on their profile.',
      'A player reported this score as wrong. Look at the report first.',
      'Taken out of DUPR by a director',
      'DUPR only takes games won with at least 6 points',
      'A game is tied, and DUPR needs a winner in every game',
      'The same DUPR account is on the court twice',
    ]);
  });
});
