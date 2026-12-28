/** WRITING A READING THAT CAN LAND (insight goal, 2026-11-28).
 *
 * WHAT THIS MOCKS, AND WHY: the model provider, with recorded replies. No
 * live model is called; the harness's choices are pure given those replies. */
import { describe, expect, it, vi } from 'vitest';
import { changeAngleRuns, ReadingCallBudget, ReadingCallBudgetError, TOP_OF_MIND_MAX_MODEL_CALLS, writeReading } from './top-of-mind-harness.js';
import { sameThought } from '../../../web/src/lib/same-thought.js';
import type { TopOfMindJudgeInput, TopOfMindJudgeResult, TopOfMindSynthesisInput, TopOfMindSynthesisResult } from './model-provider.js';

const input: TopOfMindSynthesisInput = { profileId: 'p', preferredLocale: 'en-US', provisional: false,
  signals: [{ id: 'a', statement: 'A', confidence: 50, evidenceCount: 2, lastEvidenceAt: null, inspirationIds: ['s1'] },
    { id: 'b', statement: 'B', confidence: 50, evidenceCount: 2, lastEvidenceAt: null, inspirationIds: ['s2'] }],
  saves: [{ id: 's1', savedAt: new Date('2026-11-01'), signalIds: ['a'], material: 'saved 2026-11-01 · note\ntheir words: one' },
    { id: 's2', savedAt: new Date('2026-11-02'), signalIds: ['b'], material: 'saved 2026-11-02 · image\nimage shows: two' }],
  lockedEntries: [], currentEntries: [], recentFeedback: [] };
const entry = (body: string) => ({ type: 'pattern' as const, body, citedSignalIds: ['a', 'b'] });
const scores = (n: number) => ({ next: n, stance: n, new: n, matters: n, evidenced: n, clear: n });
const verdict = (index: number, n: number, reasons: string[] = [], inventsFacts = false) => ({ index, scores: scores(n), inventsFacts, reasons });
const pass = (result: TopOfMindSynthesisResult) => ({ lead: result.entries[0] ?? null, reasons: [] });
const savesFor = () => ['s1', 's2'];

function provider(judge: (input: TopOfMindJudgeInput) => TopOfMindJudgeResult) {
  const synthesizeTopOfMind = vi.fn(async (request: TopOfMindSynthesisInput): Promise<TopOfMindSynthesisResult> =>
    ({ entries: [entry(request.revision ? 'Revised reading.' : `Draft from ${request.angle}.`)] }));
  return { synthesizeTopOfMind, judgeTopOfMindCandidates: vi.fn(async (request: TopOfMindJudgeInput) => judge(request)) };
}

/* Every line is read against the bar, not only the first (founder,
   2026-12-28: "Only those things should be in the speech bubble"). */
describe('the lines beside the lead', () => {
  const kept = { ...entry('A line the person kept.'), type: 'question' as const };
  const drafts: Record<string, string[]> = { cross_context: ['Mina could test the bakery menu.', 'Paint fades before leases end.', 'An unread third line about rivers.'],
    tension: ['Grandfather never heard your violin.', 'Runners sleep badly before races.'] };
  const written = (judge: (body: string) => TopOfMindJudgeResult['candidates'][number]) => {
    const judged = vi.fn(async (request: TopOfMindJudgeInput) => ({ candidates: request.candidates.map((row, index) => ({ ...judge(row.body), index })) }));
    return { judged, run: writeReading({ provider: { synthesizeTopOfMind: async request => ({ entries: [kept, ...drafts[request.angle!]!.map(entry)] }), judgeTopOfMindCandidates: judged }, input,
      check: result => { const mine = result.entries.filter(row => row.body !== kept.body); return { lead: mine[0] ?? null, reasons: [], written: mine }; },
      savesFor, budget: new ReadingCallBudget(), priorReadingVisible: false, publicationReserve: 3 }) };
  };
  it('scores both leads and both second lines in the one call, and publishes only what cleared the floor', async () => {
    const { judged, run } = written(body => verdict(0, body.startsWith('Mina') ? 5 : body.startsWith('Paint') ? 2 : 4));
    const reading = await run;
    expect(judged).toHaveBeenCalledOnce();
    expect(judged.mock.calls[0]![0].candidates).toHaveLength(4);
    expect(reading.result.entries.map(row => row.body)).toEqual([kept.body, 'Mina could test the bakery menu.', 'Runners sleep badly before races.', 'Grandfather never heard your violin.']);
  });
  /* "top of mind는 확실히 질문이 아닌 top of mind가 있어야하고" (founder, 2026-12-28). */
  const say = (lines: Record<string, string[]>, judge: (body: string) => TopOfMindJudgeResult['candidates'][number]) => {
    const asked = vi.fn(async (request: TopOfMindSynthesisInput) => ({ entries: lines[request.revision ? 'revised' : request.angle!]!.map(entry) }));
    return { asked, run: writeReading({ provider: { synthesizeTopOfMind: asked, judgeTopOfMindCandidates: async request => ({ candidates: request.candidates.map((row, index) => ({ ...judge(row.body), index })) }) },
      input, check: result => ({ lead: result.entries[0] ?? null, reasons: [], written: result.entries }), savesFor, budget: new ReadingCallBudget(), priorReadingVisible: false, publicationReserve: 3 }) };
  };
  it('leads with a line that states before a better one that asks, and says the question after it', async () => {
    const { asked, run } = say({ cross_context: ['What if Mina tested the bakery menu?'], tension: ['Grandfather never heard your violin.'] }, body => verdict(0, body.startsWith('What') ? 5 : 3));
    expect((await run).result.entries.map(row => row.body)).toEqual(['Grandfather never heard your violin.', 'What if Mina tested the bakery menu?']);
    expect(asked, 'a stated lead was sent back to be rewritten').toHaveBeenCalledTimes(2);
  });
  it('says the question and the claim, not the other draft\'s top of mind, when all of them are good', async () => {
    const { run } = say({ cross_context: ['Mina could test the bakery menu.', 'What would you cook for grandfather?'], tension: ['The bakery turns on who tastes it first.', 'Paint fades before leases end.'] }, body => verdict(0, body.startsWith('The bakery') ? 4 : body.startsWith('Mina') ? 5 : 3));
    expect((await run).result.entries.map(row => row.body)).toEqual(['Mina could test the bakery menu.', 'What would you cook for grandfather?', 'Paint fades before leases end.']);
  });
  it('asks once for a stated lead when every draft asks, and still says the question when that is all there is', async () => {
    const { asked, run } = say({ cross_context: ['What if Mina tested the bakery menu?'], tension: ['How about playing for grandfather?'], revised: ['Paint fades before leases end.'] }, body => verdict(0, body.startsWith('Paint') ? 2 : 4));
    const reading = await run;
    expect(asked.mock.calls.at(-1)![0].revision!.reasons.join(' ')).toMatch(/top of mind and must state it/);
    expect(reading.result.entries[0]!.body).toBe('What if Mina tested the bakery menu?');
  });
  it('never publishes a line that invents a fact, whatever it scored', async () => {
    const reading = await written(body => verdict(0, body.startsWith('Mina') ? 5 : 4, [], body.startsWith('Grandfather'))).run;
    expect(reading.result.entries.map(row => row.body)).not.toContain('Grandfather never heard your violin.');
  });
  it('lets a line that cleared the bar lead when neither lead did', async () => {
    const reading = await written(body => body.startsWith('Paint') ? verdict(0, 4)
      : { ...verdict(0, 5), scores: { ...scores(5), clear: 2 } }).run; // a high total does not make up for one low score
    expect(reading.chosen).toBe('candidate');
    expect(reading.result.entries.map(row => row.body)).toEqual([kept.body, 'Paint fades before leases end.']);
  });
  it('never publishes a line nobody would say out loud, whatever it scores', async () => {
    const reading = await written(body => body.startsWith('Paint') ? verdict(0, 3) : { ...verdict(0, 5), readsOnce: false }).run;
    expect(reading.result.entries.map(row => row.body)).toEqual([kept.body, 'Paint fades before leases end.']);
  });
  const both = (judge: (request: TopOfMindJudgeInput) => TopOfMindJudgeResult['candidates'], check: Parameters<typeof writeReading>[0]['check']) => writeReading({
    provider: { synthesizeTopOfMind: async request => ({ entries: (request.revision ? ['The revised lead about Mina.'] : drafts[request.angle!]!).map(entry) }), judgeTopOfMindCandidates: async request => ({ candidates: judge(request) }) },
    input, check, savesFor, budget: new ReadingCallBudget(), priorReadingVisible: false, publicationReserve: 3 });
  const every = (result: TopOfMindSynthesisResult) => ({ lead: result.entries[0] ?? null, reasons: [], written: result.entries });
  it('never puts in the lead a line the checks would refuse there: nothing is said', async () => {
    const reading = await both(({ candidates }) => candidates.map((row, index) => verdict(index, row.body.startsWith('Paint') ? 4 : 2)),
      result => result.entries[0]!.body.startsWith('Paint') ? { lead: null, reasons: ['not from the pair'], written: [] } : every(result));
    expect(reading.chosen).toBe('below_bar');
  });
  it.each([['scores', { scores: scores(2) }], ['is read twice', { readsOnce: false }]])('takes back a line that cleared the bar once and later %s under it', async (_, later) => {
    let reads = 0;
    const reading = await both(({ candidates }) => (reads += 1) === 1
      ? candidates.map((row, index) => verdict(index, row.body.startsWith('Mina') ? 4 : 2, row.body.startsWith('Mina') ? ['name who'] : []))
      : candidates.map((_, index) => ({ ...verdict(index, 2), ...(index === 0 ? { ...verdict(0, 4), ...later } : {}) })), every);
    expect(reads).toBe(2);
    expect(reading.chosen).toBe('below_bar');
  });
  it('never takes a lead whose verdict could not be read as one that passed', async () => {
    expect((await both(() => [], every)).chosen).toBe('below_bar');
    const second = await both(({ candidates }) => candidates.flatMap((row, index) => row.body.startsWith('Mina') ? [] : [verdict(index, 3)]), every);
    expect(second.result.entries.map(row => row.body)).not.toContain('Mina could test the bakery menu.');
    /* a second line that could not be read costs only itself */
    const third = await both(({ candidates }) => candidates.flatMap((row, index) => row.body.startsWith('Paint') ? [] : [verdict(index, row.body.startsWith('Mina') ? 5 : 2)]), every);
    expect(third.result.entries.map(row => row.body)).toEqual(['Mina could test the bakery menu.']);
  });
  it('knows two lines that are one thought', () => {
    expect(sameThought('밀린 톡을 다 안 읽어도 고등학교 친구한테 전화해보면 어때요?', '고등학교 친구 한 명한테 전화하면 밀린 톡은 안 읽어도 될지도 몰라요.')).toBe(true);
    expect(sameThought('Mina could test the bakery menu.', 'Paint fades before leases end.')).toBe(false);
  });
});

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
      : { candidates: request.candidates.map((_, index) => index === 0 ? verdict(0, 5, ['repair the lead']) : verdict(index, 4)) });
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
