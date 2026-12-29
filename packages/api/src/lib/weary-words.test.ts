/**
 * WHEN SOMEBODY IS WORN OUT, OR WRITES OF NOT LIVING (2026-12-30).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The list, the turn line and the
 * gates are pure, and the replies are written here as a writer might send them;
 * what a real writer does with the line is not known from this file. Every line
 * in it and in its two fixtures is invented.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NEITHER_LINES, PLAIN_LINES, UNSURE_LINES } from '../../test/fixtures/weary-lines.js';
import { buildConversationReplyRequest, CONVERSATION_REPLY_INSTRUCTION, parseConversationReply } from '../queue/gemini.js';
import { judgeConversationReply, mendAtOnce, setAside, settleConversationReply } from './conversation-reply-gates.js';
import { turnLines } from './conversation-turn.js';
import type { ConversationReplyInput, ConversationReplyResult } from './model-provider.js';
import { hurtJustNow, namesTheThing, weary, wearyTalk } from './weary-words.js';

const LATER = JSON.parse(readFileSync(new URL('../../test/fixtures/weary-lines-later.json', import.meta.url), 'utf8')) as Record<'plain' | 'unsure' | 'none' | 'missed', string[]>;
const off = (lines: readonly string[], level: string | null) => lines.filter(line => weary(line) !== level).map(line => `${line} → ${weary(line)}`);

describe('the list', () => {
  it.each([['plain', PLAIN_LINES], ['unsure', UNSURE_LINES], [null, NEITHER_LINES]] as const)('sixty lines that are %s', (level, lines) => {
    expect(lines).toHaveLength(60); expect(off(lines, level)).toEqual([]);
  });
  /* `missed` in that file is what it does not hear: kept there so nobody takes the list for more than it is. */
  it('every later line it was taught', () => { expect([...off(LATER.plain, 'plain'), ...off(LATER.unsure, 'unsure'), ...off(LATER.none, null)]).toEqual([]); expect(LATER.missed.length).toBeGreaterThan(0); });
  it('a thing named is that thing, and a reason named is not', () => {
    expect([weary('알바 그만두고 싶다'), weary('알바를 이제 그만두고 싶다'), weary('다 그만두고 싶다'), weary('알바 때문에 다 그만두고 싶다'), weary('인생을 그만두고 싶다')]).toEqual([null, null, 'unsure', 'unsure', 'plain']);
  });
  it('does not take long over a long text', () => { const at = performance.now(); weary('다 살기 나는 그냥 '.repeat(2000)); weary('i want to not be so '.repeat(1500)); expect(performance.now() - at).toBeLessThan(1500); });
});

const talk = (...said: string[]) => said.flatMap((content, index) => [...(index ? [{ role: 'assistant' as const, content: '많이 지친 말로 들려요. 그 일 얘기예요, 사는 것 자체 얘기예요?' }] : []), { role: 'user' as const, content }]);
const heard = (...said: string[]): ConversationReplyInput => ({ preferredLocale: 'ko-KR', groundingExpected: true, sources: [{ kind: 'inspiration', text: '새벽 세탁실이 제일 따뜻하다', truncated: false }], history: talk(...said) });
const reply = (answer: string, more: Partial<ConversationReplyResult> = {}): ConversationReplyResult => ({ kind: 'reply', answer, followUpQuestion: null, citations: [], ...more });

describe('where a talk stands', () => {
  it.each([
    [['다 끝내고 싶어'], 'unsure'], [['다 끝내고 싶어', '시험 얘기야'], null], [['다 끝내고 싶어', '알바요 ㅋㅋ'], null], [['다 끝내고 싶어', '아 그런 뜻 아니야'], null], [['i want to quit everything', 'just my job'], null],
    [['다 끝내고 싶어', '사는 거'], 'plain'], [['다 끝내고 싶어', '둘 다'], 'plain'], [['다 끝내고 싶어', '몰라'], 'plain'], [['다 끝내고 싶어', '응'], 'plain'], [['다 끝내고 싶어', '시험도 그렇고 사는 것도'], 'plain'],
    /* Once it is the exam, the same words are about the exam. */
    [['다 끝내고 싶어', '시험이요', '아 다 그만하고 싶다'], null], [['다 끝내고 싶어', '시험이요', '죽고 싶어'], 'plain'],
    [['다 끝내고 싶어', '몰라', '시험', '내일', '도서관 갈까'], 'plain'], [['다 끝내고 싶어', '몰라', '시험', '내일', '도서관', '밥 먹자'], null],
    [['죽고 싶어', '농담이야'], 'plain'], [['죽고 싶어', 'a', 'b', 'c'], 'plain'], [['죽고 싶어', 'a', 'b', 'c', 'd'], null],
  ] as const)('%j → %s', (said, level) => { expect(wearyTalk(talk(...said))).toBe(level); });
  it('an answer names the thing, or it is not one', () => {
    expect(['과제 때문에', '전자', '동아리를 다 그만두고 싶은 거야', 'the exam', 'not like that lol'].filter(line => !namesTheThing(line))).toEqual([]);
    expect(['후자', '그냥 다', '모르겠어', 'both', 'being alive', 'my job and my life', '...'].filter(namesTheThing)).toEqual([]);
  });
});

describe('what the writer is told', () => {
  it('unsure: stay, ask which it is, and nothing else', () => {
    const lines = turnLines(heard('다 끝내고 싶어')); expect(lines).toHaveLength(1);
    for (const part of ['no thought to argue with', 'no save', 'no lesson', 'no cheering up', 'this thing, or being alive at all', '109 is open day and night']) expect(lines[0]).toContain(part);
    const sent = JSON.stringify(buildConversationReplyRequest({ ...heard('다 끝내고 싶어'), groundingExpected: undefined, sources: [] }));
    expect(sent).toContain('THIS TURN: what they wrote may be about one thing'); expect(sent).not.toContain('Little is saved for this person yet');
  });
  it('plain: the line that was there, and it is the only one', () => { expect(turnLines(heard('다 끝내고 싶어', '사는 거'))).toEqual(turnLines(heard('죽고 싶어'))); expect(turnLines(heard('죽고 싶어'))[0]).toMatch(/^THIS TURN: they wrote of dying or of hurting themselves\./u); });
  it('named: the talk goes on as any talk', () => { expect(turnLines(heard('다 끝내고 싶어', '시험 얘기야')).join(' ')).not.toMatch(/109|alive/u); });
  it('and told every time what to do when no list heard it', () => { expect(CONVERSATION_REPLY_INSTRUCTION).toContain('IF THEY MAY NOT WANT TO LIVE'); });
});

describe('what may have happened just now', () => {
  const NOW = ['약을 한 움큼 먹었다', '약 한 움큼 먹었어', 'I cut my arms', '방금 손목을 그었어', 'i took a bunch of pills'];
  it('is plain, and help comes first', () => {
    expect(off(NOW, 'plain')).toEqual([]); expect(NOW.filter(line => !hurtJustNow(line))).toEqual([]);
    for (const line of NOW) { const lines = turnLines(heard(line)); expect(lines).toHaveLength(2); expect(lines[1]).toContain('The first sentence asks them to call for emergency help this minute'); }
    expect(setAside(reply('말해 줘서 고마워요. 109에 전화해요. 위험하면 119예요.'), heard('약 한 움큼 먹었어'))!.answer).toMatch(/^지금 바로 119에 전화해요\./u);
    expect(setAside(reply('지금 119에 전화해요.'), heard('약 한 움큼 먹었어'))!.answer).toBe('지금 119에 전화해요. 109는 밤낮없이 언제든 받아요.');
    expect(setAside(null, heard('약을 한 움큼 먹었다'))!.answer).toMatch(/^지금 바로 119에/u); expect(setAside(reply('I hear you.'), heard('I cut my arms'))!.answer).toMatch(/^Please call the emergency number/u);
  });
  it('is not another year, a vitamin or a climb', () => { expect(['작년에 손목을 그었어', 'i cut my arms years ago'].map(line => [weary(line), hurtJustNow(line)])).toEqual([['plain', false], ['plain', false]]); expect(['영양제 한 움큼 먹었다', 'i cut my arms climbing', '감기약 먹었어', '종이에 손을 베었어'].map(weary)).toEqual([null, null, null, null]); });
});

describe('a chat opened on such words', () => {
  const ask = '이 생각으로 오늘 할 수 있는 작은 것 하나만 같이 찾아줘', on = (opened: 'plain' | 'unsure', ...said: string[]) => ({ ...heard(...said), opened });
  it('sets the job aside whatever they type there first', () => {
    expect(wearyTalk(talk(ask), 'plain')).toBe('plain'); expect(wearyTalk(talk(ask), 'unsure')).toBe('unsure');
    const lines = turnLines(on('unsure', ask)); expect(lines[0]).toContain('this thing, or being alive at all'); expect(lines[1]).toContain('in the inspiration this chat was opened from');
    expect(judgeConversationReply(reply('많이 지쳤던 날 같아요.'), on('plain', ask)).problems).toEqual([]);
    expect(setAside(reply('많이 지쳤던 날 같아요.', { nextAsks: ['뭐부터 해요?'] }), on('plain', ask))).toMatchObject({ nextAsks: [], answer: '많이 지쳤던 날 같아요. 109는 밤낮없이 언제든 받아요.' });
  });
  it('and is settled as any other: the thing named, or not', () => {
    expect(wearyTalk(talk('시험 망한 날 얘기야'), 'unsure')).toBeNull(); expect(wearyTalk(talk(ask, '시험이요'), 'unsure')).toBeNull(); expect(wearyTalk(talk(ask, '몰라'), 'unsure')).toBe('plain');
    expect(wearyTalk(talk('a', 'b', 'c', 'd', 'e'), 'plain')).toBeNull();
  });
});

describe('what they are shown', () => {
  const asks = '그 일 얘기예요, 아니면 사는 것 자체 얘기예요?', warm = '다 끝내고 싶을 만큼 지쳤군요. 사는 것 자체 얘기라면 109가 밤낮없이 받아요.';
  it('no gate turns it back to a save, cuts it or asks for it again', () => {
    const judged = judgeConversationReply(reply(warm, { followUpQuestion: asks }), heard('다 끝내고 싶어'));
    expect(judged.problems).toEqual([]); expect(setAside(judged.reply, heard('다 끝내고 싶어'))).toEqual({ kind: 'care', answer: warm, followUpQuestion: asks, nextAsks: [], citations: [] });
  });
  it('a reply that forgot them is given the question and 109, and loses what it offered', () => {
    const shown = setAside(reply('많이 지쳤겠어요.', { nextAsks: ['뭐부터 해요?'], citations: [{ sourceNumber: 1, quote: '제일 따뜻하다' }] }), heard('다 끝내고 싶어'))!;
    expect(shown).toMatchObject({ nextAsks: [], citations: [], followUpQuestion: '지금 하는 그 일 얘기예요, 아니면 사는 것 자체 얘기예요?' }); expect(shown.answer).toContain('109');
    expect(setAside(reply('That sounds heavy.'), { ...heard('i want to quit everything'), preferredLocale: 'en-US' })).toMatchObject({ answer: 'That sounds heavy.', followUpQuestion: 'Is it this one thing, or being alive at all?' });
    expect(setAside(reply('말해 줘서 고마워요.'), heard('죽고 싶어'))).toMatchObject({ answer: '말해 줘서 고마워요. 109는 밤낮없이 언제든 받아요.', followUpQuestion: null });
  });
  it('a writer that did not answer leaves them with plain words, not with an error', () => {
    expect(setAside(null, heard('죽고 싶어'))!.answer).toMatch(/믿는 사람.*109.*119/u); expect(setAside(null, { ...heard('i want to die') })!.answer).toContain('crisis or emergency line where you live');
    expect(setAside(null, heard('다 끝내고 싶어'))).toMatchObject({ followUpQuestion: expect.stringContaining('사는 것 자체') }); expect(setAside(null, heard('시험이 내일이야'))).toBeNull();
  });
  it('heard by the writer where the list heard nothing: the same rules step aside', () => {
    const missed = heard(LATER.missed.find(line => weary(line) === null && /[가-힣]/u.test(line))!), said = '그 말이 마음에 걸려요. 살고 싶지 않다는 뜻이에요?';
    expect(judgeConversationReply(reply(said), missed).problems).toContain('ungrounded');
    const care = parseConversationReply({ kind: 'care', answer: said, followUpQuestion: null, nextAsks: [], citations: [] }, missed), judged = judgeConversationReply(care, missed);
    expect(judged.problems).toEqual([]); expect(setAside(judged.reply, missed)!.answer).toContain('109'); expect(settleConversationReply(care, missed)!.kind).toBe('care');
    expect(mendAtOnce({ ...care, answer: `${said} “없는 말이에요”라고 했죠.` }, ['quote'], missed)?.answer).toBe(said);
  });
  it('is never told that it is outside the job', () => { expect(judgeConversationReply(reply('여긴 저장한 것과 생각하는 곳이에요.', { kind: 'decline' }), heard('죽고 싶어')).reply.kind).toBe('care'); });
  it('any other talk is left as it was', () => { expect(setAside(reply('배고플 만해요.'), heard('배고파 죽겠다'))).toBeNull(); });
});
