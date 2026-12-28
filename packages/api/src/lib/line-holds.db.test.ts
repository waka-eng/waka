/** THE LINE HOLDS WHEN THEY SAY YES, AND MOVES WHEN THEY MOVE IT
 * (founder, 2026-12-26: "the world never moves unless the user moved it";
 * "fading never deletes"; a person who says "yes, that's me" and then
 * watches the line get replaced has been punished for the best answer they
 * can give). Found by the whole journey's walk; each case here is one of
 * its findings, on real rows.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider, with recorded
 * replies, so what the writer is told and what it answers are known; and
 * the read of the saves' vectors, with unit vectors at chosen angles, so
 * which pairs are close is known without an embedding space. The answers
 * are real rows written through the real doors (the feedback writer, the
 * entry's dismiss, the delete and leave-out routes with a fixed session),
 * and selection, the pair, the gates and the versioned write run on real
 * disposable SQL. No live model is called, so nothing here shows what a
 * live writer does with a held line. */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { approveReadingReview } from '../../test/helpers/top-of-mind-review.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createFeedbackForProfile } from '../routes/feedback.js';
import { createInspirationRelevanceRoutes } from '../routes/inspiration-relevance.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { getLiveTopOfMind, updateLiveEntry } from '../routes/top-of-mind.js';
import { COLLISION_HOLD_MAX_DAYS } from './lead-collision.js';
import { getDb } from './db.js';
import { liveLeadStandsOn } from './live-lead.js';
import type { AuthEnv } from './middleware.js';
import type { ModelProvider, TopOfMindJudgeInput, TopOfMindJudgeResult, TopOfMindSynthesisInput, TopOfMindSynthesisResult } from './model-provider.js';
import { acceptedLeadHold, paraphrasesRefusedLine, ACCEPTED_LEAD_HOLD_MAX_DAYS, ANSWER_WINDOW_DAYS } from './person-answers.js';
import { TOP_OF_MIND_MAX_MODEL_CALLS } from './top-of-mind-harness.js';
import { refreshTopOfMindForProfile, TopOfMindPublicationError } from './top-of-mind-synthesis.js';

let t: TestDatabase;
const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-01T09:00:00Z');
const later = (days: number, minutes = 0) => new Date(now.getTime() + days * DAY + minutes * 60_000);

beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(process.env.DB_CONNECTION_URL!);
  url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
  process.env.WAKA_BACKGROUND_JOB_AUTODRAIN = '0';
});
afterAll(async () => { await getDb().$client.end(); await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); });

interface Person { profileId: string; accountId: string; saves: Record<string, string>; signals: Record<string, string> }
let sequence = 0;
/** One person: a teacher with three threads of three saves each. */
async function teacher(): Promise<Person> {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`holds-${sequence++}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account.id},'human','Teacher','en-US') RETURNING id`;
  const who: Person = { profileId: profile.id as string, accountId: account.id as string, saves: {}, signals: {} };
  const addSave = async (key: string, date: string, text: string) => {
    const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,kind,created_at) VALUES (${who.profileId},${text},'note',${`${date}T09:00:00Z`}) RETURNING id`;
    who.saves[key] = row.id as string;
  };
  const addSignal = async (key: string, statement: string, keys: string[]) => {
    const [row] = await t.sql`INSERT INTO signals(profile_id,statement,confidence) VALUES (${who.profileId},${statement},80) RETURNING id`;
    for (const save of keys) await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${who.profileId},${who.profileId},${row.id},${who.saves[save]})`;
    await t.sql`UPDATE signals SET status='active' WHERE id=${row.id}`;
    who.signals[key] = row.id as string;
  };
  await addSave('rubric', '2026-07-01', "Wrote show, don't tell on every rubric again tonight. Twenty-eight essays.");
  await addSave('class1', '2026-07-02', 'Graded essays until midnight. The thesis statements are getting sharper.');
  await addSave('class2', '2026-07-03', 'A student asked if grading is boring. Not when the thesis lands.');
  await addSave('home', '2026-11-02', "Dinner at my parents'. Nobody says anything out loud. Dad refills my glass.");
  await addSave('leftovers', '2026-08-14', 'Mom packed leftovers without asking whether I wanted them.');
  await addSave('sunday', '2026-10-04', 'Sunday lunch at the grandparents. Dishes passed hand to hand, not a word about the week.');
  await addSave('run1', '2026-08-20', 'Ran ten kilometres before school. Legs heavy, head clear.');
  await addSave('run2', '2026-09-01', 'Long run along the river, new shoes.');
  await addSave('run3', '2026-09-15', 'Rain run. Nobody else on the trail.');
  await addSignal('teach', 'Attention to how essays are graded.', ['rubric', 'class1', 'class2']);
  await addSignal('family', 'Attention to how his family shows care.', ['home', 'leftovers', 'sunday']);
  await addSignal('run', 'Running as the clear part of the day.', ['run1', 'run2', 'run3']);
  await t.sql`UPDATE signal_evidence e SET material_revision=v.personal_revision FROM inspiration_revisions v
    WHERE v.profile_id=e.owner_profile_id AND v.inspiration_id=e.inspiration_id AND e.profile_id=${who.profileId}`;
  return who;
}

const at = (degrees: number) => [Math.cos(degrees * Math.PI / 180), Math.sin(degrees * Math.PI / 180)];
/** Three pairs qualify, best first: rubric + home (43 degrees, mid band), rubric + run1 (50), rubric + sunday (52). */
const ANGLES: Record<string, number> = { rubric: 0, home: 43, run1: -50, sunday: 52, class1: 180, class2: 181, leftovers: 182, run2: 120, run3: 121 };
/** Only rubric meets home: once that pair is said, no pair qualifies. */
const ONE_PAIR = { ...ANGLES, run1: 122 };
const vectorsFor = (who: Person, angles: Record<string, number>) => vi.fn(async (_db: unknown, _profile: string, _policy: unknown, ids: readonly string[]) =>
  new Map(Object.entries(angles).flatMap(([key, degrees]) => ids.includes(who.saves[key]!) ? [[who.saves[key]!, at(degrees)] as const] : [])));

const HOME_LEAD = 'The rubric asks every essay for what dad already does with a glass.';
const HOME_AGAIN = "Dad's glass already does what your rubric asks of every essay.";
const RUN_LEAD = 'The rubric wants on paper what ten kilometres before school leave clear.';
const NEW_LEAD = 'Twenty-eight essays wait while Sunday dishes pass hand to hand.';
const scores = (n: number) => ({ next: n, stance: n, new: n, matters: n, evidenced: n, clear: n });
type Write = (input: TopOfMindSynthesisInput) => string | string[];
function recordedProvider(who: Person, write: Write) {
  const synthesizeTopOfMind = vi.fn(async (input: TopOfMindSynthesisInput): Promise<TopOfMindSynthesisResult> => ({ entries: [write(input)].flat().map(body => ({ type: 'pattern' as const, body,
    citedSignalIds: [who.signals.teach!, body === HOME_LEAD || body === HOME_AGAIN ? who.signals.family! : who.signals.run!] })) }));
  const reviewTopOfMind = vi.fn((input: Parameters<ModelProvider['reviewTopOfMind']>[0]) => approveReadingReview(input));
  const judgeTopOfMindCandidates = vi.fn(async (input: TopOfMindJudgeInput): Promise<TopOfMindJudgeResult> => ({
    candidates: input.candidates.map((_, index) => ({ index, scores: scores(4), inventsFacts: false, reasons: [] })) }));
  return { synthesizeTopOfMind, reviewTopOfMind, judgeTopOfMindCandidates };
}
/** Writes the lead that fits whichever pair code chose, after any entry it was told to keep word for word. */
const fitting = (who: Person): Write => input => [...input.lockedEntries.map(entry => entry.body),
  input.collision?.saves.some(row => row.id === who.saves.run1) ? RUN_LEAD : HOME_LEAD];
const refresh = (who: Person, provider: ReturnType<typeof recordedProvider>, when = now, angles = ANGLES, reason: 'manual' | 'signals_changed' = 'manual') =>
  refreshTopOfMindForProfile({ profileId: who.profileId, reason }, { db: t.db as never, modelProvider: provider as unknown as ModelProvider, now: when,
    distantGroups: false, collisionVectors: vectorsFor(who, angles) as never });
const assessment = (info: ReturnType<typeof vi.spyOn>) => JSON.parse((info.mock.calls as unknown[][]).filter(call => call[0] === '[top-of-mind] publication assessment').at(-1)![1] as string);
const visible = (who: Person) => t.sql`SELECT e.id, e.body, e.ground_save_ids, e.locked_at FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id
  WHERE a.profile_id=${who.profileId} AND a.status='live' AND e.dismissed_at IS NULL ORDER BY e.sort_order`;
const liveLead = async (who: Person) => (await visible(who))[0];
const jobs = (who: Person) => t.sql`SELECT payload->>'reason' AS reason FROM background_jobs WHERE profile_id=${who.profileId} AND type='refresh_top_of_mind'`;
const lastWrite = (provider: ReturnType<typeof recordedProvider>) => provider.synthesizeTopOfMind.mock.calls.at(-1)![0];
const verdict = async (who: Person, entryId: string, value: 'true' | 'partly' | 'not_true', when: Date, correctionText?: string) => {
  const row = await createFeedbackForProfile(t.db as never, { profileId: who.profileId, targetType: 'top_of_mind_entry', targetId: entryId, value, ...(correctionText ? { correctionText } : {}) });
  await t.sql`UPDATE feedback SET created_at=${when.toISOString()} WHERE id=${row!.id}`;
};
async function quiet<T>(run: (info: ReturnType<typeof vi.spyOn>) => Promise<T>): Promise<T> {
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try { return await run(info); } finally { info.mockRestore(); warn.mockRestore(); }
}
/** The person's own session on the real routes. */
function routes(who: Person) {
  const app = new Hono<AuthEnv>();
  const authMiddleware = async (c: { set: (key: 'session', value: never) => void }, next: () => Promise<void>) => {
    c.set('session', { sessionId: randomUUID(), account: { id: who.accountId, email: 'teacher@example.test' },
      profile: { id: who.profileId, accountId: who.accountId, type: 'human', name: 'Teacher', preferredLocale: 'en-US' } } as never);
    await next();
  };
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware: authMiddleware as never }));
  app.route('/api/inspiration-relevance', createInspirationRelevanceRoutes({ getDatabase: () => t.db as never, wake: async () => {}, authMiddleware: authMiddleware as never }));
  return app;
}
const leaveOut = async (who: Person, id: string) => {
  const app = routes(who);
  const { item } = await (await app.request(`/api/inspiration-relevance/${id}`)).json() as { item: { sourceRevision: string; reviewVersion: number } };
  const response = await app.request(`/api/inspiration-relevance/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ requestId: randomUUID(), sourceRevision: item.sourceRevision, reviewVersion: item.reviewVersion, choice: 'not_relevant' }) });
  expect(response.status).toBe(200);
};
const remove = async (who: Person, id: string) => expect((await routes(who).request(`/api/inspirations/${id}`, { method: 'DELETE' })).status).toBe(200);

it('the rule, pure: a yes holds; a missing save, lost support or the maximum age lets go; no yes is no hold', () => {
  const lead = { body: 'A line.', groundSaveIds: ['a', 'b'], standingSaveIds: new Set(['a', 'b']), supported: true };
  const yes = { affirmed: [{ body: 'a  LINE', at: now }] };
  expect(acceptedLeadHold(lead, yes, later(1))).toEqual({ status: 'held', days: 1, maxDays: ACCEPTED_LEAD_HOLD_MAX_DAYS });
  expect(acceptedLeadHold(lead, yes, later(ACCEPTED_LEAD_HOLD_MAX_DAYS, -1))).toMatchObject({ status: 'held' });
  expect(acceptedLeadHold(lead, yes, later(ACCEPTED_LEAD_HOLD_MAX_DAYS))).toMatchObject({ status: 'released', reason: 'max_age' });
  expect(acceptedLeadHold({ ...lead, standingSaveIds: new Set(['a']) }, yes, later(1))).toMatchObject({ status: 'released', reason: 'ground_save_gone' });
  expect(acceptedLeadHold({ ...lead, supported: false }, yes, later(1))).toMatchObject({ status: 'released', reason: 'support_gone' });
  // A line written before pairs were stored has no stored saves: the yes still holds it.
  expect(acceptedLeadHold({ ...lead, groundSaveIds: [] }, yes, later(1))).toMatchObject({ status: 'held' });
  expect(acceptedLeadHold(lead, { affirmed: [] }, later(1))).toBeNull();
  expect(acceptedLeadHold(lead, { affirmed: [{ body: 'Another line.', at: now }] }, later(1))).toBeNull();
  expect(acceptedLeadHold(null, yes, later(1))).toBeNull();
  // An accepted lead holds longer than an unanswered one, and inside the span a yes is read in.
  expect(ACCEPTED_LEAD_HOLD_MAX_DAYS).toBeGreaterThan(COLLISION_HOLD_MAX_DAYS);
  expect(ACCEPTED_LEAD_HOLD_MAX_DAYS).toBeLessThan(ANSWER_WINDOW_DAYS);
});

it('2. unanswered, the next refresh replaces the lead; after a yes it stands, first, and the run writes under it', async () => {
  // The control: nobody answered, so the line they asked to read again is replaced.
  const other = await teacher();
  const control = recordedProvider(other, fitting(other));
  await quiet(async info => {
    await refresh(other, control);
    expect((await liveLead(other))!.body).toBe(HOME_LEAD);
    await refresh(other, control, later(1));
    expect((await visible(other)).map(row => row.body)).toEqual([RUN_LEAD]);
    expect(assessment(info).leadHold).toBeNull();
  });

  const me = await teacher();
  const provider = recordedProvider(me, fitting(me));
  await quiet(async info => {
    await refresh(me, provider);
    const lead = (await liveLead(me))!;
    expect(lead.body).toBe(HOME_LEAD);
    await verdict(me, lead.id as string, 'true', later(0, 1));
    // The yes asks for nothing now: it joins the day's refresh.
    expect(await jobs(me)).toEqual([{ reason: 'signals_changed' }]);

    // Even a refresh they ask for does not replace it.
    await refresh(me, provider, later(1));
    const logged = assessment(info);
    expect(logged.leadHold).toEqual({ status: 'held', days: 0, maxDays: ACCEPTED_LEAD_HOLD_MAX_DAYS });
    const after = await visible(me);
    expect(after.map(row => row.body)).toEqual([HOME_LEAD, RUN_LEAD]);
    // The held line keeps the saves it was written from; nothing was stamped on it; the new line has its own pair.
    expect(after[0]).toMatchObject({ ground_save_ids: [me.saves.rubric, me.saves.home], locked_at: null });
    expect(after[1]!.ground_save_ids).toEqual([me.saves.rubric, me.saves.run1]);
    expect(logged.leadPair).toMatchObject({ status: 'chosen', saveIds: [me.saves.rubric, me.saves.run1] });
    // The writer was told to keep it word for word, and no gate judged it again.
    expect(lastWrite(provider).lockedEntries.map(entry => entry.body)).toEqual([HOME_LEAD]);
    expect(logged.rejected).toEqual({});
    expect(logged.modelCalls.total).toBeLessThanOrEqual(TOP_OF_MIND_MAX_MODEL_CALLS);
    // What home is served: the same sentence, over the same two saves.
    const served = (await getLiveTopOfMind(t.db as never, { profileId: me.profileId }))!.entries[0]!;
    expect(served.body).toBe(HOME_LEAD);
    expect(served.groundSaves.map(row => row.inspirationId).sort()).toEqual([me.saves.rubric, me.saves.home].sort());

    // And again, on the day's own refresh, days later (the versions are dated to the test's clock for the day's floor).
    await t.sql`UPDATE top_of_minds SET created_at=${later(1).toISOString()} WHERE profile_id=${me.profileId}`;
    await refresh(me, provider, later(ACCEPTED_LEAD_HOLD_MAX_DAYS - 1), ANGLES, 'signals_changed');
    expect((await liveLead(me))!.body).toBe(HOME_LEAD);
    expect(assessment(info).leadHold).toMatchObject({ status: 'held' });
    // Day counts and labels only reach the log.
    expect(JSON.stringify(info.mock.calls)).not.toContain('rubric asks');
  });
});

it('2c. the hold ends at its maximum age, counted from the yes', async () => {
  const me = await teacher();
  const provider = recordedProvider(me, fitting(me));
  await quiet(async info => {
    await refresh(me, provider);
    await verdict(me, (await liveLead(me))!.id as string, 'true', later(0, 1));
    await refresh(me, provider, later(ACCEPTED_LEAD_HOLD_MAX_DAYS, 2));
    expect(assessment(info).leadHold).toMatchObject({ status: 'released', reason: 'max_age', maxDays: ACCEPTED_LEAD_HOLD_MAX_DAYS });
    expect((await visible(me)).map(row => row.body)).toEqual([RUN_LEAD]);
  });
});

it('2b. answering it again ends the hold: a correction rewrites it with their words, a no rewrites it, a dismissal keeps the row', async () => {
  for (const answer of ['corrected', 'no', 'dismissed'] as const) {
    const me = await teacher();
    const provider = recordedProvider(me, fitting(me));
    await quiet(async info => {
      await refresh(me, provider);
      const lead = (await liveLead(me))!;
      await verdict(me, lead.id as string, 'true', later(0, 1));
      if (answer === 'corrected') await verdict(me, lead.id as string, 'partly', later(0, 2), 'closer: it is what nobody says out loud');
      if (answer === 'no') await verdict(me, lead.id as string, 'not_true', later(0, 2));
      if (answer === 'dismissed') await updateLiveEntry(t.db as never, { profileId: me.profileId, entryId: lead.id as string, patch: { dismissedAt: later(0, 2) } });
      await refresh(me, provider, later(1));
      expect(assessment(info).leadHold, answer).toBeNull();
      expect((await visible(me)).map(row => row.body), answer).toEqual([RUN_LEAD]);
      if (answer === 'corrected') expect(lastWrite(provider).answers?.corrections).toEqual([{ before: HOME_LEAD, after: 'closer: it is what nobody says out loud' }]);
      else expect(lastWrite(provider).answers?.refused).toEqual([HOME_LEAD]);
      // Fading never deletes: the dismissed line is still on a row of the live reading.
      if (answer === 'dismissed') expect(await t.sql`SELECT 1 FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id
        WHERE a.profile_id=${me.profileId} AND a.status='live' AND e.body=${HOME_LEAD} AND e.dismissed_at IS NOT NULL`).toHaveLength(1);
    });
  }
});

it('3. dismissing the lead asks for the next line now; another honest line is written, and the dismissed one is kept and never said again', async () => {
  const me = await teacher();
  // A writer that says the dismissed line again in other words before it says anything else.
  const provider = recordedProvider(me, input => input.revision ? RUN_LEAD : (input.answers?.refused.length ? HOME_AGAIN : fitting(me)(input)));
  await quiet(async info => {
    await refresh(me, provider);
    const lead = (await liveLead(me))!;
    expect(await jobs(me)).toEqual([]);
    await updateLiveEntry(t.db as never, { profileId: me.profileId, entryId: lead.id as string, patch: { dismissedAt: later(0, 1) } });
    // The same refresh "not quite" asks for, queued with the dismissal.
    expect(await jobs(me)).toEqual([{ reason: 'manual' }]);
    expect(await liveLead(me), 'home says nothing until the refresh lands').toBeUndefined();

    await refresh(me, provider, later(0, 2));
    const logged = assessment(info);
    expect(logged.rejected).toMatchObject({ checks_refused_line: expect.any(Number) });
    expect(logged.modelCalls.total).toBeLessThanOrEqual(TOP_OF_MIND_MAX_MODEL_CALLS);
    const next = (await liveLead(me))!;
    expect(next.body).toBe(RUN_LEAD);
    expect(paraphrasesRefusedLine(next.body as string, [HOME_LEAD])).toBe(false);
    expect(await t.sql`SELECT 1 FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id
      WHERE a.profile_id=${me.profileId} AND a.status='live' AND e.body=${HOME_LEAD} AND e.dismissed_at IS NOT NULL`).toHaveLength(1);
  });
});

it('3b. when no other line can be written honestly, home says nothing rather than the refused line in other words, and nothing has failed', async () => {
  const me = await teacher();
  // The only pair is the one under the dismissed line, and the writer can only say that line again.
  const provider = recordedProvider(me, input => input.answers?.refused.length ? HOME_AGAIN : HOME_LEAD);
  await quiet(async info => {
    await refresh(me, provider, now, ONE_PAIR);
    const lead = (await liveLead(me))!;
    await updateLiveEntry(t.db as never, { profileId: me.profileId, entryId: lead.id as string, patch: { dismissedAt: later(0, 1) } });
    /* That nothing better came is an answer, so the run ends: thrown, it was run twice more and left a failed job (2026-12-28). */
    expect(await refresh(me, provider, later(0, 2), ONE_PAIR)).toMatchObject({ status: 'versioned', reason: 'no_change' });
    const logged = assessment(info);
    expect(logged).toMatchObject({ acceptedEntries: 0, canPublish: true });
    expect(logged.rejected).toMatchObject({ checks_refused_line: expect.any(Number) });
    expect(logged.modelCalls.total).toBeLessThanOrEqual(TOP_OF_MIND_MAX_MODEL_CALLS);
    // Nothing is served; the dismissed line is still stored.
    expect(await visible(me)).toEqual([]);
    expect((await getLiveTopOfMind(t.db as never, { profileId: me.profileId }))?.entries ?? []).toEqual([]);
    expect(await t.sql`SELECT 1 FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id
      WHERE a.profile_id=${me.profileId} AND a.status='live' AND e.body=${HOME_LEAD} AND e.dismissed_at IS NOT NULL`).toHaveLength(1);
  });
});

it('3c. dismissing a line under the lead asks for nothing', async () => {
  const me = await teacher();
  const provider = recordedProvider(me, fitting(me));
  await quiet(async () => {
    await refresh(me, provider);
    await verdict(me, (await liveLead(me))!.id as string, 'true', later(0, 1));
    await refresh(me, provider, later(1));
    await t.sql`DELETE FROM background_jobs WHERE profile_id=${me.profileId}`;
    const [, under] = await visible(me);
    await updateLiveEntry(t.db as never, { profileId: me.profileId, entryId: under!.id as string, patch: { dismissedAt: later(1, 1) } });
    expect(await jobs(me)).toEqual([]);
    expect((await liveLead(me))!.body).toBe(HOME_LEAD);
  });
});

it.each(['left out of memory', 'deleted'] as const)('4. a save under the lead is %s: the refresh is asked for now, a held lead lets go, and the stale line is not carried', async (act) => {
  const me = await teacher();
  const provider = recordedProvider(me, fitting(me));
  await quiet(async info => {
    await refresh(me, provider);
    const lead = (await liveLead(me))!;
    await verdict(me, lead.id as string, 'true', later(0, 1));
    await t.sql`DELETE FROM background_jobs WHERE profile_id=${me.profileId}`;
    expect(await liveLeadStandsOn(t.db as never, me.profileId, me.saves.home!)).toBe(true);
    expect(await liveLeadStandsOn(t.db as never, me.profileId, me.saves.run2!)).toBe(false);

    // A save the line was NOT written from joins the day's refresh, as before.
    await (act === 'deleted' ? remove : leaveOut)(me, me.saves.run2!);
    expect(await jobs(me)).toEqual([{ reason: 'signals_changed' }]);
    await t.sql`DELETE FROM background_jobs WHERE profile_id=${me.profileId}`;

    // A save it WAS written from: now.
    await (act === 'deleted' ? remove : leaveOut)(me, me.saves.home!);
    expect(await jobs(me)).toEqual([{ reason: 'manual' }]);
    // Until the refresh lands, what is served under the line is only what still stands.
    const before = (await getLiveTopOfMind(t.db as never, { profileId: me.profileId }))!.entries[0]!;
    expect(before.groundSaves.map(row => row.inspirationId)).not.toContain(me.saves.home);

    await refresh(me, provider, later(1));
    const logged = assessment(info);
    expect(logged.leadHold).toMatchObject({ status: 'released', reason: 'ground_save_gone' });
    const after = await visible(me);
    expect(after.map(row => row.body)).toEqual([RUN_LEAD]);
    expect(after[0]!.ground_save_ids).toEqual([me.saves.rubric, me.saves.run1]);
    expect(JSON.stringify(after)).not.toContain(me.saves.home);
  });
});

it('4b. with no other pair, a lead whose save is gone is still not held by the pair gate, and is not carried forward', async () => {
  const me = await teacher();
  // After the save is gone no pair qualifies, and this writer has nothing else to say.
  const provider = recordedProvider(me, () => HOME_LEAD);
  await quiet(async info => {
    await refresh(me, provider, now, ONE_PAIR);
    await remove(me, me.saves.home!);
    await refresh(me, provider, later(1), ONE_PAIR).catch(error => { if (!(error instanceof TopOfMindPublicationError)) throw error; });
    expect(assessment(info).leadPair.held).toBe(false);
    expect((await visible(me)).map(row => row.body)).not.toContain(HOME_LEAD);
  });
});

it('5. a lead already said lately, word for word, is refused in code and repaired by the one retry', async () => {
  const me = await teacher();
  let repeat = false;
  const provider = recordedProvider(me, input => repeat && !input.revision ? HOME_LEAD : repeat ? NEW_LEAD : fitting(me)(input));
  await quiet(async info => {
    await refresh(me, provider);
    await refresh(me, provider, later(1));
    // HOME_LEAD was said, then replaced: it is an earlier lead now, neither refused nor standing.
    expect((await visible(me)).map(row => row.body)).toEqual([RUN_LEAD]);
    repeat = true;
    await refresh(me, provider, later(2));
    const logged = assessment(info);
    expect(logged.rejected).toMatchObject({ checks_already_said: expect.any(Number) });
    expect(logged.modelCalls.retry).toBe(1);
    expect(logged.modelCalls.total).toBeLessThanOrEqual(TOP_OF_MIND_MAX_MODEL_CALLS);
    expect((await liveLead(me))!.body).toBe(NEW_LEAD);
    // The retry was told why, in a controlled sentence that carries none of the person's words.
    expect(lastWrite(provider).revision?.reasons.join(' ')).toContain('already said to this person');
  });
});

it('5b. the words standing now may be returned unchanged, and a held lead is never refused as a repeat', async () => {
  const me = await teacher();
  const provider = recordedProvider(me, fitting(me));
  await quiet(async info => {
    await refresh(me, provider);
    await verdict(me, (await liveLead(me))!.id as string, 'true', later(0, 1));
    // The writer returns the held line (it is in `lockedEntries`) on every later run.
    await refresh(me, provider, later(1));
    await refresh(me, provider, later(2));
    expect(assessment(info).rejected).not.toHaveProperty('checks_already_said');
    expect((await liveLead(me))!.body).toBe(HOME_LEAD);
  });
});
