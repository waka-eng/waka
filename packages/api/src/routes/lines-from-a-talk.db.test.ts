/**
 * LINES CHOSEN FROM A TALK'S TRANSCRIPT (goal `broadcast-lists`, "Lines from a
 * talk"). The organizer reads the transcript, chooses, and publishes under the
 * talk. Each half of the sentence the speaker is asked is held here: a few
 * lines are shown to the program's students and to nobody else, a student can
 * keep one, taking them back is at once, and what was kept stays. Without the
 * yes to today's sentence the server publishes nothing, whatever the page says.
 * And while the sentence itself is open (`speakerSentence`), it publishes none
 * with a yes either: the tests of what a yes allows run as if it were settled,
 * and the first of them runs with it as it stands.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `getDb` returns this file's database,
 * because the save's own route reads it itself. The routes, the sweep and the
 * database are real. Speech is invented.
 */
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { Hono, type MiddlewareHandler } from 'hono';
import postgres from 'postgres';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
const fake = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../lib/db.js', () => ({ getDb: () => fake.db }));
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import * as schema from '../db/index.js';
import { listSaveRequestId, updateBroadcastList } from '../lib/broadcast-lists.js';
import { holdTranscript } from '../lib/said-in-talk.js';
import { SPEAKER_YES_VERSION, SPEAKER_YES_WORDINGS, speakerSentence } from '../lib/speaker-yes.js';
import { sweepTalkTranscripts } from '../lib/talk-transcript.js';
import { createAdminCohortRoutes } from './admin-cohorts.js';
import { createCohortRoutes } from './cohorts.js';
import { createInspirationsRoutes } from './inspirations.js';
import { createListRoutes } from './lists.js';

let t: TestDatabase, seq = 0;
beforeAll(async () => { t = await createTestDatabase(); fake.db = t.db; });
const asItStands = speakerSentence.settled;
beforeEach(async () => { speakerSentence.settled = true; await t.truncateAll(); vi.stubEnv('WAKA_COHORTS', '1'); vi.stubEnv('WAKA_ADMIN_EMAILS', 'admin@example.test'); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0'); });
afterEach(() => { speakerSentence.settled = asItStands; vi.unstubAllEnvs(); });
afterAll(async () => { await t.cleanup(); });

async function person(email = `said-${++seq}@example.test`): Promise<AuthenticatedSession> {
  const [account] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES (${email}, now()) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', ${`사람 ${++seq}`}) RETURNING id`;
  const [session] = await t.sql`INSERT INTO sessions (profile_id, token_hash, expires_at) VALUES (${profile!.id}, ${`said-${seq}`}, now() + interval '1 hour') RETURNING id`;
  return { sessionId: session!.id, account: { id: account!.id, email, emailVerified: true }, profile: { id: profile!.id, accountId: account!.id, type: 'human', name: 'x', preferredLocale: 'ko-KR' } } as never;
}
type Who = AuthenticatedSession;
async function talk(owner: Who, ...students: Who[]) {
  const [group] = await t.sql`INSERT INTO groups (name, kind, join_code, timezone) VALUES ('2027 서울', 'cohort', ${`s-${++seq}`}, 'Asia/Seoul') RETURNING id`;
  const [moment] = await t.sql`INSERT INTO group_moments (group_id, title, speaker, starts_at, ends_at) VALUES (${group!.id}, '첫 강연', '초대 손님', now() - interval '2 hours', now() - interval '1 hour') RETURNING id`;
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${group!.id}, ${owner.profile.id}, 'owner')`;
  for (const one of students) await t.sql`INSERT INTO group_members (group_id, profile_id) VALUES (${group!.id}, ${one.profile.id})`;
  return { groupId: group!.id as string, momentId: moment!.id as string };
}
type At = Awaited<ReturnType<typeof talk>>;
const send = (who: Who, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', who); await next(); };
  const getDatabase = () => t.db as never;
  return new Hono<AuthEnv>().route('/groups', createCohortRoutes({ authMiddleware })).route('/lists', createListRoutes({ getDatabase, authMiddleware }))
    .route('/inspirations', createInspirationsRoutes({ getDatabase, authMiddleware }))
    .route('/admin', createAdminCohortRoutes({ getDatabase, authMiddleware, hubAvailable: () => true }))
    .request(path, { method, headers: { 'Content-Type': 'application/json', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
};
const SAID = ['우리는 작은 배로 시작했어요.', '물이 새는 쪽을 먼저 고쳤어요.', '그다음에 돛을 달았어요.'];
const recording = (at: At) => `/groups/${at.groupId}/moments/${at.momentId}/recording`;
/** Who said each line: the speaker, unless told otherwise; null when the file does not say. */
const give = (who: Who, at: At, lines = SAID, by: Array<boolean | null> = []) => send(who, 'POST', `${recording(at)}/transcript`, { startedAt: new Date(Date.now() - 7_200_000).toISOString(), speakerSaidYes: true, lines: lines.map((text, i) => ({ from: i * 10, to: i * 10 + 10, text, ...(by[i] === null ? {} : { bySpeaker: by[i] ?? true }) })) });
interface List { id: string; status: string; revision: number; speakerYes: boolean | null; items: Array<{ id: string; body: string; fromTalk: boolean; said: string | null; bySpeaker: boolean | null }> }
const listOf = async (answer: Response) => (await answer.json() as { list: List }).list;
const line = (body: string, more: object = {}) => ({ kind: 'text', body, fromTalk: true, ...more });
const draft = async (who: Who, at: At, items: object[] = [line(`${SAID[0]} ${SAID[1]}`)]) => {
  const answer = await send(who, 'POST', `/groups/${at.groupId}/lists`, { title: '첫 강연에서', groupMomentId: at.momentId, items });
  expect(answer.status).toBe(201);
  return listOf(answer);
};
const publish = (who: Who, at: At, list: List, speakerYes?: string, door = 'groups') => send(who, 'POST', `/${door}/${at.groupId}/lists/${list.id}/publish`, { expectedRevision: list.revision, ...(speakerYes ? { speakerYes } : {}) });
const seen = async (who: Who) => (await send(who, 'GET', '/lists/lines')).text();

it('while the sentence is open nobody but the organizer reads a chosen line, whatever yes comes with it', async () => {
  expect(asItStands, 'the sentence was settled: the founder decides that, with its words').toBe(false);
  speakerSentence.settled = false;
  const [owner, kim, admin] = [await person(), await person(), await person('admin@example.test')]; const at = await talk(owner, kim, admin); await give(owner, at);
  const list = await draft(owner, at), plain = await listOf(await publish(owner, at, await draft(owner, at, [{ kind: 'text', body: '내가 적은 줄' }])));
  for (const [who, door] of [[owner, 'groups'], [admin, 'admin']] as const) expect((await publish(who, at, list, SPEAKER_YES_VERSION, door)).status).toBeGreaterThanOrEqual(400);
  expect((await send(owner, 'PUT', `/groups/${at.groupId}/lists/${plain.id}`, { expectedRevision: plain.revision, title: 'x', items: [line(SAID[2]!)], speakerYes: SPEAKER_YES_VERSION })).status).toBe(409);
  /* sent to several programs at once, a marked line is refused before it is read */
  expect((await send(admin, 'POST', '/admin/broadcast', { requestId: crypto.randomUUID(), groupIds: [at.groupId], groupMomentId: at.momentId, title: 'x', items: [line(SAID[2]!)], publish: true })).status).toBe(400);
  const all = async (who: Who, door: string) => (await send(who, 'GET', `/${door}/${at.groupId}/lists`)).text();
  expect(await all(owner, 'groups')).toContain('작은 배');
  expect(await all(admin, 'admin')).toContain('내가 적은 줄'); expect(await all(admin, 'admin')).not.toContain('작은 배');
  for (const answer of [await send(admin, 'POST', `/admin/${at.groupId}/lists/${list.id}/archive`, { expectedRevision: list.revision }), await send(admin, 'PUT', `/admin/${at.groupId}/lists/${list.id}`, { expectedRevision: list.revision, title: 'x', items: [] })]) { expect(answer.status).toBe(404); expect(await answer.text()).not.toContain('작은 배'); }
  expect((await send(admin, 'POST', `/admin/${at.groupId}/lists`, { title: 'x', groupMomentId: at.momentId, items: [line(SAID[2]!)] })).status).toBe(400);
  for (const who of [kim, admin]) { expect(await seen(who)).toContain('내가 적은 줄'); expect(await seen(who)).not.toMatch(/작은 배|돛/); }
  expect((await send(kim, 'GET', `/lists/${list.id}`)).status).toBe(404);
  /* an admin who runs the program is its organizer, by that door too */
  await t.sql`UPDATE group_members SET role = 'owner' WHERE profile_id = ${admin.profile.id}`.catch(async () => { await t.sql`DELETE FROM group_members WHERE profile_id = ${owner.profile.id}`; await t.sql`UPDATE group_members SET role = 'owner' WHERE profile_id = ${admin.profile.id}`; });
  expect(await all(admin, 'admin')).toContain('작은 배');
});

it('the transcript is read by its organizer alone, in order, while its week lasts', async () => {
  const [owner, kim, admin, stranger] = [await person(), await person(), await person('admin@example.test'), await person()]; const at = await talk(owner, kim, admin), door = `${recording(at)}/lines`;
  expect((await send(owner, 'GET', door)).status).toBe(404);
  await give(owner, at);
  expect(await (await send(owner, 'GET', door)).json()).toEqual({ lines: SAID.map((text, position) => ({ position, text, bySpeaker: true })) });
  for (const who of [kim, admin, stranger]) expect((await send(who, 'GET', door)).status).toBe(404);
  /* another program's organizer cannot reach it through their own */
  const other = await talk(stranger);
  expect((await send(stranger, 'GET', `/groups/${other.groupId}/moments/${at.momentId}/recording/lines`)).status).toBe(404);
  await t.sql`UPDATE talk_recordings SET expires_at = now() - interval '1 second'`;
  expect((await send(owner, 'GET', door)).status).toBe(404);
  vi.stubEnv('WAKA_COHORTS', '0');
  expect((await send(owner, 'GET', door)).status).toBe(404);
});

it('without the speaker\'s yes to today\'s sentence the server publishes nothing, by either door', async () => {
  const [owner, kim, admin] = [await person(), await person(), await person('admin@example.test')]; const at = await talk(owner, kim); await give(owner, at);
  const list = await draft(owner, at);
  expect(list).toMatchObject({ speakerYes: false, items: [{ fromTalk: true }] });
  for (const [who, door] of [[owner, 'groups'], [admin, 'admin']] as const) for (const yes of [undefined, 'yes', '2026-01-01']) {
    const answer = await publish(who, at, list, yes, door);
    expect(answer.status).toBe(409); expect(await answer.json()).toMatchObject({ code: 'speaker_yes' });
  }
  expect(await seen(kim)).not.toContain('작은 배');
  expect(await listOf(await publish(owner, at, list, SPEAKER_YES_VERSION))).toMatchObject({ status: 'published', speakerYes: true });
  expect(await seen(kim)).toContain('작은 배');
  const [row] = await t.sql`SELECT speaker_yes_at, speaker_yes_wording FROM broadcast_lists`;
  expect(row!.speaker_yes_at).toBeTruthy(); expect(SPEAKER_YES_WORDINGS[row!.speaker_yes_wording as string]!.ko).toContain('몇 줄을 골라');
});

it('a list nobody said from a stage asks for no yes, and an edit cannot take the mark off a line', async () => {
  const [owner] = [await person()]; const at = await talk(owner); await give(owner, at);
  const plain = await draft(owner, at, [{ kind: 'text', body: '내가 적은 줄' }]);
  expect(plain.speakerYes).toBeNull(); expect((await publish(owner, at, plain)).status).toBe(200);
  const list = await draft(owner, at);
  const edited = await listOf(await send(owner, 'PUT', `/groups/${at.groupId}/lists/${list.id}`, { expectedRevision: list.revision, title: '새 제목', items: [{ id: list.items[0]!.id, kind: 'text', body: '작은 배로 시작했어요.', fromTalk: false }] }));
  expect(edited.items).toMatchObject([{ fromTalk: true }]);
  expect((await publish(owner, at, edited)).status).toBe(409);
  /* and it cannot be hung under no talk, or another */
  expect((await send(owner, 'PUT', `/groups/${at.groupId}/lists/${list.id}`, { expectedRevision: edited.revision, title: 'x', groupMomentId: null, items: [{ id: list.items[0]!.id, kind: 'text', body: 'x' }] })).status).toBe(400);
  expect((await send(owner, 'POST', `/groups/${at.groupId}/lists`, { title: 'x', items: [line('어디서도 아닌')] })).status).toBe(400);
});

it('new or rewritten words in a published list need a yes said with that very save', async () => {
  const [owner, kim] = [await person(), await person()]; const at = await talk(owner, kim); await give(owner, at);
  const plain = await draft(owner, at, [{ kind: 'text', body: '내가 적은 줄' }]);
  let list = await listOf(await publish(owner, at, plain));
  const add = (more: object = {}) => send(owner, 'PUT', `/groups/${at.groupId}/lists/${list.id}`, { expectedRevision: list.revision, title: 'x', items: [...list.items.map(({ id, body }) => ({ id, kind: 'text', body })), line(SAID[2]!)], ...more });
  expect(await (await add()).json()).toMatchObject({ code: 'speaker_yes' });
  expect(await seen(kim)).not.toContain('돛');
  list = await listOf(await add({ speakerYes: SPEAKER_YES_VERSION }));
  expect(list.speakerYes).toBe(true); expect(await seen(kim)).toContain('돛');
  /* the yes given a moment ago was to other words */
  expect(await (await add()).json()).toMatchObject({ code: 'speaker_yes' });
  const edit = (more: object = {}) => send(owner, 'PUT', `/groups/${at.groupId}/lists/${list.id}`, { expectedRevision: list.revision, title: 'x', items: list.items.map(({ id, body, fromTalk }) => ({ id, kind: 'text', body: fromTalk ? '돛은 아무도 달지 않았어요.' : body })), ...more });
  expect(await (await edit()).json()).toMatchObject({ code: 'speaker_yes' }); expect(await seen(kim)).toContain('그다음에 돛을 달았어요.');
  list = await listOf(await edit({ speakerYes: SPEAKER_YES_VERSION }));
  /* what was said stays beside what the line says now */
  expect(list.items[1]).toMatchObject({ body: '돛은 아무도 달지 않았어요.', said: SAID[2], bySpeaker: true });
  /* taking one away, or changing what the organizer wrote themselves, asks nobody */
  expect((await send(owner, 'PUT', `/groups/${at.groupId}/lists/${list.id}`, { expectedRevision: list.revision, title: 'y', items: [{ id: list.items[0]!.id, kind: 'text', body: '고친 줄' }] })).status).toBe(200);
});

it('what was published outlives the transcript, and no name is on it unless it was typed', async () => {
  const [owner, kim, stranger] = [await person(), await person(), await person()]; const at = await talk(owner, kim); await give(owner, at);
  const list = await draft(owner, at, [line(SAID[0]!), line(SAID[2]!, { attribution: '적은 이름' })]);
  await publish(owner, at, list, SPEAKER_YES_VERSION);
  await t.sql`UPDATE talk_recordings SET expires_at = now() - interval '1 second'`;
  expect(await sweepTalkTranscripts(t.db as never, new Date())).toBe(3);
  const { lines } = await (await send(kim, 'GET', '/lists/lines')).json() as { lines: Array<Record<string, unknown>> };
  expect(lines).toMatchObject([{ body: SAID[0], attribution: null, momentId: at.momentId }, { body: SAID[2], attribution: '적은 이름' }]);
  /* the page of a student says nothing of where the words were taken from, or of the yes */
  expect(JSON.stringify(lines)).not.toMatch(/saidIn|fromTalk|speakerYes/);
  expect(await seen(stranger)).not.toContain('작은 배');
});

it('taken back by the speaker: at once out of every list, for good; what a student kept stays theirs, with its session\'s name', async () => {
  const [owner, kim, lee] = [await person(), await person(), await person()]; const at = await talk(owner, kim, lee); await give(owner, at);
  const list = await draft(owner, at, [line(SAID[0]!), line(SAID[2]!)]); await publish(owner, at, list, SPEAKER_YES_VERSION);
  const mixed = await draft(owner, at, [{ kind: 'text', body: '내가 적은 줄' }, line(SAID[1]!)]); await publish(owner, at, mixed, SPEAKER_YES_VERSION);
  await draft(owner, at, [line(SAID[1]!)]);
  const item = list.items[0]!;
  const kept = await send(kim, 'POST', '/inspirations', { text: item.body, kind: 'note', source: 'app', arrivedVia: 'list', fromList: { itemId: item.id, revision: 1, times: 1 } }, { 'Idempotency-Key': listSaveRequestId(item.id, 1, 1) });
  expect(kept.status).toBeLessThan(300);
  /* sent again: the lists stand */
  await give(owner, at); expect(await seen(lee)).toContain('작은 배');
  vi.stubEnv('WAKA_COHORTS', '0');
  expect((await send(owner, 'DELETE', recording(at))).status).toBe(200);
  vi.stubEnv('WAKA_COHORTS', '1');
  for (const who of [kim, lee]) { const now = await seen(who); expect(now).toContain('내가 적은 줄'); for (const gone of ['작은 배', '물이 새는', '돛']) expect(now).not.toContain(gone); }
  const { lists } = await (await send(owner, 'GET', `/groups/${at.groupId}/lists`)).json() as { lists: List[] };
  expect(JSON.stringify(lists)).not.toMatch(/작은 배|물이 새는|돛/);
  const back = lists.find((one) => one.id === list.id)!; expect(back.status).toBe('archived');
  expect(await (await publish(owner, at, back, SPEAKER_YES_VERSION)).json()).toMatchObject({ code: 'empty_list' });
  expect(await t.sql`SELECT body FROM broadcast_items WHERE said_in IS NOT NULL`).toEqual([{ body: SAID[0] }]);
  const mine = await (await send(kim, 'GET', '/inspirations')).text();
  expect(mine).toContain('작은 배'); expect(mine).toContain('첫 강연');
});

const put = (who: Who, at: At, list: List, items: object[], more: object = {}) => send(who, 'PUT', `/groups/${at.groupId}/lists/${list.id}`, { expectedRevision: list.revision, title: 'x', items, ...more });
const refusal = async (answer: Response) => { expect(answer.status).toBeGreaterThanOrEqual(400); return (await answer.json() as { code?: string }).code; };

it('a line nobody said cannot be marked as said, and a trimmed or Korean one keeps what was', async () => {
  const [owner] = [await person()]; const at = await talk(owner); await give(owner, at, ['We started with a small boat.', ...SAID]);
  const create = (item: object) => send(owner, 'POST', `/groups/${at.groupId}/lists`, { title: 'x', groupMomentId: at.momentId, items: [item] });
  expect(await refusal(await create(line('저는 이런 말을 한 적이 없어요.')))).toBe('not_said');
  /* nor with a true line named as where it came from, when the one beside it is not true */
  expect(await refusal(await create(line('작은 배로 시작했어요.', { secondaryText: 'We bought a big ship.', said: 'We started with a small boat.' })))).toBe('not_said');
  const list = await draft(owner, at, [line('작은 배로 시작하세요.', { secondaryText: 'We started with a small boat.' }), line('작은 배로 시작', { said: SAID[0] })]);
  expect(list.items).toMatchObject([{ said: 'We started with a small boat.' }, { body: '작은 배로 시작', said: SAID[0] }]);
  expect(await refusal(await put(owner, at, list, [line('지어낸 말이에요, 정말로.')]))).toBe('not_said');
  expect(await refusal(await put(owner, at, list, [{ id: list.items[0]!.id, kind: 'text', body: '작은 배로 시작하세요.', secondaryText: 'We bought a big ship.' }]))).toBe('not_said');
});

it('once the recording is taken back, or its week is over, no new line is chosen from it, whatever a browser kept', async () => {
  const [owner] = [await person()]; const at = await talk(owner); await give(owner, at);
  const old = await draft(owner, at, [line(SAID[1]!)]);
  await t.sql`UPDATE talk_recordings SET expires_at = now() - interval '1 second'`;
  const create = () => send(owner, 'POST', `/groups/${at.groupId}/lists`, { title: 'x', groupMomentId: at.momentId, items: [line(SAID[0]!)] });
  expect(await refusal(await create())).toBe('not_said'); expect(await refusal(await put(owner, at, old, [line(SAID[0]!)]))).toBe('not_said');
  /* what was chosen in time can still be put right */
  expect((await put(owner, at, old, [{ id: old.items[0]!.id, kind: 'text', body: '물이 새는 쪽을 먼저' }])).status).toBe(200);
  await give(owner, at); expect((await send(owner, 'DELETE', recording(at))).status).toBe(200);
  expect(await refusal(await create())).toBe('not_said');
  expect(await t.sql`SELECT body FROM broadcast_items`).toEqual([]);
});

/** The test database has one connection: whoever is to be waited for needs another. */
async function onAnother(run: (db: typeof t.db) => Promise<void>) {
  const other = postgres(process.env.DB_CONNECTION_URL!, { max: 1, prepare: false, onnotice: () => {}, connection: { search_path: t.schemaName } });
  try { await run(drizzle(other, { schema }) as never); } finally { await other.end(); }
}
it('a take back waits for a line being saved, and takes it too', async () => {
  const [owner] = [await person()]; const at = await talk(owner); await give(owner, at);
  const list = await draft(owner, at, [{ kind: 'text', body: '내가 적은 줄' }]);
  let back: Promise<Response> | undefined, done = false;
  await onAnother((other) => other.transaction(async (tx) => {
    expect((await holdTranscript(tx as never, at))?.talk).toBe('첫 강연');
    back = Promise.resolve(send(owner, 'DELETE', recording(at))).then((answer) => { done = true; return answer; });
    await new Promise((later) => setTimeout(later, 500));
    expect(done, 'the recording went while a line was being saved from it').toBe(false);
    await tx.execute(sql`INSERT INTO broadcast_items (list_id, position, body, said_in, said_words, said_by_speaker) VALUES (${list.id}, 1, ${SAID[0]}, ${at.momentId}, ${SAID[0]}, true)`);
  }));
  expect((await back!).status).toBe(200);
  expect(await t.sql`SELECT body FROM broadcast_items`).toEqual([{ body: '내가 적은 줄' }]);
});
it('saving a line while its recording, or its talk, goes: neither stops the other, and nothing said stays behind', async () => {
  const [owner] = [await person()];
  await onAnother(async (other) => {
    for (let round = 0; round < 12; round += 1) {
      const at = await talk(owner); await give(owner, at); const list = await draft(owner, at);
      const save = updateBroadcastList(other as never, { target: { groupId: at.groupId }, listId: list.id, expectedRevision: list.revision, title: 'x', items: [{ id: list.items[0]!.id, kind: 'text', body: SAID[0]!, secondaryText: null, attribution: null, said: null }, { kind: 'text', body: SAID[2]!, fromTalk: true, secondaryText: null, attribution: null, said: null }] });
      const [answer, gone] = await Promise.all([save, round % 2 ? send(owner, 'DELETE', recording(at)) : send(owner, 'PUT', `/groups/${at.groupId}/moments`, { moments: [] })]);
      expect(gone.status).toBe(200); if (!answer.ok) expect(['not_said', 'conflict', 'unknown_item', 'invalid_moment']).toContain(answer.reason);
      expect(await t.sql`SELECT body FROM broadcast_items WHERE said_in = ${at.momentId}`).toEqual([]);
    }
  });
});

it('a talk taken off the schedule takes its lines back from every list, and leaves what was saved', async () => {
  const [owner, kim, lee] = [await person(), await person(), await person()]; const at = await talk(owner, kim, lee); await give(owner, at);
  const list = await draft(owner, at, [line(SAID[0]!), line(SAID[2]!), { kind: 'text', body: '내가 적은 줄' }]); await publish(owner, at, list, SPEAKER_YES_VERSION);
  const item = list.items[0]!;
  expect((await send(kim, 'POST', '/inspirations', { text: item.body, kind: 'note', source: 'app', arrivedVia: 'list', fromList: { itemId: item.id, revision: 1, times: 1 } }, { 'Idempotency-Key': listSaveRequestId(item.id, 1, 1) })).status).toBeLessThan(300);
  expect((await send(owner, 'PUT', `/groups/${at.groupId}/moments`, { moments: [] })).status).toBe(200);
  for (const who of [kim, lee]) { const now = await seen(who); expect(now).toContain('내가 적은 줄'); expect(now).not.toMatch(/작은 배|돛/); }
  expect(await (await send(kim, 'GET', '/inspirations')).text()).toContain('작은 배');
  expect(await t.sql`SELECT body, said_words FROM broadcast_items WHERE said_in IS NOT NULL`).toEqual([{ body: SAID[0], said_words: null }]);
});

it('a student\'s question is never the speaker\'s line; where the file does not say who spoke, the organizer is asked', async () => {
  const [owner, kim] = [await person(), await person()]; const at = await talk(owner, kim), question = '그 배는 지금 어디에 있어요?';
  await give(owner, at, [SAID[0]!, question, SAID[1]!], [true, false, null]);
  for (const item of [line(question), line(`${SAID[0]} ${question}`), { kind: 'text', body: question }]) expect(await refusal(await send(owner, 'POST', `/groups/${at.groupId}/lists`, { title: 'x', groupMomentId: at.momentId, items: [item] }))).toBe('another_voice');
  const list = await draft(owner, at, [line(SAID[0]!), line(SAID[1]!)]);
  expect(list.items).toMatchObject([{ bySpeaker: true }, { bySpeaker: false }]);
  expect(await refusal(await publish(owner, at, list, SPEAKER_YES_VERSION))).toBe('speaker_self'); expect(await seen(kim)).not.toContain('작은 배');
  const door = `/groups/${at.groupId}/lists/${list.id}`;
  const out = await listOf(await send(owner, 'POST', `${door}/publish`, { expectedRevision: list.revision, speakerYes: SPEAKER_YES_VERSION, speakerSelf: true }));
  expect(out.status).toBe('published');
  const rewritten = out.items.map(({ id, body, bySpeaker }) => ({ id, kind: 'text', body: bySpeaker ? body : '물이 새는 쪽을 먼저' }));
  expect(await refusal(await put(owner, at, out, rewritten, { speakerYes: SPEAKER_YES_VERSION }))).toBe('speaker_self');
  expect((await put(owner, at, out, rewritten, { speakerYes: SPEAKER_YES_VERSION, speakerSelf: true })).status).toBe(200);
});

it('typed by the organizer, a sentence that was said in the talk counts as said, also when the transcript comes after it', async () => {
  const [owner, kim] = [await person(), await person()]; const at = await talk(owner, kim), typed = { kind: 'text', body: '우리는 작은배로, 시작했어요' };
  const before = await draft(owner, at, [typed]); expect(before.items[0]).toMatchObject({ fromTalk: false });
  await give(owner, at);
  expect(await refusal(await publish(owner, at, before))).toBe('speaker_yes');
  const { lists } = await (await send(owner, 'GET', `/groups/${at.groupId}/lists`)).json() as { lists: List[] };
  expect(lists[0]).toMatchObject({ speakerYes: false, items: [{ fromTalk: true, bySpeaker: true }] });
  expect((await publish(owner, at, lists[0]!, SPEAKER_YES_VERSION)).status).toBe(200);
  expect((await draft(owner, at, [typed])).items[0]).toMatchObject({ fromTalk: true });
  const own = await listOf(await publish(owner, at, await draft(owner, at, [{ kind: 'text', body: '내가 적은 줄' }])));
  expect(await refusal(await put(owner, at, own, [typed]))).toBe('speaker_yes');
  /* a word of thanks is the organizer's own, though the speaker said it too */
  await give(owner, at, ['고맙습니다. 여기까지예요.']);
  expect((await publish(owner, at, await draft(owner, at, [{ kind: 'text', body: '고맙습니다' }]))).status).toBe(200);
});

it('a list taken down asks the speaker again before it is put back', async () => {
  const [owner] = [await person()]; const at = await talk(owner); await give(owner, at);
  const list = await listOf(await publish(owner, at, await draft(owner, at), SPEAKER_YES_VERSION));
  const down = await listOf(await send(owner, 'POST', `/groups/${at.groupId}/lists/${list.id}/archive`, { expectedRevision: list.revision }));
  expect(down.speakerYes).toBe(false);
  expect((await publish(owner, at, down)).status).toBe(409);
  expect((await publish(owner, at, down, SPEAKER_YES_VERSION)).status).toBe(200);
});

it('a line the file put under another name is shared once the organizer says it is the speaker\'s, and only the organizer can say so', async () => {
  const [owner, kim, stranger] = [await person(), await person(), await person()]; const at = await talk(owner, kim); await talk(stranger); await give(owner, at, SAID, [true, false, true]);
  const share = () => send(owner, 'POST', `/groups/${at.groupId}/lists`, { title: 'x', groupMomentId: at.momentId, items: [line(SAID[1]!)] });
  const theirs = (who: Who, position: number | string = 1) => send(who, 'PUT', `${recording(at)}/lines/${position}/speaker`);
  const kept = async () => (await t.sql`SELECT by_speaker FROM talk_transcript_lines WHERE group_moment_id = ${at.momentId} ORDER BY position`).map((row) => row.by_speaker);
  expect((await share()).status).toBeGreaterThanOrEqual(400);
  for (const answer of [await theirs(kim), await theirs(stranger), await theirs(owner, 9), await theirs(owner, 'x')]) expect(answer.status).toBe(404);
  expect(await kept()).toEqual([true, false, true]);
  expect((await theirs(owner)).status).toBe(200); expect(await kept()).toEqual([true, true, true]);
  expect((await share()).status).toBe(201);
  await t.sql`UPDATE talk_transcript_lines SET by_speaker = false WHERE position = 1`; await t.sql`UPDATE talk_recordings SET expires_at = now() - interval '1 minute'`;
  expect((await theirs(owner)).status).toBe(404); expect(await kept()).toEqual([true, false, true]);
});

const lists = (who: Who, at: At, body: object) => send(who, 'POST', `/groups/${at.groupId}/lists`, { title: 'x', groupMomentId: at.momentId, ...body });
const codeOf = async (answer: Response) => [answer.status, (await answer.json() as { code?: string }).code];
it('keeps the transcript\'s own words beside a line, and a changed number is not what was said', async () => {
  const owner = await person(), at = await talk(owner); await give(owner, at, ['물이 1.5배로 늘었어요, 정말로.', 'We lost -20 percent that year.']);
  const [typed, picked] = (await listOf(await lists(owner, at, { items: [{ kind: 'text', body: '물이 1.5배로 늘었어요 정말로' }, line('물이 늘었어요', { said: '물이 1.5배로 늘었어요' })] }))).items;
  expect([typed!.said, picked!.said]).toEqual(['물이 1.5배로 늘었어요, 정말로.', '물이 1.5배로 늘었어요,']);
  for (const body of ['물이 15배로 늘었어요 정말로', 'We lost 20 percent that year']) expect(await codeOf(await lists(owner, at, { items: [line(body)] })), body).toEqual([400, 'not_said']);
});

it('another\'s sentence goes out on no line of the speaker\'s, new or edited, alone or among other words', async () => {
  const owner = await person(), at = await talk(owner); await give(owner, at, [SAID[0]!, '그런데 혼자 시작해도 될까요?', SAID[2]!, '이 말은 누가 했을까요.'], [true, false, true, null]);
  const theirs = '그런데 혼자 시작해도 될까요?';
  for (const item of [line(theirs, { said: SAID[0] }), line(`질문: ${theirs}`, { said: SAID[0] }), line(SAID[0]!, { attribution: theirs }), { kind: 'text', body: `질문: ${theirs}` }, { kind: 'link', body: theirs, url: 'https://example.test/' }]) expect(await codeOf(await lists(owner, at, { items: [item] })), JSON.stringify(item)).toEqual([400, 'another_voice']);
  const list = await draft(owner, at, [line(SAID[0]!)]), put = (body: string) => send(owner, 'PUT', `/groups/${at.groupId}/lists/${list.id}`, { expectedRevision: list.revision, title: 'x', items: [{ ...line(body), id: list.items[0]!.id }] });
  for (const body of [theirs, `질문: ${theirs}`]) expect(await codeOf(await put(body))).toEqual([400, 'another_voice']);
  /* put into words nobody is named for, it is those, and the organizer is asked who said them */
  expect((await listOf(await put('이 말은 누가 했을까요.'))).items[0]).toMatchObject({ said: '이 말은 누가 했을까요.', bySpeaker: false });
});

it('another name on a published line needs a yes said with that save', async () => {
  const owner = await person(), at = await talk(owner); await give(owner, at);
  const list = await listOf(await publish(owner, at, await draft(owner, at, [line(SAID[0]!, { attribution: '노을강' })]), SPEAKER_YES_VERSION));
  const put = (attribution: string | null, more: object = {}) => send(owner, 'PUT', `/groups/${at.groupId}/lists/${list.id}`, { expectedRevision: list.revision, title: list.id, items: [{ ...line(SAID[0]!), id: list.items[0]!.id, attribution }], ...more });
  for (const name of ['다른 이름', null]) expect(await codeOf(await put(name))).toEqual([409, 'speaker_yes']);
  expect((await put('다른 이름', { speakerYes: SPEAKER_YES_VERSION })).status).toBe(200);
});

it('the talk\'s words count as said inside a line, on a link, and are refused in a title or an intro', async () => {
  const owner = await person(), at = await talk(owner), url = 'https://example.test/';
  const early = await listOf(await lists(owner, at, { title: `들은 말: ${SAID[1]}`, items: [{ kind: 'text', body: '내가 적은 줄' }] }));
  const plain = await listOf(await lists(owner, at, { items: [{ kind: 'text', body: '내가 적은 줄' }] }));
  await give(owner, at);
  const list = await listOf(await lists(owner, at, { title: '첫 강연', items: [{ kind: 'text', body: `기억할 말: ${SAID[0]} 그렇죠.` }, { kind: 'link', body: SAID[1]!, url }, { kind: 'text', body: '작은 배 이야기' }] }));
  expect(list.items).toMatchObject([{ fromTalk: true, said: SAID[0] }, { fromTalk: true, said: SAID[1] }, { fromTalk: false }]);
  expect(await codeOf(await publish(owner, at, list))).toEqual([409, 'speaker_yes']);
  const up = await listOf(await publish(owner, at, list, SPEAKER_YES_VERSION)); expect(up.status).toBe('published');
  for (const more of [{ title: `들은 말: ${SAID[1]}` }, { intro: SAID[1] }]) {
    expect(await codeOf(await lists(owner, at, more))).toEqual([400, 'said_in_title']);
    expect(await codeOf(await send(owner, 'PUT', `/groups/${at.groupId}/lists/${plain.id}`, { expectedRevision: plain.revision, title: 'x', items: [], ...more }))).toEqual([400, 'said_in_title']);
  }
  expect(await codeOf(await publish(owner, at, early, SPEAKER_YES_VERSION)), 'the title was typed before the transcript came').toEqual([409, 'said_in_title']);
  /* taken back, the link goes with the rest */
  expect((await send(owner, 'DELETE', recording(at))).status).toBeLessThan(300);
  expect(((await (await send(owner, 'GET', `/groups/${at.groupId}/lists`)).json()) as { lists: List[] }).lists.find((one) => one.id === list.id)!.items.map((item) => item.body)).toEqual(['작은 배 이야기']);
});

const HARBOR = ['Please welcome Daniel Whitfield from Harbor University.', 'Thank you. I grew up beside a harbor and learned to wait.', 'Have you read Thinking Slowly Together?', 'Start with the smallest door you can find.', 'Good morning everyone.', 'We waited for the tide that whole winter.'];
const harbor = async () => { const owner = await person(), at = await talk(owner); await give(owner, at, HARBOR, [false, true, false, true, false, null]); return { owner, at }; };
it('the speaker\'s name a moderator said, a book\'s title, a greeting and a thank-you stand on a list; a student\'s sentence beside them does not', async () => {
  const { owner, at } = await harbor(), url = 'https://example.test/', add = (item: object, more: object = {}) => lists(owner, at, { items: [item], ...more });
  const named = await listOf(await add(line(HARBOR[3]!, { attribution: 'Daniel Whitfield' }))); expect(named.items[0]).toMatchObject({ fromTalk: true, bySpeaker: true });
  for (const [item, more] of [[{ kind: 'text', body: 'My own words', attribution: 'Daniel Whitfield' }, {}], [{ kind: 'link', url, body: 'Thinking Slowly Together' }, {}], [{ kind: 'text', body: 'Say thank you to one person today' }, {}], [{ kind: 'text', body: 'Say good morning everyone, out loud' }, {}], [{ kind: 'text', body: 'My own words' }, { intro: 'Thank you for coming to the first day.' }]] as const) {
    const made = await add(item, more); expect(made.status, JSON.stringify([item, more])).toBe(201); expect((await listOf(made)).items[0]!.fromTalk).toBe(false);
  }
  for (const item of [line(HARBOR[3]!, { attribution: HARBOR[0] }), { kind: 'link', url, body: HARBOR[2] }, { kind: 'text', body: `A question: ${HARBOR[2]}` }, { kind: 'text', body: HARBOR[4] }]) expect(await codeOf(await add(item)), JSON.stringify(item)).toEqual([400, 'another_voice']);
  expect(await codeOf(await add({ kind: 'text', body: 'My own words' }, { intro: `He said: ${HARBOR[3]}` }))).toEqual([400, 'said_in_title']);
});

it('a picked line can be put into other words of the speaker, in both languages, and then it is known who spoke', async () => {
  const { owner, at } = await harbor(); let list = await draft(owner, at, [line(HARBOR[5]!)]); expect(list.items[0]!.bySpeaker).toBe(false);
  const put = (item: object) => send(owner, 'PUT', `/groups/${at.groupId}/lists/${list.id}`, { expectedRevision: list.revision, title: 'x', items: [{ kind: 'text', id: list.items[0]!.id, ...item }] });
  /* one word more of their own: still nobody's */
  list = await listOf(await put({ body: `Yes. ${HARBOR[5]}` })); expect(list.items[0]!.bySpeaker).toBe(false);
  list = await listOf(await put({ body: HARBOR[3] })); expect(list.items[0]).toMatchObject({ said: HARBOR[3], bySpeaker: true });
  const grew = 'I grew up beside a harbor and learned to wait.';
  list = await listOf(await put({ body: '항구 옆에서 자랐어요', secondaryText: grew })); expect(list.items[0]).toMatchObject({ said: grew, bySpeaker: true });
  expect(await codeOf(await put({ body: '작은 문부터', secondaryText: HARBOR[0] }))).toEqual([400, 'another_voice']);
  expect(await codeOf(await put({ body: '작은 문부터', secondaryText: 'Nobody said this at all.' }))).toEqual([400, 'not_said']);
  list = await listOf(await put({ body: '그해 겨울', secondaryText: HARBOR[5] })); expect(list.items[0]).toMatchObject({ said: HARBOR[5], bySpeaker: false });
});
