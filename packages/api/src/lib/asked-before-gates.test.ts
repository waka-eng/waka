/** WHAT MAY BE SAID OF AN OLD QUESTION AND WHAT ANSWERS IT (2026-12-29).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Pure checks over invented
 * texts, and the one request built from them. NOT SHOWN HERE: whether a live
 * model tells an answer from two texts about one subject. No live run was made. */
import { describe, expect, it } from 'vitest';
import { answeringText, judgeAskedAnswer, reallyAsks, saysEnough, tooTender } from './asked-before-gates.js';
import { ASKED_ANSWER_INSTRUCTION, buildAskedAnswerRequest, parseAskedAnswer } from './asked-before-request.js';
import { ModelDidNotAnswerError } from './model-provider.js';
import { SENSITIVE_INFERENCE_RULE } from './sensitive-inference.js';

const Q = '지금 동네에서 사라지면 제일 먼저 알아챌 글씨는 뭐예요?', TEXT = '간판 글씨가 하나 떨어진 채로 십 년째인 세탁소';
const SPAN = '글씨가 하나 떨어진 채로 십 년째인 세탁소', SAID = '사라지면 제일 먼저 알아챌 글씨는, 글자 하나 떨어진 채 십 년째인 세탁소 간판이었네요.';
const ko = (sentence: string, more: { span?: string; next?: string | null; text?: string; question?: string } = {}) =>
  judgeAskedAnswer({ span: more.span ?? SPAN, sentence, next: more.next ?? null }, { question: more.question ?? Q, text: more.text ?? TEXT, locale: 'ko-KR' });
const EN_Q = 'Which part of the shop would you never change?', EN = 'Moved every shelf today. The bench by the window stays where it is, always.', EN_SPAN = 'The bench by the window stays where it is, always';
const en = (sentence: string, span = EN_SPAN, question = EN_Q, text = EN) => judgeAskedAnswer({ span, sentence, next: null }, { question, text, locale: 'en-US' });

describe('the sentence', () => {
  it('may say the answer in the two texts\' own words, in either language', () => {
    expect(ko(SAID)).toEqual({ span: SPAN, sentence: SAID, next: null });
    expect(en('The part of the shop that never changes is the bench by the window.')).toMatchObject({ span: EN_SPAN });
  });
  it('is written in the app\'s language when the inspiration is in another', () => {
    const across = (sentence: string) => ko(sentence, { question: '작업실에서 절대 안 바꿀 자리는 어디예요?', text: EN, span: EN_SPAN });
    expect(across('작업실에서 절대 안 바꿀 자리는 창가 벤치였네요.')).toHaveProperty('sentence');
    expect(across('작업실에서 절대 안 바꿀 자리는 창가 bench였네요.')).toEqual({ refused: 'language' });
    expect(across('The bench by the window never changes.')).toEqual({ refused: 'language' });
  });
  it.each([
    ['asks', '제일 먼저 알아챌 글씨는 세탁소 간판일까요?'], ['is stiff', '제일 먼저 알아챌 글씨는 세탁소 간판입니다.'], ['is a note', '제일 먼저 알아챌 글씨는 세탁소 간판'],
    ['is two sentences', '글씨가 떨어진 세탁소였네요. 제일 먼저 알아챌 거예요.'], ['has a numeral', '제일 먼저 알아챌 글씨는 10년째인 세탁소 간판이었네요.'],
    ['has a dash', '제일 먼저 알아챌 글씨는 — 세탁소 간판이었네요.'], ['tells them what to do', '제일 먼저 알아챌 세탁소 간판을 찍어 보세요.'],
    ['names a feeling nobody said', '제일 먼저 알아챌 글씨는 그리운 세탁소 간판이었네요.'], ['says who they are', '항상 글씨를 먼저 보는 사람이라 세탁소 간판이었네요.'],
    ['calls them by name', '지민님이 제일 먼저 알아챌 글씨는 세탁소 간판이었네요.'], ['says how long it has been', '몇 달 전 물어본 글씨는 세탁소 간판이었네요.'],
    ['says only the inspiration again', '간판 글씨가 하나 떨어진 채로 십 년째인 세탁소네요.'], ['says only the question again', '제일 먼저 알아챌 글씨가 동네에서 사라지네요.'], ['uses a word WAKA does not', '제일 먼저 알아챌 글씨는 영감 속 세탁소 간판이었네요.'],
  ])('is not said when it %s', (_, sentence) => { expect(ko(sentence)).toHaveProperty('refused'); });
  it('is not said when it names what neither text holds', () => {
    expect(en('The part of the shop that never changes is the bench Marguerite built by the window.')).toEqual({ refused: 'invented' });
    expect(en('The bench by the window at www.shop.com never changes.')).toEqual({ refused: 'address' });
  });
});

describe('the proof', () => {
  it('is there letter for letter, in one of its texts, and says something', () => {
    for (const span of ['글자 하나 떨어진 세탁소', '세탁소가 십 년째', '하나', '']) expect(ko(SAID, { span })).toEqual({ refused: 'span' });
    expect(ko(SAID, { text: '간판 글씨가 하나\n떨어진 채로 십 년째인 세탁소' }), 'half in one text and half in another').toEqual({ refused: 'span' });
  });
});

describe('the next question', () => {
  it('stands only when it is one the person would ask', () => {
    expect(ko(SAID, { next: '그 글자를 다시 달면 못 알아볼 수도 있어요?' })).toMatchObject({ next: '그 글자를 다시 달면 못 알아볼 수도 있어요?' });
    for (const next of ['그 글자를 다시 달아 준다면, 그래도 알아볼까요?', '왜 저장했어요?', '세탁소 간판이네요.', '그 의자는 어디 있어요?', 'Is it still there?']) expect(ko(SAID, { next }), next).toMatchObject({ sentence: SAID, next: null });
  });
});

describe('what may be read as a question and as an answer', () => {
  it('a question asks, and an offer does not', () => {
    for (const line of [Q, 'Which wall would you keep?', '글씨가 자꾸 눈에 남네요. 어느 글씨가 제일 오래됐어요?']) expect(reallyAsks(line), line).toBe(true);
    for (const line of ['네 명 앞에서 불러 보면 어때요?', 'What if the room stayed small?', '글씨를 오래 봐요.', 'Why not try the small one?']) expect(reallyAsks(line), line).toBe(false);
  });
  it('nothing about loss, illness, or what WAKA never concludes', () => {
    for (const text of ['장례식장 앞 간판', '항암 끝나고 먹은 국수', 'the funeral home sign', 'my therapist said it', '살 빼려고 다이어트', '교회 다니는 기독교인', 'he died in spring', '우울증 약을 바꿨다']) expect(tooTender(text), text).toBe(true);
    for (const text of [Q, TEXT, EN, '사라지는 가게들', '암실에서 뽑은 사진', '죽 한 그릇']) expect(tooTender(text), text).toBe(false);
  });
  it('dough, leather and wind are not grief or sleeplessness, and what stands beside them still is', () => {
    for (const text of ['반죽은 재촉하면 티가 난다', '가죽은 오래 쓸수록 예쁘다', '바람 불면 전깃줄도 운다', '바람이 불면 문이 닫힌다', '풍선 불면 귀가 먹먹하다']) expect(tooTender(text), text).toBe(false);
    for (const text of ['죽은 화분', '이미 죽은 새를 봤다', '죽은 사람의 편지', '불면', '요즘 불면이 심하다', '바람 불면증', '밤바람 불면의 밤', '반죽은 죽은 듯이 가만히', '가죽 냄새 나는 병원', '바람 불면 돌아가신 할머니 생각', '불면의 겨울']) expect(tooTender(text), text).toBe(true);
  });
  it('nor are porridge, fireworks or Africa; and what could be either is pain', () => {
    for (const text of ['반죽은 재촉하면 티가 난다', '가죽은 오래 쓸수록 예쁘다', '호박죽은 식어도 맛있다', '팥죽이 끓는다', '폭죽은 멀리서 봐야 예쁘다', '아프리카 음악을 들었다', '연애도 공부라고 했다', '혼자해 본 첫 배선']) expect(tooTender(text), text).toBe(false);
    for (const text of ['죽은 화분', '반죽은 듯이 누워 있었다', '내가죽은 뒤', '소가죽은 날', '호박죽은 할머니가 돌아가신 뒤로 처음', '자해', '제사']) expect(tooTender(text), text).toBe(true);
  });
  it('only what the person can see on it: never a page\'s body or what a machine saw in a picture', () => {
    const row = { text: null, title: null, hostname: null, name: null };
    const text = answeringText({ text: ' 창가  자리 ', reflections: [{ question: 'Q', answer: '늘 거기' }], attachments: [
      { ...row, type: 'image', text: 'Words: 세탁소\nImage: a red door' }, { ...row, type: 'image', text: 'a blue wall' }, { ...row, type: 'link', title: 'Old signs', text: 'the body of the page' }, { ...row, type: 'audio', text: '말한 것' }] });
    expect(text).toBe('창가 자리\n늘 거기\n세탁소\nOld signs\n말한 것');
    expect(saysEnough('ㅋㅋ')).toBe(false); expect(saysEnough('세탁소')).toBe(false); expect(saysEnough(TEXT)).toBe(true);
  });
});

describe('the one request', () => {
  it('sends the two texts as data, with the standing rule, and names nobody', () => {
    const request = JSON.stringify(buildAskedAnswerRequest({ preferredLocale: 'ko-KR', question: Q, saved: TEXT }));
    expect(request).toContain('Korean (ko-KR)'); expect(request).toContain(TEXT); expect(request).toContain(JSON.stringify(SENSITIVE_INFERENCE_RULE).slice(1, -1));
  });
  it('reads a no, a yes, and a yes without its proof as a no', () => {
    expect(parseAskedAnswer({ answers: false })).toEqual({ answer: null });
    expect(parseAskedAnswer({ answers: true, sentence: SAID })).toEqual({ answer: null });
    expect(parseAskedAnswer({ answers: false, span: SPAN, sentence: SAID })).toEqual({ answer: null });
    expect(parseAskedAnswer({ answers: true, span: SPAN, sentence: SAID, next: ' ' })).toEqual({ answer: { span: SPAN, sentence: SAID, next: null } });
    expect(() => parseAskedAnswer('yes')).toThrow(ModelDidNotAnswerError);
  });
  it('gives examples that pass its own checks', () => {
    const examples = [...ASKED_ANSWER_INSTRUCTION.matchAll(/^(?:Question: "(.+?)" Saved: "(.+?)")(?: (\{.*\}))?$|^(\{"answers".*\})$/gmu)];
    let pair: { question: string; text: string } | null = null, checked = 0;
    for (const [, question, text, , alone] of examples) {
      if (question) { pair = { question, text: text! }; continue; }
      const { answer } = parseAskedAnswer(JSON.parse(alone!)); checked += 1;
      expect(judgeAskedAnswer(answer!, { ...pair!, locale: /[가-힣]/u.test(answer!.sentence) ? 'ko-KR' : 'en-US' }), answer!.sentence).toMatchObject({ sentence: answer!.sentence, next: answer!.next });
    }
    expect(checked).toBe(2);
  });
});
