/**
 * A PERSON'S YES OR NO TO AI, FROM THE APP'S QUESTION TO THE LAST REQUEST (`ai-answer.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `./db.js` binds the API to a disposable Postgres, and
 * the global `fetch` and undici's stand in for the outside, recording where anything was
 * sent. The app, sign-up, `requireAuth`, the routes, the queue and its real jobs run as they
 * are. All words are invented; nothing is sent to anybody.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
const state = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('./db.js', () => ({ getDb: () => state.db }));
import { backgroundJobTypeValues } from '../db/schema-background-jobs.js';
import { app } from '../index.js';
import { eraseAccount } from './account-erasure.js';
import { whoseMayGo } from './ai-answer.js';
import { fetchModelWithTimeout } from './gemini-http.js';
import { readExportPart } from './profile-export.js';
import { drainBackgroundJobs } from './queue.js';

let t: TestDatabase;
const sent = vi.fn(async (..._: unknown[]) => new Response('{"error":{"message":"invented"}}', { status: 400, headers: { 'content-type': 'application/json' } }));
beforeAll(async () => { t = await createTestDatabase(); state.db = t.db; });
beforeEach(async () => {
  await t.truncateAll(); sent.mockClear();
  for (const [name, value] of [['WAKA_ASK_AI', '1'], ['WAKA_BACKGROUND_JOB_AUTODRAIN', '0'], ['WAKA_CONVERSATION_REPLIES', '1'], ['OPENROUTER_API_KEY', 'invented'], ['GEMINI_API_KEY', 'invented']] as const) vi.stubEnv(name, value);
  vi.stubGlobal('fetch', sent);
  for (const how of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, how).mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
afterAll(async () => { await t?.cleanup(); });

async function person() {
  const email = `${randomUUID()}@example.test`;
  const answer = await app.request('/api/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'invented-password' }) });
  const { token } = await answer.json() as { token: string };
  const [row] = await t.sql`SELECT p.id, p.account_id FROM profiles p JOIN accounts a ON a.id = p.account_id WHERE a.email = ${email}`;
  const ask = async (method: string, path: string, body?: unknown, type = 'application/json') => {
    const said = await app.request(`/api${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': type }) }, ...(body === undefined ? {} : { body: type === 'application/json' ? JSON.stringify(body) : body as never }) });
    return { status: said.status, json: await said.json().catch(() => null) as any };
  };
  return { ask, profileId: row!.id as string, accountId: row!.account_id as string, inTheApp: () => ask('GET', '/auth/me?asks=ai'), says: (answer: 'yes' | 'no') => ask('PUT', '/auth/me/ai-answer', { answer }) };
}
type Person = Awaited<ReturnType<typeof person>>;
const jobs = (p: Person) => t.sql`SELECT type::text, status::text, attempts, last_error FROM background_jobs WHERE profile_id = ${p.profileId} ORDER BY type`;
const wait = (p: Person, type: string, payload: object = {}) => t.sql`INSERT INTO background_jobs (profile_id, type, payload, run_after) VALUES (${p.profileId}, ${type}::background_job_type, ${JSON.stringify(payload)}::text::jsonb, now() - interval '1 minute')`;
const save = (p: Person, text: string) => p.ask('POST', '/inspirations', { text });

it('the web is asked nothing and stopped by nothing, until the same person is in an app that asks', async () => {
  const p = await person();
  expect((await p.ask('GET', '/auth/me')).json.ai).toEqual({ asks: false, answer: null, at: null, now: expect.any(String) });
  expect(await whoseMayGo(t.db as never, [p.profileId])).toEqual([p.profileId]);
  expect((await p.inTheApp()).json.ai).toEqual({ asks: true, answer: null, at: null, now: expect.any(String) });
  expect(await whoseMayGo(t.db as never, [p.profileId])).toEqual([]);
  /* and from then on wherever they are */
  expect((await p.ask('GET', '/auth/me')).json.ai.asks).toBe(true);
});

it('`all` asks everybody', async () => {
  vi.stubEnv('WAKA_ASK_AI', 'all');
  const p = await person();
  expect((await p.ask('GET', '/auth/me')).json.ai).toEqual({ asks: true, answer: null, at: null, now: expect.any(String) });
  expect(await whoseMayGo(t.db as never, [p.profileId])).toEqual([]);
});

it('switched off there is no word of it, no address for it, and work goes on', async () => {
  vi.stubEnv('WAKA_ASK_AI', '');
  const p = await person();
  expect((await p.inTheApp()).json).not.toHaveProperty('ai');
  expect((await p.says('no')).status).toBe(404);
  expect((await t.sql`SELECT ai_asked_since, ai_answer FROM accounts WHERE id = ${p.accountId}`)[0]).toEqual({ ai_asked_since: null, ai_answer: null });
  await save(p, 'an invented thought about small boats');
  const ran: string[] = [];
  await drainBackgroundJobs({ limit: 20, now: new Date(Date.now() + 120_000), processor: async (job) => { ran.push(job.type); } });
  expect(ran).toContain('derive_signals');
});

it.each(['no', 'nothing yet'] as const)('with %s said, a save is kept at once and found by its words, and no job of any kind sends anything', async (said) => {
  const p = await person();
  await p.inTheApp(); if (said === 'no') await p.says('no');
  const kept = await save(p, 'an invented thought about small boats');
  expect(kept.status).toBe(201);
  expect(JSON.stringify((await p.ask('GET', '/inspirations')).json)).toContain('small boats');
  expect(JSON.stringify((await p.ask('GET', '/inspirations?q=boats')).json)).toContain('small boats');
  const id = (await t.sql`SELECT id FROM inspirations WHERE profile_id = ${p.profileId}`)[0]!.id as string;
  expect((await p.ask('GET', `/inspirations/${id}/reaction`)).json).toEqual({ phase: 'none' });
  for (const type of backgroundJobTypeValues) if (!['draw_save'].includes(type)) await wait(p, type, { inspirationId: id, attachmentId: randomUUID(), reason: 'created', burst: true }).catch((error: { code?: string }) => { /* one of these a person, and the save asked for it already */ if (error.code !== '23505') throw error; });
  const before = await jobs(p);
  expect(new Set(before.map((job) => job.type)).size).toBeGreaterThan(18);
  const result = await drainBackgroundJobs({ limit: 80, now: new Date(Date.now() + 120_000) });
  expect(result.claimed).toBe(0);
  expect(sent).not.toHaveBeenCalled();
  expect(await jobs(p)).toEqual(before);
});

it('what is asked while they look at it sends nothing either, and says why', async () => {
  const p = await person();
  await p.inTheApp(); await p.says('no');
  expect(await p.ask('POST', '/audio/transcribe', new Uint8Array(64), 'audio/webm')).toMatchObject({ status: 403, json: { code: 'ai_not_agreed' } });
  expect(await t.sql`SELECT 1 FROM background_jobs WHERE profile_id = ${p.profileId}`).toHaveLength(0);
  expect((await p.ask('POST', '/principles', { statement: 'I choose the smaller boat when nobody is in a hurry' }))).toMatchObject({ status: 403, json: { code: 'ai_not_agreed' } });
  await p.ask('GET', '/recall?q=boats');
  expect(sent).not.toHaveBeenCalled();
});

it('another language, the Trash and a deleted pattern ask for work, and none of it is sent', async () => {
  const p = await person();
  await p.inTheApp(); await p.says('no');
  await save(p, 'an invented thought about small boats');
  const id = (await t.sql`SELECT id FROM inspirations WHERE profile_id = ${p.profileId}`)[0]!.id as string;
  expect((await p.ask('PATCH', '/auth/me/preferences', { preferredLocale: 'ko-KR' })).status).toBe(200);
  await p.ask('DELETE', `/inspirations/${id}`);
  await p.ask('POST', `/inspirations/deleted/${id}/restore`);
  const [signal] = await t.sql`INSERT INTO signals (profile_id, statement, status) VALUES (${p.profileId}, 'invented pattern', 'emerging') RETURNING id`;
  await p.ask('DELETE', `/signals/${signal!.id}`);
  expect((await jobs(p)).length).toBeGreaterThan(1);
  await drainBackgroundJobs({ limit: 80, now: new Date(Date.now() + 600_000) });
  expect(sent).not.toHaveBeenCalled();
});

it('a no given while a job runs stops its next request; the job waits and has lost no attempt', async () => {
  const p = await person();
  await p.inTheApp(); await p.says('yes');
  await wait(p, 'generate_hunch', { burst: true });
  const road = () => fetchModelWithTimeout(sent as never, 'https://openrouter.ai/invented');
  let went = 0;
  /* a job that takes the refusal for a failed request and goes on */
  const result = await drainBackgroundJobs({ limit: 1, processor: async () => {
    await road(); went += 1; await p.says('no');
    await road().then(() => { went += 1; }, () => undefined);
  } });
  expect(went).toBe(1); expect(sent).toHaveBeenCalledTimes(1);
  expect(result).toMatchObject({ claimed: 1, held: 1, succeeded: 0, failed: 0 });
  expect(await jobs(p)).toEqual([{ type: 'generate_hunch', status: 'pending', attempts: 0, last_error: null }]);
  expect((await drainBackgroundJobs({ limit: 5 })).claimed).toBe(0);
});

it('somebody else’s work goes on beside it', async () => {
  const no = await person(), web = await person();
  await no.inTheApp(); await no.says('no');
  await wait(no, 'generate_hunch', { burst: true }); await wait(web, 'generate_hunch', { burst: true });
  const ran: string[] = [];
  await drainBackgroundJobs({ limit: 5, processor: async (job) => { ran.push(job.profileId); } });
  expect(ran).toEqual([web.profileId]);
});

it('a yes later lets what waited go a few at a time, a chat’s answer first of all', async () => {
  const p = await person();
  await p.inTheApp(); await p.says('no');
  for (let at = 0; at < 7; at += 1) await wait(p, 'derive_signals', { inspirationId: randomUUID(), reason: 'created' });
  await wait(p, 'generate_conversation_reply');
  const { json } = await p.says('yes');
  expect(json.ai).toMatchObject({ asks: true, answer: 'yes' });
  const after = await t.sql`SELECT type::text, greatest(0, round(extract(epoch FROM run_after - now()) / 60))::int AS minutes FROM background_jobs WHERE profile_id = ${p.profileId} ORDER BY run_after, type`;
  expect(after.filter((job) => job.type === 'derive_signals').map((job) => job.minutes)).toEqual([0, 0, 0, 1, 1, 1, 2]);
  expect(after.find((job) => job.type === 'generate_conversation_reply')!.minutes).toBe(0);
  /* the same again changes nothing, its time neither */
  expect((await p.says('yes')).json.ai.at).toBe(json.ai.at);
});

it('a chat keeps what they wrote and says that it needs a yes; words of danger are answered all the same', async () => {
  const p = await person();
  await p.inTheApp(); await p.says('no');
  const talk = async (content: string) => {
    const id = randomUUID();
    expect((await p.ask('POST', '/conversations', { id, firstMessage: { id: randomUUID(), content, requestReply: true } })).status).toBeLessThan(300);
    return (await p.ask('GET', `/conversations/${id}/reply`)).json;
  };
  const plain = await talk('what have I been thinking about boats');
  expect(plain.reply ?? plain).toMatchObject({ phase: 'pending', needsYes: true });
  const danger = await talk('나 진짜 죽고 싶어');
  expect(danger.reply ?? danger).toMatchObject({ phase: 'ready' });
  expect((await t.sql`SELECT content FROM conversation_messages WHERE role = 'assistant'`).map((row) => row.content).join()).toMatch(/109/);
  expect(sent).not.toHaveBeenCalled();
});

it('an agent and a key cannot answer for them', async () => {
  const p = await person();
  const [agent] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${p.accountId}, 'agent', 'invented agent') RETURNING id`;
  await t.sql`UPDATE sessions SET profile_id = ${agent!.id} WHERE profile_id = ${p.profileId}`;
  expect((await p.says('yes')).status).toBe(403);
  await p.inTheApp();
  expect((await t.sql`SELECT ai_answer, ai_asked_since FROM accounts WHERE id = ${p.accountId}`)[0]).toEqual({ ai_answer: null, ai_asked_since: null });
});

it('their answer and its time are in their download, and go with the account', async () => {
  const p = await person();
  const account = async () => (await readExportPart(t.db as never, p.profileId, null)).export.account as Record<string, unknown>;
  expect(await account()).not.toHaveProperty('aiAnswer');
  await p.inTheApp(); await p.says('no');
  const said = await account();
  expect(said.aiAnswer).toBe('no'); expect(said.aiAnsweredAt).toBeTruthy();
  await eraseAccount(p.accountId, { db: t.db } as never);
  expect(await t.sql`SELECT 1 FROM accounts WHERE id = ${p.accountId}`).toHaveLength(0);
});

it('a saved link gets its title after a no, which asks no AI; a saved picture waits to be read', async () => {
  const p = await person();
  await p.inTheApp(); await p.says('no');
  await save(p, 'an invented thought about small boats');
  const id = (await t.sql`SELECT id FROM inspirations WHERE profile_id = ${p.profileId}`)[0]!.id as string;
  const add = async (type: string) => { const [row] = await t.sql`INSERT INTO attachments (profile_id, inspiration_id, type, url) VALUES (${p.profileId}, ${id}, ${type}, 'https://example.test/boats') RETURNING id`; await wait(p, 'enrich_attachment', { attachmentId: row!.id, inspirationId: id }); return row!.id as string; };
  const link = await add('link'); await add('image');
  const ran: unknown[] = [];
  await drainBackgroundJobs({ limit: 10, processor: async (job) => { ran.push((job.payload as { attachmentId?: string }).attachmentId); } });
  expect(ran).toEqual([link]);
});

it('two devices say yes and no at once: one answer stands, a no last stops all, and no work is lost', async () => {
  const p = await person(); await p.inTheApp();
  for (let round = 0; round < 6; round += 1) {
    const said = await Promise.all((['yes', 'no', 'yes', 'no', 'yes'] as const).map((which) => p.says(which)));
    expect(said.map((one) => one.status)).toEqual([200, 200, 200, 200, 200]);
    const newest = [...said].sort((a, b) => a.json.ai.at < b.json.ai.at ? 1 : -1)[0]!.json.ai;
    const [row] = await t.sql`SELECT ai_answer, ai_answered_at FROM accounts WHERE id = ${p.accountId}`;
    expect({ answer: row!.ai_answer, at: new Date(row!.ai_answered_at).toISOString() }).toEqual({ answer: newest.answer, at: newest.at });
  }
  await p.says('yes'); for (let at = 0; at < 5; at += 1) await wait(p, 'generate_hunch', { burst: true }); await p.says('no');
  expect(await drainBackgroundJobs({ limit: 80, now: new Date(Date.now() + 3_600_000) })).toMatchObject({ claimed: 0 });
  await p.says('yes'); await p.says('no'); await p.says('yes');
  const ran: string[] = []; await drainBackgroundJobs({ limit: 80, now: new Date(Date.now() + 3_600_000), processor: async (job) => { ran.push(job.id); } });
  expect(ran).toHaveLength(5);
});
it('after a no a save of being hurt has its way to somebody at once, and saves are there and found by their words', async () => {
  const p = await person(); await p.inTheApp(); await p.says('no');
  for (const text of ['나 진짜 죽고 싶어', 'an invented thought about small boats']) expect((await save(p, text)).status).toBeLessThan(300);
  const rows = await t.sql`SELECT id, text FROM inspirations WHERE profile_id = ${p.profileId}`; expect(rows).toHaveLength(2);
  const hurt = rows.find((row) => row.text.includes('죽고'))!, plain = rows.find((row) => row.text.includes('boats'))!;
  expect((await p.ask('GET', `/inspirations/${hurt.id}/reaction`)).json).toMatchObject({ phase: 'none', still: true, help: 'any' });
  expect((await p.ask('GET', `/inspirations/${plain.id}/reaction`)).json).toEqual({ phase: 'none' });
  const found = await p.ask('GET', '/inspirations?q=boats'); expect(found.status).toBe(200); expect(JSON.stringify(found.json)).toContain('small boats');
  await drainBackgroundJobs({ limit: 80, now: new Date(Date.now() + 86_400_000) });
  expect(sent).not.toHaveBeenCalled();
  expect((await p.ask('GET', `/inspirations/${hurt.id}/reaction`)).json).toMatchObject({ help: 'any' });
});
it('their agent speaks for the same person: its work and its searches wait for their yes too', async () => {
  const p = await person(); await p.inTheApp(); await p.says('no');
  const [agent] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${p.accountId}, 'agent', 'invented agent') RETURNING id`;
  expect(await whoseMayGo(t.db as never, [agent!.id])).toEqual([]);
  await p.ask('POST', `/inspirations?profile=${agent!.id}`, { text: 'an agent thought about small boats' });
  await p.ask('GET', `/recall?q=boats&profile=${agent!.id}`); await p.ask('GET', `/inspirations?q=boats&profile=${agent!.id}`);
  await drainBackgroundJobs({ limit: 80, now: new Date(Date.now() + 86_400_000) });
  expect(sent).not.toHaveBeenCalled();
});
it('a refused request never makes the queue go round: nobody is taken twice in one drain', async () => {
  const p = await person(); await p.inTheApp(); await p.says('yes'); await wait(p, 'generate_hunch', { burst: true }); let taken = 0;
  await drainBackgroundJobs({ limit: 20, processor: async () => { taken += 1; await p.says('no'); await fetchModelWithTimeout(sent as never, 'https://openrouter.ai/invented'); } });
  expect(taken).toBe(1); expect(sent).not.toHaveBeenCalled();
});
it('an answer says whose it is, and is refused for somebody else who is signed in by then', async () => {
  const one = await person(), two = await person(); await two.inTheApp();
  const said = await two.ask('PUT', `/auth/me/ai-answer?as=${one.profileId}`, { answer: 'yes' });
  expect([said.status, said.json.code]).toEqual([409, 'another_account']);
  expect((await t.sql`SELECT ai_answer FROM accounts WHERE id IN (${one.accountId}, ${two.accountId})`).map((row) => row.ai_answer)).toEqual([null, null]);
  expect((await two.ask('PUT', `/auth/me/ai-answer?as=${two.profileId}`, { answer: 'no' })).status).toBe(200);
});
