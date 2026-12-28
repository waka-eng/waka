/** THE READER SEES THE SAVES (insight goal, 2026-11-28).
 *
 * WHAT THIS MOCKS, AND WHY: only the model provider, with recorded replies,
 * so the harness's calls and what each one is shown are deterministic. The
 * selection, the save material, ownership, the gates and the versioned write
 * all run on real disposable SQL. No live model is called. */
import { LINE_BAR_SINCE } from './line-bar.js';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { approveReadingReview } from '../../test/helpers/top-of-mind-review.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { refreshTopOfMindForProfile } from './top-of-mind-synthesis.js';
import { hasLiveReading } from './hunches.js';
import { getLiveTopOfMind } from '../routes/top-of-mind.js';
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

const scores = (n: number) => ({ next: n, stance: n, new: n, matters: n, evidenced: n, clear: n });

function recordedProvider(options: {
  reply?: (input: TopOfMindSynthesisInput) => TopOfMindSynthesisResult;
  review?: (input: TopOfMindReviewInput) => Promise<TopOfMindReviewResult>;
  judge?: false | ((input: TopOfMindJudgeInput) => TopOfMindJudgeResult);
} = {}) {
  const synthesizeTopOfMind = vi.fn(async (input: TopOfMindSynthesisInput) => (options.reply ?? (() => ({ entries: [{ type: 'pattern' as const, body: lead, citedSignalIds: signalIds }] })))(input));
  const reviewTopOfMind = vi.fn(options.review ?? (input => approveReadingReview(input)));
  const judgeTopOfMindCandidates = vi.fn(async (input: TopOfMindJudgeInput): Promise<TopOfMindJudgeResult> => (options.judge || ((input: TopOfMindJudgeInput) => ({
    candidates: input.candidates.map((_, index) => ({ index, scores: scores(index === input.candidates.length - 1 ? 5 : 3), inventsFacts: false,
      reasons: input.candidates.length === 3 ? ['the shape line could be shorter'] : [] })) })))(input));
  return { synthesizeTopOfMind, reviewTopOfMind, ...(options.judge === false ? {} : { judgeTopOfMindCandidates }) };
}
const refresh = (provider: ReturnType<typeof recordedProvider>, options: {
  reason?: 'manual' | 'signals_changed'; now?: Date; harness?: boolean; comparison?: boolean;
} = {}) =>
  refreshTopOfMindForProfile({ profileId, reason: options.reason ?? 'manual' },
    { db: t.db as never, modelProvider: provider as unknown as ModelProvider, now: options.now, harness: options.harness,
      experimentalNoveltyReview: options.comparison });
const dayLater = () => new Date(Math.max(Date.now(), LINE_BAR_SINCE.getTime()) + 25 * 60 * 60 * 1000);
const liveBodies = () => t.sql`SELECT e.body FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id
  WHERE a.profile_id=${profileId} AND a.status='live' ORDER BY e.sort_order`;
const reading = (body: string, type: 'pattern' | 'tension' = 'pattern') => ({ type, body, citedSignalIds: signalIds });
const invented = 'A cooking class and a repaired bowl taught you to work without instructions.';

it('writes from the saves themselves, including a photo with no typed words, within the call budget', async () => {
  const provider = recordedProvider();
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    expect((await refresh(provider, { reason: 'signals_changed' })).entryCount).toBe(1);
    const first = provider.synthesizeTopOfMind.mock.calls[0]![0];
    expect(first.saves!.map(save => save.id)).toEqual([saveIds[1], saveIds[0]]);
    expect(first.saves![0]!.material).toContain('saved 2026-11-05 · image');
    expect(first.saves![0]!.material).toContain('image words: nothing is finished');
    expect(first.saves![1]!.material).toContain('their words: My grandmother never measured anything');
    // Two angled drafts share the same lead. Judge it once and review it for publication.
    expect(provider.synthesizeTopOfMind.mock.calls.map(([call]) => call.angle)).toEqual(['cross_context', 'tension']);
    expect(provider.judgeTopOfMindCandidates).toHaveBeenCalledOnce();
    expect(provider.judgeTopOfMindCandidates!.mock.calls[0]![0].candidates).toHaveLength(1);
    expect(provider.reviewTopOfMind).toHaveBeenCalledTimes(1);
    // The reviewer reads the same rendering, image words included.
    expect(provider.reviewTopOfMind.mock.calls[0]![0].inspirations.find(row => row.id === saveIds[1])!.text).toContain('image shows: a cracked bowl mended with gold');
    const assessment = info.mock.calls.find(call => call[0] === '[top-of-mind] publication assessment')!;
    const logged = JSON.parse(assessment[1] as string);
    expect(logged.modelCalls).toEqual({ total: 4, limit: TOP_OF_MIND_MAX_MODEL_CALLS, candidate: 2, critique: 1, revise: 0, select: 0, review: 1, retry: 0 });
    expect(logged.harness).toMatchObject({ chosen: 'candidate', candidates: 2, viable: 1 });
    // Why it surfaced: the winning angle, its scores and its save ids, never wording.
    expect(logged.harness.surfaced).toMatchObject({ angle: 'cross_context', revised: false, beat: [] });
    expect(logged.harness.surfaced.saveIds.every((id: string) => saveIds.includes(id))).toBe(true);
    expect(JSON.stringify(info.mock.calls)).not.toContain('grandmother');
  } finally { info.mockRestore(); }
  expect((await liveBodies()).map(row => row.body)).toEqual([lead]);
});

it.each([
  { locale: 'en-US', invalid: invented, selected: lead },
  { locale: 'ko-KR', invalid: '요리 수업을 듣고 깨진 그릇을 손보면서 설명서 없이 하는 법을 배웠어요.',
    selected: '할머니는 냄새로 간을 맞추고 금으로 이은 그릇엔 금이 남아 있어요. 손이 아는 만큼 먼저 해 봐요.' },
])('drops a flagged lead repeated as a secondary entry before $locale publication', async ({ locale, invalid, selected }) => {
  await t.sql`UPDATE profiles SET preferred_locale=${locale} WHERE id=${profileId}`;
  const provider = recordedProvider({
    reply: input => ({ entries: input.angle === 'cross_context' ? [reading(invalid)] : [reading(selected), reading(invalid, 'tension')] }),
    judge: input => ({ candidates: input.candidates.map((candidate, index) => ({ index,
      scores: scores(candidate.body === invalid ? 5 : 3), inventsFacts: candidate.body === invalid, reasons: [] })) }),
  });
  expect((await refresh(provider, { reason: 'signals_changed' })).entryCount).toBe(1);
  expect(provider.reviewTopOfMind.mock.calls.map(([input]) => input.entries.map(entry => entry.body))).toEqual([[selected]]);
  expect(await liveBodies()).toEqual([{ body: selected }]);
  const citations = await t.sql`SELECT c.signal_id FROM top_of_mind_entry_signals c JOIN top_of_mind_entries e ON e.id=c.entry_id
    JOIN top_of_minds a ON a.id=e.top_of_mind_id WHERE a.profile_id=${profileId} AND a.status='live'`;
  expect(citations.map(row => row.signal_id).sort()).toEqual([...signalIds].sort());
});

it('abstains from all fact-flagged leads and keeps the current reading and a human lock on a repeated repair', async () => {
  const human = 'The crack is part of this bowl for me.';
  await refresh(recordedProvider({ judge: false, reply: () => ({ entries: [reading(lead), reading(human, 'tension')] }) }));
  const older = 'Cooking by feel and a mended bowl — you trust the hand over the plan.';
  await t.sql`UPDATE top_of_mind_entries SET locked_at=now() WHERE body=${human}`;
  await t.sql`UPDATE top_of_mind_entries SET body=${older} WHERE body=${lead}`;
  await t.sql`UPDATE top_of_mind_entry_signals c SET entry_body_revision=e.body_revision FROM top_of_mind_entries e WHERE e.id=c.entry_id`;
  const [before] = await t.sql`SELECT id, version FROM top_of_minds WHERE profile_id=${profileId} AND status='live'`;
  const otherFalse = 'You fixed a bowl in a pottery class and brought it to the cooking lesson.';
  const provider = recordedProvider({
    reply: input => ({ entries: [reading(input.angle === 'change' ? otherFalse : invented)] }),
    judge: input => ({ candidates: input.candidates.map((_, index) => ({ index, scores: scores(5), inventsFacts: true, reasons: [] })) }),
  });
  await expect(refresh(provider)).rejects.toThrow(/publication checks/);
  expect(provider.synthesizeTopOfMind).toHaveBeenCalledTimes(3);
  expect(provider.synthesizeTopOfMind.mock.calls[2]![0].revision!.reasons).toEqual([expect.stringContaining('Remove every event')]);
  expect(provider.judgeTopOfMindCandidates).toHaveBeenCalledOnce();
  expect(provider.reviewTopOfMind.mock.calls.map(([request]) => request.entries.map(entry => entry.body))).toEqual([[older]]);
  expect(await t.sql`SELECT id, version FROM top_of_minds WHERE profile_id=${profileId} AND status='live'`).toEqual([before]);
  expect(await liveBodies()).toEqual([{ body: older }, { body: human }]);
});

it('reserves both comparative passes and publishes only the repaired draft after review', async () => {
  await refresh(recordedProvider({ judge: false }));
  const replacement = 'The repaired bowl and the unmeasured meal let the hands decide what the instructions leave open.';
  const badRevision = 'You brought a bowl you repaired into a cooking lesson and decided against a written recipe.';
  const provider = recordedProvider({
    reply: input => ({ entries: [reading(input.revision
      ? input.revision.reasons.includes('Recheck the most specific detail.') ? badRevision : replacement
      : input.angle === 'cross_context' ? invented : 'The cooking notebook and repair kit have become a way to test things by hand.')] }),
    judge: input => ({ candidates: input.candidates.map((candidate, index) => ({ index,
      // The other draft's lead is under the floor here. Since 2026-12-28 one that
      // clears it is published too, and would stand without a repair (next test).
      scores: scores(candidate.body === badRevision ? 5 : index === 0 ? 4 : 2),
      inventsFacts: false, reasons: ['Recheck the most specific detail.'] })) }),
    review: async input => {
      const verdict = await approveReadingReview(input);
      for (const entry of verdict.entries) {
        if ([invented, badRevision].includes(input.entries[entry.index]?.body ?? '')) {
          entry.grounded = false;
          entry.problem = 'The saves do not mention a cooking class.';
        }
      }
      return verdict;
    },
  });
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    expect((await refresh(provider, { comparison: true })).entryCount).toBe(1);
    expect(provider.synthesizeTopOfMind.mock.calls.map(([call]) => call.angle ?? (call.revision ? 'repair' : 'plain')))
      .toEqual(['cross_context', 'change', 'repair']);
    expect(provider.synthesizeTopOfMind.mock.calls[2]![0].revision?.reasons).toEqual([
      expect.stringContaining('Remove every event'), 'The saves do not mention a cooking class.',
    ]);
    expect(provider.judgeTopOfMindCandidates).toHaveBeenCalledOnce();
    expect(provider.reviewTopOfMind.mock.calls.map(([request]) => request.comparison?.proposedCount)).toEqual([1, 1]);
    const assessment = info.mock.calls.find(call => call[0] === '[top-of-mind] publication assessment')!;
    expect(JSON.parse(assessment[1] as string).modelCalls).toEqual({
      total: 8, limit: TOP_OF_MIND_MAX_MODEL_CALLS, candidate: 2, critique: 1, revise: 0, select: 0, review: 4, retry: 1,
    });
    expect(await liveBodies()).toEqual([{ body: replacement }]);
  } finally { info.mockRestore(); }
});

it('publishes the other draft\'s scored lead when the review refuses the best one, without a repair', async () => {
  const other = 'The cooking notebook and repair kit have become a way to test things by hand.';
  const provider = recordedProvider({
    reply: input => ({ entries: [reading(input.angle === 'cross_context' ? invented : other)] }),
    judge: input => ({ candidates: input.candidates.map((_, index) => ({ index, scores: scores(index === 0 ? 4 : 3), inventsFacts: false, reasons: [] })) }),
    review: async input => {
      const verdict = await approveReadingReview(input);
      for (const entry of verdict.entries) if (input.entries[entry.index]?.body === invented) { entry.grounded = false; entry.problem = 'The saves do not mention a cooking class.'; }
      return verdict;
    },
  });
  expect((await refresh(provider)).entryCount).toBe(1);
  expect(provider.synthesizeTopOfMind).toHaveBeenCalledTimes(2);
  expect(await liveBodies()).toEqual([{ body: other }]);
});

it('counts failed default drafts and one repair without paying for a judge or publishing', async () => {
  const provider = recordedProvider({ reply: () => ({ entries: [reading('These saves suggest a slower kitchen.')] }) });
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    await expect(refresh(provider, { reason: 'signals_changed' })).rejects.toThrow(/publication checks/);
    expect(provider.synthesizeTopOfMind).toHaveBeenCalledTimes(3);
    expect(provider.judgeTopOfMindCandidates).not.toHaveBeenCalled();
    expect(provider.reviewTopOfMind).not.toHaveBeenCalled();
    const assessment = info.mock.calls.find(call => call[0] === '[top-of-mind] publication assessment')!;
    expect(JSON.parse(assessment[1] as string).modelCalls).toMatchObject({ total: 3, candidate: 2, retry: 1 });
    expect(await liveBodies()).toEqual([]);
  } finally { info.mockRestore(); }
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
/* A reading written before the line bar is rewritten once instead
   (`line-bar.ts`, 2026-12-28), so these date theirs after it. */
const afterTheBar = () => t.sql`UPDATE top_of_minds SET created_at=GREATEST(created_at, ${LINE_BAR_SINCE.toISOString()}::timestamptz) WHERE profile_id=${profileId}`;

it('writes a lead from before the line bar again, though nothing new arrived', async () => {
  await refresh(recordedProvider());
  await t.sql`UPDATE top_of_minds SET created_at=${new Date(LINE_BAR_SINCE.getTime() - 60_000).toISOString()} WHERE profile_id=${profileId}`;
  const again = recordedProvider();
  await refresh(again, { reason: 'signals_changed', now: dayLater() });
  expect(again.synthesizeTopOfMind.mock.calls.every(([call]) => !call.maintain)).toBe(true);
  expect(again.judgeTopOfMindCandidates).toHaveBeenCalled();
});

it('writes a reading that only asks again, though nothing new arrived, since home starts with a statement (founder, 2026-12-28)', async () => {
  await refresh(recordedProvider()); await afterTheBar();
  await t.sql`UPDATE top_of_mind_entries e SET body='금 간 그릇을 할머니께 보여 드리면 어때요?' FROM top_of_minds a WHERE a.id=e.top_of_mind_id AND a.profile_id=${profileId}`;
  await t.sql`UPDATE top_of_mind_entry_signals c SET entry_body_revision=e.body_revision FROM top_of_mind_entries e WHERE e.id=c.entry_id`;
  const again = recordedProvider();
  await refresh(again, { reason: 'signals_changed', now: dayLater() });
  expect(again.synthesizeTopOfMind.mock.calls.every(([call]) => !call.maintain)).toBe(true);
  expect((await liveBodies()).map(row => row.body)).toEqual([lead]);
});

it('does not show a stored line with an English word left in its Korean, keeps it, and writes it again (founder, 2026-12-28)', async () => {
  await refresh(recordedProvider()); await afterTheBar();
  const say = async (body: string) => {
    await t.sql`UPDATE top_of_mind_entries e SET body=${body} FROM top_of_minds a WHERE a.id=e.top_of_mind_id AND a.profile_id=${profileId}`;
    await t.sql`UPDATE top_of_mind_entry_signals c SET entry_body_revision=e.body_revision FROM top_of_mind_entries e WHERE e.id=c.entry_id`;
    return (await getLiveTopOfMind(t.db as never, { profileId }))!.entries.map(entry => entry.body);
  };
  const plain = '할머니의 손맛처럼 금 간 그릇도 손이 먼저 알지도 몰라요.', left = '할머니는 재지 않는데 그릇의 mending만은 귀하다고 해요.';
  expect(await say(plain)).toEqual([plain]);
  expect(await say(left)).toEqual([]);
  expect((await liveBodies()).map(row => row.body)).toEqual([left]);
  const again = recordedProvider();
  await refresh(again, { reason: 'signals_changed', now: dayLater() });
  expect(again.synthesizeTopOfMind.mock.calls.every(([call]) => !call.maintain)).toBe(true);
  expect((await liveBodies()).map(row => row.body)).toEqual([lead]);
  /* Theirs once they keep it, whatever it says. */
  await say(left); await t.sql`UPDATE top_of_mind_entries SET pinned_at=now()`;
  expect((await getLiveTopOfMind(t.db as never, { profileId }))!.entries.map(entry => entry.body)).toEqual([left]);
});

it('keeps what stands, and asks for nothing more, when no draft clears the bar (2026-12-28)', async () => {
  await refresh(recordedProvider());
  const weak = recordedProvider({ reply: () => ({ entries: [reading('Her cooking by smell and the gold in the bowl are both slow.')] }),
    judge: input => ({ candidates: input.candidates.map((_, index) => ({ index, scores: { ...scores(5), next: 2 }, inventsFacts: false, reasons: [] })) }) });
  expect((await refresh(weak)).reason).toBe('no_change');
  expect((await liveBodies()).map(row => row.body)).toEqual([lead]);
  expect(weak.synthesizeTopOfMind.mock.calls.every(([call]) => !call.revision)).toBe(true);
});

it('stores the saves the writer chose, and drops a lead that rests on fewer than two real ones (2026-12-28)', async () => {
  await refresh(recordedProvider({ reply: () => ({ leadSaveIds: [...saveIds, 'made-up'], entries: [reading(lead)] }) }));
  const [row] = await t.sql`SELECT e.ground_save_ids FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id WHERE a.profile_id=${profileId} AND a.status='live'`;
  expect([...row.ground_save_ids].sort()).toEqual([...saveIds].sort());
  await expect(refresh(recordedProvider({ reply: () => ({ leadSaveIds: [saveIds[0]!], entries: [reading('One bowl, one lead.')] }) }))).rejects.toThrow();
  expect((await liveBodies()).map(each => each.body)).toEqual([lead]);
});

it('maintains a standing reading in one write when nothing new arrived, and may keep it as is', async () => {
  await refresh(recordedProvider());
  await afterTheBar();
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
  expect(fresh.synthesizeTopOfMind.mock.calls.map(([call]) => call.angle)).toEqual(['cross_context', 'change']);
  for (const [request] of fresh.synthesizeTopOfMind.mock.calls) {
    expect(request.saves?.map(row => row.id)).toContain(save.id);
    expect(request.currentEntries?.map(row => row.body)).toContain(lead);
  }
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
  await afterTheBar();
  for (const reply of [
    () => ({ entries: [{ type: 'pattern' as const, body: formal, citedSignalIds: signalIds }, { type: 'tension' as const, body: dashed, citedSignalIds: signalIds }] }),
    () => ({ noChange: true, entries: [] }),
  ]) {
    await afterTheBar();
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
