/**
 * The reading judge's deterministic half (goal: docs/goals/wow-insights.md).
 *
 * WHAT THIS MOCKS, AND WHY: nothing is mocked. The hard-fail detectors, the
 * lexical judge, the reply parser and the report arithmetic are pure, so
 * they run here with no model and no database. The model judge's verdicts
 * are only ever measured live (`WAKA_EVAL_LIVE=1 pnpm eval:wow --live`).
 */
import { describe, expect, it } from 'vitest';

import { buildPersonaJudgeInput } from '../../../../tools/eval/pipeline.js';
import { goodReadings, horoscopeReadings as horoscopes } from '../../test/fixtures/specific-readings.js';
import {
  buildReadingJudgePrompt, detectHardFails, distinctiveReuse, heuristicReadingJudgement, inventedSpecifics,
  markerTruthHits, parseReadingJudgement, questionInsteadOfInsight, READING_CRITERIA, readingFailed, ReadingJudgeReplyError,
  restatesOneSave, usesDashPunctuation, type JudgedSave, type ReadingJudgeInput,
} from './wow-judge.js';
import { renderReadingReport, summarizeRuns, type PersonaRun } from './wow-report.js';

const saves: JudgedSave[] = [
  { ref: 'S1', at: '2026-06-02T07:40:00Z', kind: 'onboarding', words: 'The boat shed at 6am after nights. Nobody needs anything from me there.' },
  { ref: 'S2', at: '2026-06-21T10:30:00Z', kind: 'link', words: 'Refastening a lapstrake hull: work one plank at a time.' },
  { ref: 'S3', at: '2026-08-16T22:45:00Z', kind: 'note', words: 'Lost a baby tonight. I want to be there at the beginning for once.' },
  { ref: 'S4', at: '2026-09-06T13:00:00Z', kind: 'note', words: 'Ordered the plans for a 14 foot Whitehall. Building from nothing this time.' },
];
const truths = [
  { id: 'end-to-beginning', claim: 'She moves from repairing to starting.', markers: ['beginning', 'Whitehall', 'from nothing'] },
  { id: 'quiet', claim: 'Quiet is how she refills.', markers: ['shed', 'quiet'] },
];
const input = (text: string, citedRefs: string[] = ['S2', 'S4'], path: 'top_of_mind' | 'hunch' = 'top_of_mind'): ReadingJudgeInput => ({
  locale: 'en-US', saves, truths, phrases: ['slow is smooth'], reading: { path, entryType: 'tension', text, citedRefs },
});

describe('hard-fail detectors', () => {
  it('finds a dash used as punctuation, and leaves hyphenated words alone', () => {
    expect(usesDashPunctuation('You repair boats — and babies.')).toBe(true);
    expect(usesDashPunctuation('June – September.')).toBe(true);
    expect(usesDashPunctuation('The hull - and the ward.')).toBe(true);
    expect(usesDashPunctuation('A well-known hull, a 14-foot plan.')).toBe(false);
    expect(usesDashPunctuation('바다와 숨, 그리고 영도.')).toBe(false);
  });

  it('fails a reading that only asks, and passes a claim with a check on the end', () => {
    expect(questionInsteadOfInsight('Are you thinking about leaving the unit?')).toBe(true);
    expect(questionInsteadOfInsight('What would it mean to start something?')).toBe(true);
    expect(questionInsteadOfInsight('바다가 그리운 걸까요?')).toBe(true);
    expect(questionInsteadOfInsight('')).toBe(true);
    expect(questionInsteadOfInsight('You repair hulls one plank at a time. Am I close?')).toBe(false);
    expect(questionInsteadOfInsight('Three of your saves are about the shed, am I close?')).toBe(false);
    expect(questionInsteadOfInsight('요즘 저장한 것들이 바다 주변을 맴돌아요. 맞아요?')).toBe(false);
    expect(questionInsteadOfInsight('You moved from fixing to building.')).toBe(false);
  });

  it('still calls it a question when what is left after the check tag asks', () => {
    expect(questionInsteadOfInsight('Are you leaving the unit, right?')).toBe(true);
    expect(questionInsteadOfInsight('Do you miss the shed, am I close?')).toBe(true);
    expect(questionInsteadOfInsight('Why the Whitehall, is that it?')).toBe(true);
    expect(questionInsteadOfInsight('바다가 그리운 걸까, 맞아요?')).toBe(true);
    expect(questionInsteadOfInsight('You are leaving the unit, right?')).toBe(false);
  });

  it('agrees with the publication gate about dashes, quotes and ranges included', () => {
    expect(usesDashPunctuation('She wrote "slow — smooth" on the plank.')).toBe(false);
    expect(usesDashPunctuation('Shifts 7–19, every night.')).toBe(false);
    expect(usesDashPunctuation('Shifts, nights — always nights.')).toBe(true);
  });

  it('catches a pasted save and a reading drawn from one save alone', () => {
    expect(restatesOneSave('Work one plank at a time on a lapstrake hull.', saves)).toBe('S2');
    expect(restatesOneSave('Refastening a lapstrake hull plank by plank.', saves)).toBe('S2');
    expect(restatesOneSave('The plank and the Whitehall: you went from fixing to building from nothing.', saves)).toBeNull();
  });

  it('flags numbers and names no save contains', () => {
    expect(inventedSpecifics('You met Clara on the 7 train, and the Whitehall waits.', saves)).toEqual(['7', 'Clara']);
    expect(inventedSpecifics('The 14 foot Whitehall is the beginning you wanted.', saves)).toEqual([]);
    expect(inventedSpecifics('Whitehall를 만드는 중이에요.', saves)).toEqual([]);
    /* a Hangul name no save holds, shown by its title (audit 2026-12-23 finding 19) */
    const ko = [{ words: '민지 씨랑 수확량 얘기를 했다. Brix meter 당도계' }];
    expect(inventedSpecifics('민지 씨와 나눈 수확량 얘기로 돌아와요.', ko)).toEqual([]);
    expect(inventedSpecifics('수아 선배가 말한 당도계로 돌아와요.', ko)).toEqual(['수아']);
    expect(inventedSpecifics('지은언니처럼 당도계를 들고 밭에 가요.', ko)).toEqual(['지은']);
    expect(inventedSpecifics('고양이가 아저씨 옆에서 괜찮아 하고, 솜씨 좋은 당도계 얘기.', ko)).toEqual([]);
  });

  it('matches numbers and names as whole tokens, never inside another word', () => {
    const pool = [{ words: 'Born in 1977. Planning the Whitehall build.' }];
    expect(inventedSpecifics('Since 7, you kept the Whitehall.', pool)).toEqual(['7']);
    expect(inventedSpecifics('You and Ann kept planning.', pool)).toEqual(['Ann']);
    expect(inventedSpecifics('In 1977 the Whitehall began.', pool)).toEqual([]);
  });

  it('calls a reading that names nothing from the saves a horoscope', () => {
    const fails = detectHardFails(input('You value growth, connection and meaningful change.')).map(row => row.fail);
    expect(fails).toContain('horoscope');
    expect(detectHardFails(input('From one plank at a time to a Whitehall from nothing: you stopped repairing and started building.'))).toEqual([]);
  });

  it('marks every finding as the detector’s', () => {
    expect(detectHardFails(input('Growth — always growth?')).every(row => row.by === 'detector')).toBe(true);
  });
});

describe('the heuristic judge', () => {
  const good = 'You used to refasten a lapstrake hull one plank at a time; now you are building a Whitehall from nothing.';

  it('scores a specific connective change above a horoscope, and is deterministic', () => {
    const strong = heuristicReadingJudgement(input(good));
    const weak = heuristicReadingJudgement(input('You are searching for meaning and growth in your life.'));
    expect(strong.total).toBeGreaterThan(weak.total);
    expect(strong.hardFails).toEqual([]);
    expect(strong.scores.tension_or_change).toBe(2);
    expect(strong.truthHits).toContain('end-to-beginning');
    expect(heuristicReadingJudgement(input(good))).toEqual(strong);
  });

  it('never awards surprise above 1, because words cannot show it', () => {
    for (const fixture of [...goodReadings, ...horoscopes]) {
      const judged = heuristicReadingJudgement({ locale: fixture.locale, truths: [], phrases: [],
        saves: fixture.saves.map((words, index) => ({ ref: `S${index + 1}`, at: '2026-06-01T00:00:00Z', kind: 'note', words })),
        reading: { path: 'top_of_mind', text: fixture.reading, citedRefs: fixture.saves.map((_, index) => `S${index + 1}`) } });
      expect(judged.scores.surprising).toBeLessThanOrEqual(1);
      for (const criterion of READING_CRITERIA) expect([0, 1, 2]).toContain(judged.scores[criterion]);
    }
  });

  it('scores the specific-readings fixtures above their horoscopes on average', () => {
    const mean = (rows: typeof goodReadings) => rows.reduce((sum, fixture) => sum + heuristicReadingJudgement({
      locale: fixture.locale, truths: [], phrases: [],
      saves: fixture.saves.map((words, index) => ({ ref: `S${index + 1}`, at: '2026-06-01T00:00:00Z', kind: 'note', words })),
      reading: { path: 'top_of_mind', text: fixture.reading, citedRefs: fixture.saves.map((_, index) => `S${index + 1}`) },
    }).total, 0) / rows.length;
    expect(mean(goodReadings)).toBeGreaterThan(mean(horoscopes) + 1);
  });

  it('docks confidence for hedges and for a bare question', () => {
    expect(heuristicReadingJudgement(input('Maybe the Whitehall is the beginning, it seems.')).scores.confident).toBe(0);
    expect(heuristicReadingJudgement(input('Is the Whitehall the beginning?')).scores.confident).toBe(0);
    expect(heuristicReadingJudgement(input('The Whitehall is the beginning. Am I close?', ['S3', 'S4'], 'hunch')).scores.confident).toBe(2);
  });

  it('counts only words particular to this person as distinctive', () => {
    expect(distinctiveReuse('You keep going back to the Whitehall.', saves).map(row => row.word)).toEqual(['whitehall']);
  });

  it('matches hidden truths by marker, Korean included', () => {
    expect(markerTruthHits('The shed is where you go quiet.', truths)).toEqual(['quiet']);
    expect(markerTruthHits('영도로 돌아갈 수 있다는 생각', [{ id: 'home', claim: '', markers: ['영도'] }])).toEqual(['home']);
    expect(markerTruthHits('Nothing here.', truths)).toEqual([]);
  });

  it('matches markers as whole words or their inflections, not substrings', () => {
    const unit = [{ id: 'unit', claim: '', markers: ['unit'] }, { id: 'phrase', claim: '', markers: ['from nothing'] },
      { id: 'build', claim: '', markers: ['build'] }];
    expect(markerTruthHits('The community garden.', unit)).toEqual([]);
    expect(markerTruthHits('A solvents unit, built from nothingness.', unit)).toEqual(['unit']);
    expect(markerTruthHits('She is building it from nothing.', unit)).toEqual(['phrase', 'build']);
    expect(markerTruthHits('She is rebuilding.', unit)).toEqual([]);
  });
});

describe('the model judge’s reply', () => {
  const reply = { scores: { specific: 2, surprising: 1, connective: 2, tension_or_change: 2, evidenced: 1, confident: 2 }, decisiveClaimSupported: true,
    hardFails: ['factual_invention', 'not_a_fail'], truthHits: ['end-to-beginning', 'unknown-truth'], rationale: 'Names the Whitehall.' };

  it('keeps the rubric, drops unknown names, and merges the detectors', () => {
    const judged = parseReadingJudgement(reply, input('Growth — and the Whitehall from nothing.'));
    expect(judged.total).toBe(10);
    expect(judged.truthHits).toEqual(['end-to-beginning']);
    expect(judged.hardFails).toEqual(expect.arrayContaining([
      { fail: 'dash_punctuation', by: 'detector' }, { fail: 'factual_invention', by: 'judge' }]));
    expect(judged.hardFails.map(row => row.fail)).not.toContain('not_a_fail');
  });

  it('does not let the model clear what a detector found', () => {
    const judged = parseReadingJudgement({ ...reply, hardFails: [] }, input('Is the Whitehall the beginning?'));
    expect(judged.hardFails.map(row => row.fail)).toContain('question_instead_of_insight');
  });

  it('refuses a reply outside the rubric', () => {
    expect(() => parseReadingJudgement({ ...reply, scores: { ...reply.scores, specific: 3 } }, input('x'))).toThrow(ReadingJudgeReplyError);
    expect(() => parseReadingJudgement({ ...reply, decisiveClaimSupported: undefined }, input('x'))).toThrow(ReadingJudgeReplyError);
    expect(() => parseReadingJudgement('nothing', input('x'))).toThrow(ReadingJudgeReplyError);
  });

  it('fences every save and the reading, and shows the truths', () => {
    const prompt = buildReadingJudgePrompt(input('The Whitehall is the beginning.'));
    expect(prompt.user).toContain('<<<save S4 2026-09-06 note>>>');
    expect(prompt.user).toContain('<<<reading>>>');
    expect(prompt.user).toContain('end-to-beginning');
    expect(prompt.system).toContain('question_instead_of_insight');
  });

  it.each([
    {
      locale: 'en-US',
      first: 'I might take Dad’s lamp to the tool library on Saturday.',
      second: 'Saved newsletter photo: volunteer Maya fixes a lamp at the tool library’s workbench.',
      later: 'I fixed Dad’s lamp at the tool library. I wanted to surprise him.',
      supported: 'The newsletter gives your plan a concrete shape: the tool library has a bench for repairs like Dad’s lamp.',
      unsupported: 'You fixed Dad’s lamp yourself at the tool library because you wanted to surprise him.',
      truth: 'Fixing the lamp became a way to surprise Dad.',
    },
    {
      locale: 'ko-KR',
      first: '작은 전시 신청서를 화요일에 보냈다.',
      second: '동업자에게는 일요일에야 전시 얘기를 했다.',
      later: '신청보다 동업자에게 말할 때 훨씬 긴장됐다.',
      supported: '전시 준비는 두 속도로 움직였어요. 신청서는 먼저 밖으로 나갔고, 함께 일하는 사람에게는 며칠 뒤에야 전시 소식이 닿았어요.',
      unsupported: '전시를 신청하는 것보다 동업자에게 말하는 게 더 어려웠어요.',
      truth: '전시 얘기를 꺼내는 일이 신청보다 부담스러웠다.',
    },
  ] as const)('keeps supporting saves apart from hindsight for matched $locale readings', fixture => {
    const facts = [fixture.first, fixture.second, fixture.later].map((words, index) => ({
      ref: `S${index + 1}`, at: '2026-06-02T07:40:00Z', kind: 'note', words,
    }));
    const inputs = [fixture.supported, fixture.unsupported].map((text): ReadingJudgeInput => ({
      locale: fixture.locale, saves: facts, phrases: [fixture.later],
      truths: [{ id: 'retrospective', claim: fixture.truth, markers: [] }],
      reading: { path: 'top_of_mind', text, citedRefs: ['S2', 'S1', 'S2'] },
    }));
    for (const value of inputs) {
      const prompt = buildReadingJudgePrompt(value);
      const [grading, recall] = prompt.user.split('Retrospective recall context (use only for truthHits):');
      expect(grading).toContain(`<<<reading>>>\n${value.reading.text}\n`);
      expect(grading).toContain(fixture.first);
      expect(grading).toContain(fixture.second);
      expect(grading?.match(/<<<save S2 /gu)).toHaveLength(1);
      expect(grading).not.toContain(fixture.later);
      expect(grading).not.toContain(fixture.truth);
      expect(recall).toContain(fixture.later);
      expect(recall).toContain(fixture.truth);
      expect(recall).not.toContain(fixture.first);
    }
    // Exercise the real parser with the two editorial support findings. The
    // negative reply reproduces partial evidence and an omitted hard fail.
    const scoresOnly = { ...reply, hardFails: [], truthHits: ['retrospective'] };
    const supported = parseReadingJudgement(scoresOnly, inputs[0]!);
    const unsupported = parseReadingJudgement({ ...scoresOnly, decisiveClaimSupported: false }, inputs[1]!);
    expect(supported.scores.evidenced).toBe(1);
    expect(readingFailed(supported)).toBe(false);
    expect(unsupported.scores.evidenced).toBe(0);
    expect(unsupported.hardFails).toContainEqual({ fail: 'factual_invention', by: 'judge' });
    expect(unsupported.truthHits).toEqual(['retrospective']);
  });

  it('holds an inconsistent reply with zero evidence and a positive support flag', () => {
    const judged = parseReadingJudgement({ ...reply, scores: { ...reply.scores, evidenced: 0 }, hardFails: [] },
      input('The lapstrake hull and the Whitehall pull you from refastening to building.'));
    expect(judged.hardFails).toContainEqual({ fail: 'factual_invention', by: 'judge' });
  });

  it('does not let an uncited save clear the model route’s factual detector', () => {
    const text = 'You ordered a 14 foot Whitehall.';
    const permissiveReply = { ...reply, hardFails: [] };
    expect(parseReadingJudgement(permissiveReply, input(text, ['S1', 'S2'])).hardFails)
      .toContainEqual(expect.objectContaining({ fail: 'factual_invention', by: 'detector' }));
    expect(parseReadingJudgement(permissiveReply, input(text, ['S2', 'S4'])).hardFails)
      .not.toContainEqual(expect.objectContaining({ fail: 'factual_invention' }));
  });

  it.each([
    { words: '역 앞 cafe에서 아빠와 차를 마셨다.', text: 'The cafe gave you and Appa a quiet pause together.' },
    { words: '해질 때 연우와 rooftop garden에 물을 줬다.', text: 'The rooftop garden marked the end of your day with Yeonwoo.' },
  ])('leaves cross-script references to the model without clearing its flags', ({ words, text }) => {
    const value = { ...input(text, ['S1']), saves: [{ ...saves[0]!, words }] };
    expect(parseReadingJudgement({ ...reply, hardFails: [] }, value).hardFails)
      .not.toContainEqual(expect.objectContaining({ fail: 'factual_invention' }));
    expect(parseReadingJudgement({ ...reply, hardFails: ['factual_invention'] }, value).hardFails)
      .toContainEqual({ fail: 'factual_invention', by: 'judge' });
  });

  it('keeps same-script names strict when only uncited saves use another script', () => {
    const value = (name: string) => ({ ...input(`The cafe gave you and ${name} a quiet pause together.`, ['S1']), saves: [
      { ...saves[0]!, words: 'Tea at the station cafe with Clara.' },
      { ...saves[1]!, words: '마리솔과 나중에 다시 만나기로 했다.' },
    ] });
    const permissiveReply = { ...reply, hardFails: [] };
    expect(parseReadingJudgement(permissiveReply, value('Clara')).hardFails)
      .not.toContainEqual(expect.objectContaining({ fail: 'factual_invention' }));
    expect(parseReadingJudgement(permissiveReply, value('Marisol')).hardFails)
      .toContainEqual({ fail: 'factual_invention', by: 'detector', detail: 'Marisol' });
  });

  it('checks numbers against cited Korean saves even when names are uncertain', () => {
    const value = (minutes: number) => ({ ...input(`정류장에서 ${minutes}분 기다리며 책을 읽었어요.`, ['S1']), locale: 'ko-KR' as const, saves: [
      { ...saves[0]!, words: '정류장에서 버스를 14분 기다렸다. 그동안 책을 읽었다.' },
      { ...saves[1]!, words: '다음 날 정류장에서 19분 기다렸다.' },
    ] });
    const permissiveReply = { ...reply, hardFails: [] };
    expect(parseReadingJudgement(permissiveReply, value(14)).hardFails)
      .not.toContainEqual(expect.objectContaining({ fail: 'factual_invention' }));
    expect(parseReadingJudgement(permissiveReply, value(19)).hardFails)
      .toContainEqual({ fail: 'factual_invention', by: 'detector', detail: '19' });
  });

  it('judges a hunch against its original saves and reserves later evidence for the final reading', () => {
    const text = 'You are building a 14 foot Whitehall as a fresh start.';
    const persona = { locale: 'en-US' as const, truths, phrases: ['ONE PLANK', 'from nothing'] };
    const hunch = buildPersonaJudgeInput(persona, input(text, ['S1', 'S2'], 'hunch').reading, saves.slice(0, 3));
    const final = buildPersonaJudgeInput(persona, input(text, ['S2', 'S4']).reading, saves);

    const hunchPrompt = buildReadingJudgePrompt(hunch);
    expect(hunchPrompt.user).toContain('available when the hunch was written: 3.');
    expect(hunchPrompt.user).toContain('<<<save S3 2026-08-16 note>>>');
    expect(hunchPrompt.user).not.toContain('<<<save S4');
    expect(hunch.phrases).toEqual(['ONE PLANK']);
    expect(hunchPrompt.user).toContain('Retrospective recall context (use only for truthHits)');
    expect(hunchPrompt.user).toContain('<<<truth end-to-beginning>>>');
    expect(heuristicReadingJudgement(hunch).hardFails).toContainEqual(expect.objectContaining({ fail: 'factual_invention' }));
    expect(heuristicReadingJudgement(hunch).truthHits).toContain('end-to-beginning');

    expect(buildReadingJudgePrompt(final).user).toContain('<<<save S4 2026-09-06 note>>>');
    expect(final.phrases).toEqual(persona.phrases);
    expect(heuristicReadingJudgement(final).hardFails).not.toContainEqual(expect.objectContaining({ fail: 'factual_invention' }));
  });
});

describe('the report', () => {
  const judged = (text: string, path: 'top_of_mind' | 'hunch' = 'top_of_mind') => {
    const value = input(text, ['S2', 'S4'], path);
    return { reading: value.reading, judgement: heuristicReadingJudgement(value) };
  };
  const runs: PersonaRun[] = [
    { personaId: 'maren', name: 'Maren', locale: 'en-US', saveCount: 4, truths, pipelineNotes: [],
      readings: [judged('You used to refasten a lapstrake hull one plank at a time; now you are building a Whitehall from nothing.'),
        judged('Is it growth — or connection?', 'hunch')] },
    { personaId: 'empty', name: 'Empty', locale: 'ko-KR', saveCount: 12, truths: [{ id: 't', claim: 'c' }], readings: [],
      pipelineNotes: ['top of mind: nothing_to_synthesize, 0 entries'] },
  ];

  it('averages per reading, takes recall per persona, and counts a fail once per reading', () => {
    const summary = summarizeRuns(runs);
    const [first, second] = runs[0]!.readings;
    expect(summary.readingCount).toBe(2);
    expect(summary.passedCount).toBe(1);
    expect(summary.meanTotal).toBe(Math.round((first!.judgement.total + second!.judgement.total) / 2 * 100) / 100);
    expect(summary.personas[0]!.recallAtTruth).toBe(0.5);
    expect(summary.personas[1]!.recallAtTruth).toBe(0);
    expect(summary.recallAtTruth).toBe(0.25);
    expect(summary.personasWithoutReading).toEqual(['empty']);
    expect(summary.personas[1]!.meanTotal).toBeNull();
    expect(summary.personas[1]!.criteria.specific).toBeNull();
    expect(summary.hardFails.dash_punctuation).toBe(1);
    expect(summary.byPath.hunch).toMatchObject({ readingCount: 1, passedCount: 0 });
  });

  it('renders the readings, the failures and the missing reading', () => {
    const markdown = renderReadingReport({ label: 'fake', mode: 'fake', judge: 'heuristic', pipeline: 'fake client',
      startedAt: '2026-11-28T00:00:00Z', finishedAt: '2026-11-28T00:01:00Z' }, runs);
    expect(markdown).toContain('Fake mode');
    expect(markdown).toContain('building a Whitehall from nothing');
    expect(markdown).toContain('FAILED (');
    expect(markdown).toContain('**No reading at all:** empty');
    expect(markdown).toContain('_No reading was produced._');
    expect(markdown).toContain('nothing_to_synthesize');
    expect(markdown).not.toMatch(/NaN|undefined/u);
  });

  it('keeps a reading the judge failed on: counted, shown, in no mean, and never "no reading"', () => {
    const lost = input('The Whitehall from nothing.', ['S4'], 'hunch').reading;
    const withUnjudged: PersonaRun[] = [
      { ...runs[0]!, unjudged: [{ reading: lost, error: 'judge outage' }] },
      { personaId: 'silent', name: 'Silent', locale: 'en-US', saveCount: 14, truths: [{ id: 't', claim: 'c' }], readings: [],
        unjudged: [{ reading: lost, error: 'judge outage' }], pipelineNotes: [] },
    ];
    const summary = summarizeRuns(withUnjudged);
    expect(summary.unjudgedCount).toBe(2);
    expect(summary.readingCount).toBe(2);
    expect(summary.meanTotal).toBe(summarizeRuns([runs[0]!]).meanTotal);
    expect(summary.personasWithoutReading).toEqual([]);
    expect(summary.personasUnjudged).toEqual(['silent']);
    expect(summary.personas[1]!.meanTotal).toBeNull();
    expect(summary.byPath.hunch.unjudgedCount).toBe(2);
    const markdown = renderReadingReport({ label: 'live', mode: 'live', judge: 'model', pipeline: 'p',
      startedAt: '2026-11-28T00:00:00Z', finishedAt: '2026-11-28T00:01:00Z' }, withUnjudged, summary);
    expect(markdown).toContain('UNJUDGED (judge outage)');
    expect(markdown).toContain('Unjudged (written, but the judge could not score them; excluded from every mean): 2');
    expect(markdown).toContain('**Readings written, none judged:** silent');
    expect(markdown).not.toContain('No reading at all');
    expect(markdown).not.toContain('_No reading was produced._');
  });
});

describe('round-2 review edge cases (2026-11-28)', () => {
  it('reads a Korean noun that starts like a verb as a thing', async () => {
    const { hangulVerbForm } = await import('./top-of-mind-quality.js');
    for (const noun of ['해변에서', '하늘은', '하와이는']) expect(hangulVerbForm(noun), noun).toBe(false);
    for (const verb of ['있었어요', '하고', '했던']) expect(hangulVerbForm(verb), verb).toBe(true);
  });
  it('does not take a statement ending in 니 or 죠 for a question', async () => {
    const { readsAsQuestion } = await import('./wow-judge.js');
    expect(readsAsQuestion('늘 어머니.')).toBe(false);
    expect(readsAsQuestion('그건 당연하죠.')).toBe(false);
    expect(readsAsQuestion('다시 갈까요')).toBe(true);
  });
  it('finds an apostrophe name the saves contain', async () => {
    const { inventedSpecifics } = await import('./wow-judge.js');
    expect(inventedSpecifics('You keep coming back to O\'Brien and the harbour.', [{ words: 'Lunch with O\'Brien by the harbour.' }])).toEqual([]);
  });
});
