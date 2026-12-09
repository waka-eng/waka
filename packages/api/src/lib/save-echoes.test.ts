/** AN ECHO ACROSS TIME: which older saves may come back in a reaction, and
 * how long ago is said (in words, never a date or a numeral).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Both readings are pure. */
import { describe, expect, it } from 'vitest';

import { agoWords, cameBack, ECHO_MIN_AGE_DAYS, pickEchoes, SAVE_ECHO_LIMIT } from './save-echoes.js';

const NOW = new Date('2026-12-06T12:00:00Z');
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

describe('an echo is an older save that came back', () => {
  it('keeps only saves older than a forgetting, nearest first, never one already shown', () => {
    const related = [{ id: 'fresh', createdAt: ago(5) }, { id: 'shown', createdAt: ago(60) }, { id: 'a', createdAt: ago(ECHO_MIN_AGE_DAYS) }, { id: 'b', createdAt: ago(200) }, { id: 'c', createdAt: ago(300) }];
    expect(pickEchoes(related, NOW, new Set(['shown']))).toEqual(['a', 'b'].slice(0, SAVE_ECHO_LIMIT));
  });

  it('says how long ago in words, in both languages, with no numerals', () => {
    for (const days of [21, 40, 90, 200, 400, 900]) {
      const words = agoWords(days);
      expect(`${words.en} ${words.ko}`).not.toMatch(/\p{Nd}/u);
    }
    expect(agoWords(90)).toEqual({ en: 'a couple of months ago', ko: '두어 달 전' });
    expect(agoWords(400).en).toBe('about a year ago');
  });
});

describe('it came back only after a real quiet', () => {
  const echoAt = ago(80);
  const busy = [ago(70), ago(60), ago(50), ago(40)];

  it('came back when nothing like it was saved since and the person kept saving other things', () => {
    expect(cameBack(echoAt, NOW, [{ id: 'echo', createdAt: echoAt }], busy)).toBe(true);
  });

  it('did not come back when something like it was saved in between', () => {
    expect(cameBack(echoAt, NOW, [{ id: 'last-week', createdAt: ago(7) }], busy)).toBe(false);
  });

  it('did not come back when the person was simply away', () => {
    expect(cameBack(echoAt, NOW, [], [])).toBe(false);
    /* Three saves in one evening are one stretch, not a life going on. */
    expect(cameBack(echoAt, NOW, [], [ago(50), ago(50.01), ago(50.02)])).toBe(false);
  });
});
