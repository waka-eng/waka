/** THE ECHOES READ FURTHER BACK THAN RECURRENCE (research report, 2026-12-06:
 * "the echo search reads only the newest 500 saves"). A save from long ago
 * with 600 unrelated saves after it is still found as an echo, while the
 * recurrence scan, which keeps its policy's 500, does not reach it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the vectors are synthetic unit axes
 * (the old save's through the real indexer, the 600 written straight in), and the embedding policy is
 * the shared fixture, because what is under test is how far the scan reads
 * stored vectors, not how a model makes them. The scan and the SQL are real.
 */
import { afterAll, beforeAll, expect, it } from 'vitest';

import { enableFixtureEmbedding2, fixtureEmbedding2Policy } from '../../test/helpers/embedding2.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { EMBEDDING_2_SPACE } from './embedding-2-space.js';
import { ensureInspirationEmbedding } from './inspiration-embeddings.js';
import { ECHO_HISTORY_SCAN_ROWS } from './save-echoes.js';
import { findRelatedInspirations } from './signal-derivation.js';

let t: TestDatabase;
const vector = (axis = 0) => Array.from({ length: 768 }, (_, i) => (i === axis ? 1 : 0));
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t.cleanup(); });

it('finds an old save behind six hundred newer ones, which recurrence does not reach', async () => {
  const [a] = await t.sql`INSERT INTO accounts(email) VALUES('echo-history@example.test') RETURNING id`;
  const [p] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${a!.id},'human','Fixture') RETURNING id`;
  const profileId = p!.id as string;
  await enableFixtureEmbedding2(t, profileId);
  const [old] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES(${profileId},'The cabin, long ago',now() - interval '400 days') RETURNING id`;
  await ensureInspirationEmbedding({ db: t.db as never, profileId, inspirationId: old!.id as string,
    client: { model: EMBEDDING_2_SPACE.id, embed: async () => vector(0) } });
  await t.sql`WITH notes AS (INSERT INTO inspirations(profile_id,text,created_at)
      SELECT ${profileId},'Unrelated source',now() - interval '300 days' + (g || ' hours')::interval FROM generate_series(1,600) g RETURNING id)
    INSERT INTO inspiration_embeddings(profile_id,inspiration_id,model,input_scope,dimensions,input_hash,embedding)
    SELECT ${profileId},id,${EMBEDDING_2_SPACE.id},'personal',768,'synthetic',${JSON.stringify(vector(1))}::jsonb FROM notes`;
  const [fresh] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${profileId},'A cabin today') RETURNING id`;

  const search = { profileId, inspirationId: fresh!.id as string, embedding: vector(0), model: EMBEDDING_2_SPACE.id,
    policy: fixtureEmbedding2Policy(profileId), savedBefore: new Date(Date.now() - 21 * 86_400_000) };
  expect((await findRelatedInspirations(t.db as never, search)).map(row => row.id), 'recurrence reads its 500 only').toEqual([]);
  expect((await findRelatedInspirations(t.db as never, { ...search, scanRows: ECHO_HISTORY_SCAN_ROWS })).map(row => row.id)).toEqual([old!.id]);
});
