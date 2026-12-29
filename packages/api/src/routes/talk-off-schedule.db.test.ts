/**
 * A TALK TAKEN OFF THE SCHEDULE TAKES NOBODY'S WORDS WITH IT (2026-12-29).
 * An hour of a student's note stood in the database, and no page and no
 * request could reach it once the organizer had removed the talk; a phone that
 * still showed the talk was refused what was typed after. The note opens where
 * it always did, for its writer alone, and the organizer's answer is the same
 * whether or not anybody wrote. A save pressed while the talk stood goes in.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): only the session (`authMiddleware`),
 * the flag and who may organize. Database, cohort and note routes are real.
 * Every read is asked by a second account too. Invented words only.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import type { AuthEnv } from '../lib/middleware.js';
import { createCohortPlacementRoutes, createCohortRoutes } from './cohorts.js';
import { createNoteRoutes } from './notes.js';

let t: TestDatabase, seq = 0;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });

async function person(name: string) {
  const email = `${name.toLowerCase()}-${seq += 1}@example.test`;
  const [a] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES (${email}, now()) RETURNING id`;
  const [p] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${a!.id}, 'human', ${name}) RETURNING id`;
  const session = { sessionId: 'x', account: { id: a!.id, email }, profile: { id: p!.id, accountId: a!.id, type: 'human', name, preferredLocale: 'ko-KR' } };
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', session as never); await next(); };
  const deps = { getDatabase: () => t.db as never, authMiddleware, available: () => true, mayOrganize: (who: string) => who.startsWith('organizer') };
  const app = new Hono<AuthEnv>();
  app.route('/i', createCohortPlacementRoutes(deps)); app.route('/g', createCohortRoutes(deps)); app.route('/n', createNoteRoutes(deps as never));
  return { id: p!.id as string, call: async (method: string, path: string, body?: unknown) => {
    const answer = await app.request(path, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: answer.status, body: await answer.json().catch(() => null) as any };
  } };
}
type Person = Awaited<ReturnType<typeof person>>;
const FIRST = { title: '첫 번째 talk', speaker: null, startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00' };
const SECOND = { title: 'Second talk 둘째', speaker: 'Host', startsAt: '2027-01-25T10:00:00+09:00', endsAt: '2027-01-25T11:00:00+09:00' };
let organizer: Person, writer: Person, other: Person, cohort: string, first: string, second: string;
beforeEach(async () => {
  [organizer, writer, other] = [await person('Organizer'), await person('Jiwon'), await person('Sam')];
  const made = (await organizer.call('POST', '/g', { name: 'Week', timezone: 'Asia/Seoul' })).body.cohort;
  cohort = made.id;
  const talks = (await organizer.call('PUT', `/g/${cohort}/moments`, { moments: [FIRST, SECOND] })).body.moments;
  [first, second] = talks.map((one: { id: string }) => one.id);
  for (const who of [writer, other]) await who.call('POST', '/g/join', { code: made.joinCode, noticeVersion: COHORT_NOTICE_VERSION });
});
const takeOff = () => organizer.call('PUT', `/g/${cohort}/moments`, { moments: [{ id: first, ...FIRST }] });
const schedule = async (who: Person) => (await who.call('GET', `/g/${cohort}/moments`)).body.moments.map((one: { id: string; removed?: boolean }) => [one.id, one.removed ?? false]);
const save = async (who: Person, text: string) => (await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${who.id}, ${text}) RETURNING id`)[0]!.id as string;
const placement = async (id: string) => (await t.sql`SELECT group_moment_id FROM group_inspirations WHERE inspiration_id = ${id}`).map((row) => row.group_moment_id);

it('the note is read, written, marked and downloaded as before, and listed for its writer alone', async () => {
  const { id: note } = (await writer.call('PUT', `/n/moment/${second}`, { text: '한 시간의 note\nask the customer first' })).body.note;
  expect((await takeOff()).status).toBe(200);
  expect((await writer.call('GET', `/n/moment/${second}`)).body.note.text).toBe('한 시간의 note\nask the customer first');
  expect(await schedule(writer)).toEqual([[first, false], [second, true]]);
  for (const who of [other, organizer]) expect(await schedule(who)).toEqual([[first, false]]);
  expect((await other.call('GET', `/n/moment/${second}`)).body.note ?? null).toBeNull();
  expect((await writer.call('PUT', `/n/moment/${second}`, { text: '한 시간의 note\nask the customer first\nand after' })).body.note.id).toBe(note);
  const marked = await writer.call('POST', `/n/${note}/marks`, { lineStart: 1, lineEnd: 1, inCohort: true });
  expect(marked.status).toBeLessThan(300);
  const [line] = await t.sql`SELECT i.id, i.text FROM inspirations i JOIN inspiration_note_origins o ON o.inspiration_id = i.id WHERE o.note_id = ${note}`;
  expect(line!.text).toBe('ask the customer first');
  expect(await placement(line!.id), 'public, under no talk').toEqual([null]);
  expect((await other.call('GET', `/n/${note}/export`)).status).toBe(404);
});

it('a phone that still shows the talk writes in it for the first time, and it is there', async () => {
  await takeOff();
  expect(await schedule(writer)).toEqual([[first, false]]);
  expect((await writer.call('PUT', `/n/moment/${second}`, { text: 'typed with no network' })).status).toBe(200);
  expect(await schedule(writer)).toEqual([[first, false], [second, true]]);
  expect(await schedule(other)).toEqual([[first, false]]);
  const stranger = await person('Stranger');
  expect((await stranger.call('PUT', `/n/moment/${second}`, { text: 'mine' })).status).toBe(404);
});

it('the organizer is answered the same whether or not anybody wrote, and never puts it back by saving', async () => {
  const quiet = await takeOff();
  const again = (await organizer.call('PUT', `/g/${cohort}/moments`, { moments: [{ id: first, ...FIRST }, SECOND] })).body.moments[1].id as string;
  await writer.call('PUT', `/n/moment/${again}`, { text: 'private words' });
  const written = await takeOff();
  expect(written.status).toBe(quiet.status);
  expect(written.body).toEqual(quiet.body);
  expect(JSON.stringify(written.body)).not.toMatch(/removed|private/);
  /* a schedule another tab read before: the talk stays off, and nothing is refused */
  expect((await organizer.call('PUT', `/g/${cohort}/moments`, { moments: [{ id: first, ...FIRST }, { id: again, ...SECOND }] })).body.moments.map((one: { id: string }) => one.id)).toEqual([first]);
  /* the organizer's own note is no way back in either */
  await organizer.call('PUT', `/n/moment/${again}`, { text: 'mine' });
  expect(await schedule(organizer)).toEqual([[first, false], [again, true]]);
  expect((await organizer.call('PUT', `/g/${cohort}/moments`, { moments: [{ id: first, ...FIRST }, { id: again, ...SECOND }] })).status).toBe(200);
  expect(await schedule(other)).toEqual([[first, false]]);
});

it('a talk with a public save in it is still refused, as before', async () => {
  const id = await save(writer, 'public words');
  await writer.call('PUT', `/i/${id}/groups/${cohort}`, { momentId: second });
  expect((await takeOff()).status).toBe(409);
  expect(await placement(id)).toEqual([second]);
});

it('a save pressed while the talk stood goes in when it arrives after, under no talk', async () => {
  const late = await save(writer, 'pressed in a dead hall'), moved = await save(writer, 'already under the first');
  await writer.call('PUT', `/i/${moved}/groups/${cohort}`, { momentId: first });
  await takeOff();
  expect((await writer.call('PUT', `/i/${late}/groups/${cohort}`, { momentId: second })).status).toBe(200);
  expect(await placement(late)).toEqual([null]);
  await writer.call('PUT', `/i/${moved}/groups/${cohort}`, { momentId: second });
  expect(await placement(moved), 'never out of the talk it has for one that is gone').toEqual([first]);
  expect((await other.call('PUT', `/i/${late}/groups/${cohort}`, { momentId: second })).status).toBe(404);
  expect((await other.call('GET', `/g/${cohort}/field`)).body.saves).toHaveLength(2);
});

it('another cohort\'s talk is still nobody\'s place here', async () => {
  const elsewhere = (await organizer.call('POST', '/g', { name: 'Other week', timezone: 'Asia/Seoul' })).body.cohort.id;
  const [talk] = (await organizer.call('PUT', `/g/${elsewhere}/moments`, { moments: [FIRST] })).body.moments;
  const id = await save(writer, 'words');
  expect((await writer.call('PUT', `/i/${id}/groups/${cohort}`, { momentId: talk.id })).status).toBe(404);
  expect(await placement(id)).toEqual([]);
});
