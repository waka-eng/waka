/** WHAT THIS MOCKS, AND WHY (gate G6): `authMiddleware` supplies who is asking,
 * and a small file host on this machine stands for the file store: it answers
 * GET, HEAD, PUT and the many-at-once delete, counts them, and can hold one
 * back. The routes, the store client, the decoder, the ledger, its triggers and
 * a disposable database run unchanged. The photos are two tiny synthetic ones. */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { eraseAccount } from '../lib/account-erasure.js';
import { drainAttachmentObjects } from '../lib/attachment-sweep.js';
import { recordAttachmentObjectCreated } from '../lib/attachment-uploads.js';
import { attachmentStorageScope } from '../lib/attachment-sweep.js';
import type { AuthEnv } from '../lib/middleware.js';
import { seenKey } from '../lib/seen-key.js';
import { createAttachmentRoutes } from './attachments.js';

const PHOTO = readFileSync(new URL('../../test/fixtures/images/turned.heic', import.meta.url));
let t: TestDatabase, host: Server, base = '', n = 0;
const files = new Map<string, Buffer>(); let asked: string[] = [], before: (what: string) => Promise<void> | void = () => {};
const count = (what: string) => asked.filter(one => one.startsWith(what)).length;
beforeAll(async () => {
  t = await createTestDatabase();
  host = createServer((req, res) => { const parts: Buffer[] = []; req.on('data', part => parts.push(part)); req.on('end', () => void (async () => {
    const url = new URL(req.url!, 'http://x'), key = decodeURIComponent(url.pathname).replace(/^\/seen\/?/, ''), body = Buffer.concat(parts);
    asked.push(`${req.method} ${key}`); await before(`${req.method} ${key}`);
    if (req.method === 'POST') { for (const found of body.toString().matchAll(/<Key>([^<]*)<\/Key>/g)) files.delete(found[1]!); res.setHeader('content-type', 'application/xml'); return res.end('<DeleteResult></DeleteResult>'); }
    if (req.method === 'PUT') { files.set(key, body); return res.end(); }
    const file = files.get(key); if (!file) { res.statusCode = 404; return res.end(); }
    res.setHeader('content-length', file.length); res.end(req.method === 'HEAD' ? undefined : file);
  })()); });
  await new Promise<void>(done => host.listen(8793, '127.0.0.1', done)); base = 'http://127.0.0.1:8793';
  vi.stubEnv('AWS_ACCESS_KEY_ID', 'local'); vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'local');
  vi.stubEnv('ATTACHMENTS_BUCKET', 'seen'); vi.stubEnv('ATTACHMENTS_ENDPOINT', base);
});
beforeEach(async () => { await t.truncateAll(); files.clear(); asked = []; before = () => {}; });
afterAll(async () => { vi.unstubAllEnvs(); await t?.cleanup(); host.closeAllConnections(); await new Promise(done => host.close(done)); });

type Who = { accountId: string; profileId: string; type?: 'human' | 'agent'; extra?: object };
const app = (who: Who) => new Hono<AuthEnv>().route('/api/attachments', createAttachmentRoutes({ getDatabase: () => t.db as never, authMiddleware: async (c, next) => {
  c.set('session', { sessionId: randomUUID(), account: { id: who.accountId, email: 'x@example.test' }, ...who.extra,
    profile: { id: who.profileId, accountId: who.accountId, type: who.type ?? 'human', name: 'Reader', preferredLocale: 'en-US' } } as never); await next(); } }));
type Said = { status: number; url?: string; heic?: boolean; makeSmall?: boolean; code?: string };
const open = async (who: Who, id: string, query = '?as=jpeg'): Promise<Said> => { const r = await app(who).request(`/api/attachments/${id}/url${query}`); return { status: r.status, ...await r.json() as object }; };
const bytesAt = async (url: string) => Buffer.from(await (await fetch(url)).arrayBuffer());
async function person(): Promise<Who> {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`seen-${++n}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account!.id},'human','Reader') RETURNING id`;
  return { accountId: account!.id, profileId: profile!.id };
}
async function photo(who: Who, set: { contentType?: string; bytes?: Buffer; type?: string } = {}) {
  const [source] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${who.profileId},'') RETURNING id`;
  const key = `profiles/${who.profileId}/attachments/${randomUUID()}.heic`; files.set(key, set.bytes ?? PHOTO);
  const [row] = await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,size,enrichment_status)
    VALUES (${who.profileId},${source!.id},${set.type ?? 'image'},'https://example.invalid/p',${key},${set.contentType ?? 'image/heic'},1800000,'ready') RETURNING id`;
  await t.sql`UPDATE attachment_objects SET storage_scope=${attachmentStorageScope()}`;
  return { id: row!.id as string, save: source!.id as string, key };
}

it('a browser that draws HEIC is given the photo and nothing is made; one that cannot is given a JPEG beside it', async () => {
  const me = await person(), mine = await photo(me);
  const first = await open(me, mine.id, '');
  expect([first.status, first.heic, first.url!.includes(seenKey(mine.key)), asked]).toEqual([200, true, false, []]);
  const seen = await open(me, mine.id), jpeg = await bytesAt(seen.url!);
  expect(seen.status).toBe(200); expect(jpeg.subarray(0, 3).toString('hex')).toBe('ffd8ff'); expect(jpeg.includes('SYNTH-1')).toBe(false);
  expect(files.get(mine.key)!.equals(PHOTO)).toBe(true);
  expect((await bytesAt((await open(me, mine.id, '')).url!)).equals(PHOTO), 'the original is still what is handed out when it is asked for').toBe(true);
  expect((await open(me, mine.id, '?size=small&as=jpeg')).makeSmall, 'the list may make its small one from the JPEG').toBe(true);
});
it('made once: not for each look, and not twice by two at once', async () => {
  const me = await person(), mine = await photo(me);
  const both = await Promise.all([open(me, mine.id), open(me, mine.id), open(me, mine.id)]);
  expect(both.map(one => one.status)).toEqual([200, 200, 200]);
  await open(me, mine.id);
  expect([count(`PUT ${seenKey(mine.key)}`), count(`GET ${mine.key}`)]).toEqual([1, 1]);
});
it('only who may read the photo is given it, and nobody else has it made', async () => {
  const me = await person(), mine = await photo(me), other = await person();
  expect((await open(other, mine.id)).status).toBe(404);
  const chat = randomUUID();
  await t.sql`INSERT INTO conversations(id,profile_id) VALUES (${chat},${me.profileId})`;
  const key = `profiles/${me.profileId}/attachments/${randomUUID()}.heic`; files.set(key, PHOTO);
  const [said] = await t.sql`INSERT INTO attachments(profile_id,conversation_id,staged_message_id,type,url,s3_key,content_type,size,enrichment_status)
    VALUES (${me.profileId},${chat},${randomUUID()},'image','https://example.invalid/p',${key},'image/heic',900,'unavailable') RETURNING id`;
  const [agent] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${me.accountId},'agent','Helper') RETURNING id`;
  expect((await open({ ...me, profileId: agent!.id, type: 'agent' }, said!.id)).status).toBe(404);
  expect((await open({ ...me, extra: { keyScoped: true } }, said!.id)).status).toBe(404);
  expect(asked).toEqual([]);
  expect((await open(me, said!.id)).status).toBe(200);
});
it('a file, and a photo every browser draws, are left as they are', async () => {
  const me = await person(), file = await photo(me, { type: 'file' }), plain = await photo(me, { contentType: 'image/jpeg' });
  for (const one of [file, plain]) { const said = await open(me, one.id); expect([said.status, said.heic, said.url!.includes(seenKey(one.key))]).toEqual([200, undefined, false]); }
  expect(asked).toEqual([]);
});
it('one that cannot be converted says so, once, and stays as it was', async () => {
  const me = await person(), broken = Buffer.concat([PHOTO.subarray(0, 400), Buffer.alloc(3000, 7)]), mine = await photo(me, { bytes: broken });
  for (let look = 0; look < 3; look++) expect(await open(me, mine.id)).toMatchObject({ status: 422, code: 'photo_only_original' });
  expect([count(`GET ${mine.key}`), count('PUT')]).toEqual([1, 0]);
  expect(files.get(mine.key)!.equals(broken)).toBe(true);
});
it('a file store that fails for a moment is asked again, never written down as cannot', async () => {
  const me = await person(), mine = await photo(me), bytes = files.get(mine.key)!;
  files.delete(mine.key); expect(await open(me, mine.id)).toMatchObject({ status: 503, code: 'photo_not_yet' });
  files.set(mine.key, bytes); expect((await open(me, mine.id)).status).toBe(200);
});
it('one whose maker died is made by the next, once its turn is over', async () => {
  const me = await person(), mine = await photo(me);
  await open(me, mine.id); files.delete(seenKey(mine.key));
  await t.sql`UPDATE attachment_objects SET upload_expires_at=now()-interval '1 second' WHERE key_hash=encode(sha256(convert_to(${seenKey(mine.key)},'UTF8')),'hex')`;
  expect((await open(me, mine.id)).status).toBe(200); expect(files.has(seenKey(mine.key))).toBe(true);
});
it('the store saying "a file arrived" keeps it while its photo is there', async () => {
  const me = await person(), mine = await photo(me); await open(me, mine.id);
  expect(await recordAttachmentObjectCreated(t.db as never, seenKey(mine.key), attachmentStorageScope())).toBe(true);
  await drainAttachmentObjects(t.db as never, { keys: [seenKey(mine.key)] });
  expect(files.has(seenKey(mine.key))).toBe(true); expect((await open(me, mine.id)).status).toBe(200);
});
it('deleting the photo deletes the JPEG with it; another photo keeps its own', async () => {
  const me = await person(), mine = await photo(me), beside = await photo(me);
  await open(me, mine.id); await open(me, beside.id);
  await t.sql`DELETE FROM inspirations WHERE id=${mine.save}`;
  await drainAttachmentObjects(t.db as never, { keys: [mine.key] });
  expect([...files.keys()].sort()).toEqual([beside.key, seenKey(beside.key)].sort());
});
it('a photo taken away while its JPEG is being made leaves nothing behind', async () => {
  const me = await person(), mine = await photo(me);
  before = async what => { if (what !== `PUT ${seenKey(mine.key)}`) return; before = () => {};
    await t.sql`DELETE FROM inspirations WHERE id=${mine.save}`; await drainAttachmentObjects(t.db as never, { keys: [mine.key] }); };
  expect((await open(me, mine.id)).status).toBe(503);
  expect([...files.keys()]).toEqual([]);
});
it('erasing the account erases it, and leaves another person’s', async () => {
  const me = await person(), mine = await photo(me), other = await person(), theirs = await photo(other);
  await open(me, mine.id); await open(other, theirs.id);
  expect(await eraseAccount(me.accountId, { db: t.db as never })).toBe(true);
  expect([...files.keys()].sort()).toEqual([theirs.key, seenKey(theirs.key)].sort());
});
it('eight photos asked for at once: whoever is told "not yet" gets it by asking again, and each is made once', async () => {
  const me = await person(), photos = []; for (let at = 0; at < 8; at++) photos.push(await photo(me));
  /* All eight are read from the store before any is handed over, so they reach the line together. */
  let here = 0, all = () => {}; const together = new Promise<void>(done => { all = done; });
  before = what => { if (!what.startsWith('GET') || here >= 8) return; if (++here === 8) all(); return together; };
  const first = await Promise.all(photos.map(one => open(me, one.id)));
  /* How many are past the line depends on this machine; whichever they are, they are told to ask again. */
  expect(first.every(one => one.status === 200 || one.status === 503 && one.code === 'photo_not_yet')).toBe(true);
  let rounds = 0, left = photos.filter((_, at) => first[at]!.status !== 200);
  while (left.length && ++rounds < 5) { const said = await Promise.all(left.map(one => open(me, one.id))); left = left.filter((_, at) => said[at]!.status !== 200); }
  expect(left).toEqual([]); for (const one of photos) expect(count(`PUT ${seenKey(one.key)}`)).toBe(1);
});
