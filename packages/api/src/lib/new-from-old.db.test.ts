/** A NEW THOUGHT FROM OLD INSPIRATIONS (2026-12-29; `lib/new-from-old.ts`,
 * docs/generation.md).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider, with recorded replies that
 * name the two inspirations they were handed, so which pair was written from can be
 * read off the line; the vectors, at chosen angles, so which pairs are near enough is
 * known; `authMiddleware`, which supplies owned sessions. The rows, the route, the
 * queue, the choice of the pair and the versioned write are real, on disposable SQL.
 * No live model is called. */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { approveReadingReview } from '../../test/helpers/top-of-mind-review.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createTopOfMindRoutes } from '../routes/top-of-mind.js';
import { getDb } from './db.js';
import type { AuthEnv } from './middleware.js';
import type { ModelProvider, TopOfMindJudgeInput, TopOfMindSynthesisInput } from './model-provider.js';
import { askForNewFromOld, newFromOldAvailable } from './new-from-old.js';
import { createFeedbackForProfile } from '../routes/feedback.js';
import { enqueueTopOfMindRefresh, processBackgroundJob } from './queue.js';
import { refreshTopOfMindForProfile } from './top-of-mind-synthesis.js';

let t: TestDatabase;
const connection = process.env.DB_CONNECTION_URL!;
const HOUR = 3_600_000, DAY = 24 * HOUR;
const start = new Date();
const PAIRS = 9;

beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(connection); url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
  vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0');
});
beforeEach(async () => { await t.truncateAll(); vi.stubEnv('WAKA_NEW_FROM_OLD', '1'); });
afterAll(async () => { await getDb().$client.end(); vi.unstubAllEnvs(); await t?.cleanup(); process.env.DB_CONNECTION_URL = connection; });

const WORDS = ['kettle', 'garden', 'ladder', 'violin', 'harbour', 'lantern', 'orchard', 'pepper', 'bicycle', 'window', 'blanket', 'marble', 'pocket', 'bridge', 'candle', 'saddle', 'button', 'anchor'];
/** Many old inspirations under six threads. Each two in a row are near enough to be written from, and no others are. */
async function person(options: { guest?: boolean } = {}) {
  const [account] = await t.sql`INSERT INTO accounts(email, guest_expires_at) VALUES(${randomUUID() + '@example.test'}, ${options.guest ? new Date(Date.now() + DAY).toISOString() : null}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES(${account.id},'human','Fixture','en-US') RETURNING id`;
  const profileId = profile.id as string, vectors = new Map<string, number[]>(), words = new Map<string, string>(), threads: string[] = [];
  for (let i = 0; i < 6; i += 1) threads.push((await t.sql`INSERT INTO signals(profile_id,statement,confidence) VALUES(${profileId},${`Attention to ${WORDS[i]} and what stays.`},80) RETURNING id`)[0]!.id as string);
  for (let i = 0; i < PAIRS * 2; i += 1) {
    const at = new Date(start.getTime() - (200 - i * 7) * DAY).toISOString(), word = WORDS[i]!;
    const [save] = await t.sql`INSERT INTO inspirations(profile_id,text,kind,created_at) VALUES(${profileId},${`The ${word} was still there this morning, exactly where it was left.`},'note',${at}) RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id,created_at,material_revision)
      SELECT ${profileId},${profileId},${threads[i % 6]!},${save.id},${at},personal_revision FROM inspiration_revisions WHERE inspiration_id=${save.id}`;
    const axis = Math.floor(i / 2) * 2, vector = Array<number>(PAIRS * 2).fill(0);
    if (i % 2) { vector[axis] = 0.73; vector[axis + 1] = Math.sqrt(1 - 0.73 ** 2); } else vector[axis] = 1;
    vectors.set(save.id as string, vector); words.set(save.id as string, word);
  }
  await t.sql`UPDATE signals SET status='active' WHERE profile_id=${profileId}`;
  const session = (over: Record<string, unknown> = {}) => ({ sessionId: `fixture:${randomUUID()}`, account: { id: account.id, email: 'fixture@example.test' },
    profile: { id: profileId, accountId: account.id, type: 'human', name: 'Fixture', preferredLocale: 'en-US' }, ...over }) as unknown as AuthEnv['Variables']['session'];
  return { profileId, vectors, words, session };
}
type Person = Awaited<ReturnType<typeof person>>;

const scores = (n: number) => ({ next: n, stance: n, new: n, matters: n, evidenced: n, clear: n });
function writer(who: Person) {
  const synthesizeTopOfMind = vi.fn(async (input: TopOfMindSynthesisInput) => {
    const [a, b] = input.collision?.saves.map(save => who.words.get(save.id)) ?? [];
    return { entries: [{ type: 'pattern' as const, body: a ? `The ${a} keeps its place the way the ${b} does.` : 'Things stay where they were left.', citedSignalIds: [input.signals[0]!.id] }] };
  });
  const judgeTopOfMindCandidates = vi.fn(async (input: TopOfMindJudgeInput) => ({ candidates: input.candidates.map((_, index) => ({ index, scores: scores(4), inventsFacts: false, reasons: [] })) }));
  const reviewTopOfMind = vi.fn((input: Parameters<ModelProvider['reviewTopOfMind']>[0]) => approveReadingReview(input));
  return { synthesizeTopOfMind, judgeTopOfMindCandidates, reviewTopOfMind, calls: () => synthesizeTopOfMind.mock.calls.length + judgeTopOfMindCandidates.mock.calls.length + reviewTopOfMind.mock.calls.length };
}
async function write(who: Person, reason: 'manual' | 'all_read' | 'signals_changed', now: Date, vectors = who.vectors) {
  const provider = writer(who), quiet = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    const result = await refreshTopOfMindForProfile({ profileId: who.profileId, reason }, { db: t.db as never, modelProvider: provider as unknown as ModelProvider, now, distantGroups: false,
      collisionVectors: (async (_db: unknown, _id: string, _policy: unknown, ids: readonly string[]) => new Map(ids.flatMap(id => vectors.has(id) ? [[id, vectors.get(id)!] as const] : []))) as never });
    /* The row is stamped by the database's clock; the days here are the test's. */
    await t.sql`UPDATE top_of_minds SET created_at=${now.toISOString()}, material_as_of=${now.toISOString()} WHERE id=${result.topOfMindId}`;
    return { ...result, calls: provider.calls() };
  } finally { quiet.mockRestore(); }
}
const lead = async (who: Person) => (await t.sql`SELECT e.body FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id WHERE a.profile_id=${who.profileId} AND a.status='live' ORDER BY e.sort_order LIMIT 1`)[0]?.body as string;
const readingId = async (who: Person) => (await t.sql`SELECT id FROM top_of_minds WHERE profile_id=${who.profileId} AND status='live'`)[0]!.id as string;
const jobs = (who: Person) => t.sql`SELECT id, payload, run_after, status FROM background_jobs WHERE profile_id=${who.profileId} AND type='refresh_top_of_mind' ORDER BY created_at`;
const tomorrow = () => new Date(Date.now() + 9 * HOUR);
const app = (session: AuthEnv['Variables']['session']) => new Hono<AuthEnv>().route('/top-of-mind', createTopOfMindRoutes({
  getDatabase: () => t.db as never, authMiddleware: async (c, next) => { c.set('session', session); await next(); } }));
const say = async (session: AuthEnv['Variables']['session'], body: unknown) => {
  const answer = await app(session).request('/top-of-mind/all-read', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: answer.status, body: await answer.json() as { asked?: boolean } };
};
const settle = async (who: Person) => { await t.sql`DELETE FROM background_jobs WHERE profile_id=${who.profileId}`; };

it('writes from another pair each time with nothing new, none twice, then stops at no cost', async () => {
  const who = await person(), other = await person(), said: string[] = [];
  await write(who, 'manual', start); said.push(await lead(who));
  for (let day = 1; day < PAIRS; day += 1) {
    const done = await write(who, 'all_read', new Date(start.getTime() + day * 2 * DAY));
    expect(done.status).toBe('versioned');
    expect(done.calls).toBe(4);
    said.push(await lead(who));
  }
  expect(new Set(said).size).toBe(PAIRS);
  // Every pair has been said: no model is asked and the reading stands.
  const before = await readingId(who), last = await write(who, 'all_read', new Date(start.getTime() + 40 * DAY));
  expect(last).toMatchObject({ status: 'kept', calls: 0 });
  expect(await readingId(who)).toBe(before);
  expect(await t.sql`SELECT 1 FROM top_of_minds WHERE profile_id=${other.profileId}`).toHaveLength(0);
}, 60_000);

it('asks no model within a day of the last one, when closeness is unknown, or over a line that is theirs', async () => {
  const who = await person();
  await write(who, 'manual', start);
  expect(await write(who, 'all_read', new Date(start.getTime() + 2 * HOUR))).toMatchObject({ status: 'kept', calls: 0 });
  expect(await write(who, 'all_read', new Date(start.getTime() + 2 * DAY), new Map())).toMatchObject({ status: 'kept', calls: 0 });
  await t.sql`UPDATE top_of_mind_entries SET pinned_at=now() WHERE top_of_mind_id=${await readingId(who)}`;
  expect(await write(who, 'all_read', new Date(start.getTime() + 2 * DAY))).toMatchObject({ status: 'kept', calls: 0 });
});

/* A no and a new thought from old ones meet here: a writer with nothing but the refused line is an answer, not a
   fault. Thrown, it was tried twice more and left a failed job. */
it('ends as no change when all the writer has is a line they said no to', async () => {
  const who = await person(), other = await person();
  await write(who, 'manual', start); await write(other, 'manual', start);
  const said = await lead(who), [row] = await t.sql`SELECT e.id FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id WHERE a.profile_id=${who.profileId} AND e.body=${said}`;
  await createFeedbackForProfile(t.db as never, { profileId: who.profileId, targetType: 'top_of_mind_entry', targetId: row!.id as string, value: 'not_true' });
  const provider = writer(who), quiet = vi.spyOn(console, 'info').mockImplementation(() => {}), warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  provider.synthesizeTopOfMind.mockImplementation(async (input: TopOfMindSynthesisInput) => ({ entries: [{ type: 'pattern' as const, body: said, citedSignalIds: [input.signals[0]!.id] }] }));
  const now = new Date(start.getTime() + 2 * DAY);
  const done = await refreshTopOfMindForProfile({ profileId: who.profileId, reason: 'all_read' }, { db: t.db as never, modelProvider: provider as unknown as ModelProvider, now, distantGroups: false,
    collisionVectors: (async (_db: unknown, _id: string, _policy: unknown, ids: readonly string[]) => new Map(ids.flatMap(id => who.vectors.has(id) ? [[id, who.vectors.get(id)!] as const] : []))) as never });
  quiet.mockRestore(); warn.mockRestore();
  expect(done.status).not.toBe('failed');
  expect(provider.synthesizeTopOfMind.mock.calls.length, 'the refused line was not what it was given').toBeGreaterThan(0);
  expect((await t.sql`SELECT reason FROM top_of_minds WHERE profile_id=${who.profileId} ORDER BY version DESC LIMIT 1`)[0]!.reason).toBe('no_change');
  expect(await lead(other)).toBeTruthy();
});

it('is off unless the setting is exactly 1: no flag on the reading, no way to ask, no work', async () => {
  const who = await person(); await write(who, 'manual', start); await settle(who);
  expect([undefined, '0', 'true', ''].some(value => newFromOldAvailable({ WAKA_NEW_FROM_OLD: value }))).toBe(false);
  const reading = async () => ((await (await app(who.session()).request('/top-of-mind')).json()) as { topOfMind: Record<string, unknown> }).topOfMind;
  expect((await reading()).allReadReports).toBe(true);
  vi.stubEnv('WAKA_NEW_FROM_OLD', undefined);
  expect(await reading()).not.toHaveProperty('allReadReports');
  expect((await say(who.session(), { readingId: await readingId(who), tomorrow: tomorrow().toISOString() })).status).toBe(404);
  expect(await askForNewFromOld(t.db as never, who.profileId, { readingId: await readingId(who), tomorrow: tomorrow() })).toBe('skipped');
  expect(await jobs(who)).toHaveLength(0);
});

it('queues one for the start of their next day, once a day and once a reading, and nobody else is touched', async () => {
  const who = await person(), other = await person();
  await write(who, 'manual', start); await write(other, 'manual', start); await settle(who); await settle(other);
  const id = await readingId(who), next = tomorrow(), body = { readingId: id, tomorrow: next.toISOString() };
  // Another account naming this reading asks for nothing, for either of them.
  expect((await say(other.session(), body)).body).toEqual({ asked: false });
  expect([...await jobs(who), ...await jobs(other)]).toHaveLength(0);
  expect((await say(who.session(), body)).body).toEqual({ asked: true });
  const [job] = await jobs(who);
  expect(new Date(job!.run_after as string).toISOString()).toBe(next.toISOString());
  expect(job!.payload).toMatchObject({ reason: 'all_read' });
  expect((await say(who.session(), body)).body).toEqual({ asked: false });
  // It ran and found nothing better. The next day, over the same reading, it is not paid for again.
  await t.sql`UPDATE top_of_minds SET created_at=now()-interval '40 hours' WHERE id=${id}`;
  await t.sql`UPDATE background_jobs SET status='succeeded', created_at=now()-interval '30 hours' WHERE profile_id=${who.profileId}`;
  expect((await say(who.session(), body)).body).toEqual({ asked: false });
  // Something was written since: that one may be answered by another in its turn.
  await t.sql`UPDATE top_of_minds SET created_at=now()-interval '20 hours' WHERE id=${id}`;
  expect((await say(who.session(), body)).body).toEqual({ asked: true });
  expect(await jobs(other)).toHaveLength(0);
});

it('is never asked for by a key, an agent or a guest, over an old reading, or for a day that is not their next', async () => {
  const who = await person(), guest = await person({ guest: true });
  await write(who, 'manual', start); await write(guest, 'manual', start); await settle(who); await settle(guest);
  const body = { readingId: await readingId(who), tomorrow: tomorrow().toISOString() };
  for (const over of [{ keyScoped: true }, { guest: true }, { profile: { ...who.session().profile, type: 'agent' } }]) expect((await say(who.session(over), body)).body).toEqual({ asked: false });
  expect((await say(guest.session(), { ...body, readingId: await readingId(guest) })).body).toEqual({ asked: false });
  expect((await say(who.session(), { ...body, readingId: randomUUID() })).body).toEqual({ asked: false });
  for (const hours of [-1, 26]) expect((await say(who.session(), { ...body, tomorrow: new Date(Date.now() + hours * HOUR).toISOString() })).body).toEqual({ asked: false });
  expect([...await jobs(who), ...await jobs(guest)]).toHaveLength(0);
});

it('gives its place at once to anything new of theirs, and never takes the place of one', async () => {
  const who = await person(); await write(who, 'manual', start); await settle(who);
  const ask = async () => askForNewFromOld(t.db as never, who.profileId, { readingId: await readingId(who), tomorrow: tomorrow() });
  expect(await ask()).toBe('asked');
  await enqueueTopOfMindRefresh(who.profileId, 'signals_changed');
  const [job, ...more] = await jobs(who);
  expect(more).toHaveLength(0);
  expect((job!.payload as { reason: string }).reason).toBe('signals_changed');
  expect(new Date(job!.run_after as string).getTime()).toBeLessThanOrEqual(Date.now() + 1000);
  expect(await ask()).toBe('skipped');
  expect(((await jobs(who))[0]!.payload as { reason: string }).reason).toBe('signals_changed');
});

it('is dropped when it could not run near the start of their day, or was turned off since', async () => {
  const who = await person(); await write(who, 'manual', start); await settle(who);
  await askForNewFromOld(t.db as never, who.profileId, { readingId: await readingId(who), tomorrow: tomorrow() });
  const [row] = await jobs(who), before = await readingId(who);
  const run = (day: Date) => processBackgroundJob({ id: row!.id, profileId: who.profileId, type: 'refresh_top_of_mind', payload: { reason: 'all_read', day: day.toISOString() } } as never);
  expect(await run(new Date(Date.now() - 5 * HOUR))).toBeUndefined();
  vi.stubEnv('WAKA_NEW_FROM_OLD', '0');
  expect(await run(new Date())).toBeUndefined();
  expect(await readingId(who)).toBe(before);
});
