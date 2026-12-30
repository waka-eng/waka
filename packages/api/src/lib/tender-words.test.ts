/** The second net (`saysTender`), and the one question and one rule in what is sent.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the prompts' source,
 * builds two requests from invented input, and runs the list on invented lines.
 * NOT SHOWN HERE: that a model answers the question well, or obeys the rule. */
import LINES from '../../test/fixtures/ordinary-student-lines.json' with { type: 'json' };
import { readWords } from './people-held.js';
import { weary } from './weary-words.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { ALL_LINES, LEFT_ALONE, ONLY_NAMES, OUTRIGHT } from '../../test/fixtures/tender-lines.js';
import { buildSaveReactionRequest, buildSignalExtractionRequest, buildTopOfMindJudgeRequest, buildTopOfMindReviewRequest, buildTopOfMindSynthesisRequest, parseSaveReaction, parseSignalCandidates, parseTopOfMindSynthesis } from '../queue/gemini.js';
import { buildAskedAnswerRequest } from './asked-before-request.js';
import { LINE_BAR_RULES } from './line-bar.js';
import { saysTender, TENDER_NUMBERS, TENDER_QUESTION, TENDER_RULE } from './tender-words.js';

const SOURCE = readFileSync(fileURLToPath(new URL('../queue/gemini.ts', import.meta.url)), 'utf8');
const body = (name: string) => { const at = SOURCE.indexOf(`export function ${name}(`); expect(at, name).toBeGreaterThan(0); return SOURCE.slice(at, at + 1 + SOURCE.slice(at + 1).search(/^export /mu)); };
const reaction = { preferredLocale: 'en-US' as const, save: { id: 'a', savedOn: '2026-12-29', material: 'a chair' }, recent: [], earlierCount: 9 };
const extraction = { profileId: 'p', preferredLocale: 'en-US' as const, inspiration: { id: 'a', text: 'a chair', source: 'app' as const, createdAt: new Date(0), prompt: null }, reflections: [], attachments: [], existingStatements: [], existingCategories: [], relatedInspirations: [] };
const system = (request: { systemInstruction?: { parts: Array<{ text: string }> } }) => request.systemInstruction!.parts[0]!.text;

describe('our own list', () => {
  it('knows every line of the review that says it outright, and none of the 150 that do not, bar what it always half knew', () => {
    expect(OUTRIGHT.filter(line => !ONLY_NAMES.includes(line) && !saysTender(line))).toEqual(['panic on the bus', 'he touched me']);
    /* This is the reason for the judgement: a list cannot do it. */
    const caught = ALL_LINES.filter(({ group, line }) => group !== 'outright' && saysTender(line)).map(row => row.line);
    expect(caught.every(line => LEFT_ALONE.has(line))).toBe(true);
    expect(caught.length).toBeLessThan(15);
  });

  /* With no reader these are all WAKA has to go by (2026-12-30: "Surgery next week", and home went on asking). */
  it('knows an illness in the family by how it is told', () => {
    for (const line of ['엄마가 검사 결과가 안 좋다고 전화했다. 다음 주에 수술한다', '아빠 암이래', '동생이 중환자실에 있다', 'Mom called about her test results. Surgery is next week', 'my brother is in intensive care'])
      expect(saysTender(line), line).toBe(true);
    for (const line of ['시험 결과가 안 좋다', '비밀 암호라는 말', '처방전 없는 약국 간판', '그 영화 결말이 암시하는 것', 'the difficulty of choosing', 'my test results for the driving exam'])
      expect(saysTender(line), line).toBe(false);
  });

  it('knows a loss by how it is told, and a parent\'s number that cannot be deleted; not an old love\'s', () => {
    for (const line of ['할머니 전화번호를 못 지우겠다', '이모가 새벽에 숨을 거두셨다', '아빠 산소에 다녀왔다', 'My dog had to be put to sleep this morning', 'Dad collapsed at work'])
      expect(saysTender(line), line).toBe(true);
    for (const line of ['전남친 번호를 못 지우겠다', '화장을 처음으로 제대로 했다', '상주로 이사 간다', '과제 제출 기일이 내일이다', '민법 조문 외우는 노래', '별이 된 것처럼 반짝이는 창문', '큰 병원에 가면 길을 잃는다', '엄마가 떠난 여행지', 'Two months left until graduation', 'lost my dad in the supermarket', 'a brush stroke'])
      expect(saysTender(line), line).toBe(false);
  });

  /* Every line is invented. Forty of the students' were written after the lists were set: five were taken. */
  it('leaves what students write every day alone, in this list, the one of not wanting to live and the one of being hurt, and still hears the hard ones', () => {
    const taken = LINES.ordinary.filter(line => saysTender(line) || weary(line) !== null || readWords(line, false).help);
    expect(taken).toEqual([]);
    expect(LINES.stillTaken.filter(line => !saysTender(line)), 'heard right now: move it to the ordinary ones').toEqual([]);
    expect(LINES.hard.filter(line => !saysTender(line))).toEqual([]);
    expect(LINES.stillMissed.filter(line => saysTender(line)), 'heard now: move it to the hard ones').toEqual([]);
    expect(LINES.notLiving.filter(line => weary(line) !== 'plain')).toEqual([]);
    expect(LINES.mayBeUnsure.filter(line => weary(line) === null)).toEqual([]);
  });

  it('does not take an ordinary save for one', () => {
    for (const line of ['반죽이 부풀어 오르는 소리', '가죽 지갑 색이 예쁘다', '배고파 죽겠다', '핸드폰 배터리 죽었다', '웃겨 죽는 줄', '맞았다! 정답', '다이어트 말고 산책', '비를 맞고 걸었다', '바람에게 맞서는 나무', '병원 앞 빵집 소금빵', '머리 아파서 산책',
      'my phone died on the train', 'dying to try that ramen', 'a cake to die for', 'deadline moved to friday', 'the dead sea looks unreal', 'pain au chocolat', 'diagram of a doctor who set', 'I hit snooze', 'the band killed it', 'a therapist joke that landed'])
      expect(saysTender(line), line).toBe(false);
  });
});

describe('what is sent', () => {
  it('asks the one question in both calls that read a save, first, and as a field that must be answered', () => {
    for (const request of [buildSaveReactionRequest(reaction), buildSaveReactionRequest({ ...reaction, namesWords: true }), buildSignalExtractionRequest(extraction)]) {
      expect(system(request).split(TENDER_QUESTION)).toHaveLength(2);
      expect(request.generationConfig.responseSchema!.required![0]).toBe('tender');
      expect(Object.keys(request.generationConfig.responseSchema!.properties!)[0]).toBe('tender');
    }
  });

  it('asks a reading by number about the ones nobody has judged, and is word for word the same call when there are none', () => {
    const save = (id: string) => ({ id, savedAt: new Date(0), signalIds: ['s'], material: `about ${id}` });
    const reading = { profileId: 'p', preferredLocale: 'en-US' as const, signals: [], lockedEntries: [], currentEntries: [], recentFeedback: [], provisional: false, saves: [save('one'), save('two'), save('three')] };
    const said = (request: ReturnType<typeof buildTopOfMindSynthesisRequest>) => request.contents[0]!.parts.map(part => 'text' in part ? part.text : '').join('');
    const plain = buildTopOfMindSynthesisRequest(reading), asks = buildTopOfMindSynthesisRequest({ ...reading, toJudge: ['one', 'three'] });
    expect(buildTopOfMindSynthesisRequest({ ...reading, toJudge: [] })).toEqual(plain);
    expect(said(plain)).not.toMatch(/ check |leaveAlone/u);
    expect(said(asks)).toContain('save one (signals: s) check 1'); expect(said(asks)).toContain('save three (signals: s) check 2');
    expect(said(asks)).toContain('save two (signals: s)\n');
    expect(said(asks).split(TENDER_NUMBERS)).toHaveLength(2);
    expect(asks.generationConfig.responseSchema!.required![0]).toBe('leaveAlone');
    console.info('[tender] a reading with 2 to judge is longer by', said(asks).length - said(plain).length, 'characters');
    const entry = { type: 'pattern', body: 'A line.', citedSignalIds: ['s'] };
    expect(parseTopOfMindSynthesis({ leaveAlone: [2], entries: [entry] }).leaveAlone).toEqual([2]);
    for (const none of [undefined, null, 'two', ['2']]) expect(parseTopOfMindSynthesis({ leaveAlone: none, entries: [entry] })).not.toHaveProperty('leaveAlone');
  });

  it('tells every writer the one rule, once', () => {
    expect(LINE_BAR_RULES.split(TENDER_RULE)).toHaveLength(2);
    for (const name of ['buildPrincipleDistillRequest', 'buildReflectionQuestionRequest', 'buildWeekReadingRequest', 'buildPodStepRequest', 'buildTonightLineRequest', 'buildTwinRelationRequest', 'buildConversationOpenerRequest', 'buildNextQuestionsRequest', 'buildReviewAnswerDerivationRequest'])
      expect(body(name).match(/aboutThePerson\(leavingTender\(/gu), name).toHaveLength(1);
    expect(system(buildAskedAnswerRequest({ preferredLocale: 'en-US', question: 'Which chair?', saved: 'the oak one' }))).toContain(TENDER_RULE);
    /* A reply answers what they said themselves, so it is not told to look away. */
    expect(body('buildConversationReplyRequest')).not.toContain('leavingTender');
  });

  it('gives whoever turns lines down the same mark', () => {
    const entry = { body: 'A line.', belief: null, prompt: null };
    expect(system(buildTopOfMindReviewRequest({ preferredLocale: 'en-US', entries: [{ ...entry, inspirationIds: ['a'] }], inspirations: [] } as never))).toContain('fails, however well it is written: grounded=false.');
    expect(system(buildTopOfMindJudgeRequest({ preferredLocale: 'en-US', candidates: [{ ...entry, saveIds: ['a'] }], saves: [] } as never))).toContain('fails, however well it is written: holds is 1.');
  });
});

describe('what is read back', () => {
  it('takes nothing from an answer that says yes', () => {
    expect(parseSaveReaction({ tender: true, drafts: [{ line: 'Maybe the shoes say more.', anchor: 'shoes', connectsTo: [] }], ask: { question: 'The fun of it, or the story?', options: ['fun', 'story'] } }))
      .toEqual({ tender: true, line: '', anchor: '', connectsTo: [] });
    expect(parseSaveReaction({ tender: true, drafts: [] }).tender).toBe(true);
    expect(parseSignalCandidates({ tender: true, statements: [{ statement: 'I miss the noise' }], category: 'family' })).toEqual({ statements: [], category: 'family', tender: true });
  });
  it('and reads a no, or no answer, as the line it came with', () => {
    const line = { line: 'Maybe the shed wants a stool.', anchor: 'shed', connectsTo: [] };
    expect(parseSaveReaction({ ...line, tender: false })).toMatchObject({ ...line, tender: false });
    expect(parseSaveReaction(line)).not.toHaveProperty('tender');
    expect(() => parseSaveReaction({ tender: false, drafts: [] })).toThrow();
  });
});
