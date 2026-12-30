/** WHAT THE WRITER NAMED, STORED AND LIT (2026-12-29; `line-words.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider answers from a
 * written fixture, because no test calls a model. The write, its checks, the
 * column, the reads and the trigger that takes a line away are real, on a real
 * database. Every word is invented. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { SaveReactionInput, SaveReactionResult } from './model-provider.js';
import { readBeside } from './save-beside.js';
import { readSaveLink } from './save-close.js';
import { readSaveReaction, writeSaveReaction } from './save-reactions.js';

const KILN = 'The potter sits alone by the kiln all night', OVEN = 'The baker lights the oven alone at three', LINE = 'The potter and the baker both keep a fire on alone.';
let t: TestDatabase, seq = 0;
beforeAll(async () => { t = await createTestDatabase(); });
beforeEach(async () => { await t.truncateAll(); });
afterEach(() => { vi.unstubAllEnvs(); });
afterAll(async () => { await t?.cleanup(); });

async function written(on: SaveReactionResult['on']) {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`words-${++seq}@example.test`}) RETURNING id`;
  const profileId = (await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account!.id},'human','Owner','en-US') RETURNING id`)[0]!.id as string;
  const save = async (text: string, days: number) => (await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},now()-make_interval(days=>${days})) RETURNING id`)[0]!.id as string;
  const oven = await save(OVEN, 20), kiln = await save(KILN, 1);
  /* Both have been read, and are nothing to leave alone (`tender.ts`): only then is one joined to the other. */
  await t.sql`UPDATE inspirations i SET tender=false, tender_revision=r.personal_revision FROM inspiration_revisions r WHERE r.inspiration_id=i.id AND i.profile_id=${profileId}`;
  const reactToSave = vi.fn(async (_input: SaveReactionInput): Promise<SaveReactionResult> => ({ line: LINE, anchor: 'potter', connectsTo: [oven], ...(on ? { on } : {}) }));
  expect(await writeSaveReaction(t.db as never, { reactToSave }, { profileId, inspirationId: kiln })).toBe('written');
  const words = async () => { const link = (await readSaveLink(t.db as never, profileId, kiln, await readSaveReaction(t.db as never, profileId, kiln)))!; return [link.save.ownLit?.map(one => one.text), link.save.lit?.map(one => one.text), link.save.litFrom]; };
  const stored = async () => (await t.sql`SELECT moment FROM save_reactions WHERE inspiration_id=${kiln}`)[0]?.moment;
  return { profileId, oven, kiln, reactToSave, words, stored };
}
const NAMED = { own: 'all night', other: 'at three' };

it('off: nothing is asked for and nothing is stored, even when an answer carries it', async () => {
  const w = await written(NAMED);
  expect(w.reactToSave.mock.calls[0]![0]).not.toHaveProperty('namesWords');
  expect(await w.stored()).toBeNull();
  expect(await w.words()).toEqual([['potter', 'alone'], ['baker', 'alone'], 'line']);
});

it('on: asked for in the one call, kept, and lit from both ends; off again, code decides', async () => {
  vi.stubEnv('WAKA_LINE_WORDS', '1');
  const w = await written(NAMED);
  expect(w.reactToSave).toHaveBeenCalledOnce();
  expect(w.reactToSave.mock.calls[0]![0].namesWords).toBe(true);
  expect(await w.stored()).toEqual({ standsOn: NAMED });
  expect(await w.words()).toEqual([['all night'], ['at three'], 'quote']);
  const [fromOven] = (await readBeside(t.db as never, w.profileId, w.oven)).beside;
  expect([fromOven!.save.ownLit![0]!.text, fromOven!.save.lit![0]!.text], 'the earlier one is the one that stays').toEqual(['at three', 'all night']);
  vi.stubEnv('WAKA_LINE_WORDS', '');
  expect((await w.words())[2]).toBe('line');
});

it('on, and not word for word: none is stored and the light is code\'s own', async () => {
  vi.stubEnv('WAKA_LINE_WORDS', '1');
  for (const on of [{ own: 'the whole night', other: 'at three' }, { own: 'all night', other: 'at four' }, undefined]) {
    const w = await written(on);
    expect(await w.stored()).toBeNull();
    expect((await w.words())[2]).toBe('line');
  }
});

it('they go with the line when either one changes or leaves', async () => {
  vi.stubEnv('WAKA_LINE_WORDS', '1');
  const w = await written(NAMED);
  await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${w.oven}`;
  expect(await w.stored()).toBeUndefined();
});
