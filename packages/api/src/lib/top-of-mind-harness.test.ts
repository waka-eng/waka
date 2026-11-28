/** WRITING A READING THAT CAN LAND (insight goal, 2026-11-28).
 *
 * WHAT THIS MOCKS, AND WHY: the model provider, with recorded replies. No
 * live model is called; the harness's choices are pure given those replies. */
import { describe, expect, it, vi } from 'vitest';
import { ReadingCallBudget, ReadingCallBudgetError, TOP_OF_MIND_CANDIDATES, TOP_OF_MIND_MAX_MODEL_CALLS, writeReading } from './top-of-mind-harness.js';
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
  it('writes three angled candidates, prefers the cross-context pairing even when it scores lower, revises it with its critique, and keeps the revision', async () => {
    const fake = provider(request => request.candidates.length === 3
      ? { candidates: [verdict(0, 2, ['the second sentence only restates the photo']), verdict(1, 4), verdict(2, 3)] }
      : { candidates: [verdict(0, 4), verdict(1, 5)] });
    const budget = new ReadingCallBudget();
    const written = await writeReading({ provider: fake, input, check: pass, savesFor, budget });
    expect(fake.synthesizeTopOfMind.mock.calls.slice(0, TOP_OF_MIND_CANDIDATES).map(([call]) => call.angle)).toEqual(['cross_context', 'tension', 'change']);
    const revision = fake.synthesizeTopOfMind.mock.calls[3]![0].revision!;
    expect(revision.draft.map(row => row.body)).toEqual(['Draft from cross_context.']);
    expect(revision.reasons).toEqual(['the second sentence only restates the photo']);
    // The judge reads the material behind the leads, not just their words.
    expect(fake.judgeTopOfMindCandidates.mock.calls[0]![0].saves.map(row => row.id)).toEqual(['s1', 's2']);
    expect(written).toMatchObject({ chosen: 'revision', candidates: 3, viable: 3, score: 30 });
    expect(written.result.entries[0]!.body).toBe('Revised reading.');
    expect(budget.calls).toEqual({ candidate: 3, critique: 1, revise: 1, select: 1, review: 0, retry: 0 });
  });

  it('keeps the original when its revision scores lower, and never prefers a cross-context draft that invents a fact', async () => {
    const fake = provider(request => request.candidates.length === 3
      ? { candidates: [verdict(0, 5, [], true), verdict(1, 3, ['too long']), verdict(2, 2)] }
      : { candidates: [verdict(0, 4), verdict(1, 3)] });
    const written = await writeReading({ provider: fake, input, check: pass, savesFor, budget: new ReadingCallBudget() });
    expect(written.chosen).toBe('candidate');
    expect(written.result.entries[0]!.body).toBe('Draft from tension.');
  });

  it('skips the revision when the critique finds nothing to fix', async () => {
    const fake = provider(() => ({ candidates: [verdict(0, 5), verdict(1, 3), verdict(2, 3)] }));
    const budget = new ReadingCallBudget();
    const written = await writeReading({ provider: fake, input, check: pass, savesFor, budget });
    expect(written).toMatchObject({ chosen: 'candidate', score: 30 });
    expect(budget.total).toBe(4);
  });

  it('only judges candidates that passed the checks, and hands back a rejected draft when none did', async () => {
    const fake = provider(() => ({ candidates: [verdict(0, 3)] }));
    const onlyTension = (result: TopOfMindSynthesisResult) => ({ lead: result.entries[0]!.body.includes('tension') ? result.entries[0]! : null, reasons: [] });
    await writeReading({ provider: fake, input, check: onlyTension, savesFor, budget: new ReadingCallBudget() });
    expect(fake.judgeTopOfMindCandidates.mock.calls[0]![0].candidates.map(row => row.body)).toEqual(['Draft from tension.']);
    const none = await writeReading({ provider: fake, input, check: () => ({ lead: null, reasons: ['x'] }), savesFor, budget: new ReadingCallBudget() });
    expect(none).toMatchObject({ viable: 0, chosen: 'candidate' });
  });

  it('survives a judge outage with the first viable candidate, and one failed candidate', async () => {
    const fake = provider(() => { throw new Error('judge down'); });
    fake.synthesizeTopOfMind.mockRejectedValueOnce(new Error('one candidate failed'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const written = await writeReading({ provider: fake, input, check: pass, savesFor, budget: new ReadingCallBudget() });
      expect(written).toMatchObject({ chosen: 'candidate', candidates: 2, score: null });
      expect(JSON.stringify(warn.mock.calls)).not.toContain('judge down');
    } finally { warn.mockRestore(); }
  });

  it('writes one candidate when the provider has no judge (the recorded clients)', async () => {
    const synthesizeTopOfMind = vi.fn(async () => ({ entries: [entry('Only one.')] }));
    const budget = new ReadingCallBudget();
    const written = await writeReading({ provider: { synthesizeTopOfMind }, input, check: pass, savesFor, budget });
    expect(written).toMatchObject({ chosen: 'single', candidates: 1 });
    expect(synthesizeTopOfMind).toHaveBeenCalledOnce();
    expect(synthesizeTopOfMind.mock.calls[0]).toEqual([input]);
  });
});

describe('ReadingCallBudget', () => {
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
