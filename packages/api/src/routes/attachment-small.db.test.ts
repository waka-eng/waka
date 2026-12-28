/** WHAT THIS MOCKS, AND WHY (gate G6): `authMiddleware` supplies who is asking
 * (the person, their agent, their key, a first visit, somebody else) and
 * `getS3` signs with local dummy credentials. Routes, triggers and a
 * disposable database run unchanged; no network, no stored object is read. */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createAttachmentRoutes } from './attachments.js';
import type { AuthEnv } from '../lib/middleware.js';

let t: TestDatabase, n = 0;
beforeEach(async () => { t ??= await createTestDatabase(); await t.truncateAll();
  vi.stubEnv('ATTACHMENTS_BUCKET', 'small-fixture'); vi.stubEnv('ATTACHMENTS_ENDPOINT', 'http://127.0.0.1:8792'); });
afterAll(async () => { vi.unstubAllEnvs(); await t?.cleanup(); });

const SMALL = `data:image/jpeg;base64,/9j/${'A'.repeat(400)}`, OTHER = `data:image/jpeg;base64,/9j/${'B'.repeat(400)}`;
type Who = { accountId: string; profileId: string; type?: 'human' | 'agent'; extra?: object };
const as = (who: Who) => { const app = new Hono<AuthEnv>();
  app.route('/api/attachments', createAttachmentRoutes({ getDatabase: () => t.db as never, authMiddleware: async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: who.accountId, email: 'x@example.test' }, ...who.extra,
      profile: { id: who.profileId, accountId: who.accountId, type: who.type ?? 'human', name: 'Reader', preferredLocale: 'en-US' } } as never); await next(); } }));
  return {
    put: async (id: string, body: unknown = { small: SMALL }) => { const r = await app.request(`/api/attachments/${id}/small`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return [r.status, (await r.json() as { stored?: boolean }).stored]; },
    offered: async (id: string, size = '?size=small') => { const r = await app.request(`/api/attachments/${id}/url${size}`); return (await r.json() as { makeSmall?: boolean }).makeSmall ?? false; },
  }; };
async function person(): Promise<Who> {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`small-${++n}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account!.id},'human','Reader') RETURNING id`;
  return { accountId: account!.id, profileId: profile!.id };
}
async function agentOf(who: Who): Promise<Who> {
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${who.accountId},'agent','Helper') RETURNING id`;
  return { accountId: who.accountId, profileId: profile!.id, type: 'agent' };
}
async function picture(who: Who, set: { type?: string; contentType?: string; size?: number | null; key?: string | null } = {}) {
  const [source] = await t.sql`INSERT INTO inspirations(profile_id,text,visibility) VALUES (${who.profileId},'','public') RETURNING id`;
  const key = set.key === undefined ? `profiles/${who.profileId}/attachments/${randomUUID()}.jpg` : set.key;
  const [row] = await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,size,enrichment_status)
    VALUES (${who.profileId},${source!.id},${set.type ?? 'image'},'https://example.invalid/p.jpg',${key},${set.contentType ?? 'image/jpeg'},${set.size === undefined ? 1_800_000 : set.size},'ready') RETURNING id`;
  return { id: row!.id as string, inspirationId: source!.id as string };
}
const small = async (id: string) => (await t.sql`SELECT small_picture FROM attachments WHERE id=${id}`)[0]!.small_picture as string | null;
/** Every row of every table, but for the one column of the one picture. */
async function everythingElse(id: string) {
  const tables = await t.sql`SELECT tablename FROM pg_tables WHERE schemaname=current_schema() ORDER BY 1`, all: Record<string, string> = {};
  for (const { tablename } of tables) all[tablename as string] = (await t.sql.unsafe(
    `SELECT coalesce(string_agg(r, '|' ORDER BY r),'') AS rows FROM (SELECT ${tablename === 'attachments' ? `(CASE WHEN x.id='${id}' THEN to_jsonb(x)-'small_picture' ELSE to_jsonb(x) END)` : 'to_jsonb(x)'}::text AS r FROM "${tablename as string}" x) s`))[0]!.rows as string;
  return all;
}

it('the owner stores one for a picture that has none, once, and nothing else in the database moves', async () => {
  const owner = await person(), mine = await picture(owner), beside = await picture(owner);
  /* Under a thought of theirs: any other change to such a picture advances the revision its readings are made at. */
  const [signal] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${owner.profileId},'Mornings go to one thing.') RETURNING id`;
  await t.sql`INSERT INTO signal_evidence(profile_id,signal_id,owner_profile_id,inspiration_id) VALUES (${owner.profileId},${signal!.id},${owner.profileId},${mine.inspirationId})`;
  const before = await everythingElse(mine.id);
  expect(before.generation_revisions).not.toBe('');
  expect(await as(owner).offered(mine.id)).toBe(true);
  expect(await as(owner).put(mine.id)).toEqual([200, true]);
  expect(await small(mine.id)).toBe(SMALL);
  expect(await as(owner).put(mine.id, { small: OTHER }), 'never over one that is there').toEqual([200, false]);
  expect(await small(mine.id)).toBe(SMALL); expect(await small(beside.id)).toBeNull();
  expect(await as(owner).offered(mine.id)).toBe(false);
  expect(await everythingElse(mine.id)).toEqual(before);
  await t.sql`UPDATE attachments SET enrichment_text='read again' WHERE id=${mine.id}`;
  expect((await everythingElse(mine.id)).generation_revisions, 'what is read from it still counts').not.toBe(before.generation_revisions);
});
it('two at once store one', async () => {
  const owner = await person(), mine = await picture(owner);
  const both = await Promise.all([as(owner).put(mine.id), as(owner).put(mine.id, { small: OTHER })]);
  expect(both.map(([, stored]) => stored).sort()).toEqual([false, true]);
  expect(await small(mine.id)).toBe(both[0]![1] ? SMALL : OTHER);
});
it('nobody else can, not even who may read it', async () => {
  const owner = await person(), other = await person(), agent = await agentOf(owner), mine = await picture(owner), theirs = await picture(agent);
  for (const [who, status, name] of [
    [other, 404, 'another account, though the inspiration is public'],
    [agent, 403, 'the same account\'s agent'],
    [{ ...owner, extra: { keyScoped: true, keeperAccess: 'read_capture' } }, 403, 'their key'],
    [{ ...owner, extra: { guest: true } }, 403, 'a first visit'],
  ] as Array<[Who, number, string]>) {
    expect(await as(who).put(mine.id), name).toEqual([status, undefined]);
    expect(await as(who).offered(mine.id), name).toBe(false);
  }
  /* The person may read their agent's pictures; those are not their own. */
  expect(await as(owner).put(theirs.id)).toEqual([404, undefined]); expect(await as(owner).offered(theirs.id)).toBe(false);
  expect(await as(agent).put(theirs.id)).toEqual([403, undefined]);
  expect(await small(mine.id)).toBeNull(); expect(await small(theirs.id)).toBeNull();
});
it('takes only a small JPEG, and only for a stored picture of an inspiration', async () => {
  const owner = await person(), mine = await picture(owner), me = as(owner);
  for (const bad of ['data:image/svg+xml;base64,/9j/AAAA', 'data:image/jpeg;base64,PHN2Zz4=', 'https://example.test/x.jpg', `data:image/jpeg;base64,/9j/${'A'.repeat(24_000)}`, '', null])
    expect((await me.put(mine.id, { small: bad }))[0], String(bad).slice(0, 40)).toBe(400);
  expect((await me.put(mine.id, { small: SMALL, id: 'x' }))[0]).toBe(400);
  expect((await me.put(mine.id, { small: `data:image/jpeg;base64,/9j/${'A'.repeat(30_000)}` }))[0]).toBe(413);
  expect((await me.put('not-an-id'))[0]).toBe(400);
  expect((await me.put(randomUUID()))[0]).toBe(404);
  expect(await small(mine.id)).toBeNull();
  for (const set of [{ type: 'file' }, { type: 'audio', contentType: 'audio/webm' }, { key: null }]) {
    const one = await picture(owner, set); expect((await me.put(one.id))[0], JSON.stringify(set)).toBe(404); expect(await me.offered(one.id)).toBe(false);
  }
  const [chat] = await t.sql`INSERT INTO conversations(id,profile_id) VALUES (${randomUUID()},${owner.profileId}) RETURNING id`;
  const [sent] = await t.sql`INSERT INTO attachments(profile_id,conversation_id,staged_message_id,type,url,s3_key,content_type,size)
    VALUES (${owner.profileId},${chat!.id},${randomUUID()},'image','https://example.invalid/c.jpg','profiles/x/attachments/c.jpg','image/jpeg',900000) RETURNING id`;
  expect((await me.put(sent!.id))[0]).toBe(404); expect(await me.offered(sent!.id)).toBe(false);
});
it('is asked for only by a list, and only where it is worth it', async () => {
  const owner = await person(), me = as(owner);
  expect(await me.offered((await picture(owner)).id, '')).toBe(false);
  expect(await me.offered((await picture(owner, { size: 30_000 })).id)).toBe(false);
  expect(await me.offered((await picture(owner, { contentType: 'image/svg+xml' })).id)).toBe(false);
  expect(await me.offered((await picture(owner, { size: null })).id)).toBe(true);
});
