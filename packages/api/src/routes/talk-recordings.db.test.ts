/**
 * THE SPEAKER'S WORDS FOR A MARK (goal `the-week-comes-home`, plan F3).
 *
 * The organizer sends a talk's recording, only with the speaker's yes. Each
 * mark then gets the half minute around the second it was pressed, found by
 * counting bytes; two students who marked the same moment cost one hearing.
 * Only the student who marked it reads the quote. Taking the recording down
 * takes the sound, what was heard and every quote; deleting the save takes
 * its own. The organizer's answers never say who marked, or when.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `getDb` returns this file's database
 * (the queue reads it itself). The store and the hearing are recorded fakes,
 * because there is no bucket and no model here: the fake sound writes its own
 * second into every second, so a test reads WHICH half minute was heard. In
 * the queue's own test the two modules' defaults are those same fakes. The
 * routes, the queue, the sweep's rows and the database are real. Speech is
 * English and Korean.
 */
import { Hono } from 'hono';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
const fake = vi.hoisted(() => ({ db: null as unknown, sizes: new Map<string, number>(), reads: [] as Array<[number, number]>, heard: [] as number[], fail: 0,
  during: null as null | (() => Promise<void>), say: (second: number) => ({ spoken: `at ${second} founders talk`, korean: `${second}초의 말` as string | null }) }));
vi.mock('../lib/db.js', () => ({ getDb: () => fake.db }));
vi.mock('../lib/talk-passage.js', async (original) => ({ ...await original<object>(), hearPassage: async (wav: Uint8Array) => {
  const second = new DataView(wav.buffer, wav.byteOffset).getInt16(44, true);
  if (fake.fail > 0) { fake.fail -= 1; throw new OpenRouterHttpError('down', 503); }
  fake.heard.push(second); await fake.during?.();
  return fake.say(second);
} }));
vi.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: async (_client: unknown, command: { input: { Key: string; ContentLength: number } }) => `https://store.test/${command.input.Key}?size=${command.input.ContentLength}` }));
vi.mock('../lib/s3-client.js', async (original) => ({ ...await original<object>(), makeAttachmentsS3Client: () => ({ destroy: () => {}, send: async (command: { constructor: { name: string }; input: { Key: string; Range?: string } }) => {
  const size = fake.sizes.get(command.input.Key);
  if (size === undefined) throw Object.assign(new Error('x'), { name: 'NoSuchKey' });
  if (command.constructor.name === 'HeadObjectCommand') return { ContentLength: size };
  const [from, last] = /bytes=(\d+)-(\d+)/.exec(command.input.Range!)!.slice(1).map(Number) as [number, number];
  fake.reads.push([from, last + 1]);
  const bytes = Buffer.alloc(last + 1 - from); bytes.writeInt16LE((from - 44) / 32_000, 0);
  return { Body: { transformToByteArray: async () => new Uint8Array(bytes) } };
} }) }));
import type { AuthEnv } from '../lib/middleware.js';
import { pressedAt } from '../lib/moment-notes.js';
import { OpenRouterHttpError } from '../lib/openrouter-http.js';
import { drainBackgroundJobs } from '../lib/queue.js';
import { passageFor, talkSize } from '../lib/talk-recordings.js';
import { readPassage } from '../lib/talk-passage.js';
import { createCohortRoutes } from './cohorts.js';
import { createNoteRoutes } from './notes.js';

let t: TestDatabase, seq = 0;
beforeAll(async () => { t = await createTestDatabase(); fake.db = t.db; });
beforeEach(async () => {
  await t.truncateAll(); fake.sizes.clear(); fake.reads.length = 0; fake.heard.length = 0; fake.fail = 0; fake.during = null;
  vi.stubEnv('WAKA_COHORTS', '1'); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0'); vi.stubEnv('ATTACHMENTS_BUCKET', 'test-bucket');
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => { await t.cleanup(); });

interface Person { profileId: string; accountId: string }
async function person(): Promise<Person> {
  seq += 1;
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${`talk-${seq}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', ${`학생 ${seq}`}) RETURNING id`;
  return { profileId: profile!.id as string, accountId: account!.id as string };
}
/* The recorder ran for ten minutes and stopped five minutes ago. */
const START = () => new Date(Math.floor(Date.now() / 1000) * 1000 - 15 * 60_000);
let started: Date;
async function talk(owner: Person, ...students: Person[]) {
  seq += 1; started = START();
  const [group] = await t.sql`INSERT INTO groups (name, kind, join_code, timezone) VALUES ('2027 서울', 'cohort', ${`r-${seq}`}, 'Asia/Seoul') RETURNING id`;
  const [moment] = await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at) VALUES (${group!.id}, '첫 talk', ${started.toISOString()}, ${new Date(started.getTime() + 600_000).toISOString()}) RETURNING id`;
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${group!.id}, ${owner.profileId}, 'owner')`;
  for (const one of students) await t.sql`INSERT INTO group_members (group_id, profile_id) VALUES (${group!.id}, ${one.profileId})`;
  return { groupId: group!.id as string, momentId: moment!.id as string };
}
const send = (who: Person, method: string, path: string, body?: unknown) => {
  const authMiddleware = (async (c: { set: (key: 'session', value: never) => void }, next: () => Promise<void>) => {
    c.set('session', { sessionId: 's', account: { id: who.accountId, email: 'x@example.test' }, profile: { id: who.profileId, accountId: who.accountId, type: 'human', name: 'x', preferredLocale: 'ko-KR' } } as never);
    await next();
  }) as never;
  return new Hono<AuthEnv>().route('/groups', createCohortRoutes({ authMiddleware })).route('/notes', createNoteRoutes({ authMiddleware }))
    .request(path, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
};
async function mark(who: Person, momentId: string, second: number, line = '한 줄'): Promise<string> {
  const { note } = await (await send(who, 'PUT', `/notes/moment/${momentId}`, { text: line })).json() as { note: { id: string } };
  const answer = await send(who, 'POST', `/notes/${note.id}/marks`, { lineStart: 0, lineEnd: 0, markedAt: new Date(started.getTime() + second * 1000).toISOString() });
  expect(answer.status).toBe(201);
  return (await answer.json() as { inspirationId: string }).inspirationId;
}
const recordingPath = (at: { groupId: string; momentId: string }) => `/groups/${at.groupId}/moments/${at.momentId}/recording`;
async function upload(owner: Person, at: { groupId: string; momentId: string }, seconds = 600): Promise<string> {
  const asked = await send(owner, 'POST', recordingPath(at), { startedAt: started.toISOString(), seconds, speakerSaidYes: true });
  expect(asked.status).toBe(201);
  const { uploadUrl } = await asked.json() as { uploadUrl: string };
  const url = new URL(uploadUrl), key = url.pathname.slice(1);
  expect(Number(url.searchParams.get('size'))).toBe(talkSize(seconds));
  fake.sizes.set(key, talkSize(seconds));
  expect((await send(owner, 'POST', `${recordingPath(at)}/arrived`, {})).status).toBe(200);
  return key;
}
/* only this file's own kind of job: a mark also asks for signals, which need a model */
const work = async () => { await t.sql`DELETE FROM background_jobs WHERE type <> 'quote_marks'`; await t.sql`UPDATE background_jobs SET run_after = now() - interval '1 second' WHERE status = 'pending'`; return drainBackgroundJobs(); };
const quoteOf = async (id: string) => (await t.sql`SELECT quote, quote_ko FROM inspiration_note_origins WHERE inspiration_id = ${id}`)[0];

it('each mark gets the half minute around its own second, once per half minute, and only its student reads it', async () => {
  const [owner, kim, lee] = [await person(), await person(), await person()]; const at = await talk(owner, kim, lee);
  const mine = await mark(kim, at.momentId, 303), same = await mark(lee, at.momentId, 304), later = await mark(lee, at.momentId, 500);
  await upload(owner, at); await work();
  expect(fake.heard.sort((a, b) => a - b)).toEqual([285, 485]);
  for (const [from, to] of fake.reads) expect((to - from) / 32_000).toBe(35);
  expect(await quoteOf(mine)).toEqual({ quote: 'at 285 founders talk', quote_ko: '285초의 말' });
  expect(await quoteOf(same)).toEqual(await quoteOf(mine));
  expect((await quoteOf(later))!.quote).toBe('at 485 founders talk');
  const after = async (who: Person) => (await send(who, 'GET', `/groups/${at.groupId}/moments/${at.momentId}/after`)).text();
  expect(await after(kim)).toContain('at 285 founders talk'); expect(await after(kim)).not.toContain('at 485');
  expect(await after(owner)).not.toContain('founders talk');
  /* the save's own words are still only the student's */
  expect((await t.sql`SELECT text FROM inspirations WHERE id = ${mine}`)[0]!.text).toBe('한 줄');
});

it('no recording without the speaker\'s yes, and nobody but the organizer can send or remove one', async () => {
  const [owner, kim, stranger] = [await person(), await person(), await person()]; const at = await talk(owner, kim), other = await talk(stranger);
  const body = { startedAt: started.toISOString(), seconds: 60 };
  expect((await send(owner, 'POST', recordingPath(at), body)).status).toBe(400);
  expect((await send(owner, 'POST', recordingPath(at), { ...body, speakerSaidYes: false })).status).toBe(400);
  for (const who of [kim, stranger]) {
    expect((await send(who, 'POST', recordingPath(at), { ...body, speakerSaidYes: true })).status).toBe(404);
    expect((await send(who, 'POST', `${recordingPath(at)}/arrived`, {})).status).toBe(404);
    expect((await send(who, 'DELETE', recordingPath(at))).status).toBe(404);
  }
  /* an organizer of one cohort names a talk of another */
  expect((await send(owner, 'POST', recordingPath({ groupId: at.groupId, momentId: other.momentId }), { ...body, speakerSaidYes: true })).status).toBe(404);
  expect(await t.sql`SELECT 1 FROM talk_recordings`).toHaveLength(0);
  vi.stubEnv('WAKA_COHORTS', '0');
  expect((await send(owner, 'POST', recordingPath(at), { ...body, speakerSaidYes: true })).status).toBe(404);
});

it('an upload that is not all there asks for nothing', async () => {
  const [owner, kim] = [await person(), await person()]; const at = await talk(owner, kim); await mark(kim, at.momentId, 30);
  await send(owner, 'POST', recordingPath(at), { startedAt: started.toISOString(), seconds: 60, speakerSaidYes: true });
  expect((await send(owner, 'POST', `${recordingPath(at)}/arrived`, {})).status).toBe(409);
  const [row] = await t.sql`SELECT key FROM talk_recordings`; fake.sizes.set(row!.key as string, 100);
  expect((await send(owner, 'POST', `${recordingPath(at)}/arrived`, {})).status).toBe(409);
  expect(await t.sql`SELECT 1 FROM background_jobs WHERE type = 'quote_marks'`).toHaveLength(0);
});

it('taking it down takes the sound, what was heard and every quote; the marks and saves stay', async () => {
  const [owner, kim] = [await person(), await person()]; const at = await talk(owner, kim);
  const id = await mark(kim, at.momentId, 100); const key = await upload(owner, at); await work();
  expect((await quoteOf(id))!.quote).toBeTruthy();
  const due = async () => (await t.sql`SELECT due_at FROM attachment_objects WHERE key = ${key}`)[0]!.due_at as string;
  expect(new Date(await due()).getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
  vi.stubEnv('WAKA_COHORTS', '0');
  expect((await send(owner, 'DELETE', recordingPath(at))).status).toBe(200);
  expect(new Date(await due()).getTime()).toBeLessThanOrEqual(Date.now() + 1000);
  expect(await quoteOf(id)).toEqual({ quote: null, quote_ko: null });
  for (const table of ['talk_recordings', 'talk_passages']) expect(await t.sql.unsafe(`SELECT 1 FROM ${table}`)).toHaveLength(0);
  expect(await t.sql`SELECT 1 FROM inspirations WHERE id = ${id}`).toHaveLength(1);
});

it('taken down while it is being heard: nothing of it is written', async () => {
  const [owner, kim] = [await person(), await person()]; const at = await talk(owner, kim);
  const id = await mark(kim, at.momentId, 100); await upload(owner, at);
  fake.during = async () => { fake.during = null; await send(owner, 'DELETE', recordingPath(at)); };
  await work();
  expect(fake.heard).toHaveLength(1);
  expect((await quoteOf(id))!.quote).toBeNull(); expect(await t.sql`SELECT 1 FROM talk_passages`).toHaveLength(0);
});

it('a mark that arrives after the recording is found too, at the second it was pressed; its quote goes with the save', async () => {
  const [owner, kim] = [await person(), await person()]; const at = await talk(owner, kim);
  await upload(owner, at);
  const id = await mark(kim, at.momentId, 200); await work();
  expect((await quoteOf(id))!.quote).toBe('at 185 founders talk');
  await t.sql`DELETE FROM inspirations WHERE id = ${id}`;
  expect(await quoteOf(id)).toBeUndefined();
});

it('silence leaves the mark as it was', async () => {
  const [owner, kim] = [await person(), await person()]; const at = await talk(owner, kim);
  const first = await mark(kim, at.momentId, 100), second = await mark(kim, at.momentId, 400);
  await upload(owner, at);
  const say = fake.say; fake.say = (s) => (s === 85 ? { spoken: '', korean: null } : say(s));
  await work(); await work(); fake.say = say;
  expect(fake.heard).toEqual([85, 385]);
  expect((await quoteOf(first))!.quote).toBeNull(); expect((await quoteOf(second))!.quote).toBe('at 385 founders talk');
});

it('one that fails does not cost the others theirs, and a store that is down is tried again', async () => {
  const [owner, kim] = [await person(), await person()]; const at = await talk(owner, kim);
  const first = await mark(kim, at.momentId, 100), second = await mark(kim, at.momentId, 400);
  const key = await upload(owner, at);
  fake.sizes.delete(key); await work();
  expect(await t.sql`SELECT status, attempts FROM background_jobs`).toEqual([{ status: 'pending', attempts: 1 }]);
  fake.sizes.set(key, talkSize(600)); fake.fail = 1; await work();
  expect((await quoteOf(first))!.quote).toBeNull(); expect((await quoteOf(second))!.quote).toBe('at 385 founders talk');
  expect(await t.sql`SELECT status FROM background_jobs`).toEqual([{ status: 'pending' }]);
  await work();
  expect((await quoteOf(first))!.quote).toBe('at 85 founders talk'); expect(fake.heard).toEqual([385, 85]);
});

it('once the sound has gone by itself, a late mark is left as it is and nothing fails', async () => {
  const [owner, kim] = [await person(), await person()]; const at = await talk(owner, kim);
  const key = await upload(owner, at); fake.sizes.delete(key);
  await t.sql`UPDATE talk_recordings SET expires_at = now() - interval '1 minute'`;
  const id = await mark(kim, at.momentId, 100); await work();
  expect((await quoteOf(id))!.quote).toBeNull(); expect(fake.reads).toEqual([]);
  expect(await t.sql`SELECT status FROM background_jobs`).toEqual([{ status: 'succeeded' }]);
});

it('someone who left the cohort is not read any more', async () => {
  const [owner, kim] = [await person(), await person()]; const at = await talk(owner, kim);
  const id = await mark(kim, at.momentId, 100); await upload(owner, at);
  await t.sql`DELETE FROM group_members WHERE profile_id = ${kim.profileId}`;
  await work();
  expect(fake.heard).toEqual([]); expect((await quoteOf(id))!.quote).toBeNull();
});

it('the seconds, the phone\'s clock and what may be kept of an answer', async () => {
  const recording = { startedAt: new Date(0), seconds: 100 }, when = (s: number) => passageFor(recording, new Date(s * 1000));
  expect([-1, 0, 4, 50, 100, 101].map(when)).toEqual([null, { from: 0, to: 35 }, { from: 0, to: 35 }, { from: 35, to: 70 }, { from: 85, to: 100 }, null]);
  for (let s = 0; s <= 100; s += 1) { const span = when(s)!; expect(span.from).toBeLessThanOrEqual(Math.max(0, s - 15)); expect(span.to).toBeGreaterThanOrEqual(Math.min(100, s + 15)); }
  const now = new Date('2027-01-24T10:00:00Z'), hour = new Date('2027-01-24T09:00:00Z');
  expect(pressedAt(hour, now)).toEqual(hour); expect(pressedAt(undefined, now)).toEqual(now);
  expect(pressedAt(new Date('2027-01-24T10:05:00Z'), now)).toEqual(now); expect(pressedAt(new Date('2026-12-01T00:00:00Z'), now)).toEqual(now);
  const inKorean = vi.fn(async () => '작은 팀이 빨리 배워요' as string | null);
  expect(await readPassage(' small teams learn fast ', inKorean)).toEqual({ spoken: 'small teams learn fast', korean: '작은 팀이 빨리 배워요' });
  inKorean.mockResolvedValueOnce(null);
  expect(await readPassage('small teams', inKorean)).toEqual({ spoken: 'small teams', korean: null });
  inKorean.mockClear();
  // Korean, silence and a model running on are never put into Korean.
  expect((await readPassage('작은 팀이 fast 배워요', inKorean)).korean).toBeNull();
  expect(await readPassage('', inKorean)).toEqual({ spoken: '', korean: null });
  expect((await readPassage('x'.repeat(2000), inKorean)).spoken).toBe('');
  expect(inKorean).not.toHaveBeenCalled();
});
