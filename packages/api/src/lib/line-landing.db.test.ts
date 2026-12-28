/**
 * THE ORDER BY WHAT LANDS, IN SHADOW, through real refreshes, the real route
 * and real rows (docs/what-lands.md).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider, with recorded
 * replies, so two different kinds of line clear the bar on every run; and
 * who is signed in, as a plain session object. Selection, the checks, the
 * versioned write, the answers, the chat's rows, the foreign keys, the
 * erasure and the report all run on disposable Postgres. Every save and line
 * is invented. No live model is called.
 */
import { Hono } from 'hono';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { approveReadingReview } from '../../test/helpers/top-of-mind-review.js';
import { createFeedbackForProfile } from '../routes/feedback.js';
import { createTopOfMindRoutes, getLiveTopOfMind, updateLiveEntry } from '../routes/top-of-mind.js';
import { eraseAccount } from './account-erasure.js';
import { openingSubjectHash } from './chat-openings.js';
import { getDb } from './db.js';
import { LANDING_RULE, LANDING_SETTLE_DAYS, lineLandingAvailable, loadPastHomeLines, markHomeLine, shadowChoice } from './line-landing.js';
import { readLandingReport } from './line-landing-report.js';
import type { AuthEnv } from './middleware.js';
import type { ModelProvider, TopOfMindJudgeInput, TopOfMindJudgeResult, TopOfMindSynthesisInput, TopOfMindSynthesisResult } from './model-provider.js';
import type { AuthenticatedSession } from './session.js';
import { refreshTopOfMindForProfile, type TopOfMindRefreshDependencies } from './top-of-mind-synthesis.js';

let t: TestDatabase;
const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(process.env.DB_CONNECTION_URL!);
  url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
  process.env.WAKA_BACKGROUND_JOB_AUTODRAIN = '0';
});
afterAll(async () => { await getDb().$client.end(); await t?.cleanup(); });
/* On for every test but the ones about off, which say so. */
beforeEach(async () => { await t.truncateAll(); vi.stubEnv('WAKA_LINE_LANDING', '1'); });
afterEach(() => { vi.unstubAllEnvs(); });

interface Person { accountId: string; profileId: string; signals: Record<string, string> }
let sequence = 0;
/** A teacher with two threads, each fed on more than one day. */
async function teacher(): Promise<Person> {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`lands-${sequence++}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account!.id},'human','Teacher','en-US') RETURNING id`;
  const who: Person = { accountId: account!.id as string, profileId: profile!.id as string, signals: {} };
  const thread = async (key: string, statement: string, saves: Array<[number, string]>) => {
    const [signal] = await t.sql`INSERT INTO signals(profile_id,statement,confidence) VALUES (${who.profileId},${statement},80) RETURNING id`;
    for (const [days, text] of saves) {
      const [save] = await t.sql`INSERT INTO inspirations(profile_id,text,kind,created_at) VALUES (${who.profileId},${text},'note',${ago(days)}) RETURNING id`;
      await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${who.profileId},${who.profileId},${signal!.id},${save!.id})`;
    }
    await t.sql`UPDATE signals SET status='active' WHERE id=${signal!.id}`;
    who.signals[key] = signal!.id as string;
  };
  await thread('teach', 'Attention to how essays are graded.', [[50, "Wrote show, don't tell on every rubric again tonight. Twenty-eight essays."],
    [40, 'Graded essays until midnight. The thesis statements are getting sharper.'], [30, 'A student asked if grading is boring. Not when the thesis lands.']]);
  await thread('family', 'Attention to how his family shows care.', [[45, "Dinner at my parents'. Nobody says anything out loud. Dad refills my glass."],
    [35, 'Mom packed leftovers without asking whether I wanted them.'], [20, 'Sunday lunch at the grandparents. Dishes passed hand to hand, not a word about the week.']]);
  await t.sql`UPDATE signal_evidence e SET material_revision=v.personal_revision FROM inspiration_revisions v
    WHERE v.profile_id=e.owner_profile_id AND v.inspiration_id=e.inspiration_id AND e.profile_id=${who.profileId}`;
  return who;
}

const THOUGHT = 'The rubric asks every essay for what dad already does with a glass.';
const QUESTION = 'Would mom packing leftovers earn full marks for a thesis on your rubric?';
const THOUGHT_AGAIN = 'Twenty-eight essays wait for words your grandparents pass by hand.';
const scores = (n: number) => ({ next: n, stance: n, new: n, matters: n, evidenced: n, clear: n });
/** Two drafts of different kinds; both clear the bar and the thought scores higher. */
function provider(who: Person, thought = THOUGHT, question = QUESTION) {
  return {
    synthesizeTopOfMind: vi.fn(async (input: TopOfMindSynthesisInput): Promise<TopOfMindSynthesisResult> => ({ entries: [input.angle === 'cross_context'
      ? { type: 'hypothesis' as const, body: thought, citedSignalIds: [who.signals.teach!, who.signals.family!] }
      : { type: 'question' as const, body: question, citedSignalIds: [who.signals.teach!, who.signals.family!] }] })),
    judgeTopOfMindCandidates: vi.fn(async (input: TopOfMindJudgeInput): Promise<TopOfMindJudgeResult> => ({ candidates: input.candidates.map((row, index) => ({
      index, scores: row.body === question ? { ...scores(4), stance: 3 } : scores(4), inventsFacts: false, reasons: [] })) })),
    reviewTopOfMind: vi.fn((input: Parameters<ModelProvider['reviewTopOfMind']>[0]) => approveReadingReview(input)),
  };
}
async function refresh(who: Person, fake = provider(who), deps: Partial<TopOfMindRefreshDependencies> = {}) {
  const quiet = [vi.spyOn(console, 'info').mockImplementation(() => {}), vi.spyOn(console, 'warn').mockImplementation(() => {})];
  try {
    const result = await refreshTopOfMindForProfile({ profileId: who.profileId, reason: 'manual' }, { db: t.db as never, modelProvider: fake as unknown as ModelProvider,
      distantGroups: false, collision: false, ...deps });
    return { result, fake, logged: quiet.flatMap(spy => spy.mock.calls as unknown[][]) };
  } finally { quiet.forEach(spy => spy.mockRestore()); }
}
/** Earlier readings of theirs, each led by its own line, already answered. */
async function past(who: Person, type: 'hypothesis' | 'question', value: 'true' | 'not_true', times: number) {
  for (let at = 0; at < times; at += 1) {
    const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,status,reason,version,created_at)
      SELECT ${who.profileId},'superseded','regenerated',coalesce(max(version),0)+1,${ago(10)} FROM top_of_minds WHERE profile_id=${who.profileId} RETURNING id`;
    const [entry] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order) VALUES (${reading!.id},${type},${`Earlier ${type} ${at} about a violin.`},0) RETURNING id`;
    await t.sql`INSERT INTO feedback(profile_id,target_type,target_id,value,created_at) VALUES (${who.profileId},'top_of_mind_entry',${entry!.id},${value},${ago(9)})`;
  }
}
function door(who: Person, extra: Partial<AuthenticatedSession> = {}, type: 'human' | 'agent' = 'human') {
  const app = new Hono<AuthEnv>();
  const session = { sessionId: crypto.randomUUID(), account: { id: who.accountId, email: null }, profile: { id: who.profileId, accountId: who.accountId, type, name: 'T', preferredLocale: 'en-US' }, ...extra } as AuthenticatedSession;
  app.route('/', createTopOfMindRoutes({ getDatabase: () => t.db as never, authMiddleware: async (c, next) => { c.set('session', session); await next(); } }));
  return app;
}
const choices = (who: Person) => t.sql`SELECT * FROM home_line_choices WHERE profile_id=${who.profileId} ORDER BY created_at`;
const served = async (who: Person) => (await getLiveTopOfMind(t.db as never, { profileId: who.profileId }))!.entries;
const shown = async (who: Person) => (await served(who)).map(({ type, body, belief, prompt, sortOrder, pinned, locked, groundSaves }) =>
  ({ type, body, belief, prompt, sortOrder, pinned, locked, saves: groundSaves.map(save => save.preview) }));

it('the shadow names another line, and what the person sees is exactly what it was', async () => {
  const [plain, learned] = [await teacher(), await teacher()];
  for (const who of [plain, learned]) { await past(who, 'question', 'true', 8); await past(who, 'hypothesis', 'not_true', 8); }
  /* The same person's past twice: once with the shadow taken out altogether. */
  const without = await refresh(plain, provider(plain), { shadowChoice: async () => { throw new Error('taken out'); } });
  const beside = await refresh(learned);
  expect(await choices(plain)).toHaveLength(0);
  const [row] = await choices(learned);
  expect(row).toMatchObject({ shadow_pick: 1, rule: LANDING_RULE, reactions_read: 16, seen_at: null, opened_at: null });
  expect(row!.candidates).toEqual([{ type: 'hypothesis', move: 'thought', ground: 'far', score: 24 }, { type: 'question', move: 'question', ground: 'far', score: 23 }]);

  expect(await shown(learned)).toEqual(await shown(plain));
  expect((await served(learned))[0]!.body).toBe(THOUGHT);
  expect(row!.entry_id).toBe((await served(learned))[0]!.id);
  expect(beside.result).toEqual({ ...without.result, topOfMindId: beside.result.topOfMindId });
  for (const call of ['synthesizeTopOfMind', 'judgeTopOfMindCandidates', 'reviewTopOfMind'] as const) expect(beside.fake[call].mock.calls.length, call).toBe(without.fake[call].mock.calls.length);
  /* Nothing of it is said to the writer either, and no words are kept or logged. */
  expect(JSON.stringify(row)).not.toMatch(/rubric|leftovers|glass/);
  expect(JSON.stringify([...beside.logged, ...without.logged])).not.toMatch(/rubric asks|full marks/);
});

it('a failed write of the record costs the record, never the reading', async () => {
  const who = await teacher();
  const { result } = await refresh(who, provider(who), { shadowChoice: async (_db, _id, candidates) => ({ candidates, shadowPick: 99, reactionsRead: 0 }) });
  expect(result.status).toBe('versioned');
  expect((await served(who))[0]!.body).toBe(THOUGHT);
  expect(await choices(who)).toHaveLength(0);
});

it('with no past, the shadow says what was said; and a line behind one the person pinned is not a choice of home\'s line', async () => {
  const who = await teacher();
  await refresh(who);
  expect((await choices(who))[0]).toMatchObject({ shadow_pick: 0, reactions_read: 0 });
  await updateLiveEntry(t.db as never, { profileId: who.profileId, entryId: (await served(who))[0]!.id, patch: { pinnedAt: new Date() } });
  await refresh(who, provider(who, THOUGHT_AGAIN));
  expect((await served(who))[0]!.body).toBe(THOUGHT);
  expect(await choices(who)).toHaveLength(1);
});

it('reads one person\'s own reactions: an answer, a chat, a dismissal taken back, seen, opened, and nobody else\'s', async () => {
  const [me, other] = [await teacher(), await teacher()];
  await refresh(me); await refresh(other);
  const mine = (await served(me))[0]!, theirs = (await served(other))[0]!;
  const read = async (who: Person, now = new Date()) => (await loadPastHomeLines(t.db as never, who.profileId, now)).find(line => line.choice)!.landing;
  expect(await read(me)).toBeNull();

  /* SEEN: nothing yet, then passed over once there was time to answer. */
  expect(await markHomeLine(t.db as never, { profileId: me.profileId, entryId: mine.id, act: 'seen' })).toBe(true);
  expect(await markHomeLine(t.db as never, { profileId: me.profileId, entryId: mine.id, act: 'seen' }), 'the first time is the one kept').toBe(false);
  expect(await read(me)).toBeNull();
  expect(await read(me, new Date(Date.now() + (LANDING_SETTLE_DAYS + 1) * DAY))).toMatchObject({ kind: 'passed' });
  /* OPENED. */
  expect(await markHomeLine(t.db as never, { profileId: me.profileId, entryId: mine.id, act: 'opened' })).toBe(true);
  expect(await read(me)).toMatchObject({ kind: 'opened' });
  /* CHATTED: only once they said something in it. */
  const [chat] = await t.sql`INSERT INTO conversations(id,profile_id,subject_hash) VALUES (gen_random_uuid(),${me.profileId},${openingSubjectHash('top_of_mind_entry', mine.id, mine.body)}) RETURNING id`;
  expect(await read(me)).toMatchObject({ kind: 'opened' });
  await t.sql`INSERT INTO conversation_messages(id,profile_id,conversation_id,position,role,content) VALUES (gen_random_uuid(),${me.profileId},${chat!.id},1,'user','Tell me more')`;
  expect(await read(me)).toMatchObject({ kind: 'chatted' });
  /* NOT ME, then taken back. */
  await updateLiveEntry(t.db as never, { profileId: me.profileId, entryId: mine.id, patch: { dismissedAt: new Date() } });
  expect(await read(me)).toMatchObject({ kind: 'no' });
  await updateLiveEntry(t.db as never, { profileId: me.profileId, entryId: mine.id, patch: { dismissedAt: null } });
  await createFeedbackForProfile(t.db as never, { profileId: me.profileId, targetType: 'top_of_mind_entry', targetId: mine.id, value: 'partly', correctionText: 'closer to the silence' });
  expect(await read(me)).toMatchObject({ kind: 'corrected' });

  /* The other person holds the very same words, and none of it reached them. */
  expect(theirs.body).toBe(mine.body);
  expect(await read(other)).toBeNull();
  expect(await markHomeLine(t.db as never, { profileId: other.profileId, entryId: mine.id, act: 'opened' })).toBe(false);
  expect((await choices(other))[0]).toMatchObject({ seen_at: null, opened_at: null });
});

it('is off unless the flag is exactly 1: no choice is scored or kept, and neither seen nor opened is stored', async () => {
  expect(lineLandingAvailable({})).toBe(false);
  expect(lineLandingAvailable({ WAKA_LINE_LANDING: 'true' })).toBe(false);
  expect(lineLandingAvailable({ WAKA_LINE_LANDING: '1' })).toBe(true);

  vi.stubEnv('WAKA_LINE_LANDING', undefined);
  const who = await teacher();
  await past(who, 'question', 'true', 8); await past(who, 'hypothesis', 'not_true', 8);
  const scored = vi.fn(shadowChoice);
  expect((await refresh(who, provider(who), { shadowChoice: scored })).result.status).toBe('versioned');
  expect((await served(who))[0]!.body).toBe(THOUGHT);
  expect(scored, 'it was worked out while off').not.toHaveBeenCalled();
  expect(await choices(who)).toHaveLength(0);

  /* A row from while it was on: turned off again, nothing more is added to it. */
  vi.stubEnv('WAKA_LINE_LANDING', '1');
  await refresh(who, provider(who, THOUGHT_AGAIN));
  expect(await choices(who)).toHaveLength(1);
  /* Reading home leaves a receipt, and a receipt needs a session that exists. */
  const [session] = await t.sql`INSERT INTO sessions(profile_id,token_hash,expires_at) VALUES (${who.profileId},${'a'.repeat(64)},now()+interval '1 day') RETURNING id`;
  const app = door(who, { sessionId: session!.id as string }), entry = (await served(who))[0]!;
  expect(((await (await app.request('/')).json()) as { topOfMind: object }).topOfMind).toHaveProperty('lineReports', true);
  vi.stubEnv('WAKA_LINE_LANDING', undefined);
  expect(((await (await app.request('/')).json()) as { topOfMind: object }).topOfMind, 'the page would send').not.toHaveProperty('lineReports');
  for (const act of ['seen', 'opened']) {
    const response = await app.request(`/entries/${entry.id}/met`, { method: 'POST', body: JSON.stringify({ act }), headers: { 'content-type': 'application/json' } });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Line reports are not available' });
  }
  expect((await choices(who))[0]).toMatchObject({ seen_at: null, opened_at: null });
});

it('the door takes the person\'s own report and nobody else\'s, and moves no reading', async () => {
  const [me, other] = [await teacher(), await teacher()];
  await refresh(me);
  const entry = (await served(me))[0]!;
  const as = (who: Person, extra: Partial<AuthenticatedSession> = {}, type: 'human' | 'agent' = 'human') => {
    const app = door(who, extra, type);
    return (body: unknown, id = entry.id) => app.request(`/entries/${id}/met`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
  };
  const revision = async () => (await getLiveTopOfMind(t.db as never, { profileId: me.profileId }))!.generationRevision;
  const before = await revision();
  expect((await as(me)({ act: 'read aloud' })).status).toBe(400);
  expect((await as(me)({ act: 'seen' }, 'not-an-id')).status).toBe(400);
  for (const call of [as(other), as(me, {}, 'agent'), as(me, { keyScoped: true } as never), as(me, { guest: true } as never)]) expect(await (await call({ act: 'seen' })).json()).toEqual({ kept: false });
  expect((await choices(me))[0]!.seen_at).toBeNull();
  expect(await (await as(me)({ act: 'opened' })).json()).toEqual({ kept: true });
  expect((await choices(me))[0]!.seen_at, 'opened is also seen').not.toBeNull();
  expect(await revision(), 'a reading being written would have been thrown away').toBe(before);
});

it('is held to one person by the database, and goes with the account', async () => {
  const [me, other] = [await teacher(), await teacher()];
  await refresh(me); await refresh(other);
  const [mine] = await choices(me), [theirs] = await choices(other);
  await t.sql`DELETE FROM home_line_choices WHERE id=${mine!.id}`;
  const store = (profile: string, reading: string, entry: string, candidates = '[{"type":"question","move":"question","ground":null,"score":null}]') => t.sql`
    INSERT INTO home_line_choices(profile_id,top_of_mind_id,entry_id,candidates,shadow_pick,rule,reactions_read) VALUES (${profile},${reading},${entry},${candidates}::text::jsonb,0,'x',0)`;
  await expect(store(other.profileId, mine!.top_of_mind_id, mine!.entry_id)).rejects.toThrow('home_line_choices_reading_fk');
  await expect(store(me.profileId, mine!.top_of_mind_id, theirs!.entry_id)).rejects.toThrow(/home_line_choices_entry/);
  await expect(store(me.profileId, mine!.top_of_mind_id, mine!.entry_id, '[]')).rejects.toThrow('home_line_choices_shape');
  await store(me.profileId, mine!.top_of_mind_id, mine!.entry_id);
  await eraseAccount(me.accountId, { db: t.db as never });
  expect(await choices(me)).toHaveLength(0);
  expect(await choices(other)).toHaveLength(1);
});

it('the report sets the two orders side by side from what came later, without a word of anyone\'s', async () => {
  const [me, other] = [await teacher(), await teacher()];
  await past(me, 'question', 'true', 8); await past(me, 'hypothesis', 'not_true', 8);
  await refresh(me); await refresh(other);
  await createFeedbackForProfile(t.db as never, { profileId: me.profileId, targetType: 'top_of_mind_entry', targetId: (await served(me))[0]!.id, value: 'not_true' });
  /* The reading just written is numbered 1 like the first of the past: both are read. */
  expect((await t.sql`SELECT count(*)::int AS n FROM top_of_minds WHERE profile_id=${me.profileId} AND version=1`)[0]!.n).toBe(2);
  expect(await loadPastHomeLines(t.db as never, me.profileId, new Date(Date.now() + 1000))).toHaveLength(17);
  const report = await readLandingReport(t.db as never, new Date(Date.now() + 1000));
  expect(report).toMatchObject({ choices: 2, oneLine: 0, noOutcome: 1, comparison: { agreed: { lines: 0 }, differed: { lines: 1, landed: 0, nos: 1 }, mayTurnOn: false } });
});
