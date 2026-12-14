/** WRITING A READING THAT CAN LAND (insight goal, 2026-11-28).
 *
 * WHAT THIS MOCKS, AND WHY: the model provider, with recorded replies. No
 * live model is called; the harness's choices are pure given those replies. */
import { describe, expect, it, vi } from 'vitest';
import { changeAngleRuns, ReadingCallBudget, ReadingCallBudgetError, TOP_OF_MIND_MAX_MODEL_CALLS, writeReading } from './top-of-mind-harness.js';
import type { TopOfMindJudgeInput, TopOfMindJudgeResult, TopOfMindSynthesisInput, TopOfMindSynthesisResult } from './model-provider.js';

const input: TopOfMindSynthesisInput = { profileId: 'p', preferredLocale: 'en-US', provisional: false,
  signals: [{ id: 'a', statement: 'A', confidence: 50, evidenceCount: 2, lastEvidenceAt: null, inspirationIds: ['s1'] },
    { id: 'b', statement: 'B', confidence: 50, evidenceCount: 2, lastEvidenceAt: null, inspirationIds: ['s2'] }],
  saves: [{ id: 's1', savedAt: new Date('2026-11-01'), signalIds: ['a'], material: 'saved 2026-11-01 · note\ntheir words: one' },
    { id: 's2', savedAt: new Date('2026-11-02'), signalIds: ['b'], material: 'saved 2026-11-02 · image\nimage shows: two' }],
  lockedEntries: [], currentEntries: [], recentFeedback: [] };
const entry = (body: string) => ({ type: 'pattern' as const, body, citedSignalIds: ['a', 'b'] });
const scores = (n: number) => ({ specific: n, surprising: n, connective: n, tension: n, evidenced: n, confident: n });
const verdict = (index: number, n: number, reasons: string[] = [], inventsFacts = false) => ({ index, scores: scores(n), inventsFacts, reasons });
const pass = (result: TopOfMindSynthesisResult) => ({ lead: result.entries[0] ?? null, reasons: [] });
const savesFor = () => ['s1', 's2'];

function provider(judge: (input: TopOfMindJudgeInput) => TopOfMindJudgeResult) {
  const synthesizeTopOfMind = vi.fn(async (request: TopOfMindSynthesisInput): Promise<TopOfMindSynthesisResult> =>
    ({ entries: [entry(request.revision ? 'Revised reading.' : `Draft from ${request.angle}.`)] }));
  return { synthesizeTopOfMind, judgeTopOfMindCandidates: vi.fn(async (request: TopOfMindJudgeInput) => judge(request)) };
}

describe('writeReading', () => {
  it('chooses a higher-scoring tension over an inferior cross-context draft', async () => {
    const fake = provider(request => ({
      candidates: request.candidates.map((row, index) => verdict(index, row.body.includes('tension') ? 4 : 2)),
    }));
    const budget = new ReadingCallBudget();
    const written = await writeReading({ provider: fake, input, check: pass, savesFor, budget, priorReadingVisible: false, publicationReserve: 3 });
    expect(written.result.entries[0]!.body).toBe('Draft from tension.');
    expect(fake.synthesizeTopOfMind.mock.calls.map(([call]) => call.angle)).toEqual(['cross_context', 'tension']);
    expect(fake.judgeTopOfMindCandidates.mock.calls[0]![0].saves.map(row => row.id)).toEqual(['s1', 's2']);
    expect(written).toMatchObject({ chosen: 'candidate', candidates: 2, viable: 2, score: 24 });
    expect(budget.total).toBe(3);
  });

  it('breaks an equal-score tie in favor of cross-context diversity regardless of verdict order', async () => {
    const fake = provider(request => ({ candidates: request.candidates.map((_, index) => verdict(index, 4)).reverse() }));
    const written = await writeReading({ provider: fake, input, check: pass, savesFor, budget: new ReadingCallBudget(), priorReadingVisible: false, publicationReserve: 3 });
    expect(written.result.entries[0]!.body).toBe('Draft from cross_context.');
    expect(fake.synthesizeTopOfMind).toHaveBeenCalledTimes(2);
  });

  it.each([3, 4, 5])('revises a fixable lead and switches only for a better revision, score %s', async revisionScore => {
    const fake = provider(request => request.candidates.some(row => row.body === 'Revised reading.')
      ? { candidates: [verdict(0, 4), verdict(1, revisionScore)] }
      : { candidates: request.candidates.map((_, index) => index === 0 ? verdict(0, 4, ['shorten the second sentence']) : verdict(index, 3)) });
    const budget = new ReadingCallBudget();
    const result = await writeReading({ provider: fake, input, check: pass, savesFor, budget, priorReadingVisible: false, publicationReserve: 3 });
    expect(fake.synthesizeTopOfMind.mock.calls[2]![0].revision).toEqual({
      draft: [entry('Draft from cross_context.')], reasons: ['shorten the second sentence'],
    });
    expect(result.chosen).toBe(revisionScore > 4 ? 'revision' : 'candidate');
    expect(budget.calls).toEqual({ candidate: 2, critique: 1, revise: 1, select: 1, review: 0, retry: 0 });
  });

  it('drops a fact-flagged draft even when its other scores are stronger', async () => {
    const fake = provider(request => ({
      candidates: request.candidates.map((_, index) => index === 0 ? verdict(index, 5, [], true) : verdict(index, 2)),
    }));
    const result = await writeReading({ provider: fake, input, check: pass, savesFor, budget: new ReadingCallBudget(), priorReadingVisible: false, publicationReserve: 3 });
    expect(result.result.entries[0]?.body).toBe('Draft from tension.');
    expect(result.score).toBe(12);
  });

  it('abstains when all viable leads invent facts', async () => {
    const fake = provider(request => ({ candidates: request.candidates.map((_, index) => verdict(index, 5, [], true)) }));
    const result = await writeReading({ provider: fake, input, check: pass, savesFor, budget: new ReadingCallBudget(), priorReadingVisible: false, publicationReserve: 3 });
    expect(result).toMatchObject({ chosen: 'abstained', score: null });
    expect(fake.synthesizeTopOfMind).toHaveBeenCalledTimes(2);
    expect(fake.judgeTopOfMindCandidates).toHaveBeenCalledOnce();
  });

  it('falls back to another grounded candidate when both compared leads are disqualified', async () => {
    const fake = provider(request => request.candidates.some(row => row.body === 'Revised reading.')
      ? { candidates: [verdict(0, 5, [], true), verdict(1, 5, [], true)] }
      : { candidates: request.candidates.map((_, index) => index === 0 ? verdict(0, 4, ['repair the lead']) : verdict(index, 3)) });
    const result = await writeReading({ provider: fake, input, check: pass, savesFor, budget: new ReadingCallBudget(), priorReadingVisible: false, publicationReserve: 3 });
    expect(result.result.entries[0]?.body).toBe('Draft from tension.');
    expect(result.chosen).toBe('candidate');
  });

  it('judges equivalent leads only once and does not compare a revision with the same wording and sources', async () => {
    const fake = provider(request => ({
      candidates: request.candidates.map((_, index) => verdict(index, 4, ['improve the lead'])),
    }));
    const identical = entry('고친  그릇과 손맛을 함께 남겼어요.');
    fake.synthesizeTopOfMind.mockImplementation(async request => ({ entries: [request.revision
      ? { ...identical, body: identical.body.replace('  ', ' ').normalize('NFD'), citedSignalIds: ['b', 'a'] }
      : identical] }));
    const result = await writeReading({ provider: fake, input: { ...input, preferredLocale: 'ko-KR' }, check: pass,
      savesFor: row => row.citedSignalIds.map(id => id === 'a' ? 's1' : 's2'), budget: new ReadingCallBudget(), priorReadingVisible: false, publicationReserve: 3 });
    expect(fake.judgeTopOfMindCandidates).toHaveBeenCalledOnce();
    expect(fake.judgeTopOfMindCandidates.mock.calls[0]![0].candidates).toHaveLength(1);
    expect(result).toMatchObject({ chosen: 'candidate', candidates: 2, viable: 1 });
    expect(fake.synthesizeTopOfMind).toHaveBeenCalledTimes(3);
  });

  it('reserves both comparison reviews and the repair write before optional revision', async () => {
    const fake = provider(request => ({ candidates: request.candidates.map((_, index) => verdict(index, 4, ['a concrete fix'])) }));
    const budget = new ReadingCallBudget();
    await writeReading({ provider: fake, input, check: pass, savesFor, budget, priorReadingVisible: true, publicationReserve: 5 });
    expect(budget.remaining()).toBe(5);
    expect(budget.calls).toMatchObject({ candidate: 2, critique: 1, revise: 0, select: 0 });
  });

  it('only judges candidates that passed the checks, and hands back a rejected draft when none did', async () => {
    const fake = provider(() => ({ candidates: [verdict(0, 3)] }));
    const onlyTension = (result: TopOfMindSynthesisResult) => ({ lead: result.entries[0]!.body.includes('tension') ? result.entries[0]! : null, reasons: [] });
    await writeReading({ provider: fake, input, check: onlyTension, savesFor, budget: new ReadingCallBudget(), priorReadingVisible: false, publicationReserve: 3 });
    expect(fake.judgeTopOfMindCandidates.mock.calls[0]![0].candidates.map(row => row.body)).toEqual(['Draft from tension.']);
    const none = await writeReading({ provider: fake, input, check: () => ({ lead: null, reasons: ['x'] }), savesFor, budget: new ReadingCallBudget(), priorReadingVisible: false, publicationReserve: 3 });
    expect(none).toMatchObject({ viable: 0, chosen: 'candidate' });
  });

  it('survives a judge outage with the first viable candidate, and one failed candidate', async () => {
    const fake = provider(() => { throw new Error('judge down'); });
    fake.synthesizeTopOfMind.mockRejectedValueOnce(new Error('one candidate failed'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const written = await writeReading({ provider: fake, input, check: pass, savesFor, budget: new ReadingCallBudget(), priorReadingVisible: false, publicationReserve: 3 });
      expect(written).toMatchObject({ chosen: 'candidate', candidates: 1, score: null });
      expect(JSON.stringify(warn.mock.calls)).not.toContain('judge down');
    } finally { warn.mockRestore(); }
  });

  it('writes one candidate when the provider has no judge (the recorded clients)', async () => {
    const synthesizeTopOfMind = vi.fn(async () => ({ entries: [entry('Only one.')] }));
    const budget = new ReadingCallBudget();
    const written = await writeReading({ provider: { synthesizeTopOfMind }, input, check: pass, savesFor, budget, priorReadingVisible: false, publicationReserve: 3 });
    expect(written).toMatchObject({ chosen: 'single', candidates: 1 });
    expect(synthesizeTopOfMind).toHaveBeenCalledOnce();
    expect(synthesizeTopOfMind.mock.calls[0]).toEqual([input]);
  });
});

describe('ReadingCallBudget', () => {
  it('hands the judge the distant groups the writer was given, within the same calls', async () => {
    const fake = provider(request => ({ candidates: request.candidates.map((_, index) => verdict(index, 4)) }));
    const groups = [{ saveIds: ['s1', 's2'], signalIds: ['a', 'b'], reason: 'same phrase "x" in saves behind different patterns, 4 months apart' }];
    const budget = new ReadingCallBudget();
    const written = await writeReading({ provider: fake, input: { ...input, distantGroups: groups }, check: pass, savesFor, budget, priorReadingVisible: true, publicationReserve: 3 });
    expect(fake.synthesizeTopOfMind.mock.calls.map(([call]) => call.angle)).toEqual(['cross_context', 'change']);
    expect(fake.judgeTopOfMindCandidates.mock.calls[0]![0].groups).toEqual([{ saveIds: ['s1', 's2'], reason: groups[0]!.reason }]);
    // An exact tie keeps the cross-context lead.
    expect(written.result.entries[0]!.body).toBe('Draft from cross_context.');
    expect(budget.total).toBe(3);
  });

  it('revises a change draft as a change draft when groups were offered, and leaves #550\'s revision alone otherwise', async () => {
    const judge = (request: TopOfMindJudgeInput) => ({ candidates: request.candidates.map((row, index) =>
      verdict(index, row.body.includes('change') ? 5 : 3, row.body.includes('change') ? ['tighten'] : [])) });
    const groups = [{ saveIds: ['s1', 's2'], signalIds: ['a', 'b'], reason: 'r' }];
    const withGroups = provider(judge);
    await writeReading({ provider: withGroups, input: { ...input, distantGroups: groups }, check: pass, savesFor, budget: new ReadingCallBudget(), priorReadingVisible: true, publicationReserve: 3 });
    expect(withGroups.synthesizeTopOfMind.mock.calls.find(([call]) => call.revision)![0].revision!.angle).toBe('change');
    const without = provider(judge);
    await writeReading({ provider: without, input, check: pass, savesFor, budget: new ReadingCallBudget(), priorReadingVisible: true, publicationReserve: 3 });
    expect(without.synthesizeTopOfMind.mock.calls.find(([call]) => call.revision)![0].revision).not.toHaveProperty('angle');
  });

  it('says when the change draft runs: two drafts fit after the reserve, and a reading is visible', () => {
    expect(changeAngleRuns({ hasJudge: true, budget: new ReadingCallBudget(), publicationReserve: 3, priorReadingVisible: true })).toBe(true);
    expect(changeAngleRuns({ hasJudge: true, budget: new ReadingCallBudget(), publicationReserve: 3, priorReadingVisible: false })).toBe(false);
    expect(changeAngleRuns({ hasJudge: false, budget: new ReadingCallBudget(), publicationReserve: 3, priorReadingVisible: true })).toBe(false);
    expect(changeAngleRuns({ hasJudge: true, budget: new ReadingCallBudget(), publicationReserve: 6, priorReadingVisible: true })).toBe(false);
  });

  /* WHY IT SURFACED (Mithril brief, 2026-11-28): the record names the
     winning angle, what it beat and every score, and carries no wording. */
  it('records why the winner surfaced: its angle, what it beat, the six scores and its saves, never words', async () => {
    const fake = provider(request => ({
      candidates: request.candidates.map((row, index) => row.body.includes('tension')
        ? { index, scores: { ...scores(1), connective: 2, tension: 2 }, inventsFacts: false, reasons: [] } : verdict(index, 1)),
    }));
    const written = await writeReading({ provider: fake, input, check: pass, savesFor, budget: new ReadingCallBudget(), priorReadingVisible: false, publicationReserve: 3 });
    expect(written.surfaced).toEqual({ angle: 'tension', revised: false, scores: { ...scores(1), connective: 2, tension: 2 },
      beat: [{ angle: 'cross_context', revised: false, scores: scores(1) }], saveIds: ['s1', 's2'] });
    const logged = JSON.stringify(written.surfaced);
    for (const words of ['Draft from', 'their words', 'image shows', 'one', 'two']) expect(logged).not.toContain(words);

    const revising = provider(request => request.candidates.some(row => row.body === 'Revised reading.')
      ? { candidates: [verdict(0, 3), verdict(1, 5)] }
      : { candidates: request.candidates.map((_, index) => index === 0 ? verdict(0, 4, ['shorten']) : verdict(index, 3)) });
    const revised = await writeReading({ provider: revising, input, check: pass, savesFor, budget: new ReadingCallBudget(), priorReadingVisible: false, publicationReserve: 3 });
    expect(revised.surfaced).toMatchObject({ angle: 'cross_context', revised: true, scores: scores(5),
      beat: [{ angle: 'cross_context', revised: false, scores: scores(3) }] });

    const single = await writeReading({ provider: { synthesizeTopOfMind: fake.synthesizeTopOfMind }, input, check: pass, savesFor,
      budget: new ReadingCallBudget(), priorReadingVisible: false, publicationReserve: 3 });
    expect(single.surfaced).toEqual({ angle: null, revised: false, scores: null, beat: [], saveIds: ['s1', 's2'] });
  });

  it('bounds every refresh at the documented number of calls', async () => {
    const budget = new ReadingCallBudget();
    for (let i = 0; i < TOP_OF_MIND_MAX_MODEL_CALLS; i++) await budget.spend('review', async () => i);
    await expect(budget.spend('retry', async () => 0)).rejects.toBeInstanceOf(ReadingCallBudgetError);
    expect(budget.total).toBe(TOP_OF_MIND_MAX_MODEL_CALLS);
  });
  it('counts real calls: a review with the comparison is two', async () => {
    const budget = new ReadingCallBudget();
    for (let i = 0; i < TOP_OF_MIND_MAX_MODEL_CALLS - 1; i++) await budget.spend('candidate', async () => i);
    await expect(budget.spend('review', async () => 0, 2)).rejects.toBeInstanceOf(ReadingCallBudgetError);
    expect(await budget.spend('review', async () => 'one')).toBe('one');
    expect(budget.calls.review).toBe(1);
  });
});
