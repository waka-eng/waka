/**
 * A TALK'S TRANSCRIPT IN PLACE OF ITS SOUND (goal `the-week-comes-home`, plan
 * F3). The organizer sends timed lines, only with the speaker's yes. Every
 * mark then holds the words said around its second before the request ends,
 * with nothing stored in the bucket and nothing heard; only a passage that is
 * not Korean asks for one text answer. Student B is never served student A's
 * quote or mark, by any door. Taking it down leaves none of it anywhere.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `getDb` returns this file's database
 * (the queue reads it itself). `hearPassage` and the store throw, because
 * nothing here may reach them; `sayInKorean` is a recorded fake, because there
 * is no model here. The routes, the queue, the sweep and the database are
 * real. Speech is invented, English and Korean.
 */
import { Hono } from 'hono';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
const fake = vi.hoisted(() => ({ db: null as unknown, asked: [] as string[], fail: 0, during: null as null | (() => Promise<void>) }));
vi.mock('../lib/db.js', () => ({ getDb: () => fake.db }));
vi.mock('../lib/talk-passage.js', async (original) => ({ ...await original<object>(),
  hearPassage: async () => { throw new Error('a transcript was heard'); },
  sayInKorean: async (spoken: string) => {
    if (fake.fail > 0) { fake.fail -= 1; throw new OpenRouterHttpError('down', 503); }
    fake.asked.push(spoken); await fake.during?.();
    return `한국말로: ${spoken.length}자`;
  } }));
vi.mock('../lib/s3-client.js', async (original) => ({ ...await original<object>(), makeAttachmentsS3Client: () => { throw new Error('a transcript reached the bucket'); } }));
import type { AuthEnv } from '../lib/middleware.js';
import { OpenRouterHttpError } from '../lib/openrouter-http.js';
import { drainBackgroundJobs } from '../lib/queue.js';
import { readKorean } from '../lib/talk-passage.js';
import { sweepTalkTranscripts, transcriptFits, TRANSCRIPT_LINE_MAX_CHARS, TRANSCRIPT_MAX_BYTES, wordsIn, type TimedLine } from '../lib/talk-transcript.js';
import { createCohortRoutes } from './cohorts.js';
import { createNoteRoutes } from './notes.js';

let t: TestDatabase, seq = 0;
beforeAll(async () => { t = await createTestDatabase(); fake.db = t.db; });
beforeEach(async () => { await t.truncateAll(); fake.asked.length = 0; fake.fail = 0; fake.during = null; vi.stubEnv('WAKA_COHORTS', '1'); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0'); });
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => { await t.cleanup(); });

interface Person { profileId: string; accountId: string }
async function person(): Promise<Person> {
  seq += 1;
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${`words-${seq}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', ${`학생 ${seq}`}) RETURNING id`;
  return { profileId: profile!.id as string, accountId: account!.id as string };
}
let started: Date;
async function talk(owner: Person, ...students: Person[]) {
  seq += 1; started = new Date(Math.floor(Date.now() / 1000) * 1000 - 15 * 60_000);
  const [group] = await t.sql`INSERT INTO groups (name, kind, join_code, timezone) VALUES ('2027 서울', 'cohort', ${`w-${seq}`}, 'Asia/Seoul') RETURNING id`;
  const [moment] = await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at) VALUES (${group!.id}, '첫 talk', ${started.toISOString()}, ${new Date(started.getTime() + 600_000).toISOString()}) RETURNING id`;
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${group!.id}, ${owner.profileId}, 'owner')`;
  for (const one of students) await t.sql`INSERT INTO group_members (group_id, profile_id) VALUES (${group!.id}, ${one.profileId})`;
  return { groupId: group!.id as string, momentId: moment!.id as string };
}
type At = Awaited<ReturnType<typeof talk>>;
const send = (who: Person, method: string, path: string, body?: unknown) => {
  const authMiddleware = (async (c: { set: (key: 'session', value: never) => void }, next: () => Promise<void>) => {
    c.set('session', { sessionId: 's', account: { id: who.accountId, email: 'x@example.test' }, profile: { id: who.profileId, accountId: who.accountId, type: 'human', name: 'x', preferredLocale: 'ko-KR' } } as never);
    await next();
  }) as never;
  return new Hono<AuthEnv>().route('/groups', createCohortRoutes({ authMiddleware })).route('/notes', createNoteRoutes({ authMiddleware }))
    .request(path, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
};
async function mark(who: Person, at: At, second: number, line = '한 줄'): Promise<string> {
  const { note } = await (await send(who, 'PUT', `/notes/moment/${at.momentId}`, { text: line })).json() as { note: { id: string } };
  const answer = await send(who, 'POST', `/notes/${note.id}/marks`, { lineStart: 0, lineEnd: 0, markedAt: new Date(started.getTime() + second * 1000).toISOString() });
  expect(answer.status).toBe(201);
  return (await answer.json() as { inspirationId: string }).inspirationId;
}
const path = (at: At) => `/groups/${at.groupId}/moments/${at.momentId}/recording`;
/** Ten-second lines, each saying its own second: Korean in the first half of the talk, English in the second. */
const LINES: TimedLine[] = Array.from({ length: 60 }, (_, i) => ({ from: i * 10, to: i * 10 + 10, text: i < 30 ? `우리는 ${i * 10}초에 시작했어요.` : `We began at ${i * 10}.` }));
const give = (who: Person, at: At, change: object = {}) => send(who, 'POST', `${path(at)}/transcript`, { startedAt: started.toISOString(), speakerSaidYes: true, lines: LINES, ...change });
const work = async () => { await t.sql`DELETE FROM background_jobs WHERE type <> 'quote_marks'`; await t.sql`UPDATE background_jobs SET run_after = now() - interval '1 second' WHERE status = 'pending'`; return drainBackgroundJobs(); };
const quoteOf = async (id: string) => (await t.sql`SELECT quote, quote_ko FROM inspiration_note_origins WHERE inspiration_id = ${id}`)[0];
const jobs = () => t.sql`SELECT 1 FROM background_jobs WHERE type = 'quote_marks'`;

it('Korean words are on every mark at once, with no job, no sound and no model; a late mark gets its own too', async () => {
  const [owner, kim, lee] = [await person(), await person(), await person()]; const at = await talk(owner, kim, lee);
  const mine = await mark(kim, at, 103), theirs = await mark(lee, at, 104);
  expect((await give(owner, at)).status).toBe(201);
  /* 103 - 15, on the grid of five, for thirty-five seconds */
  const words = [80, 90, 100, 110].map((s) => `우리는 ${s}초에 시작했어요.`).join(' ');
  expect((await quoteOf(mine))!.quote).toContain(words); expect(await quoteOf(theirs)).toEqual(await quoteOf(mine));
  const late = await mark(lee, at, 200);
  expect((await quoteOf(late))!.quote).toContain('우리는 200초에 시작했어요.');
  expect(await jobs()).toHaveLength(0); expect(fake.asked).toEqual([]);
  expect(await t.sql`SELECT 1 FROM attachment_objects`).toHaveLength(0);
  expect(await (await send(owner, 'GET', `/groups/${at.groupId}/moments`)).json()).toMatchObject({ moments: [{ recording: true }] });
});

it('student B is never served student A\'s quote or mark, and neither is the organizer', async () => {
  const [owner, a, b] = [await person(), await person(), await person()]; const at = await talk(owner, a, b);
  const mine = await mark(a, at, 100, '에이만 아는 줄'); await mark(b, at, 250, '비의 줄');
  await give(owner, at);
  const note = (await t.sql`SELECT id FROM notes WHERE profile_id = ${a.profileId}`)[0]!.id as string;
  const doors = ['', '/moments', '/people', `/moments/${at.momentId}/after`, `/field?moment=${at.momentId}`, '/pod', '/week-reading', '/tonight', '/meetings', '/roster', '/outcomes', '/pod-proposals', '/reading-totals', '/meeting-totals'].map((end) => `/groups/${at.groupId}${end}`);
  for (const who of [b, owner]) for (const door of [...doors, `/notes/moment/${at.momentId}`, `/notes/${note}/export`]) {
    const seen = await (await send(who, 'GET', door)).text();
    for (const secret of ['우리는 100초', '에이만', mine]) expect(seen, door).not.toContain(secret);
  }
  expect(await (await send(a, 'GET', `/groups/${at.groupId}/moments/${at.momentId}/after`)).text()).toContain('우리는 100초');
  expect(await (await send(a, 'GET', `/notes/moment/${at.momentId}`)).text()).toContain('우리는 100초');
  expect(await (await send(b, 'GET', `/groups/${at.groupId}/moments/${at.momentId}/after`)).text()).toContain('우리는 250초');
  /* what the organizer's own request answers says nothing about anyone */
  expect(await (await give(owner, at)).json()).toEqual({ recording: true });
});

it('words that are not Korean get Korean from one text answer a passage; the words never wait for it', async () => {
  const [owner, kim, lee] = [await person(), await person(), await person()]; const at = await talk(owner, kim, lee);
  const mine = await mark(kim, at, 402), same = await mark(lee, at, 403), other = await mark(kim, at, 500);
  await give(owner, at);
  expect((await quoteOf(mine))!.quote).toContain('We began at 400.'); expect((await quoteOf(mine))!.quote_ko).toBeNull();
  fake.fail = 1; await work();
  expect(await t.sql`SELECT 1 FROM background_jobs WHERE type = 'quote_marks' AND status = 'pending'`).toHaveLength(1);
  await work();
  for (const id of [mine, same, other]) expect((await quoteOf(id))!.quote_ko).toMatch(/^한국말로/);
  expect(fake.asked).toHaveLength(2); expect(await quoteOf(same)).toEqual(await quoteOf(mine));
});

it('taking it down takes the lines, the Korean and every quote; marks and saves stay, and it works with the flag off', async () => {
  const [owner, kim] = [await person(), await person()]; const at = await talk(owner, kim);
  const ids = [await mark(kim, at, 100), await mark(kim, at, 400)]; await give(owner, at); await work();
  expect((await quoteOf(ids[1]!))!.quote_ko).toBeTruthy();
  vi.stubEnv('WAKA_COHORTS', '0');
  expect((await send(owner, 'DELETE', path(at))).status).toBe(200);
  for (const table of ['talk_recordings', 'talk_transcript_lines', 'talk_passages']) expect(await t.sql.unsafe(`SELECT 1 FROM ${table}`), table).toHaveLength(0);
  for (const id of ids) expect(await quoteOf(id)).toEqual({ quote: null, quote_ko: null });
  expect(await t.sql`SELECT 1 FROM inspirations`).toHaveLength(2);
  /* and nothing of it in any table at all */
  const tables = await t.sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`;
  for (const { table_name: name } of tables) expect(await t.sql.unsafe(`SELECT 1 FROM "${name as string}" AS held WHERE held::text LIKE '%시작했어요%' OR held::text LIKE '%We began at%' OR held::text LIKE '%한국말로%'`), name as string).toHaveLength(0);
});

it('taken down while its Korean is being asked for: nothing of it is written', async () => {
  const [owner, kim] = [await person(), await person()]; const at = await talk(owner, kim); const id = await mark(kim, at, 400);
  await give(owner, at);
  fake.during = async () => { fake.during = null; await send(owner, 'DELETE', path(at)); };
  await work();
  expect(fake.asked).toHaveLength(1); expect(await quoteOf(id)).toEqual({ quote: null, quote_ko: null });
  expect(await t.sql`SELECT 1 FROM talk_passages`).toHaveLength(0);
});

it('a wrong starting time is put right by sending it again', async () => {
  const [owner, kim] = [await person(), await person()]; const at = await talk(owner, kim); const id = await mark(kim, at, 100);
  await give(owner, at, { startedAt: new Date(started.getTime() - 60_000).toISOString() });
  expect((await quoteOf(id))!.quote).toContain('우리는 160초'); expect((await quoteOf(id))!.quote).not.toContain('우리는 100초');
  await give(owner, at);
  expect((await quoteOf(id))!.quote).toContain('우리는 100초'); expect((await quoteOf(id))!.quote).not.toContain('우리는 160초');
  expect(await t.sql`SELECT 1 FROM talk_transcript_lines`).toHaveLength(60);
});

it('no transcript without the speaker\'s yes, nor from anyone but the organizer, nor with the flag off', async () => {
  const [owner, kim, stranger] = [await person(), await person(), await person()]; const at = await talk(owner, kim), other = await talk(stranger);
  for (const speakerSaidYes of [undefined, false, 'true', 1]) expect((await give(owner, at, { speakerSaidYes })).status).toBe(400);
  for (const who of [kim, stranger]) expect((await give(who, at)).status).toBe(404);
  expect((await give(owner, { groupId: at.groupId, momentId: other.momentId })).status).toBe(404);
  vi.stubEnv('WAKA_COHORTS', '0'); expect((await give(owner, at)).status).toBe(404);
  for (const table of ['talk_recordings', 'talk_transcript_lines']) expect(await t.sql.unsafe(`SELECT 1 FROM ${table}`)).toHaveLength(0);
});

it('a name beside a line, a line out of bounds and a body too large are refused, and nothing is logged', async () => {
  const owner = await person(), at = await talk(owner), one = LINES[0]!;
  const said = [vi.spyOn(console, 'log'), vi.spyOn(console, 'info'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')];
  for (const lines of [[], [{ ...one, speaker: '하늘봄' }], [{ ...one, from: -1 }], [{ ...one, to: 0 }], [{ ...one, to: 99_999 }], [{ ...one, text: ' ' }], [{ ...one, text: 'a\0b' }], [{ ...one, text: 'x'.repeat(TRANSCRIPT_LINE_MAX_CHARS + 1) }],
    Array.from({ length: 81 }, () => ({ ...one, text: 'x'.repeat(TRANSCRIPT_LINE_MAX_CHARS) })), Array.from({ length: 12_001 }, () => ({ from: 0, to: 1, text: 'x' }))]) expect((await give(owner, at, { lines })).status).toBe(400);
  expect((await give(owner, at, { lines: [{ ...one, text: 'x'.repeat(TRANSCRIPT_MAX_BYTES) }] })).status).toBe(413);
  expect((await give(owner, at)).status).toBe(201);
  expect(said.flatMap((spy) => spy.mock.calls).map(String).join()).not.toMatch(/시작했어요|xxxx/);
  said.forEach((spy) => spy.mockRestore());
  expect(transcriptFits([one])).toBe(true);
});

it('after its week the lines go and the quotes stay; someone who left is not read', async () => {
  const [owner, kim, gone] = [await person(), await person(), await person()]; const at = await talk(owner, kim, gone);
  const id = await mark(kim, at, 100), left = await mark(gone, at, 100);
  await t.sql`DELETE FROM group_members WHERE profile_id = ${gone.profileId}`;
  await give(owner, at); expect((await quoteOf(left))!.quote).toBeNull();
  expect(await sweepTalkTranscripts(t.db, new Date(Date.now() + 6 * 86_400_000))).toBe(0);
  expect(await sweepTalkTranscripts(t.db, new Date(Date.now() + 7 * 86_400_000 + 60_000))).toBe(60);
  expect((await quoteOf(id))!.quote).toContain('우리는 100초');
  /* and it can still be taken down */
  await send(owner, 'DELETE', path(at)); expect((await quoteOf(id))!.quote).toBeNull();
});

it('the largest transcript allowed, and a full hall of marks, in one request', async () => {
  const [owner, ...hall] = await Promise.all(Array.from({ length: 151 }, person)); const at = await talk(owner!, ...hall);
  for (const [n, who] of hall.entries()) {
    const [note] = await t.sql`INSERT INTO notes (profile_id, group_moment_id, text) VALUES (${who.profileId}, ${at.momentId}, 'x') RETURNING id`;
    await t.sql`WITH kept AS (INSERT INTO inspirations (profile_id, text, kind, source) SELECT ${who.profileId}, 'x', 'note', 'app' FROM generate_series(1, 10) RETURNING id)
      INSERT INTO inspiration_note_origins (profile_id, inspiration_id, note_id, marked_at, line_start, line_end)
      SELECT ${who.profileId}, id, ${note!.id}, ${started.toISOString()}::timestamptz + (${n} * 4 + row_number() OVER ()) * interval '1 second', 0, 0 FROM kept`;
  }
  const lines = Array.from({ length: 10_800 }, (_, i) => ({ from: i, to: i + 1, text: `말 ${i}`.padEnd(30, '가') })), before = performance.now();
  expect((await give(owner!, at, { lines })).status).toBe(201);
  expect(performance.now() - before).toBeLessThan(15_000);
  expect((await t.sql`SELECT count(*)::int AS n FROM inspiration_note_origins WHERE quote IS NOT NULL`)[0]!.n).toBe(1500);
}, 60_000);

it('which words: whole short lines, a part of a long one, silence, and never half a letter', () => {
  const span = { from: 85, to: 120 };
  expect(wordsIn(LINES, span)).toBe('우리는 80초에 시작했어요. 우리는 90초에 시작했어요. 우리는 100초에 시작했어요. 우리는 110초에 시작했어요.');
  expect(wordsIn([{ from: 0, to: 50, text: 'before' }, { from: 200, to: 210, text: 'after' }], span)).toBe('');
  /* five minutes under one time: whole sentences from around the mark, with the mark's own among them */
  const text = Array.from({ length: 100 }, (_, i) => `Sentence ${i} is here.`).join(' '), part = wordsIn([{ from: 0, to: 300, text }], span);
  expect(part.length).toBeLessThan(900); expect(part).toMatch(/^Sentence \d+ is here\..*is here\.$/); expect(part).toContain('Sentence 34 is');
  for (let from = 0; from < 300; from += 5) expect(() => encodeURIComponent(wordsIn([{ from: 0, to: 300, text: '😀'.repeat(2400) }], { from, to: from + 35 }))).not.toThrow();
  expect(wordsIn(Array.from({ length: 400 }, () => ({ from: 90, to: 91, text: '가'.repeat(300) })), span).length).toBeLessThanOrEqual(1500);
  expect(readKorean({ korean: ' 작게 시작해요 ' })).toBe('작게 시작해요'); expect(readKorean({ korean: 'start small' })).toBeNull(); expect(() => readKorean(null)).toThrow();
});
