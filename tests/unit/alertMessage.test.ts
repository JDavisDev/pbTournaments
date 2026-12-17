import { describe, expect, it } from 'vitest';
import { alertMessage } from '../../web/src/server/alertMessage';

const call = {
  kind: 'court_assigned',
  body: 'Your match is ready on COURT 3 versus Smith/Jones, promptly report your scores here: {url} when finished.',
  tournament_name: 'Fall Classic',
  court_name: 'Court 3',
  event_name: 'Men’s 3.5',
  opponent: 'Smith/Jones',
};

describe('alert wording', () => {
  it('leads a court call with the court', () => {
    expect(alertMessage(call, 'HyperTournaments')).toEqual({
      title: 'Court 3 · You’re up',
      body: 'vs Smith/Jones · Men’s 3.5. Tap to enter the score when you finish.',
    });
    expect(alertMessage({ ...call, kind: 'court_changed', court_name: 'Court 5' }, 'HyperTournaments').title).toBe(
      'Court change: now Court 5',
    );
  });

  it('keeps the text’s words, without the link, for everything else', () => {
    expect(
      alertMessage(
        {
          kind: 'message',
          body: 'Lunch is ready: {url}',
          tournament_name: 'Fall Classic',
        },
        'HyperTournaments',
      ),
    ).toEqual({
      title: 'Fall Classic',
      body: 'Lunch is ready',
    });
    // No court known (it moved off one): the text as it was.
    expect(alertMessage({ ...call, court_name: null }, 'HyperTournaments')).toEqual({
      title: 'Fall Classic',
      body: 'Your match is ready on COURT 3 versus Smith/Jones, promptly report your scores here when finished.',
    });
  });
});
