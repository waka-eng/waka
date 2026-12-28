/** DISTANT SAVES THAT MEET, through a real refresh (insight goal, phase 4).
 *
 * WHAT THIS MOCKS, AND WHY: only the model provider, with recorded replies,
 * so what the writer and the judge are shown is deterministic. Selection,
 * the distant pool, citations, the save budget, the gates and the versioned
 * write all run on real disposable SQL. No live model is called. */
import { LINE_BAR_SINCE } from './line-bar.js';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { approveReadingReview } from '../../test/helpers/top-of-mind-review.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { buildTopOfMindJudgeRequest, buildTopOfMindSynthesisRequest } from '../queue/gemini.js';
import { selectDistantGroups } from './distant-pairs.js';
import { sql } from 'drizzle-orm';
import { refreshTopOfMindForProfile, type TopOfMindRefreshDependencies, TOP_OF_MIND_SAVE_CHARS, TOP_OF_MIND_SAVE_LIMIT } from './top-of-mind-synthesis.js';
import { readingLeadKey, TOP_OF_MIND_MAX_MODEL_CALLS } from './top-of-mind-harness.js';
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
const addSignal = async (key: string, statement: string, keys: string[], status: 'active' | 'emerging') => {
  const [row] = await t.sql`INSERT INTO signals(profile_id,statement,confidence) VALUES (${profileId},${statement},${status === 'active' ? 80 : 30}) RETURNING id`;
  for (const save of keys) await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profileId},${profileId},${row.id},${saves[save]})`;
  if (status === 'active') await t.sql`UPDATE signals SET status='active' WHERE id=${row.id}`;
  signals[key] = row.id as string;
};
/* Evidence binds the material revision it read, as derivation would. */
const current = () => t.sql`UPDATE signal_evidence e SET material_revision=v.personal_revision FROM inspiration_revisions v
  WHERE v.profile_id=e.owner_profile_id AND v.inspiration_id=e.inspiration_id AND e.profile_id=${profileId}`;

beforeEach(async () => {
  await t.truncateAll();
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES ('distant@example.test') RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account.id},'human','Teacher','en-US') RETURNING id`;
  profileId = profile.id as string;
  for (const key of Object.keys(saves)) delete saves[key];
  // The teacher: "show, don't tell" on a rubric in July; at home in November nobody says anything out loud.
  await addSave('rubric', '2026-07-01', "Wrote show, don't tell on every rubric again tonight. Twenty-eight essays.");
  await addSave('class1', '2026-07-02', 'Graded essays until midnight. The thesis statements are getting sharper.');
  await addSave('class2', '2026-07-03', 'A student asked if grading is boring. Not when the thesis lands.');
  await addSave('class3', '2026-11-20', 'Parent conference night. Talked essays for three hours.');
  await addSave('home', '2026-11-02', "Dinner at my parents'. Nobody says anything out loud. Dad refills my glass. Show, don't tell.");
  await addSave('leftovers', '2026-08-14', 'Mom packed leftovers without asking whether I wanted them.');
  await addSave('run1', '2026-08-20', 'Ran ten kilometres before school. Legs heavy, head clear.');
  await addSave('run2', '2026-09-01', 'Long run along the river, new shoes.');
  await addSave('run3', '2026-09-15', 'Rain run. Nobody else on the trail.');
  await addSignal('teach', 'Attention to how essays are graded.', ['rubric', 'class1', 'class2', 'class3'], 'active');
  await addSignal('run', 'Running as the clear part of the day.', ['run1', 'run2', 'run3'], 'active');
  await addSignal('quiet', 'Attention to quiet routines.', ['leftovers', 'class2', 'run3'], 'active');
  await addSave('sunday', '2026-10-04', 'Sunday lunch at the grandparents. Dishes passed hand to hand, not a word about the week.');
  await addSignal('family', 'Attention to how his family shows care.', ['home', 'leftovers', 'sunday'], 'active');
  await current();
});

const scores = (n: number) => ({ next: n, stance: n, new: n, matters: n, evidenced: n, clear: n });
const lead = 'Show, never say. The rule you mark on every essay is the one your family already lives by at dinner.';
function recordedProvider() {
  const synthesizeTopOfMind = vi.fn(async (input: TopOfMindSynthesisInput): Promise<TopOfMindSynthesisResult> => ({ entries: [{ type: 'pattern' as const, body: lead,
    citedSignalIds: input.distantGroups?.[0]?.signalIds ?? input.signals.slice(0, 2).map(row => row.id) }] }));
  const reviewTopOfMind = vi.fn((input: Parameters<ModelProvider['reviewTopOfMind']>[0]) => approveReadingReview(input));
  const judgeTopOfMindCandidates = vi.fn(async (input: TopOfMindJudgeInput): Promise<TopOfMindJudgeResult> => ({
    candidates: input.candidates.map((_, index) => ({ index, scores: scores(4), inventsFacts: false, reasons: input.candidates.length === 3 ? ['shorter'] : [] })) }));
  return { synthesizeTopOfMind, reviewTopOfMind, judgeTopOfMindCandidates };
}
const refresh = (provider: ReturnType<typeof recordedProvider>) =>
  refreshTopOfMindForProfile({ profileId, reason: 'manual' }, { db: t.db as never, modelProvider: provider as unknown as ModelProvider, now });

it('puts the far-apart rubric and dinner saves side by side for the writer, cited through the selected signals that cover them, and publishes a reading citing both', async () => {
  const provider = recordedProvider();
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    expect((await refresh(provider)).entryCount).toBe(1);
    const first = provider.synthesizeTopOfMind.mock.calls[0]![0];
    const group = first.distantGroups!.find(row => row.saveIds.includes(saves.rubric!) && row.saveIds.includes(saves.home!))!;
    expect(group.reason).toMatch(/^same phrase "show,? don't tell" in two saves behind different patterns, 4 months apart$/u);
    expect(group.signalIds.sort()).toEqual([signals.teach, signals.family].sort());
    // Nothing outside the selection is brought in: every group cites selected signals only.
    const selectedIds = new Set(first.signals.map(row => row.id));
    for (const row of first.distantGroups!) for (const id of row.signalIds) expect(selectedIds.has(id)).toBe(true);
    // Every group save is in the writer's saves, within the budget.
    const ids = new Set(first.saves!.map(row => row.id));
    for (const row of first.distantGroups!) for (const id of row.saveIds) expect(ids.has(id)).toBe(true);
    // Two leads (#550): the cross-context lead starts from a group; with no reading yet the other looks for tension.
    const angles = provider.synthesizeTopOfMind.mock.calls.map(([call]) => call.angle ?? 'revision');
    expect(angles.slice(0, 2)).toEqual(['cross_context', 'tension']);
    const prompt = (call: TopOfMindSynthesisInput) => buildTopOfMindSynthesisRequest(call).contents[0]!.parts[0]!.text!;
    const across = prompt(provider.synthesizeTopOfMind.mock.calls[0]![0]);
    expect(across).toContain('look first for one of the distant groups');
    expect(across).toContain('distant groups');
    expect(across).toContain(`cite: ${group.signalIds.join(', ')}`);
    // Each save is rendered once: the rubric sits in its group, not again among the others.
    expect(across.split(`save ${saves.rubric} (signals:`).length - 1).toBe(1);
    // A first reading writes no change lead, so no span is reserved or shown.
    expect(first.signals.every(row => row.span === undefined)).toBe(true);
    expect(across).not.toContain('earliest: save');
    // The judge reads the groups and every save in them.
    const judged = provider.judgeTopOfMindCandidates.mock.calls[0]![0];
    expect(judged.groups!.some(row => row.saveIds.includes(saves.home!))).toBe(true);
    const judgedSaves = new Set(judged.saves.map(row => row.id));
    for (const row of first.distantGroups!) for (const id of row.saveIds) expect(judgedSaves.has(id)).toBe(true);
    const logged = JSON.parse(info.mock.calls.find(call => call[0] === '[top-of-mind] publication assessment')![1] as string);
    // No new model calls: within #550's cap, two candidates and one critique.
    expect(logged.modelCalls.total).toBeLessThanOrEqual(TOP_OF_MIND_MAX_MODEL_CALLS);
    expect(logged.modelCalls).toMatchObject({ limit: TOP_OF_MIND_MAX_MODEL_CALLS, candidate: 2, critique: 1, review: 1, retry: 0 });
    expect(logged.distantGroups).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(info.mock.calls)).not.toContain('rubric');
  } finally { info.mockRestore(); }
  const cited = await t.sql`SELECT s.signal_id FROM top_of_mind_entry_signals s JOIN top_of_mind_entries e ON e.id=s.entry_id
    JOIN top_of_minds a ON a.id=e.top_of_mind_id WHERE a.profile_id=${profileId} AND a.status='live'`;
  expect(cited.map(row => row.signal_id).sort()).toEqual([signals.teach, signals.family].sort());
});

it('asks the change lead what moved once a reading stands, and sends neither groups nor spans on the maintain path', async () => {
  const quiet = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    await refresh(recordedProvider());
    // A manual refresh with a reading visible: the second lead is the change lead, reading the spans.
    const again = recordedProvider();
    await refresh(again);
    const change = again.synthesizeTopOfMind.mock.calls.find(([call]) => call.angle === 'change')![0];
    // The live reading, built on a group, is carried into the next refresh like any reading.
    expect(change.currentEntries.some(entry => entry.citedSignalIds.includes(signals.family!))).toBe(true);
    expect(buildTopOfMindSynthesisRequest(change).contents[0]!.parts[0]!.text!).toContain('look first for what moved');
    await t.sql`UPDATE top_of_minds SET created_at=GREATEST(created_at, ${LINE_BAR_SINCE.toISOString()}::timestamptz) WHERE profile_id=${profileId}`;
    expect(change.signals.find(row => row.id === signals.teach)!.span!.early).toEqual({ saveId: saves.rubric });
    // Nothing new, not manual: maintained in one write, without groups or spans.
    const maintained = recordedProvider();
    maintained.synthesizeTopOfMind.mockImplementation(async (input: TopOfMindSynthesisInput) => ({ noChange: true,
      entries: input.currentEntries.map(entry => ({ type: entry.type, body: entry.body, citedSignalIds: entry.citedSignalIds })) }));
    const kept = await refreshTopOfMindForProfile({ profileId, reason: 'signals_changed' },
      { db: t.db as never, modelProvider: maintained as unknown as ModelProvider, now: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000) });
    // The reading built on a group stands, unchanged, and the job succeeds.
    expect(kept.reason).toBe('no_change');
    expect(kept.entryCount).toBeGreaterThan(0);
    const call = maintained.synthesizeTopOfMind.mock.calls[0]![0];
    expect(call.maintain).toBe(true);
    expect(call.distantGroups).toBeUndefined();
    expect(call.signals.every(row => row.span === undefined)).toBe(true);
  } finally { quiet.mockRestore(); }
});

it('leaves the refresh exactly #550\'s when no distant group is offered: writer input, judge input and prompts', async () => {
  // Saves that share nothing concrete: the selector finds no group.
  await t.truncateAll();
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES ('plain@example.test') RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account.id},'human','Plain','en-US') RETURNING id`;
  profileId = profile.id as string;
  for (const key of Object.keys(saves)) delete saves[key];
  await addSave('a', '2026-03-01', 'Grandmother cooked by smell alone.');
  await addSave('b', '2026-09-01', 'Cracked bowl mended with gold seams.');
  await addSave('c', '2026-09-03', 'Trains leave platform nine hourly.');
  await addSignal('one', 'Attention to cooking by feel.', ['a'], 'emerging');
  await addSignal('two', 'Attention to mended objects.', ['b', 'c'], 'emerging');
  await current();
  const off = await readOnce(false);
  const on = await readOnce(true);
  expect(on.writes[0]!.distantGroups).toBeUndefined();
  expect(on.writes).toEqual(off.writes);
  expect(on.judged).toEqual(off.judged);
  expect(on.writes.map(buildTopOfMindSynthesisRequest)).toEqual(off.writes.map(buildTopOfMindSynthesisRequest));
  expect(on.judged.map(buildTopOfMindJudgeRequest)).toEqual(off.judged.map(buildTopOfMindJudgeRequest));
  const keys = (judged: TopOfMindJudgeInput[]) => judged.flatMap(call => call.candidates.map(row => readingLeadKey({ type: 'pattern', body: row.body, citedSignalIds: [] }, () => row.saveIds)));
  expect(keys(on.judged)).toEqual(keys(off.judged));
  expect(on.judged.length).toBeGreaterThan(0);
  expect(on.writes.every(call => call.signals.every(row => row.span === undefined))).toBe(true);
});

/** One refresh with distant groups on or off, its version undone after, so two runs read the same state. */
async function readOnce(distantGroups: boolean, extra: Partial<TopOfMindRefreshDependencies> = {}) {
    const provider = recordedProvider();
    provider.synthesizeTopOfMind.mockImplementation(async (input: TopOfMindSynthesisInput) => ({ entries: [{ type: 'pattern' as const,
      body: input.angle === 'tension' ? 'Smell and gold seams: you keep what is made by feel.' : 'A bowl and a kitchen, both trusted to the hand.',
      citedSignalIds: input.signals.slice(0, 2).map(row => row.id) }] }));
    const quiet = vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      await refreshTopOfMindForProfile({ profileId, reason: 'manual' }, { db: t.db as never, modelProvider: provider as unknown as ModelProvider, now, distantGroups, ...extra });
    } finally { quiet.mockRestore(); }
    // Undo the version so both runs read the same state.
    await t.sql`DELETE FROM top_of_minds WHERE profile_id=${profileId}`;
    return { writes: provider.synthesizeTopOfMind.mock.calls.map(([call]) => call), judged: provider.judgeTopOfMindCandidates.mock.calls.map(([call]) => call) };
}

it('leaves the refresh exactly #550\'s when groups are found but none can be offered', async () => {
  // One line kept twice, months apart: the selector pairs them, but a
  // re-saved copy is one material, so the group is never offered.
  await t.truncateAll();
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES ('twice@example.test') RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account.id},'human','Twice','en-US') RETURNING id`;
  profileId = profile.id as string;
  for (const key of Object.keys(saves)) delete saves[key];
  const line = 'Leave the campsite better than you found it.';
  await addSave('a', '2026-03-01', line);
  await addSave('b', '2026-09-01', line);
  await addSave('c', '2026-09-03', 'Ferries depart pier nine hourly.');
  await addSignal('one', 'Attention to leaving places better.', ['a'], 'emerging');
  await addSignal('two', 'Attention to small duties.', ['b', 'c'], 'emerging');
  await current();
  const found = selectDistantGroups([
    { id: 'a', createdAt: new Date('2026-03-01T09:00:00Z'), category: null, texts: [line], signalIds: [signals.one!] },
    { id: 'b', createdAt: new Date('2026-09-01T09:00:00Z'), category: null, texts: [line], signalIds: [signals.two!] },
  ]);
  expect(found.length).toBeGreaterThan(0);
  const off = await readOnce(false);
  const on = await readOnce(true);
  expect(on.writes[0]!.distantGroups).toBeUndefined();
  expect(on.writes).toEqual(off.writes);
  expect(on.judged).toEqual(off.judged);
  expect(on.writes.map(buildTopOfMindSynthesisRequest)).toEqual(off.writes.map(buildTopOfMindSynthesisRequest));
  expect(on.judged.map(buildTopOfMindJudgeRequest)).toEqual(off.judged.map(buildTopOfMindJudgeRequest));
});

it('falls back to #550\'s refresh when reading the distant pool fails, logging only the error name', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    // A failing query inside the snapshot: the savepoint keeps the snapshot usable.
    const failing: TopOfMindRefreshDependencies['distantPool'] = async db => {
      await (db as unknown as { execute: (query: unknown) => Promise<unknown> }).execute(sql`SELECT 1/0`);
      throw new Error('unreachable');
    };
    const broken = await readOnce(true, { distantPool: failing });
    const off = await readOnce(false);
    expect(broken.writes[0]!.distantGroups).toBeUndefined();
    expect(broken.writes).toEqual(off.writes);
    expect(broken.judged).toEqual(off.judged);
    const logged = warn.mock.calls.filter(call => call[0] === '[top-of-mind] distant groups unavailable');
    expect(logged).toHaveLength(1);
    expect(JSON.parse(logged[0]![1] as string)).toEqual({ error: expect.any(String) });
    expect(String(logged[0]![1])).not.toMatch(/division|SELECT/u);
  } finally { warn.mockRestore(); }
});

it('keeps the writer within the save budget when the archive is large, making room for the distant saves', async () => {
  for (let index = 0; index < 40; index++) await addSave(`quiz${index}`, `2026-11-${String(10 + (index % 18)).padStart(2, '0')}`,
    `Weekly quiz schedule draft ${index}: question set ${index * 7} for period ${index % 6}.`);
  await addSignal('quiz', 'Attention to weekly quiz planning.', Array.from({ length: 40 }, (_, index) => `quiz${index}`), 'active');
  await current();
  const provider = recordedProvider();
  expect((await refresh(provider)).entryCount).toBe(1);
  const first = provider.synthesizeTopOfMind.mock.calls[0]![0];
  expect(first.saves!.length).toBe(TOP_OF_MIND_SAVE_LIMIT);
  for (const row of first.saves!) expect(row.material.length).toBeLessThanOrEqual(TOP_OF_MIND_SAVE_CHARS);
  const ids = new Set(first.saves!.map(row => row.id));
  expect(ids.has(saves.rubric!) && ids.has(saves.home!)).toBe(true);
  for (const row of first.distantGroups!) for (const id of row.saveIds) expect(ids.has(id)).toBe(true);
  expect(first.distantGroups!.flatMap(row => row.saveIds).length).toBeLessThanOrEqual(20);
  expect(new Set(first.distantGroups!.flatMap(row => row.saveIds)).size).toBeLessThanOrEqual(10);
});

it('offers no group whose far save only a signal outside the selection covers', async () => {
  await t.sql`DELETE FROM signal_evidence WHERE signal_id=${signals.family}`;
  await t.sql`DELETE FROM signals WHERE id=${signals.family}`;
  // Standing, but emerging and not recent: outside the selection, so never cited for a group.
  await addSignal('outside', 'Attention to dinners at home.', ['home', 'leftovers'], 'emerging');
  await current();
  const provider = recordedProvider();
  await refresh(provider);
  const first = provider.synthesizeTopOfMind.mock.calls[0]![0];
  expect((first.distantGroups ?? []).some(row => row.saveIds.includes(saves.home!))).toBe(false);
  expect(first.saves!.some(row => row.id === saves.home)).toBe(false);
  expect(first.signals.some(row => row.id === signals.outside)).toBe(false);
});
