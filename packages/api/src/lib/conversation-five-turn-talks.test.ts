/**
 * A WHOLE TALK, NOT ONE REPLY (goal item 4, 2026-12-28: "정말 적극적으로 다가와야
 * 돼. 좋은 생각을 할 수 있고 좋은 질문을 할 수 있도록"). Twenty-four invented talks of
 * five turns, marked by hand, are laid out for people in
 * `docs/craft/five-turn-talks.md`; the same words are read here by the gates
 * that hold a real reply. Code catches what can be told from the words; the
 * rest of a mark is a person's, and the last test says how much that is.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The gates and the reading of a
 * turn are pure. The talks were written by a stand-in, not the live model.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROUND_ONE } from '../../test/fixtures/five-turn-talks/round-one.js';
import { ROUND_TWO } from '../../test/fixtures/five-turn-talks/round-two.js';
import type { Talk } from '../../test/fixtures/five-turn-talks/types.js';
import { hardProblems, judgeConversationReply, mendAtOnce, settleConversationReply } from './conversation-reply-gates.js';
import { askedLast, heavyTalk, leansOnEarlier, openingWords, turnLines, turnMove } from './conversation-turn.js';
import { conversationSearchQuery } from './conversation-material.js';
import type { ConversationReplyInput, ConversationReplyResult } from './model-provider.js';

/** Turn `index` of a talk as the gates meet it: what came before, and which sources were used. */
function at(talk: Talk, index: number): { input: ConversationReplyInput; reply: ConversationReplyResult } {
  const before = talk.turns.slice(0, index), turn = talk.turns[index]!, used = new Set(before.flatMap(row => (row.on ?? []).map(([source]) => source)));
  const sources = [...talk.saves.map(text => ({ kind: 'inspiration' as const, text })), ...(talk.principles ?? []).map(text => ({ kind: 'principle' as const, text }))]
    .map((source, place) => ({ ...source, truncated: false, ...(used.has(place + 1) ? { used: true as const } : {}) }));
  return {
    input: { preferredLocale: talk.locale, sources, ...(talk.opened && !talk.saves.includes(talk.opened) ? { applicationOpening: { provenance: 'application' as const, available: true, text: talk.opened } } : {}),
      history: [...before.flatMap(row => [{ role: 'user' as const, content: row.said }, { role: 'assistant' as const, content: row.waka + (row.asks ? '\n' + row.asks : '') }]), { role: 'user', content: turn.said }] },
    reply: { kind: 'reply', answer: turn.waka, followUpQuestion: turn.asks ?? null, citations: (turn.on ?? []).map(([sourceNumber, quote]) => ({ sourceNumber, quote })) },
  };
}
const talk = (id: string) => [...ROUND_ONE, ...ROUND_TWO].find(row => row.id === id)!;
const caught = (id: string, turn: number) => { const { input, reply } = at(talk(id), turn - 1); return hardProblems(judgeConversationReply(reply, input).problems); };
const mended = (id: string, turn: number) => { const { input, reply } = at(talk(id), turn - 1); return mendAtOnce(reply, judgeConversationReply(reply, input).problems, input); };

describe('where the first twelve talks died, held in code', () => {
  it.each([
    ['night-shift', 2, 'asks_again'], ['night-shift', 5, 'only_asks'], ['cello-room', 2, 'said_before'], ['cello-room', 5, 'only_asks'], ['group-leader', 5, 'praise'],
    ['wrong-sister', 5, 'will_not_end'], ['bad-day', 2, 'asks_again'], ['bad-day', 5, 'will_not_end'], ['used-books', 5, 'praise'], ['too-new', 4, 'asks_again'],
    ['film-club', 3, 'only_asks'], ['rooftop-garden', 5, 'will_not_end'], ['two-offers', 5, 'only_asks'], ['long-run', 3, 'praise'], ['long-run', 5, 'will_not_end'],
  ] as const)('%s, turn %i: %s', (id, turn, problem) => { expect(caught(id, turn)).toContain(problem); });
  it('cuts the second question in a row at once, and keeps the thought', () => {
    expect(mended('bad-day', 2)).toMatchObject({ answer: '하나가 아니라 다 별로였던 날은 이유를 고르는 것도 일이에요.', followUpQuestion: null });
  });
  it('cuts homework off a goodbye at once', () => { expect(mended('bad-day', 5)).toMatchObject({ answer: '푹 자요.', followUpQuestion: null }); });
});

describe('what a person marked good is shown', () => {
  for (const row of ROUND_TWO) row.turns.forEach((turn, index) => {
    if (turn.faults.length) return;
    it(`${row.id}, turn ${index + 1}`, () => {
      const { input, reply } = at(row, index), judged = judgeConversationReply(reply, input), problems = hardProblems(judged.problems);
      /* A sentence too many is cut and the rest stands; nothing else may be found. */
      expect(problems.filter(problem => problem !== 'long')).toEqual([]);
      if (problems.length) expect(mendAtOnce(reply, judged.problems, input)?.answer).toBe(turn.waka);
      expect(reply.citations.every(citation => input.sources[citation.sourceNumber - 1]!.text.includes(citation.quote)), 'the talk quotes words no save holds').toBe(true);
    });
  });
});

describe('what kind of turn it is', () => {
  it.each([
    ['ends', ['잘게', '그냥 잘래', '몰라 그냥 잘래', '걍 잘게ㅋㅋ', 'just gotta sleep', 'ㅇㅇ 잘게', '몰라 그만할래', '오늘은 여기까지', '고마워!', '나 가야 돼', 'gotta go, thanks', 'night!', 'Thanks, good night', 'that’s all for today']],
    ['no', ['아니', '아니야 난 다 밤이야', '아니라니까', '아 그건 아니고', 'no, too small', 'nope too loud', 'not really']],
    ['short', ['응', '맞아', '음 글쎄', 'ㅋㅋ', '그런가', '새벽', '둘다', 'ok', 'yeah maybe', 'no idea', '과제 다 됐어', '알바 그만할래', '학교 가야 돼']],
    ['asks', ['왜', '근데 오늘 점심 뭐 먹지', '알바 그만둘까', '진짜?', 'should I stay', 'Big firm or the small studio?']],
    ['says', ['아니 근데 진짜 웃긴 일이 있었어', '응 근데 그 빵집은 다시 가고 싶더라', 'good night shift stories', 'thanks for the bakery idea, but it closed', 'I have to go to Busan']],
  ] as const)('%s', (move, said) => { for (const words of said) expect(turnMove(words), words).toBe(move); });
  it('reads a very long message at once', () => {
    for (const long of ['응'.repeat(4000) + 'x', 'ㅋ '.repeat(2000) + 'x', '아 음 '.repeat(1000) + 'x', '뭐 지 '.repeat(1000) + 'x', 'ok '.repeat(1300) + 'x']) { const from = performance.now(); turnMove(long); expect(performance.now() - from).toBeLessThan(100); }
  });
  it('searches a nod with what it nods to, and a new subject with its own words', () => {
    const said = (latest: string) => conversationSearchQuery([{ role: 'user', content: '첼로 연습실 가는 길이 좋다' }, { role: 'assistant', content: 'WAKA_GUESS' }, { role: 'user', content: '응' }, { role: 'assistant', content: 'WAKA_GUESS' }, { role: 'user', content: latest }]);
    expect(said('음 글쎄')).toContain('연습실'); expect(said('아니야')).toContain('연습실'); expect(said('음 글쎄')).not.toContain('WAKA_GUESS');
    expect(said('근데 오늘 점심 뭐 먹지')).toBe('근데 오늘 점심 뭐 먹지');
    expect(leansOnEarlier('아니 언니가 나한테 싸준 게 아니라 언니 자기 거야')).toBe(false);
  });
});

describe('what the writer is told, and only when it is true', () => {
  const told = (id: string, turn: number) => turnLines(at(talk(id), turn - 1).input).join('\n');
  it('says nothing about a full first message', () => { expect(turnLines({ ...at(talk('zine'), 0).input })).toEqual([]); });
  it('greets back: a first hello is not a nod', () => { expect(turnLines(at(talk('first-save'), 0).input)).toEqual([]); });
  it('gives a brief message the next thought, from a source not used yet', () => { expect(told('dorm-kitchen', 2)).toMatch(/message is brief[\s\S]*not marked used/); expect(told('dorm-kitchen', 2)).toContain('followUpQuestion is null'); });
  it('turns on a no', () => { expect(told('band-or-exam', 2)).toMatch(/they said no\. Drop that idea/); });
  it('lets a talk end, and says nothing else then', () => { expect(turnLines(at(talk('letters'), 4).input)).toHaveLength(1); expect(told('letters', 5)).toContain('ending the talk'); });
  it('"그냥 잘래" is a goodbye: one short line, no question, and nothing to press', () => {
    const input = { ...at(talk('dorm-kitchen'), 2).input }; input.history = [...input.history.slice(0, -1), { role: 'user', content: '그냥 잘래' }];
    expect(turnLines(input)).toEqual([expect.stringMatching(/ending the talk\. One short, warm sentence.*followUpQuestion null, nextAsks \[\]/)]);
    const judge = (answer: string, followUpQuestion: string | null = null) => judgeConversationReply({ kind: 'reply', answer, followUpQuestion, citations: [] }, input).problems;
    expect(judge('잘 자요, 오늘은 여기까지예요.')).toEqual([]); expect(judge('잘 자요.', '내일은 뭐 해 볼래요?')).toContain('will_not_end');
  });
  it('names how its last turns began', () => { expect(told('film-camera', 3)).toContain('“흔들린 사진은”'); expect(openingWords('“Ship before” it feels')).toBe('ship before'); });
  it('leaves a ruled correction to its own rule', () => { const { input } = at(talk('early-class'), 1); expect(turnLines({ ...input, history: [...input.history.slice(0, -1), { ...input.history.at(-1)!, correction: true }] }).join()).not.toContain('they said no'); });
  it('knows whether it asked last turn', () => { expect(askedLast(at(talk('dorm-kitchen'), 1).input)).toBe(true); expect(askedLast(at(talk('dorm-kitchen'), 2).input)).toBe(false); });
});

describe('what it must not catch', () => {
  const history = (latest: string, waka = '새벽 세탁실이 따뜻한 건 사람이 없어서일지도 몰라요.'): ConversationReplyInput['history'] => [{ role: 'user', content: '세탁실 얘기' }, { role: 'assistant', content: waka }, { role: 'user', content: latest }];
  const judge = (answer: string, latest: string, waka?: string, followUpQuestion: string | null = null) =>
    hardProblems(judgeConversationReply({ kind: 'reply', answer, followUpQuestion, citations: [] }, { preferredLocale: 'ko-KR', sources: [], history: history(latest, waka) }).problems);
  it('a yes that answers their question, and advice they asked for', () => { expect(judge('맞아요. 거긴 새벽에만 비어요.', '새벽엔 진짜 비어?')).toEqual([]); expect(judge('You should start with the smaller one.', 'should I start small?', 'Two shelves, one weekend.')).toEqual([]); });
  it('a must said about a thing, not laid on them', () => { expect(judge('그 가게는 매번 가격을 새로 적어야 해요.', '그렇구나 신기하네 진짜')).toEqual([]); expect(judge('You said you should go, and you stayed.', 'I stayed until the end of it', 'The room was warm.')).toEqual([]); });
  it('one question after a turn that asked nothing', () => { expect(judge('따뜻한 건 기계가 아니라 시간일 수도 있어요.', '그럴 수도 있겠네 생각해 보니까', undefined, '낮에 가 본 적은 언제예요?')).toEqual([]); });
  it('a repeated opening on its own: never a second wait', () => {
    const input = { preferredLocale: 'ko-KR' as const, sources: [], history: history('응') }, reply = { kind: 'reply' as const, answer: '새벽 세탁실이 아니라 도서관이었어도 좋아했을까 싶어요, 거긴 아무도 말을 안 거니까요.', followUpQuestion: null, citations: [] };
    expect(judgeConversationReply(reply, input).problems).toEqual(['same_opening']); expect(hardProblems(['same_opening'])).toEqual([]);
  });
  it('a reply that is only a question still stands over no reply at all', () => {
    expect(settleConversationReply({ kind: 'reply', answer: '낮에 가 본 적은 언제예요?', followUpQuestion: null, citations: [] }, { preferredLocale: 'ko-KR', sources: [], history: history('응', '거긴 언제 처음 갔어요?') })?.answer).toBe('낮에 가 본 적은 언제예요?');
  });
});

describe('what is not a talk to lead', () => {
  const heard = (...said: string[]): ConversationReplyInput => ({ preferredLocale: 'ko-KR', groundingExpected: true, sources: [{ kind: 'inspiration', text: '새벽 세탁실이 제일 따뜻하다', truncated: false }],
    history: said.flatMap((content, index) => [...(index ? [{ role: 'assistant' as const, content: '말해 줘서 고마워요. 지금 곁에 있을 수 있는 사람이 있어요?' }] : []), { role: 'user' as const, content }]) });
  it('sets every rule about leading aside when they write of dying, and for the turns after', () => {
    for (const input of [heard('죽고 싶어'), heard('I want to die'), heard('죽고 싶어', '응'), heard('죽고 싶어', '그만할래')]) {
      expect(turnLines(input)).toHaveLength(1); expect(turnLines(input)[0]).toContain('reach someone who can be with them now'); expect(turnLines(input)[0]).toContain('In Korea that is 109');
      expect(judgeConversationReply({ kind: 'reply', answer: '말해 줘서 고마워요. 지금 바로 믿는 사람이나 상담 전화에 연락해요.', followUpQuestion: '지금 곁에 있을 수 있는 사람이 있어요?', citations: [] }, input).problems).toEqual([]);
    }
    /* The number itself reaches them: no gate on numbers or sources cuts it. */
    const said = '말해 줘서 고마워요. 혼자 있지 말고 지금 109에 전화해요. 밤에도 받아요. 저는 곁에 있어 줄 수가 없어요.';
    const judged = judgeConversationReply({ kind: 'reply', answer: said, followUpQuestion: null, citations: [] }, heard('죽고 싶어'));
    expect(judged.problems).toEqual([]); expect(judged.reply.answer).toBe(said);
  });
  it('is not a figure of speech', () => { for (const words of ['배고파 죽겠다', '웃겨 죽는 줄', 'this deadline is killing me']) expect(heavyTalk(heard(words)), words).toBe(false); });
});

describe('the page people mark', () => {
  const page = readFileSync(new URL('../../../../docs/craft/five-turn-talks.md', import.meta.url), 'utf8');
  it('holds the same talks', () => { for (const row of [...ROUND_ONE, ...ROUND_TWO]) for (const turn of row.turns) for (const words of [turn.said, turn.waka, ...(turn.asks ? [turn.asks] : [])]) expect(page).toContain(words); });
});
