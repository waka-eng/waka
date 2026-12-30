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
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
const fake = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../lib/db.js', () => ({ getDb: () => fake.db }));
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { listSaveRequestId } from '../lib/broadcast-lists.js';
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
const give = (who: Who, at: At, lines = SAID) => send(who, 'POST', `${recording(at)}/transcript`, { startedAt: new Date(Date.now() - 7_200_000).toISOString(), speakerSaidYes: true, lines: lines.map((text, i) => ({ from: i * 10, to: i * 10 + 10, text })) });
interface List { id: string; status: string; revision: number; speakerYes: boolean | null; items: Array<{ id: string; body: string; fromTalk: boolean }> }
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
  expect(await (await send(owner, 'GET', door)).json()).toEqual({ lines: SAID });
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

it('new words in a published list need a yes that stands: one to an older sentence does not', async () => {
  const [owner, kim] = [await person(), await person()]; const at = await talk(owner, kim); await give(owner, at);
  const plain = await draft(owner, at, [{ kind: 'text', body: '내가 적은 줄' }]);
  let list = await listOf(await publish(owner, at, plain));
  const add = (more: object = {}) => send(owner, 'PUT', `/groups/${at.groupId}/lists/${list.id}`, { expectedRevision: list.revision, title: 'x', items: [...list.items.map(({ id, body }) => ({ id, kind: 'text', body })), line(SAID[2]!)], ...more });
  expect(await (await add()).json()).toMatchObject({ code: 'speaker_yes' });
  expect(await seen(kim)).not.toContain('돛');
  list = await listOf(await add({ speakerYes: SPEAKER_YES_VERSION }));
  expect(list.speakerYes).toBe(true); expect(await seen(kim)).toContain('돛');
  await t.sql`UPDATE broadcast_lists SET speaker_yes_wording = 'older'`;
  expect((await add()).status).toBe(409);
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

it('a list taken down asks the speaker again before it is put back', async () => {
  const [owner] = [await person()]; const at = await talk(owner); await give(owner, at);
  const list = await listOf(await publish(owner, at, await draft(owner, at), SPEAKER_YES_VERSION));
  const down = await listOf(await send(owner, 'POST', `/groups/${at.groupId}/lists/${list.id}/archive`, { expectedRevision: list.revision }));
  expect(down.speakerYes).toBe(false);
  expect((await publish(owner, at, down)).status).toBe(409);
  expect((await publish(owner, at, down, SPEAKER_YES_VERSION)).status).toBe(200);
});
