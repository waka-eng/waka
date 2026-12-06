/** SEASON WORDS FOR ECHOES (founder, 2026-12-06: store only which way the
 * seasons run, never the time zone).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. `seasonWords` and the
 * reaction gate are pure functions of their arguments. */
import { describe, expect, it } from 'vitest';
import { seasonWords } from './seasons.js';
import { gateSaveReaction } from './save-reaction-gates.js';

const at = (iso: string) => new Date(`${iso}T12:00:00Z`);

describe('seasonWords', () => {
  it('names the season an earlier save was made in, flipped in the south', () => {
    expect(seasonWords(at('2026-04-10'), at('2026-11-20'), 'north')).toEqual({ en: 'in the spring', ko: '봄에' });
    expect(seasonWords(at('2026-04-10'), at('2026-11-20'), 'south')).toEqual({ en: 'in the autumn', ko: '가을에' });
    expect(seasonWords(at('2026-01-05'), at('2026-07-01'), 'north')).toEqual({ en: 'in the winter', ko: '겨울에' });
  });

  it('names nothing without a zone, in the tropics, or for the season it still is', () => {
    expect(seasonWords(at('2026-04-10'), at('2026-11-20'), null)).toBeNull();
    expect(seasonWords(at('2026-04-10'), at('2026-11-20'), 'none')).toBeNull();
    expect(seasonWords(at('2026-12-02'), at('2027-02-10'), 'north'), 'a few weeks ago, in the winter, said in the winter').toBeNull();
  });

  it('names the same season again once it is about a year back', () => {
    expect(seasonWords(at('2025-12-20'), at('2026-12-05'), 'north')).toEqual({ en: 'in the winter', ko: '겨울에' });
  });
});

describe('the reaction gate on seasons', () => {
  const ECHO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const context = (season?: { en: string; ko: string }) => ({
    ground: 'A cabin built alone over three summers of weekends', recent: [],
    echoes: [{ id: ECHO, ago: { en: 'months ago', ko: '몇 달 전' }, ...(season ? { season } : {}) }],
  });
  const line = (text: string, connectsTo: string[] = [ECHO]) => ({ line: text, anchor: 'cabin', connectsTo });

  it('keeps a season code gave for the cited save', () => {
    const gated = gateSaveReaction(line('A cabin again, like the one you kept in the spring.'), context({ en: 'in the spring', ko: '봄에' }));
    expect(gated?.line).toBe('A cabin again, like the one you kept in the spring.');
  });

  it('drops a season nobody gave it, in either language', () => {
    expect(gateSaveReaction(line('A cabin again, like the one you kept in the spring.'), context())).toBeNull();
    expect(gateSaveReaction(line('A cabin again, like the one you kept in the winter.'), context({ en: 'in the spring', ko: '봄에' }))).toBeNull();
    expect(gateSaveReaction(line('봄에 남긴 cabin이 또 보이네.'), context())).toBeNull();
  });

  it('lets a season stand that the save itself names', () => {
    const gated = gateSaveReaction(line('A cabin built over summers, by hand.', []), context());
    expect(gated?.line).toBe('A cabin built over summers, by hand.');
  });
});
