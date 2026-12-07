/**
 * The hidden twin against real Postgres: the reaction's why is embedded
 * onto its row, the person's older whys and topic vectors are read, and a
 * pair is recorded in shadow; a save that left memory is never a twin.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the embedding client, injected,
 * returns a fixed unit axis for the why (no model is called in tests), and
 * the older saves' vectors are written straight in, because what is under
 * test is the read, the ranking and the record, not how vectors are made.
 */
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { enableFixtureEmbedding2 } from '../../test/helpers/embedding2.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { EMBEDDING_2_SPACE } from './embedding-2-space.js';
import { recordWhyTwin } from './save-twins.js';

let t: TestDatabase;
const axis = (i: number, j?: number) => Array.from({ length: 768 }, (_, k) => (k === i ? 1 : j !== undefined && k === j ? 0.2 : 0));
const client = { model: EMBEDDING_2_SPACE.id, dimensions: 768, embed: async () => axis(0) };

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t.cleanup(); });
beforeEach(async () => { await t.truncateAll(); });

async function person() {
  const [a] = await t.sql`INSERT INTO accounts(email) VALUES(${`twin-${Math.random()}@example.test`}) RETURNING id`;
  const [p] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${a!.id},'human','P') RETURNING id`;
  await enableFixtureEmbedding2(t, p!.id as string);
  return p!.id as string;
}
async function saved(profileId: string, daysAgo: number, why: string, whyVector: number[] | null, topic: number[], words = 'x') {
  const [i] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES(${profileId},${words},now() - (${daysAgo} || ' days')::interval) RETURNING id`;
  await t.sql`INSERT INTO inspiration_embeddings(profile_id,inspiration_id,model,input_scope,dimensions,input_hash,embedding)
    VALUES(${profileId},${i!.id},${EMBEDDING_2_SPACE.id},'personal',768,'synthetic',${JSON.stringify(topic)}::jsonb)`;
  await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,why,why_embedding,why_embedding_model)
    VALUES(${profileId},${i!.id},'a line',${why},${whyVector ? JSON.stringify(whyVector) : null}::jsonb,${whyVector ? EMBEDDING_2_SPACE.id : null})`;
  return i!.id as string;
}

it('embeds the why and records the far-topic, near-why save from months ago', async () => {
  const profileId = await person();
  /* thirty ordinary saves: why on other axes, topic near the new save's */
  for (let n = 0; n < 30; n += 1) await saved(profileId, 60 + n, 'an ordinary reason, about something else', axis(10 + n), axis(1, 2 + n));
  const cabin = await saved(profileId, 200, 'someone living inside the thing they made by hand', axis(0, 5), axis(300));
  const today = await saved(profileId, 0, 'someone living inside the work of their own hands', null, axis(1));

  const pick = await recordWhyTwin(t.db as never, { profileId, inspirationId: today, client });
  expect(pick?.twinId).toBe(cabin);
  const [row] = await t.sql`SELECT why_embedding_model, twin_id FROM save_reactions r LEFT JOIN save_twins tw USING (profile_id, inspiration_id)
    WHERE r.inspiration_id = ${today}`;
  expect(row).toMatchObject({ why_embedding_model: EMBEDDING_2_SPACE.id, twin_id: cabin });
});

it('never pairs with a save that left memory', async () => {
  const profileId = await person();
  for (let n = 0; n < 30; n += 1) await saved(profileId, 60 + n, 'an ordinary reason, about something else', axis(10 + n), axis(1, 2 + n));
  const cabin = await saved(profileId, 200, 'someone living inside the thing they made by hand', axis(0, 5), axis(300));
  await t.sql`UPDATE inspirations SET memory_excluded_at = now() WHERE id = ${cabin}`;
  const today = await saved(profileId, 0, 'someone living inside the work of their own hands', null, axis(1));
  expect((await recordWhyTwin(t.db as never, { profileId, inspirationId: today, client }))?.twinId).not.toBe(cabin);
});

/* THE FILE TO LABEL (`lib/twin-labels.ts`): one person's pairs, both saves'
   words and whys, and nothing of anyone else's or of a save that left memory. */
it('exports one person\'s pairs to label, and no one else\'s', async () => {
  const { readTwinPairs } = await import('./twin-labels.js');
  const mine = await person(), theirs = await person();
  const pairOf = async (profileId: string, words: string) => {
    const a = await saved(profileId, 0, 'living inside what one made', axis(0), axis(1), words);
    const b = await saved(profileId, 120, 'living inside the made thing', axis(0), axis(2));
    await t.sql`INSERT INTO save_twins(profile_id,inspiration_id,twin_id,why_similarity,topic_similarity,why_rank,topic_rank,candidates)
      VALUES(${profileId},${a},${b},0.9,0.1,0.95,0.2,30)`;
    return { a, b };
  };
  const kept = await pairOf(mine, 'The bakery owner remembers every regular.');
  const left = await pairOf(mine, 'A save that left memory.');
  await t.sql`UPDATE inspirations SET memory_excluded_at = now() WHERE id = ${left.b}`;
  await pairOf(theirs, 'Someone else\'s save.');

  const pairs = await readTwinPairs(t.db as never, mine);
  expect(pairs.map(p => p.pair)).toEqual([kept.a]);
  expect(pairs[0]).toMatchObject({ save: 'The bakery owner remembers every regular.', saveWhy: 'living inside what one made', twinWhy: 'living inside the made thing' });
});
