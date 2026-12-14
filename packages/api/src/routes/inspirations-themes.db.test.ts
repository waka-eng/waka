/** WHAT AN OPENED SAVE FEEDS (journeys audit, item 7, 2026-12-06).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the route's `authMiddleware` (a fixture
 * owner; sign-in is not under test). The saves, the signals, their evidence
 * and the route's query run on real disposable SQL. */
import { randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { AuthEnv } from '../lib/middleware.js';
import { createInspirationsRoutes } from './inspirations.js';

let t: TestDatabase, originalUrl: string, sequence = 0;
beforeAll(async () => {
  t = await createTestDatabase();
  originalUrl = process.env.DB_CONNECTION_URL!;
  const url = new URL(originalUrl);
  url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
});
beforeEach(async () => { await t.truncateAll(); });
afterAll(async () => { process.env.DB_CONNECTION_URL = originalUrl; await t?.cleanup(); });

async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`themes-${++sequence}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account.id},'human','Owner') RETURNING id`;
  const profileId = profile.id as string;
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: account.id as string, email: 'themes@example.test' },
      profile: { id: profileId, accountId: account.id as string, type: 'human', name: 'Owner', preferredLocale: 'en-US' } });
    await next();
  };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware }));
  const save = async (text: string) => (await t.sql`INSERT INTO inspirations(profile_id,text,source) VALUES (${profileId},${text},'app') RETURNING id`)[0]!.id as string;
  const signal = async (statement: string, status: 'emerging' | 'active' | 'retired', ...cites: string[]) => {
    const [row] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${profileId},${statement}) RETURNING id`;
    /* An active signal stands on three saves (docs/generation.md): filler
       saves make up the rest before it is promoted. */
    const all = [...cites];
    while (status === 'active' && all.length < 3) all.push(await save(`Filler for ${statement} ${all.length}`));
    for (const id of all) await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profileId},${profileId},${row!.id},${id})`;
    if (status !== 'emerging') await t.sql`UPDATE signals SET status = ${status} WHERE id = ${row!.id}`;
    return row!.id as string;
  };
  const themes = async (id: string) => {
    const response = await app.request(`/api/inspirations/${id}/themes`);
    return { status: response.status, body: await response.json() as { themes?: Array<{ statement: string; state: string }> } };
  };
  return { profileId, save, signal, themes };
}

it('names the live signals a save is evidence for, active first, and none it is not', async () => {
  const p = await person();
  const cabin = await p.save('A cabin built alone over three summers'), other = await p.save('Something else');
  await p.signal('Drawn to slow work done by hand', 'emerging', cabin);
  await p.signal('Wants a life with fewer, longer projects', 'active', cabin, other);
  await p.signal('An idea that was let go', 'retired', cabin);
  await p.signal('Only about the other save', 'active', other);
  const { status, body } = await p.themes(cabin);
  expect(status).toBe(200);
  expect(body.themes).toEqual([
    { id: expect.any(String), statement: 'Wants a life with fewer, longer projects', state: 'active' },
    { id: expect.any(String), statement: 'Drawn to slow work done by hand', state: 'emerging' },
  ]);
});

it('names nothing for a save left out of memory, and refuses a save that is not the person’s', async () => {
  const p = await person(), stranger = await person();
  const kept = await p.save('Kept, then left out of memory');
  await p.signal('Still standing', 'active', kept);
  await t.sql`UPDATE inspirations SET memory_excluded_at = now() WHERE id = ${kept}`;
  expect((await p.themes(kept)).body.themes).toEqual([]);
  expect((await stranger.themes(kept)).status).toBe(404);
});

it('shows at most three', async () => {
  const p = await person();
  const busy = await p.save('One save that many readings cite');
  for (let i = 0; i < 5; i++) await p.signal(`Reading ${i}`, 'active', busy);
  expect((await p.themes(busy)).body.themes).toHaveLength(3);
});
