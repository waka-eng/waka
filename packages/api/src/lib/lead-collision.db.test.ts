/** THE LEAD IS WRITTEN FROM A PAIR CODE CHOSE, through a real refresh
 * (founder, 2026-12-26: "idk why we're having such a hard time making
 * wow-inducing top of minds").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider, with recorded
 * replies, so what the writer is shown and what it answers are
 * deterministic; and, in the refresh tests, the read of the saves' vectors,
 * with plain unit vectors at chosen angles, so the closeness of each pair is
 * known exactly without an embedding space. The last tests read real
 * `inspiration_embeddings` rows through the real loader, mocking nothing. Selection, the choice of the pair, the gates, the code
 * check, the versioned write, the stored column and the served reading all
 * run on real disposable SQL. No live model is called. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { approveReadingReview } from '../../test/helpers/top-of-mind-review.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { getLiveTopOfMind } from '../routes/top-of-mind.js';
import { refreshTopOfMindForProfile, TopOfMindPublicationError } from './top-of-mind-synthesis.js';
import { TOP_OF_MIND_MAX_MODEL_CALLS } from './top-of-mind-harness.js';
import { COLLISION_HOLD_MAX_DAYS, loadCollisionVectors } from './lead-collision.js';
import { readEmbeddingIndexPolicy } from './embedding-index-coordination.js';
import { EMBEDDING_2_SPACE } from './embedding-2-space.js';
import { enableFixtureEmbedding2 } from '../../test/helpers/embedding2.js';
import type { ModelProvider, TopOfMindJudgeInput, TopOfMindJudgeResult, TopOfMindSynthesisInput, TopOfMindSynthesisResult } from './model-provider.js';

let t: TestDatabase;
let profileId: string;
const saves: Record<string, string> = {};
const signals: Record<string, string> = {};
const now = new Date('2026-12-01T09:00:00Z');

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });

const addSave = async (key: string, date: string, text: string) => {
  const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,kind,created_at) VALUES (${profileId},${text},'note',${`${date}T09:00:00Z`}) RETURNING id`;
  saves[key] = row.id as string;
};
const addSignal = async (key: string, statement: string, keys: string[]) => {
  const [row] = await t.sql`INSERT INTO signals(profile_id,statement,confidence) VALUES (${profileId},${statement},80) RETURNING id`;
  for (const save of keys) await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profileId},${profileId},${row.id},${saves[save]})`;
  await t.sql`UPDATE signals SET status='active' WHERE id=${row.id}`;
  signals[key] = row.id as string;
};
const current = () => t.sql`UPDATE signal_evidence e SET material_revision=v.personal_revision FROM inspiration_revisions v
  WHERE v.profile_id=e.owner_profile_id AND v.inspiration_id=e.inspiration_id AND e.profile_id=${profileId}`;

beforeEach(async () => {
  await t.truncateAll();
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES ('collide@example.test') RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account.id},'human','Teacher','en-US') RETURNING id`;
  profileId = profile.id as string;
  for (const key of Object.keys(saves)) delete saves[key];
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
  await current();
});

/** Unit vectors at chosen angles: the cosine of two saves is the cosine of
 * the angle between them. 43 degrees is the middle of the band (0.73); the
 * clusters a degree apart are near-duplicates; everything else is far. */
const at = (degrees: number) => [Math.cos(degrees * Math.PI / 180), Math.sin(degrees * Math.PI / 180)];
const FAR = { class1: 180, class2: 181, leftovers: 182, sunday: 183, run1: 270, run2: 271, run3: 272 };
const vectorsAt = (angles: Record<string, number>) => vi.fn(async (_db: unknown, _profile: string, _policy: unknown, ids: readonly string[]) =>
  new Map(Object.entries(angles).flatMap(([key, degrees]) => ids.includes(saves[key]!) ? [[saves[key]!, at(degrees)] as const] : [])));
const RUBRIC_MEETS_HOME = { ...FAR, rubric: 0, home: 43 };

const scores = (n: number) => ({ next: n, stance: n, new: n, matters: n, evidenced: n, clear: n });
const GOOD = 'The rubric asks every essay for what dad already does with a glass.';
const THEME = 'You care about how people express what matters to them.';
function recordedProvider(lead: (input: TopOfMindSynthesisInput) => string = () => GOOD) {
  /* The model cites the wrong signal on purpose: the citations are code's. */
  const synthesizeTopOfMind = vi.fn(async (input: TopOfMindSynthesisInput): Promise<TopOfMindSynthesisResult> => ({ entries: [{ type: 'pattern' as const, body: lead(input),
    citedSignalIds: [input.signals.find(row => row.id === signals.run)?.id ?? input.signals[0]!.id, input.signals[0]!.id] }] }));
  const reviewTopOfMind = vi.fn((input: Parameters<ModelProvider['reviewTopOfMind']>[0]) => approveReadingReview(input));
  const judgeTopOfMindCandidates = vi.fn(async (input: TopOfMindJudgeInput): Promise<TopOfMindJudgeResult> => ({
    candidates: input.candidates.map((_, index) => ({ index, scores: scores(4), inventsFacts: false, reasons: [] })) }));
  return { synthesizeTopOfMind, reviewTopOfMind, judgeTopOfMindCandidates };
}
const refresh = (provider: ReturnType<typeof recordedProvider>, angles: Record<string, number> | null, at = now) =>
  refreshTopOfMindForProfile({ profileId, reason: 'manual' }, { db: t.db as never, modelProvider: provider as unknown as ModelProvider, now: at,
    distantGroups: false, ...(angles ? { collisionVectors: vectorsAt(angles) as never } : {}) });
const assessment = (info: ReturnType<typeof vi.spyOn>) => JSON.parse((info.mock.calls as unknown[][]).filter(call => call[0] === '[top-of-mind] publication assessment').at(-1)![1] as string);
const liveLead = async () => (await t.sql`SELECT e.body, e.ground_save_ids FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id
  WHERE a.profile_id=${profileId} AND a.status='live' ORDER BY e.sort_order LIMIT 1`)[0];

it('chooses the pair before writing, writes from it, stores it, and serves exactly those saves under the line', async () => {
  const provider = recordedProvider();
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    expect((await refresh(provider, RUBRIC_MEETS_HOME)).entryCount).toBe(1);
    const first = provider.synthesizeTopOfMind.mock.calls[0]![0];
    // The writer is handed the chosen pair, earlier save first, with their own words.
    expect(first.collision!.saves.map(row => row.id)).toEqual([saves.rubric, saves.home]);
    expect(first.collision!.saves[0]!.material).toContain('every rubric again tonight');
    expect(first.collision!.saves[1]!.material).toContain('Dad refills my glass');
    expect(first.collision!.signalIds).toEqual([signals.teach, signals.family]);
    expect(first.collision!.hint).toBe('Attention to how essays are graded.');
    expect(first.collision!.alreadySaid).toEqual([]);
    // Both drafts are written from the same pair, and the judge reads both saves.
    expect(provider.synthesizeTopOfMind.mock.calls.every(([call]) => call.collision?.saves.length === 2)).toBe(true);
    expect(provider.judgeTopOfMindCandidates.mock.calls[0]![0].candidates[0]!.saveIds).toEqual([saves.rubric, saves.home]);
    expect(new Set(provider.judgeTopOfMindCandidates.mock.calls[0]![0].saves.map(row => row.id))).toEqual(new Set([saves.rubric, saves.home]));
    // SPEND: exactly what a first reading cost before, two drafts, one critique, one review.
    const logged = assessment(info);
    expect(logged.modelCalls).toMatchObject({ total: 4, limit: TOP_OF_MIND_MAX_MODEL_CALLS, candidate: 2, critique: 1, revise: 0, select: 0, review: 1, retry: 0 });
    expect(logged.leadPair).toMatchObject({ status: 'chosen', saveIds: [saves.rubric, saves.home], daysApart: 124, held: false });
    expect(JSON.stringify(info.mock.calls)).not.toContain('rubric again');
  } finally { info.mockRestore(); }
  // The citations are the pair's signals, whatever the model named.
  const cited = await t.sql`SELECT s.signal_id FROM top_of_mind_entry_signals s JOIN top_of_mind_entries e ON e.id=s.entry_id
    JOIN top_of_minds a ON a.id=e.top_of_mind_id WHERE a.profile_id=${profileId} AND a.status='live'`;
  expect(cited.map(row => row.signal_id).sort()).toEqual([signals.teach, signals.family].sort());
  // Stored, and served as stored: not the newest or quoted saves the serve-time choice would reach for.
  expect((await liveLead())!.ground_save_ids).toEqual([saves.rubric, saves.home]);
  const served = (await getLiveTopOfMind(t.db as never, { profileId }))!.entries[0]!;
  expect(served.body).toBe(GOOD);
  expect(served.groundSaves.map(save => save.inspirationId)).toEqual([saves.rubric, saves.home]);
});

/* A second line scored 4 beside two leads scored 2. It was put in the lead, the
   pair's own check refused it there, and the repair published a lead unread. */
it('says nothing when only a second line cleared the bar and it cannot stand for the pair', async () => {
  const provider = recordedProvider(input => input.angle === 'cross_context' ? GOOD : 'The rubric could ask one essay to refill a glass, as dad does.');
  const base = provider.synthesizeTopOfMind.getMockImplementation()!;
  const second = 'Maybe the long run along the river is where the next lesson gets planned.';
  provider.synthesizeTopOfMind.mockImplementation(async input => { const { entries } = await base(input); return { entries: [...entries, { ...entries[0]!, body: second, citedSignalIds: [signals.run!, signals.teach!] }] }; });
  provider.judgeTopOfMindCandidates.mockImplementation(async input => ({ candidates: input.candidates.map((row, index) => ({ index, scores: scores(row.body === second ? 4 : 2), inventsFacts: false, reasons: [] })) }));
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    await refresh(provider, RUBRIC_MEETS_HOME);
    expect(provider.judgeTopOfMindCandidates.mock.calls[0]![0].candidates.map(row => row.body)).toContain(second);
    expect(assessment(info).modelCalls).toMatchObject({ total: 3, retry: 0 });
  } finally { info.mockRestore(); }
  expect(await liveLead()).toBeUndefined();
});

it('repairs once a lead that carries no word from each save, telling the writer why', async () => {
  const provider = recordedProvider(input => input.revision ? GOOD : THEME);
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    expect((await refresh(provider, RUBRIC_MEETS_HOME)).entryCount).toBe(1);
    const repair = provider.synthesizeTopOfMind.mock.calls.find(([call]) => call.revision)![0];
    expect(repair.revision!.reasons.join(' ')).toContain('one concrete word or short phrase from EACH');
    expect(repair.collision!.saves.map(row => row.id)).toEqual([saves.rubric, saves.home]);
    const logged = assessment(info);
    expect(logged.modelCalls).toMatchObject({ candidate: 2, retry: 1 });
    expect(logged.modelCalls.total).toBeLessThanOrEqual(TOP_OF_MIND_MAX_MODEL_CALLS);
    expect(logged.rejected.checks_collision_detail).toBeGreaterThanOrEqual(1);
  } finally { info.mockRestore(); warn.mockRestore(); }
  expect(await liveLead()).toMatchObject({ body: GOOD, ground_save_ids: [saves.rubric, saves.home] });
});

it('keeps the current lead, with its saves, when the repair still carries nothing from the pair', async () => {
  const quiet = vi.spyOn(console, 'info').mockImplementation(() => {});
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    await refresh(recordedProvider(), RUBRIC_MEETS_HOME);
    // A new pair qualifies (home and sunday), but the writer only names a theme, twice.
    const themed = recordedProvider(() => THEME);
    await expect(refresh(themed, { ...RUBRIC_MEETS_HOME, sunday: 86 }, new Date(now.getTime() + 60_000))).rejects.toBeInstanceOf(TopOfMindPublicationError);
    expect(themed.synthesizeTopOfMind.mock.calls.at(-1)![0].revision).toBeDefined();
    expect(themed.synthesizeTopOfMind.mock.calls.length).toBeLessThanOrEqual(3);
  } finally { quiet.mockRestore(); warn.mockRestore(); }
  expect(await liveLead()).toMatchObject({ body: GOOD, ground_save_ids: [saves.rubric, saves.home] });
});

it('never lets a secondary entry step up when the lead fails the check', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const quiet = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    const provider = recordedProvider();
    provider.synthesizeTopOfMind.mockImplementation(async () => ({ entries: [
      { type: 'pattern' as const, body: THEME, citedSignalIds: [signals.teach!] },
      { type: 'pattern' as const, body: 'Running is where the essays and the river run stop following you.', citedSignalIds: [signals.teach!, signals.run!] }] }));
    await expect(refresh(provider, RUBRIC_MEETS_HOME)).rejects.toBeInstanceOf(TopOfMindPublicationError);
    expect(provider.judgeTopOfMindCandidates).not.toHaveBeenCalled();
  } finally { warn.mockRestore(); quiet.mockRestore(); }
  expect(await liveLead()).toBeUndefined();
});

it('never leaves a new person without a reading: with no pair in the band the first reading is written as before', async () => {
  const provider = recordedProvider(() => THEME);
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    // Vectors are there, but every pair is a near-duplicate or far apart in meaning.
    const result = await refresh(provider, { ...FAR, rubric: 0, home: 90 });
    expect(result).toMatchObject({ status: 'versioned', reason: 'initial', entryCount: 1 });
    expect(provider.synthesizeTopOfMind.mock.calls.length).toBe(2);
    expect(provider.synthesizeTopOfMind.mock.calls.every(([call]) => call.collision === undefined)).toBe(true);
    const logged = assessment(info);
    expect(logged.leadPair).toMatchObject({ status: 'none_first_wrote_as_before', reason: 'no_pair_in_band', held: false, measured: 9 });
    expect(logged.leadPair.tooClose + logged.leadPair.tooFar).toBe(36);
    expect(logged.modelCalls).toMatchObject({ total: 4, candidate: 2, critique: 1, review: 1 });
  } finally { info.mockRestore(); }
  // Written the old way: nothing stored, so the saves under it are the serve-time choice.
  expect(await liveLead()).toMatchObject({ body: THEME, ground_save_ids: null });
  expect((await getLiveTopOfMind(t.db as never, { profileId }))!.entries[0]!.groundSaves.length).toBeGreaterThanOrEqual(2);
});

it('holds a standing lead only while it is fresh: after seven days with no pair it is written as before', async () => {
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  const DAY = 24 * 60 * 60 * 1000;
  try {
    await refresh(recordedProvider(), RUBRIC_MEETS_HOME);
    // Versions are stamped by the database clock; set this one to the test's own "now".
    await t.sql`UPDATE top_of_minds SET created_at=${now.toISOString()} WHERE profile_id=${profileId}`;
    // Six days on, the only pair is the one already said: held, no writer called.
    const held = recordedProvider(() => THEME);
    expect(await refresh(held, RUBRIC_MEETS_HOME, new Date(now.getTime() + (COLLISION_HOLD_MAX_DAYS - 1) * DAY))).toMatchObject({ reason: 'no_change' });
    expect(held.synthesizeTopOfMind).not.toHaveBeenCalled();
    expect(assessment(info).leadPair).toMatchObject({ status: 'none', held: true });
    // A no-change pass does not make the reading younger. On day seven it is written as before.
    const stale = recordedProvider(() => 'Essays at midnight and the river run keep the same hour.');
    expect(await refresh(stale, RUBRIC_MEETS_HOME, new Date(now.getTime() + COLLISION_HOLD_MAX_DAYS * DAY))).toMatchObject({ reason: 'regenerated' });
    expect(stale.synthesizeTopOfMind.mock.calls.length).toBeGreaterThan(0);
    expect(stale.synthesizeTopOfMind.mock.calls.every(([call]) => call.collision === undefined)).toBe(true);
    expect(assessment(info).leadPair).toMatchObject({ status: 'none_stale_wrote_as_before', reason: 'already_said', held: false });
    expect(assessment(info).modelCalls.total).toBeLessThanOrEqual(TOP_OF_MIND_MAX_MODEL_CALLS);
    expect(await liveLead()).toMatchObject({ body: 'Essays at midnight and the river run keep the same hour.', ground_save_ids: null });
  } finally { info.mockRestore(); }
});

it('keeps the standing lead when the only pair was already said, and writes from a new pair when one arrives', async () => {
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    await refresh(recordedProvider(), RUBRIC_MEETS_HOME);
    // Same closeness as before: the one qualifying pair is the one the lead already stands on.
    const again = recordedProvider(() => 'A different sentence about the rubric and the glass.');
    const held = await refresh(again, RUBRIC_MEETS_HOME, new Date(now.getTime() + 60_000));
    expect(again.synthesizeTopOfMind).not.toHaveBeenCalled();
    expect(held).toMatchObject({ status: 'versioned', reason: 'no_change' });
    expect(assessment(info).leadPair).toMatchObject({ status: 'none', reason: 'already_said', alreadySaid: 1, held: true });
    // SPEND on a held lead: at most the one review of what stands, down from two drafts, a critique and a review.
    expect(assessment(info).modelCalls).toMatchObject({ candidate: 0, critique: 0, retry: 0 });
    expect(assessment(info).modelCalls.total).toBeLessThanOrEqual(1);
    expect(await liveLead()).toMatchObject({ body: GOOD, ground_save_ids: [saves.rubric, saves.home] });

    // Sunday lunch now sits close to the dinner: a new pair, though one of its saves was used.
    const next = recordedProvider(() => 'Sunday lunch passes dishes the way dad passes a glass at dinner.');
    await refresh(next, { ...RUBRIC_MEETS_HOME, sunday: 86 }, new Date(now.getTime() + 120_000));
    const call = next.synthesizeTopOfMind.mock.calls[0]![0];
    expect(call.collision!.saves.map(row => row.id)).toEqual([saves.sunday, saves.home]);
    expect(call.collision!.alreadySaid).toEqual([GOOD]);
    expect(await liveLead()).toMatchObject({ body: 'Sunday lunch passes dishes the way dad passes a glass at dinner.', ground_save_ids: [saves.sunday, saves.home] });
    expect((await getLiveTopOfMind(t.db as never, { profileId }))!.entries[0]!.groundSaves.map(save => save.inspirationId)).toEqual([saves.sunday, saves.home]);
  } finally { info.mockRestore(); }
});

it('writes as before when closeness cannot be measured or the choice is switched off', async () => {
  const quiet = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    const unmeasured = recordedProvider(() => THEME);
    expect((await refresh(unmeasured, {})).entryCount).toBe(1);
    expect(unmeasured.synthesizeTopOfMind.mock.calls.every(([call]) => call.collision === undefined)).toBe(true);
    expect(assessment(quiet).leadPair).toMatchObject({ status: 'unmeasured', held: false });
    expect((await liveLead())!.ground_save_ids).toBeNull();
    // Switched off, the pair is not even looked for, whatever the vectors say.
    const off = recordedProvider(() => THEME);
    await refreshTopOfMindForProfile({ profileId, reason: 'manual' }, { db: t.db as never, modelProvider: off as unknown as ModelProvider,
      now: new Date(now.getTime() + 60_000), distantGroups: false, collision: false, collisionVectors: vectorsAt(RUBRIC_MEETS_HOME) as never });
    expect(off.synthesizeTopOfMind.mock.calls.length).toBeGreaterThan(0);
    expect(off.synthesizeTopOfMind.mock.calls.every(([call]) => call.collision === undefined)).toBe(true);
    expect(assessment(quiet).leadPair).toBeNull();
  } finally { quiet.mockRestore(); }
});

it('drops a stored save that is deleted afterwards and falls back to the serve-time choice', async () => {
  const quiet = vi.spyOn(console, 'info').mockImplementation(() => {});
  try { await refresh(recordedProvider(), RUBRIC_MEETS_HOME); } finally { quiet.mockRestore(); }
  await t.sql`DELETE FROM inspirations WHERE id=${saves.home}`;
  const direct = await import('./ground-saves.js');
  const [entry] = await t.sql`SELECT e.id FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id WHERE a.profile_id=${profileId} AND a.status='live'`;
  const served = (await direct.loadGroundSaves(t.db as never, profileId, [{ id: entry.id as string, signalIds: [signals.teach!, signals.family!],
    storedSaveIds: [saves.rubric!, saves.home!] }])).get(entry.id as string)!;
  expect(served.map(save => save.inspirationId)).not.toContain(saves.home);
  expect(served.length).toBeGreaterThanOrEqual(2);
});

/* ── the vector read itself, on real rows ─────────────────────────────── */
const axis = (i: number) => Array.from({ length: 768 }, (_, k) => (k === i ? 1 : 0));
const embed = (owner: string, saveId: string, vector: number[], options: { model?: string; scope?: string } = {}) =>
  t.sql`INSERT INTO inspiration_embeddings(profile_id,inspiration_id,model,input_scope,dimensions,input_hash,embedding)
    VALUES(${owner},${saveId},${options.model ?? EMBEDDING_2_SPACE.id},${options.scope ?? 'personal'},${vector.length},'synthetic',${JSON.stringify(vector)}::jsonb)`;

it("reads only this profile's own vectors in the readable space, and nothing when the space is not readable", async () => {
  const [otherAccount] = await t.sql`INSERT INTO accounts(email) VALUES ('collide-other@example.test') RETURNING id`;
  const [other] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${otherAccount.id},'human','Other') RETURNING id`;
  const [theirs] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${other.id},'Someone else, private.') RETURNING id`;
  await embed(profileId, saves.rubric!, axis(0));
  await embed(profileId, saves.home!, axis(1));
  await embed(other.id as string, theirs.id as string, axis(2));
  // Not readable yet: the profile is not in the validated space, so nothing is read.
  expect((await loadCollisionVectors(t.db as never, profileId, await readEmbeddingIndexPolicy(t.db as never, profileId), [saves.rubric!, saves.home!])).size).toBe(0);
  expect((await loadCollisionVectors(t.db as never, profileId, undefined, [saves.rubric!])).size).toBe(0);
  await enableFixtureEmbedding2(t, profileId);
  await enableFixtureEmbedding2(t, other.id as string);
  const policy = await readEmbeddingIndexPolicy(t.db as never, profileId);
  // Asked for mine, theirs and one with no vector: only mine come back.
  const mine = await loadCollisionVectors(t.db as never, profileId, policy, [saves.rubric!, saves.home!, theirs.id as string, saves.run1!]);
  expect([...mine.keys()].sort()).toEqual([saves.rubric, saves.home].sort());
  expect(mine.get(saves.rubric!)).toEqual(axis(0));
  // Their id asked for under their own vector row's profile is still not mine to read.
  expect((await loadCollisionVectors(t.db as never, profileId, policy, [theirs.id as string])).size).toBe(0);
  expect((await loadCollisionVectors(t.db as never, profileId, policy, [])).size).toBe(0);
});

it('skips a vector from another space, another scope or the wrong size', async () => {
  await enableFixtureEmbedding2(t, profileId);
  const policy = await readEmbeddingIndexPolicy(t.db as never, profileId);
  await embed(profileId, saves.rubric!, axis(0), { model: 'some-earlier-space' });
  await embed(profileId, saves.home!, [1, 0, 0]);
  await embed(profileId, saves.sunday!, axis(3));
  const read = await loadCollisionVectors(t.db as never, profileId, policy, [saves.rubric!, saves.home!, saves.sunday!]);
  expect([...read.keys()]).toEqual([saves.sunday]);
});

it('chooses a pair through a real refresh from real stored vectors', async () => {
  await enableFixtureEmbedding2(t, profileId);
  const blend = (i: number, j: number, cosine: number) => axis(i).map((value, k) => k === i ? cosine : k === j ? Math.sqrt(1 - cosine * cosine) : value);
  await embed(profileId, saves.rubric!, axis(0));
  await embed(profileId, saves.home!, blend(0, 1, 0.73));
  const provider = recordedProvider();
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    await refreshTopOfMindForProfile({ profileId, reason: 'manual' }, { db: t.db as never, modelProvider: provider as unknown as ModelProvider, now, distantGroups: false });
    expect(assessment(info).leadPair).toMatchObject({ status: 'chosen', saveIds: [saves.rubric, saves.home], similarity: 0.73 });
  } finally { info.mockRestore(); }
  expect((await liveLead())!.ground_save_ids).toEqual([saves.rubric, saves.home]);
});
