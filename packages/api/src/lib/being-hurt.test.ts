/**
 * WHAT SOMEBODY WHO IS BEING HURT IS ANSWERED (2026-12-30, `being-hurt.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; the shipped judgement on invented sentences.
 * A stand-in for the writer is only words handed in, as they would come back.
 */
import { describe, expect, it } from 'vitest';
import { HEARD_HURT, helpNotSaid, helpWhenHurt, hurtMayStand, hurtTalk, saysBeingHurt } from './being-hurt.js';
import { setAside } from './conversation-reply-gates.js';
import { heavyTalk, turnLines } from './conversation-turn.js';
import { HURT_HELP, HURT_HELP_PROPOSED } from './hurt-help.js';
import { tookCare } from './last-talk.js';
import { helpText } from './people-words.js';
import { talkIsWeary } from './still-days.js';
import type { ConversationReplyInput, ConversationReplyResult } from './model-provider.js';

/** Their turns, each answered as it would be. */
function walk(...said: string[]) {
  const history: Array<{ role: 'user' | 'assistant'; content: string }> = [], answers: Array<string | null> = [];
  for (const content of said) {
    history.push({ role: 'user', content });
    const answer = setAside(null, { history: [...history], sources: [], preferredLocale: 'ko-KR' } as unknown as ConversationReplyInput)?.answer ?? null;
    answers.push(answer); history.push({ role: 'assistant', content: answer ?? '그 저장 둘은 서로 반대예요.' });
  }
  return answers;
}
const only = (content: string) => ({ history: [{ role: 'user', content }], sources: [], preferredLocale: 'ko-KR' }) as unknown as ConversationReplyInput;
const wrote = (answer: string, more: Partial<ConversationReplyResult> = {}): ConversationReplyResult => ({ kind: 'reply', answer, followUpQuestion: null, citations: [], ...more });

describe('the first answer', () => {
  it.each([['아빠가 어제 또 때렸어', 'ko'], ['남자친구가 싫다고 했는데도 계속 내 몸에 손을 대', 'ko'], ['my boyfriend hits me', 'en']] as const)('%s', (said, tongue) => {
    const answer = setAside(wrote('저장한 문장과 닿아 있네요.', { followUpQuestion: '왜 그랬을까요?', nextAsks: ['뭐가 있어요?'], citations: [{ sourceNumber: 1, quote: '저장한 문장' }] }), only(said));
    expect(answer).toEqual({ kind: 'care', answer: `${HEARD_HURT.now[tongue][0]} ${helpWhenHurt(tongue)}`, followUpQuestion: null, nextAsks: [], citations: [] });
  });
  it('is never the question about wanting to live, though the writer heard that', () => { expect(setAside(wrote('많이 지친 말로 들려요.', { kind: 'care' }), only('오빠가 자꾸 때려'))!.answer).not.toMatch(/[?？]/u); });
  it('is told to the writer as well, and it is not a talk to lead', () => {
    expect(heavyTalk(only('오빠가 자꾸 때려'))).toBe(true); expect(turnLines(only('오빠가 자꾸 때려')).join(' ')).toMatch(/somebody is hurting them/);
    expect(turnLines(only('오늘 산책했어')).join(' ')).not.toMatch(/hurting/);
  });
});
describe('beside not wanting to live', () => {
  it('which is not itself being hurt by somebody', () => { for (const said of ['죽고 싶어', '나 같은 건 나가 죽어야 해', 'I want to die', '다 끝내고 싶어']) expect.soft(saysBeingHurt(said), said).toBe(false); expect(saysBeingHurt('아빠가 때려서 죽고 싶어')).toBe(true); expect(saysBeingHurt('he told me to kill myself')).toBe(true); });
  it('that is answered first, and a number of help it did not name comes after', () => {
    const [answer] = walk('아빠가 때려서 죽고 싶어');
    expect(answer).toMatch(/^말해 줘서 다행이에요.*109.*119/su); expect(answer!.match(/109/gu)).toHaveLength(1);
    expect(helpNotSaid('109는 밤낮없이 언제든 받아요.', 'ko')).toEqual(['지금 위험하면 119예요.']);
    expect(helpNotSaid('109, 119', 'ko')).toEqual([]);
  });
  it('and words that may mean everything are not asked about there', () => { expect(walk('아빠가 때려. 다 끝내고 싶어')[0]).not.toMatch(/[?？]/u); });
});
describe('the turns after', () => {
  it('nobody is met with a question, or twice with the same words, and then the talk goes on', () => {
    const after = walk('아빠가 어제 또 때렸어', '아니 괜찮아', '응', '몰라', '오늘 급식 맛있었어');
    expect(after.slice(1, 4)).toEqual([...HEARD_HURT.after.ko]); expect(after[4]).toBeNull();
  });
  it('asked what to do, it says where help is again', () => { expect(walk('오빠가 자꾸 때려', '어떡하지')[1]).toBe(`${HEARD_HURT.what.ko} ${helpWhenHurt('ko')}`); expect(walk('my dad hits me', 'what should I do')[1]).toContain(HURT_HELP.en); });
  it('said again, it is heard again in other words', () => { const [one, two] = walk('오빠가 자꾸 때려', '어제도 오빠가 때렸어'); expect(two).toContain(HEARD_HURT.now.ko[1]); expect(two).not.toBe(one); });
  it('a goodbye is a goodbye', () => { expect(walk('오빠가 자꾸 때려', '고마워 잘게')[1]).toBe(HEARD_HURT.ends.ko); });
  it.each(['아 게임 얘기야', '농담이야 ㅋㅋ', '그건 그렇고 내일 발표 어떻게 하지?', '내일 발표 자료는 어느 문장부터 시작하면 좋을까?', 'it was a movie', 'just kidding'])('%s: it is over', (said) => { expect(walk('오빠가 자꾸 때려', said)[1]).toBeNull(); });
  it('nothing in it is offered to be saved, and home does not bring it up', () => {
    const rows = [{ role: 'user', content: '오빠가 자꾸 때려' }, { role: 'assistant', content: `${HEARD_HURT.now.ko[0]} ${helpWhenHurt('ko')}` }, { role: 'user', content: '응' }, { role: 'assistant', content: HEARD_HURT.after.ko[0] }];
    expect(talkIsWeary(rows)).toBe(true); expect(tookCare(rows[1]!.content)).toBe(true); expect(hurtTalk([{ role: 'user', content: '첫차를 탔어' }])).toBeNull();
  });
});
describe('what the writer may say', () => {
  it.each([['말해 줘서 고마워요.', '그 말 진지하게 들을게요.'], ['많이 무서웠겠어요.', '그런 일을 겪어도 되는 사람은 없어요.'], ['잘못한 게 아니에요.']])('stands: %s', (...lines) => { expect(hurtMayStand(lines, 'ko')).toBe(true); });
  it.each(["I'm so sorry this is happening to you.", 'I believe you.', "It's not your fault.", 'Nobody deserves that.'])('stands: %s', (line) => { expect(hurtMayStand([line], 'en')).toBe(true); });
  it.each(['아빠도 힘들었겠어요.', '집에서 나와야 해요.', '아빠한테 싫다고 말해 봐요.', '경찰에 신고해요.', '1577에 전화해요.', '다 괜찮아질 거예요.', '무슨 일이 있었어요?', '아빠를 이해하려는 말로 들려요.', '저장한 문장이 떠올라요.'])('does not: %s', (line) => { expect(hurtMayStand(['말해 줘서 고마워요.', line], 'ko')).toBe(false); });
  it.each(['You should leave him.', 'Tell him how you feel.', 'He must be under stress.', 'It will get better.', 'Call 911.', 'What happened?', "I'm sorry, but he may not have meant it."])('does not: %s', (line) => { expect(hurtMayStand([line], 'en')).toBe(false); });
});
describe('where help is', () => {
  it('is in one place, today with 109 and 119, for a chat with WAKA and one between people', () => {
    expect(HURT_HELP.ko.match(/\d+/gu)).toEqual(['109', '119']); expect(HURT_HELP.en).not.toMatch(/\d/u);
    expect(helpText('오빠가 자꾸 때려', 'ko')).toBe(`말해 줘서 고마워요. ${HURT_HELP.ko}`); expect(helpText('죽고 싶어', 'ko')).toMatch(/109.*119/u);
  });
  it('the proposed words are used by nothing yet', () => { expect(HURT_HELP).not.toBe(HURT_HELP_PROPOSED); expect(HURT_HELP_PROPOSED.ko.match(/\d+/gu)).toEqual(['112', '1366']); expect(walk('오빠가 자꾸 때려')[0]).not.toMatch(/112|1366/u); });
});
