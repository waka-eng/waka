/**
 * Which of a program's counts may be told (`toldOf`): the arithmetic of the floor.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The counting itself, once, on rows, is in
 * `routes/program-month-on.db.test.ts`.
 */
import { describe, expect, it } from 'vitest';

import { toldOf } from './program-month-on.js';

const n = { students: 40, opened: 30, asked: 25, answered: 20, did: 8, still: 7, quiet: 5 };
describe('what is told of a program a month on', () => {
  it('each answer beside how many never opened WAKA', () => {
    expect(toldOf(n)).toEqual({ asked: 25, answered: 20, did: 8, still: 7, quiet: 5, neverOpened: 10 });
  });
  it('one small answer holds back the three it could be worked out from', () => {
    for (const small of [{ did: 2, still: 13 }, { did: 14, still: 1 }, { did: 12, still: 5, quiet: 3 }]) expect(toldOf({ ...n, ...small }), JSON.stringify(small)).toMatchObject({ answered: 20, did: null, still: null, quiet: null });
  });
  it('nothing where everybody who answered said the same: it would be each one\'s own answer', () => {
    for (const same of [{ did: 20, still: 0, quiet: 0 }, { did: 0, still: 20, quiet: 0 }, { did: 0, still: 0, quiet: 20 }]) expect(toldOf({ ...n, ...same })).toMatchObject({ did: null, still: null, quiet: null });
  });
  it('and not a figure that leaves out fewer than five, nor the answers when how many answered is held back', () => {
    expect(toldOf({ ...n, opened: 38 }).neverOpened).toBeNull();
    expect(toldOf({ ...n, asked: 28 }).asked).toBeNull();
    expect(toldOf({ ...n, answered: 22, did: 10 })).toMatchObject({ answered: null, did: null, still: null, quiet: null });
  });
});
