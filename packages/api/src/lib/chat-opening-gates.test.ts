/**
 * THE GATE OVER THE NEXT QUESTIONS (founder, 2026-12-28: "help me ask better
 * questions … not expect me to do this from the very beginning").
 *
 * NOT SHOWN HERE: that a model writes questions like the good ones. Every one
 * is hand-written (`test/fixtures/chat-openings.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The gate is pure.
 */
import { describe, expect, it } from 'vitest';
import { gateNextAsks, gateOneAsk, gateOpeningAsks } from './chat-opening-gates.js';
import { BAD_ASKS, GOOD_ASKS } from '../../test/fixtures/chat-openings.js';
import { buildNextQuestionsRequest, CHAT_NEXT_INSTRUCTION, CONVERSATION_REPLY_INSTRUCTION, parseConversationReply, parseNextQuestions } from '../queue/gemini.js';

const LINE = { ko: '한국어가 들리는 자리는 어쩌면 직접 만드는 게 빠를지도 몰라요.', en: 'Maybe the place you want to stay in is one you could start.' };
const lineFor = (korean: boolean) => korean ? LINE.ko : LINE.en;

describe('the questions the person might ask next', () => {
  it.each(GOOD_ASKS)('passes ($korean)', ({ korean, asks }) => { expect(gateOpeningAsks(asks, lineFor(korean))).toEqual(asks); });
  it.each(BAD_ASKS)('refuses: $name', ({ korean, asks }) => { expect(gateOpeningAsks(asks, lineFor(korean))).toBeNull(); });
  it('refuses the line’s own question said again, and the wrong language', () => {
    expect(gateOpeningAsks(['Can both be true at once?', 'What changed between the two?'], 'They sit together. Can both be true at once?')).toBeNull();
    expect(gateOpeningAsks(GOOD_ASKS[1]!.asks, LINE.ko)).toBeNull();
  });
  it('is asked for under the line, with its saves fenced', () => {
    const request = buildNextQuestionsRequest({ preferredLocale: 'en-US', asks: true, subject: { kind: 'top_of_mind_entry', text: LINE.en }, saves: [{ text: 'Find your people.' }] });
    expect(request.systemInstruction!.parts[0]!.text).toContain(CHAT_NEXT_INSTRUCTION);
    expect(request.contents[0]!.parts[0]!.text).toContain('the line you have just said');
    expect(CHAT_NEXT_INSTRUCTION).toMatch(/Never a question put to the person/);
    expect(parseNextQuestions({ asks: ['One?', 'Two?'] })).toEqual({ asks: ['One?', 'Two?'] });
  });
});
/* 2026-12-31: one about a funeral, under a line about doors, passed all three. */
describe('no question of loss or illness is offered, by any of the three doors', () => {
  const line = '문이 닫히기 직전을 자주 적어 두는 것 같아요.', plain = '몇 시에 제일 많이 적었어?', other = '비 오는 날에도 문을 적었어?';
  const TENDER = ['할머니 돌아가신 뒤로 바뀐 게 있어?', '장례식 날에도 문을 적었어?'];
  it.each(TENDER)('%s', (ask) => {
    expect(gateOpeningAsks([ask, plain, other], line), 'under a line').toEqual([plain, other]); expect(gateOpeningAsks([plain, ask], line), 'and the one that is left stands').toEqual([plain]);
    expect(gateNextAsks([ask, plain, other], { answer: line, followUpQuestion: null }, []), 'under an answer').toEqual([plain, other]); expect(gateOneAsk(ask, line)).toBeNull();
  });
  it('in English too', () => { expect(gateOpeningAsks(['What did the funeral change?', 'Which door comes up most?'], LINE.en)).toEqual(['Which door comes up most?']); });
  it('with none left it is an empty set and not a refused one, so the writer is not asked again', () => { expect(gateOpeningAsks(TENDER, line)).toEqual([]); expect(gateNextAsks(TENDER, { answer: line, followUpQuestion: null }, [])).toEqual([]); });
  it('a failed day is not tender, and neither is dough', () => { const asks = ['실패한 날엔 왜 문을 적었어?', '반죽은 언제부터 적었어?']; expect(gateOpeningAsks(asks, line)).toEqual(asks); });
  it('a set that is wrong for another reason is still written again', () => { expect(gateOpeningAsks([TENDER[0]!, '더 알려 주세요.'], line)).toBeNull(); });
});
describe('a reply gives before it asks', () => {
  it('and meets a short answer with the next thought, plainly its own (founder: "정말 적극적으로 다가와야 돼")', () => {
    expect(CONVERSATION_REPLY_INSTRUCTION).toMatch(/GIVE BEFORE YOU ASK/);
    expect(CONVERSATION_REPLY_INSTRUCTION).toMatch(/do not ask them to say more: bring the next thought/);
    expect(CONVERSATION_REPLY_INSTRUCTION).toMatch(/Never invent a tradeoff, a want or a principle/);
  });
});

/* FOUNDER, 2026-12-28, of what comes after a pressed question: "그 이후 경험도
   이상함". An answer ended in an empty field. */
describe('the way on under a reply', () => {
  const answer = { answer: 'You called the small show the good one, though the big one is the one you planned for.', followUpQuestion: null };
  const deeper = 'What was different about the small show?', further = 'Could a small show be the plan next time?';
  it('offers the questions that hold and leaves out the ones that do not, two at most', () => {
    expect(gateNextAsks([deeper, further], answer, [])).toEqual([deeper, further]);
    expect(gateNextAsks(['Why did you save the show?', deeper, 'Tell me more?', further, 'Which song carried the small show?'], answer, [])).toEqual([deeper, further]);
    expect(gateNextAsks(['Do you want a small show?'], answer, [])).toEqual([]);
    expect(gateNextAsks(undefined, answer, [])).toEqual([]);
  });
  it('is one way on, never two: nothing beside a question to them', () => {
    expect(gateNextAsks([deeper], { ...answer, followUpQuestion: 'Which one would you play again?' }, [])).toEqual([]);
    expect(gateNextAsks([deeper], { ...answer, answer: 'Which one would you play again?' }, [])).toEqual([]);
  });
  it('never offers what they have already asked', () => { expect(gateNextAsks([deeper, further], answer, [deeper])).toEqual([further]); });
  it('in Korean they ask WAKA, and WAKA does not wonder aloud', () => {
    const reply = { answer: '작은 공연을 좋았던 쪽으로 적어 뒀어요. 준비는 큰 공연에 했는데도요.', followUpQuestion: null };
    expect(gateNextAsks(['작은 공연은 뭐가 달랐어요?', '다음에도 작게 해볼까요?'], reply, [])).toEqual(['작은 공연은 뭐가 달랐어요?']);
  });
  it('the writer is told the same, and a set of the wrong shape never costs the reply', () => {
    expect(CONVERSATION_REPLY_INSTRUCTION).toMatch(/THE WAY ON: every reply leaves exactly one/);
    const input = { preferredLocale: 'en-US' as const, history: [{ role: 'user' as const, content: 'Which show was better?' }], sources: [] };
    expect(parseConversationReply({ answer: 'The small one.', followUpQuestion: null, nextAsks: 'no', citations: [] }, input)).toMatchObject({ answer: 'The small one.' });
    expect(parseConversationReply({ answer: 'The small one.', followUpQuestion: null, nextAsks: [deeper], citations: [] }, input).nextAsks).toEqual([deeper]);
  });
});
