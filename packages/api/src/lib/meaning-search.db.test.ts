/**
 * Search that finds by meaning when words fail (journeys audit, item 8),
 * through the archive route: too few word matches add the saves nearest the
 * query in meaning, marked `meaning`; enough word matches ask nothing more;
 * a save that left memory is never offered; the recall budget is spent.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the session (an auth middleware that
 * sets one, as the route's own suites do) and the query embedder, injected,
 * which returns a unit axis (no model is called in tests). The saves'
 * vectors are written straight in. The route, its SQL, the budget and the
 * ranking are real.
 */
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { enableFixtureEmbedding2 } from '../../test/helpers/embedding2.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { EMBEDDING_2_SPACE } from './embedding-2-space.js';
import type { AuthEnv } from './middleware.js';
import type { AuthenticatedSession } from './session.js';

let t: TestDatabase, seq = 0;
const axis = (i: number) => Array.from({ length: 768 }, (_, k) => (k === i ? 1 : 0));
let asked = 0;
const client = { model: EMBEDDING_2_SPACE.id, dimensions: 768, embed: async () => { asked += 1; return axis(0); } };

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t.cleanup(); });
beforeEach(async () => { await t.truncateAll(); asked = 0; });

async function person() {
  seq += 1;
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${`meaning-${seq}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', 'P') RETURNING id`;
  const [session] = await t.sql`INSERT INTO sessions (profile_id, token_hash, expires_at) VALUES (${profile!.id}, ${`hash-m-${seq}`}, now() + interval '1 hour') RETURNING id`;
  await enableFixtureEmbedding2(t, profile!.id as string);
  const auth: AuthenticatedSession = { sessionId: session!.id as string, account: { id: account!.id as string, email: `meaning-${seq}@example.test` },
    profile: { id: profile!.id as string, accountId: account!.id as string, type: 'human', name: 'P', preferredLocale: 'en-US' } } as never;
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, meaningClient: client,
    authMiddleware: (async (c: { set: (k: 'session', v: AuthenticatedSession) => void }, next: () => Promise<void>) => { c.set('session', auth); await next(); }) as never }));
  const save = async (text: string, vector: number[]) => {
    const [row] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${profile!.id}, ${text}) RETURNING id`;
    await t.sql`INSERT INTO inspiration_embeddings(profile_id,inspiration_id,model,input_scope,dimensions,input_hash,embedding)
      VALUES(${profile!.id},${row!.id},${EMBEDDING_2_SPACE.id},'personal',768,'synthetic',${JSON.stringify(vector)}::jsonb)`;
    return row!.id as string;
  };
  const search = async (q: string) => (await (await app.request(`/api/inspirations?q=${encodeURIComponent(q)}`)).json()) as { inspirations: Array<{ id: string }>; meaning?: string[]; total?: number };
  return { save, search, accountId: account!.id as string };
}

it('adds the saves close in meaning when no words match, after the word matches and marked', async () => {
  const p = await person();
  const cabin = await p.save('A carpenter built a cabin alone over four winters.', axis(0));
  await p.save('Bought groceries.', axis(5));
  const result = await p.search('craft that takes time');
  expect(result.inspirations.map(row => row.id)).toEqual([cabin]);
  expect(result.meaning).toEqual([cabin]);
  expect(result.total).toBe(0);
  expect(asked).toBe(1);
  const [budget] = await t.sql`SELECT minute_count FROM account_recall_limits WHERE account_id = ${p.accountId}`;
  expect(budget?.minute_count).toBe(1);
});

it('asks nothing more when the words already find enough', async () => {
  const p = await person();
  for (let n = 0; n < 3; n += 1) await p.save(`A cabin, number ${n}`, axis(1));
  const result = await p.search('cabin');
  expect(result.meaning).toBeUndefined();
  expect(asked).toBe(0);
});

it('never offers a save that left memory', async () => {
  const p = await person();
  const gone = await p.save('A carpenter built a cabin alone.', axis(0));
  await t.sql`UPDATE inspirations SET memory_excluded_at = now() WHERE id = ${gone}`;
  expect((await p.search('craft that takes time')).meaning).toBeUndefined();
});

it('skips query embedding and recall budget spend when the profile has no indexed embeddings', async () => {
  const p = await person();
  const result = await p.search('anything at all');
  expect(result.meaning).toBeUndefined();
  expect(asked).toBe(0);
  expect(await t.sql`SELECT 1 FROM account_recall_limits WHERE account_id = ${p.accountId}`).toHaveLength(0);
});
