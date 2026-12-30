/**
 * THE QUEUE AS AN ADMIN SEES IT (`/api/admin/background-jobs`): only their own
 * account's jobs, never a person's words or a secret, and a retry that starts a
 * failed job over and touches no other.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the session, made by hand. The database and
 * every gate after the session are the real ones.
 */
import type { MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { AuthEnv } from '../lib/middleware.js';
import { createAdminBackgroundJobsRoutes, summarizePayload, type AdminBackgroundJobSummary } from './admin-background-jobs.js';

let t: TestDatabase;
let sequence = 0;
type Person = { accountId: string; profileId: string; email: string };
let me: Person;
let other: Person;

async function person(email: string): Promise<Person> {
  const [account] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES (${email}, now()) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', 'Somebody') RETURNING id`;
  return { accountId: account!.id as string, profileId: profile!.id as string, email };
}

async function job(who: Person, over: { status?: string; type?: string; error?: string | null; payload?: object; ago?: number } = {}): Promise<string> {
  const [row] = await t.sql`
    INSERT INTO background_jobs (profile_id, type, payload, status, attempts, last_error, idempotency_key, created_at)
    VALUES (${who.profileId}, ${over.type ?? 'derive_signals'}, ${JSON.stringify({ profileId: who.profileId, ...over.payload })}::jsonb, ${over.status ?? 'failed'}, 3,
      ${over.error ?? null}, ${`job-${++sequence}`}, now() - make_interval(secs => ${over.ago ?? 0}))
    RETURNING id`;
  return row!.id as string;
}

const api = (who: Person = me) => {
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set('session', { sessionId: who.accountId, account: { id: who.accountId, email: who.email, emailVerified: true },
      profile: { id: who.profileId, accountId: who.accountId, type: 'human', name: 'Somebody', preferredLocale: 'en-US' } });
    await next();
  };
  return createAdminBackgroundJobsRoutes({ getDatabase: () => t.db as never, authMiddleware });
};
const list = async (query = '') => ((await (await api().request(`/${query}`)).json()) as { jobs: AdminBackgroundJobSummary[] }).jobs;

beforeAll(async () => { t = await createTestDatabase(); });
beforeEach(async () => {
  await t.truncateAll();
  vi.stubEnv('WAKA_ENABLE_BACKGROUND_JOBS_ADMIN', 'true');
  vi.stubEnv('WAKA_ADMIN_EMAILS', 'one@example.test,two@example.test');
  me = await person('one@example.test');
  other = await person('two@example.test');
});
afterAll(async () => { vi.unstubAllEnvs(); await t?.cleanup(); });

describe('what is listed', () => {
  it("newest first, and only the asking admin's own account, even when another's is asked for by name", async () => {
    const [older, newer] = [await job(me, { ago: 60 }), await job(me)];
    await job(other);
    expect((await list()).map((one) => one.id)).toEqual([newer, older]);
    expect(await list(`?profileId=${other.profileId}`)).toEqual([]);
  });

  it('by status and by type, and refuses a word that is neither', async () => {
    const failed = await job(me);
    const waiting = await job(me, { status: 'pending', type: 'refresh_principles' });
    expect((await list('?status=failed')).map((one) => one.id)).toEqual([failed]);
    expect((await list('?type=refresh_principles')).map((one) => one.id)).toEqual([waiting]);
    for (const query of ['?status=broken', '?type=anything', '?profileId=me']) expect((await api().request(`/${query}`)).status, query).toBe(400);
  });

  it('fifty at a time, a hundred at most, and fifty when the number makes no sense', async () => {
    await t.sql`INSERT INTO background_jobs (profile_id, type, payload) SELECT ${me.profileId}, 'derive_signals', '{}'::jsonb FROM generate_series(1, 105)`;
    expect(await Promise.all(['', '?limit=2', '?limit=500', '?limit=0', '?limit=many'].map(async (query) => (await list(query)).length))).toEqual([50, 2, 100, 50, 50]);
  });
});

describe('what is said of one', () => {
  it('its ids and its reason, and never what somebody wrote', async () => {
    const id = await job(me, { payload: { reason: 'edited', inspirationId: 'i-1', text: 'my private words', words: ['more'], count: 4 } });
    const said = await (await api().request(`/${id}`)).text();
    expect(JSON.parse(said).job.payloadSummary).toEqual({ profileId: me.profileId, reason: 'edited', inspirationId: 'i-1' });
    expect(said).not.toContain('private words');
    expect(summarizePayload(null)).toEqual({});
  });

  it('its error with every key and token taken out, cut to a thousand letters', async () => {
    const secrets = ['Authorization: Basic dXNlcjpwYXNz', 'Bearer abc.def-ghi', 'api_key=shortkey1', 'password: "hunter2"', 'madeup'.repeat(7)];
    const id = await job(me, { error: `model refused\n${secrets.join('\n')}\n${'word '.repeat(400)}` });
    const { job: one } = (await (await api().request(`/${id}`)).json()) as { job: AdminBackgroundJobSummary };
    expect(one.lastError).toContain('model refused');
    expect(one.lastError!.length).toBe(1_000);
    for (const secret of ['dXNlcjpwYXNz', 'abc.def-ghi', 'shortkey1', 'hunter2', 'madeupmadeup']) expect(one.lastError).not.toContain(secret);
  });

  it("another account's job, one that never was, and no id at all look the same", async () => {
    const theirs = await job(other);
    const answers = await Promise.all([theirs, '7f0c4b9e-1f7a-4f0e-9d3c-2a6b8c1d0e5f', 'latest'].map(async (id) => { const said = await api().request(`/${id}`); return [said.status, await said.text()]; }));
    expect(answers).toEqual([[404, '404 Not Found'], [404, '404 Not Found'], [404, '404 Not Found']]);
  });
});

describe('trying one again', () => {
  it('starts a failed job over, and leaves the one beside it alone', async () => {
    const [failed, beside] = [await job(me, { error: 'refused' }), await job(me, { error: 'refused too' })];
    const answer = await api().request(`/${failed}/retry`, { method: 'POST' });
    expect(answer.status).toBe(200);
    expect(((await answer.json()) as { job: AdminBackgroundJobSummary }).job).toMatchObject({ id: failed, status: 'pending', attempts: 0, lastError: null, lockedAt: null });
    const [untouched] = await t.sql`SELECT status, attempts, last_error FROM background_jobs WHERE id = ${beside}`;
    expect(untouched).toEqual({ status: 'failed', attempts: 3, last_error: 'refused too' });
  });

  it.each(['pending', 'running', 'succeeded'])('does not start over one that is %s', async (status) => {
    const id = await job(me, { status });
    expect((await api().request(`/${id}/retry`, { method: 'POST' })).status).toBe(409);
    expect((await t.sql`SELECT status, attempts FROM background_jobs WHERE id = ${id}`)[0]).toEqual({ status, attempts: 3 });
  });

  it("does not touch another account's job, and does not say there is one", async () => {
    const theirs = await job(other);
    expect((await api().request(`/${theirs}/retry`, { method: 'POST' })).status).toBe(404);
    expect((await t.sql`SELECT status FROM background_jobs WHERE id = ${theirs}`)[0]).toEqual({ status: 'failed' });
    expect((await api().request('/latest/retry', { method: 'POST' })).status).toBe(404);
  });
});
