/**
 * TEN MESSAGES, A GOOD AND A BAD REPLY TO EACH (founder meeting, 2026-12-28:
 * "느린게 문제가 아니라 그냥 퀄리티가 너무 안 좋아"). The same ten are laid out for
 * people to mark in `docs/craft/chat-replies-worth-reading.md`; every person,
 * save and reply in them is invented.
 *
 * A good one must pass as it stands. A bad one must be caught by code and
 * named, except where only a person can tell (`caught: null`): that is the
 * honest edge of what code can hold, and it is what the marking is for.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The gates are pure.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emptySentence, judgeConversationReply, mendAtOnce, settleConversationReply, type ReplyProblem } from './conversation-reply-gates.js';
import type { ConversationReplyInput } from './model-provider.js';

type Case = { saved: string; quote: string; earlier?: string; said: string; good: string; bad: string; caught: ReplyProblem | null };
export const TEN: Case[] = [
  { saved: '첼로 석 달째. 소리는 별로인데 연습실 가는 길이 좋다', quote: '연습실 가는 길이 좋다', said: '첼로 계속할까?',
    good: '계속해 봐요. 소리보다 가는 길이 좋다고 적은 걸 보면, 잘하게 되는 것 말고 이미 받고 있는 게 있어요.', bad: '좋은 질문이에요. 정답은 없어요. 어떻게 생각하세요?', caught: 'praise' },
  { saved: '헌책방 주인이 책마다 산 사람 이야기를 적어 둔다', quote: '산 사람 이야기를 적어 둔다', said: '나도 이런 가게 하고 싶어',
    good: '그 가게에서 파는 건 책보다 기억에 가까워요. 책 말고 사연이 붙을 만한 물건 하나로 주말에 먼저 열어 볼 수도 있어요.', bad: '나도 이런 가게를 하고 싶다고 했네요. 어떤 느낌이 들어요?', caught: 'hands_back' },
  { saved: '발표 망쳤는데 끝나고 한 명이 질문하러 왔다', quote: '한 명이 질문하러 왔다', said: '응',
    good: '망친 발표에 질문이 왔다면, 그 사람은 매끄러움 말고 내용을 들은 거예요. 다음엔 그 질문부터 시작해도 될지 몰라요.', bad: '더 이야기해 줄래요?', caught: 'hands_back' },
  { saved: '마라톤 신청함. 완주는 자신 없음', quote: '완주는 자신 없음', said: '취소하는 게 나을까?',
    good: '취소 말고 절반까지만 뛰기로 정해 봐요. 자신 없는 건 완주지 달리기는 아니었어요.', bad: '취소할지 말지는 상황에 따라 달라요.', caught: 'shrugs' },
  { saved: '할머니 레시피에는 양이 하나도 안 적혀 있다', quote: '양이 하나도 안 적혀 있다', said: '할머니 레시피에는 정확한 양이 하나도 없어서 매번 맛이 달라',
    good: '매번 다른 게 그 레시피의 방식일 수도 있어요. 양을 재는 대신, 할머니가 뭘 보고 멈췄는지 물어보면 그게 진짜 레시피예요.', bad: '할머니 레시피에는 정확한 양이 하나도 없어서 매번 맛이 다르군요.', caught: 'echo' },
  { saved: '도서관 맨 위층은 늘 비어 있다', quote: '맨 위층은 늘 비어 있다', earlier: '빈 층을 고른 건 조용함보다 아무도 보지 않는 자리가 필요해서일지도 몰라요.', said: '그런가',
    good: '그럼 시험해 볼 수 있어요. 사람은 많은데 아무도 나를 모르는 곳에서도 똑같이 편한지요.', bad: '빈 층을 고른 건 아무도 보지 않는 자리가 필요해서일지도 몰라요.', caught: 'said_before' },
  { saved: '번역은 제일 느린 독서라는 말', quote: '제일 느린 독서', said: '번역 공부 어떻게 시작하지?',
    good: '좋아하는 문단 하나를 옮기고, 출판된 번역과 나란히 놓아 봐요. 갈라지는 자리가 배울 자리예요.', bad: '번역을 배우는 방법은 많아요. 궁금한 게 있으면 언제든 물어보세요.', caught: 'offers' },
  { saved: 'The best teachers I had were still students of something', quote: 'still students of something', said: 'Should I apply for the tutoring job?',
    good: 'Yes. You saved a line about teachers who are still students, and you are three weeks ahead of a beginner, which is close enough to remember what was hard.', bad: 'It is really up to you. What do you think?', caught: 'shrugs' },
  { saved: 'A bakery that sells one thing and closes when it runs out', quote: 'sells one thing', said: 'I have too many projects',
    good: 'You saved a bakery that closes when its one thing runs out. Pick the project you would be sad to see run out, and close the others for a month.', bad: 'That makes sense. Many people have too many projects, so focusing matters.', caught: 'praise' },
  { saved: '비 오는 날에만 여는 찻집', quote: '비 오는 날에만 여는', said: '이거 왜 자꾸 생각나지',
    good: '손님이 아니라 날씨에 맞춰 여는 가게라서요. 남의 시간표 말고 다른 것에 맞춰 사는 모습이 부러웠을지도 몰라요.', bad: '비 오는 날에만 여는 찻집은 특별한 분위기가 있어서 기억에 남아요.', caught: null },
];
const asked = (one: Case): ConversationReplyInput => ({ preferredLocale: /[가-힣]/u.test(one.said) ? 'ko-KR' : 'en-US', groundingExpected: true, sources: [{ kind: 'inspiration', text: one.saved, truncated: false }],
  history: [...(one.earlier ? [{ role: 'user' as const, content: '…' }, { role: 'assistant' as const, content: one.earlier }] : []), { role: 'user', content: one.said }] });
const reply = (one: Case, answer: string) => ({ kind: 'reply' as const, answer, followUpQuestion: null, citations: [{ sourceNumber: 1, quote: one.quote }] });

describe('ten messages', () => {
  for (const one of TEN) {
    it(`passes the good reply to “${one.said}”`, () => { expect(judgeConversationReply(reply(one, one.good), asked(one)).problems).toEqual([]); });
    it(`${one.caught ? `names what is wrong with the bad one (${one.caught})` : 'leaves to a person what only a person can tell'}: “${one.said}”`, () => {
      const problems = judgeConversationReply(reply(one, one.bad), asked(one)).problems;
      if (one.caught) expect(problems).toContain(one.caught); else expect(problems).toEqual([]);
    });
  }
  it('are the same ten people are asked to mark', () => {
    const page = readFileSync(new URL('../../../../docs/craft/chat-replies-worth-reading.md', import.meta.url), 'utf8');
    for (const one of TEN) for (const words of [one.said, one.good, one.bad]) expect(page).toContain(words);
  });
});

describe('what gives them nothing is cut, not waited for', () => {
  const [cello] = TEN as [Case];
  it('shows the rest at once when the praise and the question back are cut from a real reply', () => {
    const said = { ...reply(cello, `좋은 질문이에요. ${cello.good}`), followUpQuestion: '어떻게 생각하세요?' }, input = asked(cello);
    const mended = mendAtOnce(said, judgeConversationReply(said, input).problems, input);
    expect(mended?.answer).toBe(cello.good);
    expect(mended?.followUpQuestion).toBeNull();
  });
  it('asks again when little would be left', () => {
    const said = reply(cello, cello.bad), input = asked(cello);
    expect(mendAtOnce(said, judgeConversationReply(said, input).problems, input)).toBeNull();
  });
  it('still answers when asking again gave nothing better: an empty reply is not turned into a failed one', () => {
    const said = reply(cello, '좋은 질문이에요. 정답은 없어요.');
    expect(settleConversationReply(said, asked(cello))?.answer).toBe('좋은 질문이에요. 정답은 없어요.');
  });
});

describe('what it must not catch', () => {
  const input = asked(TEN[0]!);
  const fine = (sentence: string, of: ConversationReplyInput = input) => expect(emptySentence(sentence, of), sentence).toBeNull();
  it('praise that carries on into a thought, and a thing being good', () => {
    fine('좋은 질문이 하나 숨어 있어요, 소리가 좋아지면 그 길도 계속 좋을까 하는.'); fine('연습실 가는 길이 좋네요, 소리보다 먼저.'); fine('That makes sense of the empty floor.');
  });
  it('an answer in the words of the question, a correction taken in theirs, and their own words in quotation marks', () => {
    fine('첼로 연습 석 달 더 계속해요.', { ...input, history: [{ role: 'user', content: '첼로 연습 석 달 더 계속할까?' }] });
    fine('첼로 말고 비올라 연습 석 달이네요.', { ...input, history: [{ role: 'user', content: '첼로 말고 비올라 연습 석 달이야', correction: true }] });
    fine('“정답은 없어요”라고 적은 날에도 연습은 갔어요.');
  });
  it('a condition that is named, and one concrete question back', () => {
    fine('It depends on who hears you first, so play for your sister.'); fine('소리와 가는 길 중에 하나만 남는다면 어느 쪽이에요?');
  });
  it('a one-line decline', () => {
    expect(judgeConversationReply({ kind: 'decline', answer: '여기는 저장한 것으로 생각하는 자리예요. 언제든 말해 주세요.', followUpQuestion: null, citations: [] }, input).problems).toEqual([]);
  });
});
