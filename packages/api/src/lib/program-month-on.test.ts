/**
 * Which of a program's counts may be told (`toldOf`): the arithmetic of the floor.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The counting itself, once, on rows, is in
 * `routes/program-month-on.db.test.ts`.
 */
import { describe, expect, it } from 'vitest';

import { toldOf } from './program-month-on.js';

const n = { students: 40, opened: 30, asked: 25, answered: 20, onlyDid: 5, onlyStill: 5, both: 5 };
describe('what is told of a program a month on', () => {
  it('all five beside how many never opened WAKA', () => {
    expect(toldOf(n)).toEqual({ asked: 25, answered: 20, did: 10, still: 10, both: 5, neverOpened: 10 });
  });
  it('one small part holds back the three it could be worked out from', () => {
    for (const small of [{ onlyDid: 2 }, { onlyStill: 1 }, { both: 3 }, { onlyDid: 8 }]) expect(toldOf({ ...n, ...small }), JSON.stringify(small)).toMatchObject({ answered: 20, did: null, still: null, both: null });
  });
  it('nothing where everybody who answered said the same: it would be each one\'s own answer', () => {
    expect(toldOf({ ...n, onlyDid: 0, onlyStill: 0, both: 0 })).toMatchObject({ did: null, still: null, both: null });
    expect(toldOf({ ...n, onlyDid: 0, onlyStill: 20, both: 0 })).toMatchObject({ did: null, still: null, both: null });
  });
  it('and not a figure that leaves out fewer than five, nor the answers when how many answered is held back', () => {
    expect(toldOf({ ...n, opened: 38 }).neverOpened).toBeNull();
    expect(toldOf({ ...n, asked: 28 }).asked).toBeNull();
    expect(toldOf({ ...n, answered: 22, onlyDid: 6, onlyStill: 6 })).toMatchObject({ answered: null, did: null, still: null, both: null });
  });
});
