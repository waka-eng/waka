/**
 * THE MOMENT'S NOTE (goal `the-week-comes-home`, task E2).
 *
 * A student writes a note during a talk. Marking lines makes them a save,
 * with the note named as where it came from; marking with nothing typed
 * makes a save that holds only its time. An UNMARKED line never leaves the
 * note: after the marks, every text and JSON column of every other table in
 * the database is searched for it, so no derivation job, embedding input,
 * prompt or save can be holding it. Notes are their writer's only, a talk is
 * writable only by someone in its cohort, agents are turned away, and with
 * the flag off the door is not there. Export is the note as Markdown. A
 * mark is private unless put in the cohort (ruling 1), then under its talk.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the session is injected through the
 * route's `authMiddleware` dependency and the flag through `available`,
 * because they are environment, not behaviour. The database, the routes,
 * the mark's transaction and the job rows it writes are real. The note mixes
 * Korean and English.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createInspirationsRoutes } from './inspirations.js';
import { createNoteRoutes } from './notes.js';
import { onItsWords, placeNow } from '../lib/moment-notes.js';

let t: TestDatabase;
let seq = 0;
let flagOn = true;
const KEPT = '작은 팀이 big company보다 빨리 배운다';
const UNMARKED = 'Speaker said 비밀 숫자 4417 — not for anyone';
const NOTE = `첫 talk notes\n${KEPT}\n${UNMARKED}\n`;

interface Person { profileId: string; session: AuthenticatedSession }

async function seedPerson(type: 'human' | 'agent' = 'human', accountId?: string): Promise<Person> {
  seq += 1;
  const account = accountId ?? (await t.sql`INSERT INTO accounts (email) VALUES (${`notes-${seq}@example.test`}) RETURNING id`)[0]!.id as string;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account}, ${type}, ${`학생 ${seq}`}) RETURNING id`;
  const [sessionRow] = await t.sql`INSERT INTO sessions (profile_id, token_hash, expires_at) VALUES (${profile!.id}, ${`notes-hash-${seq}`}, now() + interval '1 hour') RETURNING id`;
  return {
    profileId: profile!.id as string,
    session: {
      sessionId: sessionRow!.id as string,
      account: { id: account, email: `notes-${seq}@example.test` },
      profile: { id: profile!.id as string, accountId: account, type, name: `학생 ${seq}`, preferredLocale: 'ko-KR' },
    } as unknown as AuthenticatedSession,
  };
}

async function seedCohort(members: Person[]): Promise<string> {
  const [group] = await t.sql`INSERT INTO groups (name, join_code, kind) VALUES ('SNUTI 기수', ${`NOTE${seq}${Math.random().toString(36).slice(2, 7)}`}, 'cohort') RETURNING id`;
  for (const member of members) await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${group!.id}, ${member.profileId}, 'member')`;
  const [moment] = await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at)
    VALUES (${group!.id}, '첫 talk: Founders', now() - interval '10 minutes', now() + interval '50 minutes') RETURNING id`;
  return moment!.id as string;
}

function call(person: Person, method: string, path: string, body?: unknown) {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', person.session); await next(); };
  const app = new Hono<AuthEnv>();
  app.route('/api/notes', createNoteRoutes({ getDatabase: () => t.db as never, authMiddleware: auth, available: () => flagOn }));
  return app.request(`/api/notes${path}`, { method, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}

/** Every row of every text or JSON column outside `notes` that holds `needle`. */
async function whereElse(needle: string): Promise<string[]> {
  const columns = await t.sql`SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name <> 'notes' AND data_type IN ('text', 'character varying', 'jsonb', 'json', 'ARRAY')`;
  const found: string[] = [];
  for (const { table_name: table, column_name: column } of columns) {
    const [row] = await t.sql.unsafe(`SELECT count(*)::int AS n FROM "${table}" WHERE "${column}"::text LIKE '%' || $1 || '%'`, [needle]);
    if (row!.n) found.push(`${table}.${column}`);
  }
  return found;
}

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t.cleanup(); });
beforeEach(() => { flagOn = true; });

it('a marked line becomes a save that names its note; an unmarked line is in no other table at all', async () => {
  const student = await seedPerson();
  const momentId = await seedCohort([student]);
  const written = await call(student, 'PUT', `/moment/${momentId}`, { text: NOTE });
  expect(written.status).toBe(200);
  const { note } = await written.json() as { note: { id: string; text: string } };
  expect(note.text).toBe(NOTE);
  expect(await whereElse('비밀 숫자 4417')).toEqual([]);
  expect(await whereElse('빨리 배운다')).toEqual([]);

  const marked = await call(student, 'POST', `/${note.id}/marks`, { lineStart: 1, lineEnd: 1 });
  expect(marked.status).toBe(201);
  const save = await marked.json() as { inspirationId: string; text: string };
  expect(save.text).toBe(KEPT);
  const [kept] = await t.sql`SELECT i.text, o.note_id, o.line_start, o.line_end FROM inspirations i
    JOIN inspiration_note_origins o ON o.inspiration_id = i.id WHERE i.id = ${save.inspirationId}`;
  expect(kept).toMatchObject({ text: KEPT, note_id: note.id, line_start: 1, line_end: 1 });
  /* the save is ordinary material: its derivation is asked for */
  const [jobs] = await t.sql`SELECT count(*)::int AS n FROM background_jobs WHERE payload::text LIKE ${`%${save.inspirationId}%`}`;
  expect(jobs!.n).toBeGreaterThan(0);

  expect(await whereElse('비밀 숫자 4417')).toEqual([]);
  expect(await whereElse('빨리 배운다')).toEqual(['inspirations.text']);

  const read = await (await call(student, 'GET', `/moment/${momentId}`)).json() as { note: { marks: Array<{ inspirationId: string }> } };
  expect(read.note.marks.map((mark) => mark.inspirationId)).toEqual([save.inspirationId]);
});

it('a mark with nothing typed keeps only the time, and asks for no derivation', async () => {
  const student = await seedPerson();
  const momentId = await seedCohort([student]);
  const { note } = await (await call(student, 'PUT', `/moment/${momentId}`, { text: '' })).json() as { note: { id: string } };
  const marked = await call(student, 'POST', `/${note.id}/marks`, { lineStart: 0, lineEnd: 0 });
  expect(marked.status).toBe(201);
  const save = await marked.json() as { inspirationId: string; text: string };
  expect(save.text).toBe('');
  const [row] = await t.sql`SELECT text, created_at FROM inspirations WHERE id = ${save.inspirationId}`;
  expect(row!.text).toBe('');
  expect(Number.isNaN(Date.parse(String(row!.created_at)))).toBe(false);
  const [jobs] = await t.sql`SELECT count(*)::int AS n FROM background_jobs WHERE payload::text LIKE ${`%${save.inspirationId}%`}`;
  expect(jobs!.n).toBe(0);
});

it('writing again replaces the one note for the talk; export is Markdown with the marked line quoted', async () => {
  const student = await seedPerson();
  const momentId = await seedCohort([student]);
  const first = await (await call(student, 'PUT', `/moment/${momentId}`, { text: 'draft 초안' })).json() as { note: { id: string } };
  const second = await (await call(student, 'PUT', `/moment/${momentId}`, { text: NOTE })).json() as { note: { id: string } };
  expect(second.note.id).toBe(first.note.id);
  await call(student, 'POST', `/${first.note.id}/marks`, { lineStart: 1, lineEnd: 1 });
  const exported = await call(student, 'GET', `/${first.note.id}/export`);
  expect(exported.headers.get('content-type')).toContain('text/markdown');
  expect(await exported.text()).toBe(`# 첫 talk: Founders\n\n첫 talk notes\n> ${KEPT}\n${UNMARKED}\n\n`);
});

it('a note is its writer\'s only; a talk outside my cohort is not there; agents are turned away; flag off, no door', async () => {
  const writer = await seedPerson();
  const classmate = await seedPerson();
  const stranger = await seedPerson();
  const momentId = await seedCohort([writer, classmate]);
  const { note } = await (await call(writer, 'PUT', `/moment/${momentId}`, { text: NOTE })).json() as { note: { id: string } };

  expect((await (await call(classmate, 'GET', `/moment/${momentId}`)).json() as { note: unknown }).note).toBeNull();
  expect((await call(classmate, 'POST', `/${note.id}/marks`, { lineStart: 1, lineEnd: 1 })).status).toBe(404);
  expect((await call(classmate, 'GET', `/${note.id}/export`)).status).toBe(404);
  expect((await call(stranger, 'GET', `/moment/${momentId}`)).status).toBe(404);
  expect((await call(stranger, 'PUT', `/moment/${momentId}`, { text: 'x' })).status).toBe(404);

  const agent = await seedPerson('agent', writer.session.account.id);
  expect((await call(agent, 'GET', `/moment/${momentId}`)).status).toBe(403);

  flagOn = false;
  expect((await call(writer, 'GET', `/moment/${momentId}`)).status).toBe(404);
  expect((await call(writer, 'POST', `/${note.id}/marks`, { lineStart: 1, lineEnd: 1 })).status).toBe(404);
  const [kept] = await t.sql`SELECT count(*)::int AS n FROM inspiration_note_origins WHERE note_id = ${note.id}`;
  expect(kept!.n).toBe(0);
});

it('a mark is private unless put in the cohort, and then it sits under the note\'s talk', async () => {
  const student = await seedPerson();
  const momentId = await seedCohort([student]);
  const { note } = await (await call(student, 'PUT', `/moment/${momentId}`, { text: NOTE })).json() as { note: { id: string } };
  const quiet = await (await call(student, 'POST', `/${note.id}/marks`, { lineStart: 0, lineEnd: 0 })).json() as { inspirationId: string; inCohort: boolean };
  const shared = await (await call(student, 'POST', `/${note.id}/marks`, { lineStart: 1, lineEnd: 1, inCohort: true })).json() as { inspirationId: string; inCohort: boolean };
  expect([quiet.inCohort, shared.inCohort]).toEqual([false, true]);
  const rows = await t.sql`SELECT inspiration_id, group_moment_id FROM group_inspirations WHERE profile_id = ${student.profileId}`;
  expect(rows.map((row) => [row.inspiration_id, row.group_moment_id])).toEqual([[shared.inspirationId, momentId]]);
});

it('a mark sent twice from the queue is one save; words the server does not hold are refused; a mark is no longer than a save', async () => {
  const student = await seedPerson();
  const momentId = await seedCohort([student]);
  const { note } = await (await call(student, 'PUT', `/moment/${momentId}`, { text: NOTE })).json() as { note: { id: string } };
  const clientMarkId = '6f1c2a90-7d4e-4b8a-9c3e-1a2b3c4d5e6f';
  const first = await call(student, 'POST', `/${note.id}/marks`, { lineStart: 1, lineEnd: 1, expected: KEPT, clientMarkId });
  const again = await call(student, 'POST', `/${note.id}/marks`, { lineStart: 1, lineEnd: 1, expected: KEPT, clientMarkId });
  expect([first.status, again.status]).toEqual([201, 201]);
  const [a, b] = [await first.json(), await again.json()] as Array<{ inspirationId: string; text: string }>;
  expect(b!.inspirationId).toBe(a!.inspirationId);
  const [count] = await t.sql`SELECT count(*)::int AS n FROM inspiration_note_origins WHERE note_id = ${note.id}`;
  expect(count!.n).toBe(1);

  /* the phone saw other words on that line (a stale write won): nothing is saved, the unmarked line least of all */
  const stale = await call(student, 'POST', `/${note.id}/marks`, { lineStart: 2, lineEnd: 2, expected: '다른 줄 another line' });
  expect(stale.status).toBe(409);
  expect(await whereElse('비밀 숫자 4417')).toEqual([]);

  const long = `${'긴 글 long words '.repeat(700)}`;
  const { note: longNote } = await (await call(student, 'PUT', `/moment/${momentId}`, { text: long })).json() as { note: { id: string } };
  expect((await call(student, 'POST', `/${longNote.id}/marks`, { lineStart: 0, lineEnd: 0 })).status).toBe(413);
});

it('the profile export carries the note, its marks, the yes to the notice and the cohort placements', async () => {
  const { assembleProfileExport } = await import('../lib/profile-export.js');
  const student = await seedPerson();
  const momentId = await seedCohort([student]);
  const { note } = await (await call(student, 'PUT', `/moment/${momentId}`, { text: NOTE })).json() as { note: { id: string } };
  await call(student, 'POST', `/${note.id}/marks`, { lineStart: 1, lineEnd: 1, inCohort: true });
  const exported = await assembleProfileExport(t.db as never, student.profileId) as unknown as Record<string, Array<Record<string, unknown>>>;
  expect(exported.notes!.map((row) => row.text)).toEqual([NOTE]);
  expect(exported.inspirationNoteOrigins!.map((row) => row.noteId)).toEqual([note.id]);
  expect(exported.cohortPlacements).toHaveLength(1);
  expect(exported).toHaveProperty('cohortConsents');
});

/* ═══ TWO DEVICES, ONE NOTE (2026-12-29). ═══ The server kept whatever arrived
   last. A device now says what its words were begun from, and one that was
   begun from an older text is answered with what is held. */
type Answer = { code?: string; note: { id: string; text: string } };
const put = async (person: Person, momentId: string, body: { text: string; was?: string }, as = '') => {
  const response = await call(person, 'PUT', `/moment/${momentId}${as}`, body);
  return { status: response.status, body: await response.json() as Answer };
};
const heldText = async (person: Person, momentId: string) => (await (await call(person, 'GET', `/moment/${momentId}`)).json() as Answer).note?.text;

it('words begun from an older text are not written over a newer one: the answer is what is held', async () => {
  const student = await seedPerson(), classmate = await seedPerson();
  const momentId = await seedCohort([student, classmate]);
  expect((await put(student, momentId, { text: 'first 첫 줄', was: '' })).status).toBe(200);
  expect((await put(student, momentId, { text: 'first 첫 줄\nlaptop', was: 'first 첫 줄' })).status).toBe(200);
  const late = await put(student, momentId, { text: 'first 첫 줄\nphone', was: 'first 첫 줄' });
  expect([late.status, late.body.code, late.body.note.text]).toEqual([409, 'changed_elsewhere', 'first 첫 줄\nlaptop']);
  expect(await heldText(student, momentId)).toBe('first 첫 줄\nlaptop');
  /* put together, it goes */
  expect((await put(student, momentId, { text: 'first 첫 줄\nlaptop\nphone', was: late.body.note.text })).status).toBe(200);
  /* a classmate's note of the same talk is another note: nothing of this one is answered */
  const theirs = await put(classmate, momentId, { text: 'mine 내 것', was: 'something else' });
  expect([theirs.status, theirs.body.note.text]).toEqual([200, 'mine 내 것']);
});

it('the same words sent twice are accepted, whatever they were begun from', async () => {
  const student = await seedPerson();
  const momentId = await seedCohort([student]);
  await put(student, momentId, { text: 'half 반', was: '' });
  const again = await put(student, momentId, { text: 'half 반', was: '' });
  expect([again.status, again.body.note.text]).toEqual([200, 'half 반']);
});

it('an app that does not say what it began from writes as before', async () => {
  const student = await seedPerson();
  const momentId = await seedCohort([student]);
  await put(student, momentId, { text: 'one', was: '' });
  expect((await put(student, momentId, { text: 'two' })).status).toBe(200);
  expect(await heldText(student, momentId)).toBe('two');
});

it('many devices at the same moment, on a talk with no note yet and on one that has: one is taken, every other is told', async () => {
  const student = await seedPerson();
  for (const begun of ['', 'held 줄']) {
    const momentId = await seedCohort([student]);
    if (begun) await put(student, momentId, { text: begun, was: '' });
    const all = await Promise.all(['a', 'b', 'c', 'd', 'e', 'f'].map((own) => put(student, momentId, { text: `${begun}\n${own}`, was: begun })));
    const taken = all.filter((one) => one.status === 200);
    expect(taken).toHaveLength(1);
    expect(all.filter((one) => one.status === 409).map((one) => one.body.note.text)).toEqual(Array(5).fill(taken[0]!.body.note.text));
    expect(await heldText(student, momentId)).toBe(taken[0]!.body.note.text);
  }
});

it('what one person\'s page sends is never written, read or saved as the person signed in now', async () => {
  const writer = await seedPerson(), other = await seedPerson();
  const momentId = await seedCohort([writer, other]);
  const as = `?as=${writer.profileId}`;
  const { body } = await put(writer, momentId, { text: NOTE, was: '' }, as);
  expect(body.note.text).toBe(NOTE);
  const wrong = await put(other, momentId, { text: 'theirs, not mine', was: '' }, as);
  expect([wrong.status, wrong.body.code, wrong.body.note]).toEqual([409, 'another_account', undefined]);
  expect((await call(other, 'GET', `/moment/${momentId}${as}`)).status).toBe(409);
  expect((await call(other, 'POST', `/${body.note.id}/marks${as}`, { lineStart: 1, lineEnd: 1 })).status).toBe(409);
  expect((await call(other, 'GET', `/${body.note.id}/export${as}`)).status).toBe(409);
  expect(await heldText(other, momentId)).toBeUndefined();
  expect((await call(writer, 'GET', `/${body.note.id}/export${as}`)).status).toBe(200);
});

/* 2026-12-31: it stood in their own list as an empty note. */
it('a moment with no words is named in their list: its talk and when it was pressed; a saved line is not', async () => {
  vi.stubEnv('WAKA_COHORTS', '1');
  const me = await seedPerson(), other = await seedPerson(), moment = await seedCohort([me, other]);
  const note = await (await call(me, 'PUT', `/moment/${moment}`, { text: `${KEPT}\n` })).json() as { note: { id: string } };
  const pressed = new Date(Date.now() - 120_000).toISOString();
  const words = await (await call(me, 'POST', `/${note.note.id}/marks`, { lineStart: 0, lineEnd: 0 })).json() as { inspirationId: string };
  const bare = await (await call(me, 'POST', `/${note.note.id}/marks`, { lineStart: 1, lineEnd: 1, markedAt: pressed })).json() as { inspirationId: string };
  const ask = (person: Person, path: string) => {
    const auth: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', person.session); await next(); };
    const app = new Hono<AuthEnv>(); app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware: auth }));
    return app.request(`/api/inspirations${path}`);
  };
  const list = async (person: Person, path = '') => {
    return new Map(((await (await ask(person, path)).json()) as { inspirations: Array<{ id: string; fromProgram?: unknown }> }).inspirations.map((row) => [row.id, row.fromProgram]));
  };
  const mine = await list(me);
  expect(mine.get(bare.inspirationId)).toEqual({ key: moment, title: '첫 talk: Founders', at: pressed });
  expect(mine.has(words.inspirationId)).toBe(true); expect(mine.get(words.inspirationId)).toBeUndefined();
  expect((await list(other)).size).toBe(0);
  /* Opened, it says the same; looked for by the talk it was pressed in, it is found, and only by whose it is. */
  const opened = async (id: string) => ((await (await ask(me, `/${id}`)).json()) as { inspiration: { fromProgram?: unknown } }).inspiration.fromProgram;
  expect(await opened(bare.inspirationId)).toEqual({ key: moment, title: '첫 talk: Founders', at: pressed }); expect(await opened(words.inspirationId)).toBeUndefined();
  for (const q of ['Founders', '첫 talk', 'founders 첫']) expect([...(await list(me, `?q=${encodeURIComponent(q)}`)).keys()], q).toEqual([bare.inspirationId]);
  expect((await list(other, '?q=Founders')).size).toBe(0);
  /* Off the schedule it is still where it was pressed; out of the program, nothing of it is named. */
  await t.sql`UPDATE group_moments SET removed_at = now() WHERE id = ${moment}`;
  expect((await list(me)).get(bare.inspirationId)).toMatchObject({ key: moment });
  await t.sql`DELETE FROM group_members WHERE profile_id = ${me.profileId}`;
  expect((await list(me)).get(bare.inspirationId)).toBeUndefined(); expect((await list(me, '?q=Founders')).size).toBe(0);
  vi.unstubAllEnvs();
});

/* 2026-12-31: a mark kept its line's number while the note was written again: what stood there now was called saved. */
it('a saved line is its words: it moves with them, and words written since on its line are not saved', async () => {
  const me = await seedPerson(), moment = await seedCohort([me]);
  let id = '';
  const write = async (text: string) => { const { note } = await (await call(me, 'PUT', `/moment/${moment}`, { text })).json() as { note: { id: string; text: string; marks: Array<{ lineStart: number; lineEnd: number }> } }; id = note.id;
    return note.marks.map((mark) => note.text.split('\n').slice(mark.lineStart, mark.lineEnd + 1).join('|')); };
  const mark = async (line: number, more = {}) => ((await (await call(me, 'POST', `/${id}/marks`, { lineStart: line, lineEnd: line, clientMarkId: crypto.randomUUID(), ...more })).json()) as { inspirationId: string; inCohort: boolean });
  await write(''); await mark(0);
  expect(await write('첫차 first train\n'), 'written after the moment was saved').toEqual(['']);
  const saved = await mark(0);
  expect(await write('제목 heading\n첫차 first train\n둘째\n'), 'a line above it').toEqual(['', '첫차 first train']);
  expect(await write('둘째\n첫차 first train\n'), 'carried under another').toEqual(['', '첫차 first train']);
  expect(await write('둘째\n첫차 first train, 늘\n'), 'more written into it').toEqual(['', '']);
  /* Put back, or pressed on another device that had not heard: the save there is. */
  await write('둘째\n첫차 first train\n');
  expect((await mark(1)).inspirationId).toBe(saved.inspirationId);
  expect(await mark(1, { inCohort: true })).toMatchObject({ inspirationId: saved.inspirationId, inCohort: true });
  expect((await mark(0)).inspirationId).not.toBe(saved.inspirationId);
  const [n] = await t.sql`SELECT count(*)::int AS n FROM inspirations WHERE profile_id = ${me.profileId}`; expect(n!.n).toBe(3);
});
it('of several lines saved at once, the ones not touched stay saved', () => {
  const at = (now: string, lineStart = 0, lineEnd = 2) => { const next = placeNow('하나\n둘\n셋\n넷', now, { lineStart, lineEnd }); return now.split('\n').slice(next.lineStart, next.lineEnd + 1); };
  expect(at('위\n하나\n둘\n셋\n넷')).toEqual(['하나', '둘', '셋']);
  expect(at('하나\n둘\n셋!\n넷')).toEqual(['하나', '둘']);
  expect(at('하나!\n둘\n셋\n넷')).toEqual(['둘', '셋']);
  expect(at('')).toEqual([]);
});

/* ── The number a mark has can be another line's: old notes, Trash, a page that had not heard (2026-12-31). ── */
interface Marked { note: { id: string; text: string; marks: Array<{ inspirationId: string; lineStart: number; lineEnd: number }> } }
async function talk(me: Person) {
  const moment = await seedCohort([me]); let id = '';
  const said = ({ note }: Marked) => { id = note.id; return note.marks.map((mark) => note.text.split('\n').slice(mark.lineStart, mark.lineEnd + 1).join('|')); };
  return {
    moment, write: async (text: string) => said(await (await call(me, 'PUT', `/moment/${moment}`, { text })).json() as Marked),
    read: async () => said(await (await call(me, 'GET', `/moment/${moment}`)).json() as Marked),
    mark: async (line: number, more = {}, to = line) => await (await call(me, 'POST', `/${id}/marks`, { lineStart: line, lineEnd: to, clientMarkId: crypto.randomUUID(), ...more })).json() as { inspirationId: string; inCohort: boolean; text: string },
    /** As the note was written before a mark went with its words. */
    before: (text: string) => t.sql`UPDATE notes SET text = ${text} WHERE id = ${id}`,
    stored: async () => (await t.sql`SELECT line_start FROM inspiration_note_origins WHERE note_id = ${id} ORDER BY marked_at, inspiration_id`).map((row) => row.line_start as number),
    kept: async () => (await t.sql`SELECT text FROM inspirations WHERE profile_id = ${me.profileId} ORDER BY created_at`).map((row) => row.text as string),
  };
}
const mine = (me: Person, method: string, path: string, body?: unknown) => {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', me.session); await next(); };
  return new Hono<AuthEnv>().route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware: auth }))
    .request(`/api/inspirations${path}`, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
};

it('an old note is put right as it is read: nothing is written then, no words are touched, and a stale press makes no double', async () => {
  const me = await seedPerson(), at = await talk(me);
  await at.write('첫차 first train\n\n'); const line = await at.mark(0); await at.mark(1);
  await at.before('제목 heading\n첫차 first train\n새 줄 new');
  expect(await at.read(), 'the heading was shown as saved').toEqual(['첫차 first train', '']);
  expect(await at.stored()).toEqual([0, 1]);
  expect((await at.mark(1)).inspirationId).toBe(line.inspirationId);
  expect((await at.mark(0)).inspirationId).not.toBe(line.inspirationId);
  expect(await at.write('제목 heading\n첫차 first train\n새 줄 new\n')).toEqual(['첫차 first train', '', '제목 heading']);
  expect((await at.stored()).every((n, i) => (i === 1 ? n > 50_000 : n < 3))).toBe(true);
  expect(await at.kept()).toEqual(['첫차 first train', '', '제목 heading']);
});
it('cut and put back in another place, or written back as it was: saved as before, with no press', async () => {
  const me = await seedPerson(), at = await talk(me);
  await at.write('하나\n둘\n셋'); await at.mark(1); await at.mark(0, {}, 2);
  expect(await at.write('하나\n셋')).toEqual(['', '하나']);
  expect(await at.write('셋\n하나\n둘')).toEqual(['둘', '하나']);
  expect(await at.write('하나\n둘\n셋')).toEqual(['둘', '하나|둘|셋']);
  expect(await at.write('하나\n둘 셋')).toEqual(['', '하나']);
  expect((await at.kept())).toHaveLength(2);
});
it('a save changed by its writer: its line stays saved; its words written again somewhere else are saved anew', async () => {
  const me = await seedPerson(), at = await talk(me);
  await at.write('첫차 first train\n둘째'); const { inspirationId } = await at.mark(0);
  expect((await mine(me, 'PATCH', `/${inspirationId}`, { text: '첫차는 늘 조용하다' })).status).toBe(200);
  expect(await at.read()).toEqual(['첫차 first train']);
  expect(await at.write('위\n첫차 first train\n둘째')).toEqual(['첫차 first train']);
  expect(await at.write('위\n둘째')).toEqual(['']); expect(await at.write('위\n둘째\n첫차 first train')).toEqual(['']);
  const again = await at.mark(2); expect(again.inspirationId).not.toBe(inspirationId);
  expect(await at.kept()).toEqual(['첫차는 늘 조용하다', '첫차 first train']);
});
it('a save thrown away: the line is nobody\'s and is saved anew; back from Trash it finds its words, never the line that has its number now', async () => {
  const me = await seedPerson(), at = await talk(me);
  await at.write('첫차 first train\n둘째'); const { inspirationId } = await at.mark(0);
  expect((await mine(me, 'DELETE', `/${inspirationId}`)).status).toBeLessThan(300);
  expect(await at.read()).toEqual([]);
  await at.write('제목 heading\n첫차 first train\n둘째');
  expect((await mine(me, 'POST', `/deleted/${inspirationId}/restore`)).status).toBeLessThan(300);
  expect(await at.read()).toEqual(['첫차 first train']);
  expect((await at.mark(1)).inspirationId).toBe(inspirationId);
  expect((await mine(me, 'DELETE', `/${inspirationId}`)).status).toBeLessThan(300);
  expect((await at.mark(1)).inspirationId).not.toBe(inspirationId);
});
it('back from Trash where a blank line has its old number: it finds its words, and a press on them makes no second save', async () => {
  const me = await seedPerson(), at = await talk(me);
  await at.write('첫차 first train\n둘째'); const { inspirationId } = await at.mark(0);
  expect((await mine(me, 'DELETE', `/${inspirationId}`)).status).toBeLessThan(300);
  await at.write('\n첫차 first train\n둘째');
  expect((await mine(me, 'POST', `/deleted/${inspirationId}/restore`)).status).toBeLessThan(300);
  expect(await at.read()).toEqual(['첫차 first train']);
  expect((await at.mark(1)).inspirationId).toBe(inspirationId);
  expect(await at.kept()).toEqual(['첫차 first train']);
  /* A moment with no words still comes back to the blank line it was saved on. */
  await at.write('첫차 first train\n둘째\n'); const alone = await at.mark(2);
  expect((await mine(me, 'DELETE', `/${alone.inspirationId}`)).status).toBeLessThan(300);
  expect((await mine(me, 'POST', `/deleted/${alone.inspirationId}/restore`)).status).toBeLessThan(300);
  expect((await at.stored()).sort()).toEqual([0, 2]);
  /* What was said or photographed in the talk was on no line, and is on none after. */
  await t.sql`UPDATE inspiration_note_origins SET line_start = -1, line_end = -1 WHERE inspiration_id = ${inspirationId}`;
  expect((await mine(me, 'DELETE', `/${inspirationId}`)).status).toBeLessThan(300);
  expect((await mine(me, 'POST', `/deleted/${inspirationId}/restore`)).status).toBeLessThan(300);
  expect((await t.sql`SELECT line_start FROM inspiration_note_origins WHERE inspiration_id = ${inspirationId}`)).toEqual([{ line_start: -1 }]);
});
it('pressed again it stays in the program where they had put it, once, and is said to be there', async () => {
  const me = await seedPerson(), at = await talk(me);
  await at.write('첫차 first train'); const first = await at.mark(0, { inCohort: true });
  expect(await at.mark(0)).toEqual(first);
  expect((await t.sql`SELECT group_moment_id FROM group_inspirations WHERE inspiration_id = ${first.inspirationId}`)).toEqual([{ group_moment_id: at.moment }]);
  expect((await at.kept())).toHaveLength(1);
});
it('two devices at once: whoever is told no writes nothing, and no mark moves for it', async () => {
  const me = await seedPerson(), at = await talk(me);
  await at.write('첫차 first train'); await at.mark(0);
  const [a, b] = await Promise.all(['위 one', '위 two'].map((top) => call(me, 'PUT', `/moment/${at.moment}`, { text: `${top}\n첫차 first train`, was: '첫차 first train' })));
  expect([a!.status, b!.status].sort()).toEqual([200, 409]);
  expect(await at.read()).toEqual(['첫차 first train']); expect(await at.stored()).toEqual([1]);
});
it('whatever is done to a page, no line is called saved that is in no save, and none that is loses its light', () => {
  let seed = 7; const any = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const word = () => ['가', '나', '다', '라', '', '가 나', '- 가', '가'][any(8)]!;
  const LONG = 50_000;
  for (let page = 0; page < 1500; page += 1) {
    let lines = Array.from({ length: 1 + any(6) }, word), marks: Array<{ words: string; untouched: boolean; lineStart: number; lineEnd: number }> = [];
    for (let step = 0; step < 12; step += 1) {
      const was = lines.join('\n'), at = any(lines.length);
      lines = [...lines];
      switch (any(8)) {
        case 0: lines.splice(at, 0, word()); break;
        case 1: if (lines.length > 1) lines.splice(at, 1); break;
        case 2: lines[at] = word(); break;
        case 3: { const [cut] = lines.splice(at, 1); lines.splice(any(lines.length + 1), 0, cut!); break; }
        case 4: if (at + 1 < lines.length) lines.splice(at, 2, `${lines[at]!} ${lines[at + 1]!}`); break;
        case 5: lines.splice(at, 1, ...lines[at]!.split(' ')); break;
        case 6: lines = Array.from({ length: 1 + any(6) }, word); break;
        default: { const to = Math.min(lines.length - 1, at + (any(3) ? 0 : any(3))), words = lines.slice(at, to + 1).join('\n').trim();
          if (!marks.some((mark) => mark.lineStart <= to && at <= mark.lineEnd)) marks.push({ words, untouched: true, lineStart: at, lineEnd: to }); }
      }
      const now = lines.join('\n');
      marks = onItsWords(now, marks.map((mark) => ({ ...mark, ...placeNow(was, now, mark) })));
      const lit = new Set(marks.flatMap((mark) => (mark.lineStart > LONG ? [] : Array.from({ length: mark.lineEnd - mark.lineStart + 1 }, (_, n) => mark.lineStart + n))));
      for (const mark of marks) {
        const there = lines.slice(mark.lineStart, mark.lineEnd + 1), own = mark.words.split('\n').map((line) => line.trim());
        for (const line of there) if (line.trim()) expect(own, `${was} → ${now}`).toContain(line.trim());
        if (mark.words && mark.lineStart > LONG && !mark.words.includes('\n')) lines.forEach((line, n) => { if (line.trim() === mark.words) expect(lit.has(n), `${was} → ${now}: ${mark.words}`).toBe(true); });
      }
      expect(onItsWords(now, marks)).toEqual(marks);
    }
  }
});

it('the longest page with a hundred saves that stand nowhere is read and moved in a moment', () => {
  const page = Array.from({ length: 25_000 }, () => 'a').join('\n'), off = Array.from({ length: 100 }, (_, n) => ({ words: `gone ${n}`, untouched: true, lineStart: n, lineEnd: n }));
  const began = performance.now(); onItsWords(`x\n${page}`, off.map((mark) => ({ ...mark, ...placeNow(page, `x\n${page}`, mark) })));
  expect(performance.now() - began).toBeLessThan(2_000);
});
