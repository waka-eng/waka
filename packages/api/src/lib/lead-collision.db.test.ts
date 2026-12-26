/** THE LEAD IS WRITTEN FROM A PAIR CODE CHOSE, through a real refresh
 * (founder, 2026-12-26: "idk why we're having such a hard time making
 * wow-inducing top of minds").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider, with recorded
 * replies, so what the writer is shown and what it answers are
 * deterministic; and the read of the saves' vectors, with plain unit vectors
 * at chosen angles, so the closeness of each pair is known exactly without
 * an embedding space. Selection, the choice of the pair, the gates, the code
 * check, the versioned write, the stored column and the served reading all
 * run on real disposable SQL. No live model is called. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { approveReadingReview } from '../../test/helpers/top-of-mind-review.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { getLiveTopOfMind } from '../routes/top-of-mind.js';
import { refreshTopOfMindForProfile, TopOfMindPublicationError } from './top-of-mind-synthesis.js';
import { TOP_OF_MIND_MAX_MODEL_CALLS } from './top-of-mind-harness.js';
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

const scores = (n: number) => ({ specific: n, surprising: n, connective: n, tension: n, evidenced: n, confident: n });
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
    provider.synthesizeTopOfMind.mockImplementation(async (input: TopOfMindSynthesisInput) => ({ entries: [
      { type: 'pattern' as const, body: THEME, citedSignalIds: [signals.teach!] },
      { type: 'pattern' as const, body: 'Running is where the essays and the river run stop following you.', citedSignalIds: [signals.teach!, signals.run!] }] }));
    await expect(refresh(provider, RUBRIC_MEETS_HOME)).rejects.toBeInstanceOf(TopOfMindPublicationError);
    expect(provider.judgeTopOfMindCandidates).not.toHaveBeenCalled();
  } finally { warn.mockRestore(); quiet.mockRestore(); }
  expect(await liveLead()).toBeUndefined();
});

it('surfaces nothing when no pair qualifies: no reading is written, and no model is called', async () => {
  const provider = recordedProvider();
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    // Every pair is a near-duplicate or far apart in meaning.
    const result = await refresh(provider, { ...FAR, rubric: 0, home: 90 });
    expect(result).toMatchObject({ status: 'nothing_to_synthesize', version: 0 });
    expect(provider.synthesizeTopOfMind).not.toHaveBeenCalled();
    expect(provider.reviewTopOfMind).not.toHaveBeenCalled();
    const why = JSON.parse((info.mock.calls as unknown[][]).find(call => call[0] === '[top-of-mind] lead pair')![1] as string);
    expect(why).toMatchObject({ status: 'none', reason: 'no_pair_in_band', held: true, measured: 9 });
    expect(why.tooClose + why.tooFar).toBe(36);
  } finally { info.mockRestore(); }
  expect(await liveLead()).toBeUndefined();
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
