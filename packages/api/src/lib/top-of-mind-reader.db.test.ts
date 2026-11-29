/** THE READER SEES THE SAVES (insight goal, 2026-11-28).
 *
 * WHAT THIS MOCKS, AND WHY: only the model provider, with recorded replies,
 * so the harness's calls and what each one is shown are deterministic. The
 * selection, the save material, ownership, the gates and the versioned write
 * all run on real disposable SQL. No live model is called. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { approveReadingReview } from '../../test/helpers/top-of-mind-review.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { refreshTopOfMindForProfile } from './top-of-mind-synthesis.js';
import { hasLiveReading } from './hunches.js';
import { TOP_OF_MIND_MAX_MODEL_CALLS } from './top-of-mind-harness.js';
import type { ModelProvider, TopOfMindJudgeInput, TopOfMindJudgeResult, TopOfMindReviewInput, TopOfMindReviewResult, TopOfMindSynthesisInput, TopOfMindSynthesisResult } from './model-provider.js';

let t: TestDatabase;
let profileId: string;
let signalIds: string[];
let saveIds: string[];
const lead = 'A grandmother cooking by smell and a mended bowl. You keep saving hands that trust the feel over the plan.';

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => {
  await t.truncateAll();
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES ('reader@example.test') RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account.id},'human','Reader','en-US') RETURNING id`;
  profileId = profile.id as string; signalIds = []; saveIds = [];
  const [note] = await t.sql`INSERT INTO inspirations(profile_id,text,kind,created_at) VALUES (${profileId},'My grandmother never measured anything, she cooked by smell.','note','2026-11-01T09:00:00Z') RETURNING id`;
  // A photo saved with no typed words: the writer must still read it.
  const [photo] = await t.sql`INSERT INTO inspirations(profile_id,text,kind,created_at) VALUES (${profileId},'','image','2026-11-05T09:00:00Z') RETURNING id`;
  await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,enrichment_status,enrichment_kind,enrichment_text)
    VALUES (${profileId},${photo.id},'image','https://example.test/bowl.jpg','ready','image_description','Words: nothing is finished\nImage: a cracked bowl mended with gold')`;
  for (const [save, statement] of [[note.id, 'Possible attention to cooking by feel.'], [photo.id, 'Possible attention to mended, imperfect objects.']] as const) {
    const [signal] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${profileId},${statement}) RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profileId},${profileId},${signal.id},${save})`;
    signalIds.push(signal.id as string); saveIds.push(save as string);
  }
  await current();
});
/* Evidence binds the material revision it read; adding the photo's reading
   moved that revision, as a real enrichment would before derivation. */
const current = () => t.sql`UPDATE signal_evidence e SET material_revision=v.personal_revision FROM inspiration_revisions v
  WHERE v.profile_id=e.owner_profile_id AND v.inspiration_id=e.inspiration_id AND e.profile_id=${profileId}`;

const scores = (n: number) => ({ specific: n, surprising: n, connective: n, tension: n, evidenced: n, confident: n });

function recordedProvider(options: {
  reply?: (input: TopOfMindSynthesisInput) => TopOfMindSynthesisResult;
  review?: (input: TopOfMindReviewInput) => Promise<TopOfMindReviewResult>;
  judge?: boolean;
} = {}) {
  const synthesizeTopOfMind = vi.fn(async (input: TopOfMindSynthesisInput) => (options.reply ?? (() => ({ entries: [{ type: 'pattern' as const, body: lead, citedSignalIds: signalIds }] })))(input));
  const reviewTopOfMind = vi.fn(options.review ?? (input => approveReadingReview(input)));
  const judgeTopOfMindCandidates = vi.fn(async (input: TopOfMindJudgeInput): Promise<TopOfMindJudgeResult> => ({
    candidates: input.candidates.map((_, index) => ({ index, scores: scores(index === input.candidates.length - 1 ? 5 : 3), inventsFacts: false,
      reasons: input.candidates.length === 3 ? ['the shape line could be shorter'] : [] })) }));
  return { synthesizeTopOfMind, reviewTopOfMind, ...(options.judge === false ? {} : { judgeTopOfMindCandidates }) };
}
const refresh = (provider: ReturnType<typeof recordedProvider>, options: { reason?: 'manual' | 'signals_changed'; now?: Date; harness?: boolean } = {}) =>
  refreshTopOfMindForProfile({ profileId, reason: options.reason ?? 'manual' },
    { db: t.db as never, modelProvider: provider as unknown as ModelProvider, now: options.now, harness: options.harness });
const dayLater = () => new Date(Date.now() + 25 * 60 * 60 * 1000);
const liveBodies = () => t.sql`SELECT e.body FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id
  WHERE a.profile_id=${profileId} AND a.status='live' ORDER BY e.sort_order`;

it('writes from the saves themselves, including a photo with no typed words, within the call budget', async () => {
  const provider = recordedProvider();
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    expect((await refresh(provider)).entryCount).toBe(1);
    const first = provider.synthesizeTopOfMind.mock.calls[0]![0];
    expect(first.saves!.map(save => save.id)).toEqual([saveIds[1], saveIds[0]]);
    expect(first.saves![0]!.material).toContain('saved 2026-11-05 · image');
    expect(first.saves![0]!.material).toContain('image words: nothing is finished');
    expect(first.saves![1]!.material).toContain('their words: My grandmother never measured anything');
    // Three angled candidates, the critique, one revision, the choice, the review.
    expect(provider.synthesizeTopOfMind.mock.calls.map(([call]) => call.angle ?? (call.revision ? 'revision' : 'plain'))).toEqual(['cross_context', 'tension', 'change', 'revision']);
    expect(provider.judgeTopOfMindCandidates).toHaveBeenCalledTimes(2);
    expect(provider.reviewTopOfMind).toHaveBeenCalledTimes(1);
    // The reviewer reads the same rendering, image words included.
    expect(provider.reviewTopOfMind.mock.calls[0]![0].inspirations.find(row => row.id === saveIds[1])!.text).toContain('image shows: a cracked bowl mended with gold');
    const assessment = info.mock.calls.find(call => call[0] === '[top-of-mind] publication assessment')!;
    const logged = JSON.parse(assessment[1] as string);
    expect(logged.modelCalls).toEqual({ total: 7, limit: TOP_OF_MIND_MAX_MODEL_CALLS, candidate: 3, critique: 1, revise: 1, select: 1, review: 1, retry: 0 });
    expect(logged.harness).toMatchObject({ chosen: 'revision', candidates: 3, viable: 3 });
    expect(JSON.stringify(info.mock.calls)).not.toContain('grandmother');
  } finally { info.mockRestore(); }
  expect((await liveBodies()).map(row => row.body)).toEqual([lead]);
});

it('retries once with the reviewer\'s reasons, then publishes what passes', async () => {
  let reviews = 0;
  const provider = recordedProvider({ judge: false,
    reply: input => ({ entries: [{ type: 'pattern', body: input.revision ? lead : 'You attended a cooking class and mended a bowl, both about patience.', citedSignalIds: signalIds }] }),
    review: async input => {
      const verdict = await approveReadingReview(input);
      if (reviews++ === 0) verdict.entries[0] = { ...verdict.entries[0]!, grounded: false, problem: 'No save shows a cooking class.' };
      return verdict;
    } });
  expect((await refresh(provider)).entryCount).toBe(1);
  expect(provider.synthesizeTopOfMind).toHaveBeenCalledTimes(2);
  const retry = provider.synthesizeTopOfMind.mock.calls[1]![0].revision!;
  expect(retry.draft.map(row => row.body)).toEqual(['You attended a cooking class and mended a bowl, both about patience.']);
  expect(retry.reasons).toEqual([expect.stringContaining('Remove every event'), 'No save shows a cooking class.']);
  expect((await liveBodies()).map(row => row.body)).toEqual([lead]);
});

it('never writes an empty first reading: one retry, then nothing, and the hunch keeps speaking', async () => {
  const provider = recordedProvider({ judge: false, reply: () => ({ entries: [] }) });
  const result = await refresh(provider);
  expect(result).toMatchObject({ status: 'nothing_to_synthesize', topOfMindId: null });
  expect(provider.synthesizeTopOfMind).toHaveBeenCalledTimes(2);
  expect(provider.synthesizeTopOfMind.mock.calls[1]![0].revision!.reasons).toEqual([expect.stringContaining('at least the lead entry')]);
  expect(await t.sql`SELECT id FROM top_of_minds WHERE profile_id=${profileId}`).toHaveLength(0);
  expect(await hasLiveReading(t.db as never, profileId)).toBe(false);
});

it('keeps the current reading when a later reply is empty', async () => {
  await refresh(recordedProvider({ judge: false }));
  const empty = recordedProvider({ judge: false, reply: () => ({ entries: [] }) });
  expect((await refresh(empty)).reason).toBe('no_change');
  // Always emitting is for the first reading only: a standing reading stays, no retry.
  expect(empty.synthesizeTopOfMind).toHaveBeenCalledTimes(1);
  expect((await liveBodies()).map(row => row.body)).toEqual([lead]);
});

it('reaches a second save when three signals rest on one', async () => {
  await t.sql`DELETE FROM signal_evidence WHERE signal_id=${signalIds[1]}`;
  await t.sql`DELETE FROM signals WHERE id=${signalIds[1]}`;
  for (const statement of ['Possible attention to smell.', 'Possible attention to not measuring.']) {
    const [signal] = await t.sql`INSERT INTO signals(profile_id,statement,confidence) VALUES (${profileId},${statement},90) RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profileId},${profileId},${signal.id},${saveIds[0]})`;
  }
  const [photoSignal] = await t.sql`INSERT INTO signals(profile_id,statement,confidence) VALUES (${profileId},'Possible attention to repair.',1) RETURNING id`;
  await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profileId},${profileId},${photoSignal.id},${saveIds[1]})`;
  await current();
  const provider = recordedProvider({ judge: false, reply: input => ({ entries: [{ type: 'pattern', body: lead, citedSignalIds: input.signals.map(row => row.id) }] }) });
  expect((await refresh(provider)).entryCount).toBe(1);
  expect(provider.synthesizeTopOfMind.mock.calls[0]![0].signals.map(row => row.id)).toContain(photoSignal.id);
});

/* Code review, 2026-11-28: the harness rewrote a standing reading on every
   refresh. Without new material it is only maintained, in one write. */
it('maintains a standing reading in one write when nothing new arrived, and may keep it as is', async () => {
  await refresh(recordedProvider());
  const quiet = recordedProvider({ reply: input => input.maintain ? { noChange: true, entries: [] } : { entries: [] } });
  const result = await refresh(quiet, { reason: 'signals_changed', now: dayLater() });
  expect(result.reason).toBe('no_change');
  expect(quiet.synthesizeTopOfMind).toHaveBeenCalledOnce();
  expect(quiet.synthesizeTopOfMind.mock.calls[0]![0]).toMatchObject({ maintain: true });
  expect(quiet.synthesizeTopOfMind.mock.calls[0]![0].angle).toBeUndefined();
  expect(quiet.judgeTopOfMindCandidates).not.toHaveBeenCalled();
  expect((await liveBodies()).map(row => row.body)).toEqual([lead]);
});

it('runs the full harness again once new material arrives', async () => {
  await refresh(recordedProvider());
  const [save] = await t.sql`INSERT INTO inspirations(profile_id,text,kind) VALUES (${profileId},'The bread came out better when I stopped weighing the flour.','note') RETURNING id`;
  await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profileId},${profileId},${signalIds[0]},${save.id})`;
  await current();
  const fresh = recordedProvider();
  await refresh(fresh, { reason: 'signals_changed', now: dayLater() });
  expect(fresh.synthesizeTopOfMind.mock.calls.map(([call]) => call.angle).slice(0, 3)).toEqual(['cross_context', 'tension', 'change']);
});

it('writes once on a queue retry after a failed attempt', async () => {
  const provider = recordedProvider();
  expect((await refresh(provider, { harness: false })).entryCount).toBe(1);
  expect(provider.synthesizeTopOfMind).toHaveBeenCalledOnce();
  expect(provider.judgeTopOfMindCandidates).not.toHaveBeenCalled();
});

it('keeps the current reading verbatim when a new generation fails, even if it predates the new voice gates', async () => {
  await refresh(recordedProvider({ judge: false }));
  const older = 'Cooking by feel and a mended bowl — you trust the hand over the plan.';
  await t.sql`UPDATE top_of_mind_entries SET body=${older} WHERE top_of_mind_id IN (SELECT id FROM top_of_minds WHERE profile_id=${profileId} AND status='live')`;
  // As it was published then: its citations bound to these words.
  await t.sql`UPDATE top_of_mind_entry_signals c SET entry_body_revision=e.body_revision FROM top_of_mind_entries e WHERE e.id=c.entry_id`;
  const [before] = await t.sql`SELECT id, version FROM top_of_minds WHERE profile_id=${profileId} AND status='live'`;
  const failing = recordedProvider({ judge: false, reply: () => ({ entries: [{ type: 'pattern', body: 'These saves suggest a slower kitchen.', citedSignalIds: signalIds }] }) });
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try { await expect(refresh(failing)).rejects.toThrow(/publication checks/); } finally { warn.mockRestore(); }
  expect(await t.sql`SELECT id, version FROM top_of_minds WHERE profile_id=${profileId} AND status='live'`).toEqual([before]);
  expect((await liveBodies()).map(row => row.body)).toEqual([older]);
  // The writer was told the exact phrase to change on its one retry.
  expect(failing.synthesizeTopOfMind.mock.calls[1]![0].revision!.reasons.join(' ')).toContain('"These saves suggest"');
});

/* Code review, 2026-11-28: a queue retry only skips the harness; it never
   turns on maintaining, so a retried first reading still writes entries. */
it('keeps requiring entries on a retried first reading and a retried new-material refresh', async () => {
  const first = recordedProvider();
  await refresh(first, { harness: false });
  expect(first.synthesizeTopOfMind.mock.calls[0]![0].maintain).toBeUndefined();
  const [save] = await t.sql`INSERT INTO inspirations(profile_id,text,kind) VALUES (${profileId},'Stopped weighing the flour.','note') RETURNING id`;
  await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profileId},${profileId},${signalIds[0]},${save.id})`;
  await current();
  const retried = recordedProvider();
  await refresh(retried, { reason: 'signals_changed', now: dayLater(), harness: false });
  expect(retried.synthesizeTopOfMind).toHaveBeenCalledOnce();
  expect(retried.synthesizeTopOfMind.mock.calls[0]![0].maintain).toBeUndefined();
});

it('keeps a maintained Korean reading that predates the voice gates', async () => {
  await t.sql`UPDATE profiles SET preferred_locale='ko-KR' WHERE id=${profileId}`;
  const formal = '손맛을 믿는 할머니와 금으로 메운 그릇에서 같은 마음을 보고 있습니다.';
  const dashed = '고친 그릇과 냄새로 하는 요리 — 계획보다 손을 믿어요.';
  await refresh(recordedProvider({ judge: false, reply: () => ({ entries: [
    { type: 'pattern', body: '손맛을 믿는 할머니와 금으로 메운 그릇에서 같은 마음을 봐요.', citedSignalIds: signalIds },
    { type: 'tension', body: '고친 그릇과 냄새로 하는 요리, 계획보다 손을 믿어요.', citedSignalIds: signalIds }] }) }));
  await t.sql`UPDATE top_of_mind_entries SET body=CASE WHEN type='pattern' THEN ${formal} ELSE ${dashed} END
    WHERE top_of_mind_id IN (SELECT id FROM top_of_minds WHERE profile_id=${profileId} AND status='live')`;
  await t.sql`UPDATE top_of_mind_entry_signals c SET entry_body_revision=e.body_revision FROM top_of_mind_entries e WHERE e.id=c.entry_id`;
  for (const reply of [
    () => ({ entries: [{ type: 'pattern' as const, body: formal, citedSignalIds: signalIds }, { type: 'tension' as const, body: dashed, citedSignalIds: signalIds }] }),
    () => ({ noChange: true, entries: [] }),
  ]) {
    const maintained = recordedProvider({ judge: false, reply });
    const result = await refresh(maintained, { reason: 'signals_changed', now: dayLater() });
    expect(result.reason).toBe('no_change');
    expect(maintained.synthesizeTopOfMind.mock.calls[0]![0].maintain).toBe(true);
    expect((await liveBodies()).map(row => row.body)).toEqual([formal, dashed]);
  }
});

/* Migration 0098: new material is measured from when the live version's
   material was read, not from its later commit. */
it('records when a version read its material, and counts a save from the gap before its commit as new', async () => {
  await refresh(recordedProvider());
  const [live] = await t.sql`SELECT id, material_as_of, created_at FROM top_of_minds WHERE profile_id=${profileId} AND status='live'`;
  expect(live!.material_as_of).not.toBeNull();
  expect(new Date(live!.material_as_of).getTime()).toBeLessThanOrEqual(new Date(live!.created_at).getTime());
  // As if the model calls took ten minutes: the read was well before the commit.
  await t.sql`UPDATE top_of_minds SET material_as_of=created_at - interval '10 minutes' WHERE id=${live!.id}`;
  const [save] = await t.sql`INSERT INTO inspirations(profile_id,text,kind,created_at)
    VALUES (${profileId},'Bread is better unweighed.','note',${new Date(new Date(live!.created_at).getTime() - 5 * 60_000).toISOString()}::timestamptz) RETURNING id`;
  await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profileId},${profileId},${signalIds[0]},${save.id})`;
  await current();
  const fresh = recordedProvider();
  await refresh(fresh, { reason: 'signals_changed', now: dayLater() });
  expect(fresh.synthesizeTopOfMind.mock.calls[0]![0].maintain).toBeUndefined();
  expect(fresh.synthesizeTopOfMind.mock.calls[0]![0].angle).toBe('cross_context');
});
