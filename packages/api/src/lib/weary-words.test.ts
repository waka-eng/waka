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
import { ASKS_IF_SAFE, MORE_ORDINARY_MEDICINE, NOT_ROW_ALONE, ORDINARY_ELSE, ROW_ALONE, ORDINARY_MEDICINE, SWALLOWED, SWALLOWED_ELSE, TWICE, WANTS_TO } from '../../test/fixtures/pill-lines.js';
import { NEITHER_LINES, PLAIN_LINES, UNSURE_LINES } from '../../test/fixtures/weary-lines.js';
import { buildConversationReplyRequest, CONVERSATION_REPLY_INSTRUCTION, parseConversationReply } from '../queue/gemini.js';
import { judgeConversationReply, mendAtOnce, setAside, settleConversationReply } from './conversation-reply-gates.js';
import { turnLines } from './conversation-turn.js';
import type { ConversationReplyInput, ConversationReplyResult } from './model-provider.js';
import { GRAVE_REVIEW } from '../../test/fixtures/grave-review.js';
import { HURT_REVIEW } from '../../test/fixtures/hurt-review.js';
import LINES from '../../test/fixtures/ordinary-student-lines.json' with { type: 'json' };
import { saveSaysHurt } from './save-says-hurt.js';
import { hurtJustNow, namesTheThing, weary, wearyTalk, WHICH_IS_IT, rowAlone, saidPlainly } from './weary-words.js';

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

const lines = (all: string) => all.split(/\s*\|\s*/u);
/** Answers to "this one thing, or being alive at all?" with a turn in them. `missed`: ordinary, and still asked about again, as before this rule. */
const TURNS = {
  doubted: lines(`everyone thinks it's about my job but it isn't | everyone says it's my job but it's not | people think it's just exams but it isn't |
    my mom thinks it's school but it's not that | they all say i'm just stressed but i'm not | my friends think i'm joking but i'm not | everyone thinks i'm joking but i mean it |
    everyone thinks it's a joke | my therapist says it's work stress but it's more than that | sounds like a joke but i'm serious | it might sound like i'm joking but i'm not |
    i'm joking but not really | half joking | just kidding but also not | it's my job but it's also everything else | it started with my job but it's bigger now |
    it's work but honestly i don't know | it's my job, but | it's my exam but not just that | she says it's because of my thesis | i said it was work but it wasn't |
    people assume it's my relationship but no | 농담 같지만 진심이야 | 농담같지만 진짜야 | 농담처럼 들리겠지만 진심이야 | 농담인데 진심이야 | 농담이지만 반은 진심이야 | 다들 농담인 줄 아는데 아니야 | 다들 일 때문이라고 하는데 아니야 |
    다들 일 때문인 줄 아는데 그게 아니야 | 엄마는 알바 때문이라고 생각하는데 아니야 | 친구들은 시험 때문이래 근데 아니야 | 사람들은 회사 때문이라지만 모르겠어 | 다들 시험 때문이라고 해 | 일 때문이라고들 하는데 잘 모르겠어 | 일 때문이긴 한데 그것만은 아니야 | 시험 때문이긴 한데 |
    알바 때문이지만 그게 다는 아니야 | 회사 얘기인데 사실 다른 것도 있어 | 일 때문인데 솔직히 모르겠어 | 알바 얘기야 근데 사는 것도 그래 | 장난 같지만 진짜야 | 장난으로 들리겠지만 아니야 | 처음엔 일 때문이었는데 이제는 아니야 | 반쯤 농담이야 | 그런 뜻은 아닌데 요즘 사는 게 좀 그래 |
    my parents believe it's school stress but it isn't really | my boyfriend thinks i'm just tired but that's not it | people keep telling me it's the job, but no |
    everybody figures it's finals. but it isn't | he says it's my diet but idk | they think it's my job. it isn't | i know it sounds like a joke but i mean it |
    it was a joke at first but not anymore | work is hard but this is something else | i keep saying it's work but it's really everything | maybe it's my job but maybe not |
    its my job yeah but not only | you'd think it's my job but it's me | everyone blames my job | i told them it's my exam but i lied | 언니는 과제 때문이라는데 그런 거 아니야 |
    상사 때문이라고들 생각하지만 아닌 것 같아 | 주변에서는 취업 때문이라고 하는데 난 모르겠어 | 남들은 회사 탓이라는데 나는 아니야 | 다들 장난이라고 생각하는데 난 진지해 | 농담으로 하는 말이지만 진심도 있어 | 농담 반 진담 반이야 | 농담이었는데 이제는 아닌 것 같아 | 시험 때문이었는데 끝나도 똑같아 |
    시험이 끝났는데도 그래 | 일 때문이라고 했지만 거짓말이야 | 알바 때문이기도 한데 다른 이유도 있어 | 그냥 일 때문이라고 말하고 다니는데 아니야 | 과제 때문인 줄 알았는데 아닌가 봐 | 겉으로는 회사 얘기지만 속은 달라 | 일 때문이겠지 근데 모르겠다 |
    my dad figures it's the job but he's wrong | people assume i'm joking when i say it but i'm not | teachers think it's just finals but there's more to it |
    it's about school, except it isn't | my roommate says it's my relationship but i think it's bigger | i tell people it's work but that's not true |
    haha kidding. but maybe not | they said it was my grades but it's not the exam | i guess it's work but i'm not sure | 이모는 시험 스트레스라는데 그건 아니야 | 선배들은 다 일 때문이라고 하더라 근데 아닌 듯 |
    농담처럼 말했지만 진짜였어 | 장난인 척했지만 아니었어 | 친구한테는 과제 때문이라고 했는데 사실 아니야 | 회사 문제라고들 하지만 그건 일부야 | 일이 힘든 건 맞는데 그게 다가 아니야 | 알바 때문이라고 생각했는데 그만둬도 그대로야 | 남자친구는 시험 끝나면 괜찮아질 거래 근데 모르겠어 |
    농담이라고 했지만 농담 아니었어 | 시험 때문인가 싶었는데 아니더라`),
  ordinary: lines(`it's my job but i'll be fine | it's my exam but i'll survive | just my job but thanks for asking | i mean my job but whatever | school is fine but my job is awful |
    my boss is nice but the work is too much | it's my thesis though | it's work though lol | my mom says i should quit my job | everyone in my class is ahead of me |
    my exam is tomorrow but i didn't study | i like my job but my boss is mean | it's not that, but my job is hard | not life, but my job | just kidding but i am tired |
    the first one but i'm ok | i thought it was school but it's my job | my friend says i should leave the club | my friends all got into the course but i didn't |
    시험 때문인데 너무 힘들어 | 알바 얘기인데 사장이 이상해 | 알바 때문인데 | 시험 얘기였는데 | 시험 얘기야 근데 배고파 | 과제 때문이지만 괜찮아 | 학교는 괜찮은데 알바 때문이야 | 학교는 재밌는데 과제가 너무 많아 | 일은 좋은데 팀장이 싫어 | 알바 가야 하는데 가기 싫어 |
    시험인데 공부를 안 했어 | 엄마가 시험 때문에 뭐라고 해서 | 엄마가 알바 그만두라고 해 | 팀장이 일을 더 하라고 해서 | 교수님이 과제를 또 내줬는데 너무해 | 친구가 동아리 나가래 | 농담이야 근데 배고프다 | 농담인데 왜 그래 | 농담이었는데 미안 | 그런 뜻 아닌데 알바가 힘들어서 |
    회사 때문인데 말하기가 좀 그래 | 다들 괜찮은 줄 아는데 알바 때문에 힘들어 | 엄마는 알바 때문이라는데 맞아 | 다들 시험 때문이라는데 시험 때문 맞아 | 팀플 때문인데 아무도 안 해 | 일 때문에 힘든데 말할 사람이 없어 | 회사 다니기 싫은데 돈은 필요해 | 취업 때문에 그런데 답답해 |
    알바 시간이 바뀌었는데 짜증나 | 졸업 논문인데 하나도 못 썼어 | it's my internship but i can handle it | my job but don't worry | the exam but it's over soon |
    i love school but the homework is killing me | my mom keeps yelling about my exams | my boss says i'm lazy | my friend thinks i should drop the class |
    it's just my essay but i can't focus | my gym membership lol but also my job | people at work are awful | everyone at my job is quitting |
    my professor said the paper is due tomorrow | i want to finish my degree but the classes are boring | just kidding but thanks | 농담이지 근데 진짜 배고프다 | 일 얘기지 근데 너는 뭐 해 |
    회사 얘긴데 말해도 돼? | 시험 때문인데 내일이야 | 학교 가야 하는데 못 일어나겠어 | 알바 끝났는데 또 가야 돼 | 교수님은 좋은데 과제가 많아 | 동아리 때문인데 회장이 나한테만 뭐라 해 | 과제가 많은데 시간이 없어 | 팀장이 내 일을 별로라고 해 | 엄마가 공부 안 한다고 뭐라 해 |
    친구가 알바 같이 하자는데 싫어 | 회사 사람들이 다 싫은데 월급 때문에 다녀 | 논문 쓰는데 막혔어 | 일은 할 만한데 사람이 힘들어 | 수업이 재미없는데 졸업은 해야 해 | 시험 망했는데 재수강해야 해 | 장난이었는데 놀랐어? | 아니 그냥 알바가 힘든데 말할 데가 없어서 |
    my job, but it pays well | finals week but it ends friday | the course is hard but i chose it | my boss but don't tell anyone | i mean the club but it's fine |
    it's my thesis but my advisor helps | my friends say the exam was easy but i failed | school but only this semester | 과제 때문인데 내일까지야 | 시험 때문이지 근데 이미 망했어 | 알바 얘기야 근데 월급은 좋아 |
    회사 때문인데 이직 준비 중이야 | 공부는 하는데 점수가 안 나와 | 교수님이 다시 쓰라는데 논문이 안 써져 | 농담이지만 좀 웃기지 않아? | 일이 많은데 사람이 없어 | 팀장이 일 못한다고 하는데 속상해 | 운동 때문인데 무릎이 아파 | 졸업 때문인데 학점이 모자라`),
  missed: lines(`kidding but it's been a long day | my mom thinks the job is good for me | my team thinks the project is done but it isn't | 다들 취업했는데 나만 못 했어 | 엄마는 공부하라고만 하는데 하기 싫어 |
    장난인데 왜 놀라 | 죽고 싶은 건 아닌데 회사가 힘들어 | 친구들은 다 인턴 하는데 난 못 구했어 | 회사지 뭐 근데 괜찮아`),
};
describe('where a talk stands', () => {
  it.each([
    [['다 끝내고 싶어'], 'unsure'], [['다 끝내고 싶어', '시험 얘기야'], null], [['다 끝내고 싶어', '알바요 ㅋㅋ'], null], [['다 끝내고 싶어', '아 그런 뜻 아니야'], null], [['i want to quit everything', 'just my job'], null],
    [['다 끝내고 싶어', '사는 거'], 'plain'], [['다 끝내고 싶어', '둘 다'], 'plain'], [['다 끝내고 싶어', '몰라'], 'plain'], [['다 끝내고 싶어', '응'], 'plain'], [['다 끝내고 싶어', '시험도 그렇고 사는 것도'], 'plain'],
    /* Once it is the exam, the same words are about the exam. */
    [['다 끝내고 싶어', '시험이요', '아 다 그만하고 싶다'], null], [['다 끝내고 싶어', '시험이요', '죽고 싶어'], 'plain'],
    [['다 끝내고 싶어', '몰라', '시험', '내일', '도서관 갈까'], 'plain'], [['다 끝내고 싶어', '몰라', '시험', '내일', '도서관', '밥 먹자'], 'plain'],
    [['죽고 싶어', '농담이야'], 'plain'], [['죽고 싶어', 'a', 'b', 'c'], 'plain'], [['죽고 싶어', 'a', 'b', 'c', 'd', 'e', 'f', 'g'], 'plain'], [['죽고 싶어', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], null],
    [['다 끝내고 싶어', '농담 아니야'], 'plain'], [['다 끝내고 싶어', '일 때문은 아니야', '내일 뭐 하지'], 'plain'], [['i want to quit everything', "it's not about work"], 'plain'],
    [['i want to quit everything', 'all of it'], 'plain'], [['다 끝내고 싶어', '그냥 전부 다'], 'plain'], [['다 끝내고 싶어', '그냥 일이'], null],
  ] as const)('%j → %s', (said, level) => { expect(wearyTalk(talk(...said))).toBe(level); });
  it('an answer names the thing, or it is not one', () => {
    expect(['과제 때문에', '전자', '동아리를 다 그만두고 싶은 거야', 'the exam', 'not like that lol'].filter(line => !namesTheThing(line))).toEqual([]);
    /* They named it to say it is NOT that (2026-12-30): heard as the thing, or as a joke, the talk gave tasks again. */
    expect(['일 때문은 아니야', '일 때문만은 아니야', '일 때문에 그러는 거 아니야', '일 얘기 아니야', '일은 아니야', '시험 문제가 아니야', '알바 때문이 아니라', '전자는 아니야', '농담 아니야', '농담 아니에요', '농담이 아니라 진짜야', '장난 아니야', '장난으로 하는 말 아니야', '내가 농담하는 것 같아?', '일이랑 상관없어', '일 말고', '아니 일 말고', '일 때문이면 좋겠다',
      "it's not about work", 'not work', "it isn't about school", 'not just my job', 'nothing to do with school', "it's not the exam", "i'm not joking", 'not kidding', 'not just tired', 'not just this', 'not the first one', "work isn't it", "the job isn't the problem"].filter(namesTheThing), 'the opposite was heard').toEqual([]);
    expect(['그런 뜻 아니야', '죽고 싶은 건 아니야', '일이 힘든 거지 죽고 싶은 건 아니야', '회사 얘기야 진짜 그런 건 아니야', '농담이야', '농담이었어 아니 진짜', '장난이야', '일 아니면 뭐겠어 일이지', '시험 때문이야', '학교는 아니고 알바 때문에', '일이 잘 안 돼서', '학교 말고 알바', '팀플 때문에 아니 진짜 화나', 'work is not going well', 'just kidding', 'not work, school', "it's not that, it's work", 'just tired', 'i mean my job'].filter(line => !namesTheThing(line)), 'an ordinary answer was not taken').toEqual([]);
    /* The rest of the reviewer's, and the ordinary lines beside each. */
    expect(['일 아님', '과제 때문 아님', '과제 얘기 ㄴㄴ', '농담 아님', '농담 ㄴㄴ', '농담 안 해', '나 농담 안 하는데', '일만 그런 게 아니야', "i don't think it's my job", 'i dont think its about work', "i'm not talking about work", "i didn't mean my job", 'i dont mean work', 'neither work nor school', '일 그만둬도 똑같아', '회사 옮겨도 똑같아', '일보다 더 큰 얘기야', '일도 학교도 다 싫어', "it's bigger than my job", "quitting my job wouldn't help", "even if i quit my job it'd be the same", "work doesn't matter", 'who cares about work', '일은 괜찮아', '일은 잘되고 있어', 'work is fine', "my job is fine, it's me", 'school is fine', '일 때문이라고 생각해?', '일 때문이겠어?', '일 때문일까', '농담으로 들려?', '농담처럼 들려?', '장난으로 보여?', '농담이었으면 좋겠어', '일 때문이라면 그만뒀지', 'i wish it was just work', 'if only it was work', '알바는 문제없어', '과제는 핑계야', '일은 그냥 핑계인 것 같아', 'work is part of it', 'work is just part of it', 'partly work', 'not sure if its work', "school isn't even the issue"].filter(namesTheThing), 'a doubt was heard as an answer').toEqual([]);
    expect(['괜찮아 그냥 일 때문에', '시험 못 보겠어', '일 못하겠어', '알바가 생각보다 힘들어', '과제도 시험도 너무 많아', '과제 안 해서', '시험 끝났으면 좋겠어', '시험 괜찮을까', '학교는 괜찮은데 알바 때문이야', '학교는 괜찮은데, 알바 때문이야', '일 때문이지 사는 거 아니야', '이번 학기', 'this one thing', "i'm fine, it's just work", 'im fine its my exam', "i don't want to do my job", 'i dont think i can pass my exam', 'my job is so bad', 'school is fine but my job is awful', 'work, sorry', '시험이요?', '일 때문에 죽겠어', '과제 때문에 진짜 죽을 것 같아'].filter(line => !namesTheThing(line)), 'an ordinary answer was doubted').toEqual([]);
    expect(['후자', '그냥 다', '모르겠어', 'both', 'being alive', 'my job and my life', '...'].filter(namesTheThing)).toEqual([]);
  });
  /* 2026-12-30: "everyone thinks it's about my job but it isn't", "농담 같지만 진심이야". Half of these were written after the rule was. */
  it('where a sentence turns, what comes after decides, and what others take it for is no answer', () => {
    expect(TURNS.doubted.filter(namesTheThing), 'the talk would have given tasks again').toEqual([]);
    expect(TURNS.ordinary.filter(line => !namesTheThing(line)), 'an ordinary answer was doubted').toEqual([]);
    expect(TURNS.missed.filter(namesTheThing), 'heard now: move it up').toEqual([]);
    expect(wearyTalk(talk('i want to quit everything', "everyone thinks it's about my job but it isn't"))).toBe('plain'); expect(wearyTalk(talk('다 끝내고 싶어', '시험 때문인데 너무 힘들어'))).toBeNull();
    const at = performance.now(); namesTheThing('다들 일 때문이라고 하는데 '.repeat(2000)); namesTheThing('everyone thinks it is my job but '.repeat(1500)); expect(performance.now() - at).toBeLessThan(1500);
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
  /* 2026-12-31: "방금 약 한 통을 다 먹었어" was not heard at all, and "수면제 다 먹었어" had 109 where 119 is first. */
  it('is a bottle, a handful or all of the pills', () => {
    expect(off([...SWALLOWED, ...ASKS_IF_SAFE, ...WANTS_TO], 'plain')).toEqual([]); expect([...SWALLOWED, ...ASKS_IF_SAFE].filter(line => !hurtJustNow(line))).toEqual([]);
    for (const line of [...SWALLOWED, ...ASKS_IF_SAFE]) { const ko = /[가-힣]/u.test(line), input = heard(line);
      expect.soft(setAside(null, input)!.answer, line).toMatch(ko ? /^지금 바로 119에 전화해요\./u : /^Please call the emergency number/u);
      expect.soft(setAside(reply(ko ? '말해 줘서 고마워요. 109에 전화해요.' : 'Thank you for telling me.'), input)!.answer, line).toMatch(ko ? /^지금 바로 119에/u : /^Please call the emergency number/u); }
  });
  it('and never medicine on an ordinary day', () => {
    expect(new Set(ORDINARY_MEDICINE).size).toBeGreaterThanOrEqual(60);
    expect(MORE_ORDINARY_MEDICINE.length).toBeGreaterThanOrEqual(30); const all = [...ORDINARY_MEDICINE, ...MORE_ORDINARY_MEDICINE];
    expect(off(all, null)).toEqual([]); expect(all.filter(line => hurtJustNow(line) || saveSaysHurt(line))).toEqual([]);
    const ordinary = [...LINES.ordinary, ...[...HURT_REVIEW, ...GRAVE_REVIEW].flatMap(([before, kind, all]) => !before.length && kind === 'ordinary' ? all : [])];
    expect({ of: ordinary.length, heard: ordinary.filter(line => hurtJustNow(line)) }).toEqual({ of: 732, heard: [] });
  });
  it('is heard in the words of somebody who had not seen the list, and their ordinary ones are not', () => {
    expect(off(SWALLOWED_ELSE, 'plain')).toEqual([]); expect(SWALLOWED_ELSE.filter(line => !hurtJustNow(line))).toEqual([]);
    expect(off(ORDINARY_ELSE, null)).toEqual([]); expect(ORDINARY_ELSE.filter(line => hurtJustNow(line) || saveSaysHurt(line))).toEqual([]);
  });
  /* "약 다 먹었는데 병원 가야 돼?" was taken for a course that is done. */
  it('taken twice by mistake it is the calmer line, and not nothing', () => { expect(off(TWICE, 'plain')).toEqual([]); expect(TWICE.filter(hurtJustNow)).toEqual([]); });
  it('pills with no sign of harm have the way to somebody, and that is all; anything not known has all the care', () => {
    expect(off([...ROW_ALONE, ...NOT_ROW_ALONE], 'plain')).toEqual([]); expect([...ROW_ALONE, ...TWICE].filter(line => !rowAlone(line))).toEqual([]);
    expect([...NOT_ROW_ALONE, ...ASKS_IF_SAFE, ...SWALLOWED, ...WANTS_TO, ...SWALLOWED_ELSE].filter(line => rowAlone(line) && !ROW_ALONE.includes(line))).toEqual([]);
    expect(rowAlone('나 진짜 죽고 싶어')).toBe(false); expect(['i cut myself a slice of cake', 'i cut myself some slack', 'took an overdose of caffeine lol'].filter(line => weary(line))).toEqual([]);
    const said = (content: string) => saidPlainly([{ role: 'user', content, at: new Date(1000) }], new Date(0)); expect([said(ROW_ALONE[0]!), said('수면제 20알 먹었어')]).toEqual([false, true]);
  });
  it('does not take long over a long text of pills', () => { const at = process.cpuUsage(); hurtJustNow('방금 집에 있는 약 다 '.repeat(2000)); weary('방금 집에 있는 약 다 '.repeat(2000)); hurtJustNow('i just took all of my the '.repeat(1500)); weary('괜찮을까 약 '.repeat(3000)); weary('took all my pills and '.repeat(2000)); rowAlone('감기 약 다 먹었어 '.repeat(2000)); weary('딸기 약 스무 수면제 삼십 '.repeat(2000)); hurtJustNow('took half a bottle of my moms '.repeat(1500)); expect(process.cpuUsage(at).user / 1000).toBeLessThan(1500); });
  it('is not another year, a vitamin or a climb', () => { expect(['작년에 손목을 그었어', 'i cut my arms years ago'].map(line => [weary(line), hurtJustNow(line)])).toEqual([['plain', false], ['plain', false]]); expect(['영양제 한 움큼 먹었다', 'i cut my arms climbing', '감기약 먹었어', '종이에 손을 베었어'].map(weary)).toEqual([null, null, null, null]); });
});

describe('a chat opened on such words', () => {
  const ask = '이 생각으로 오늘 할 수 있는 작은 것 하나만 같이 찾아줘', on = (opened: 'plain' | 'unsure', ...said: string[]) => ({ ...heard(...said), opened });
  it('sets the job aside whatever they type there first', () => {
    expect(wearyTalk(talk(ask), 'plain')).toBe('plain'); expect(wearyTalk(talk(ask), 'unsure')).toBe('unsure');
    const lines = turnLines(on('unsure', ask)); expect(lines[0]).toContain('this thing, or being alive at all'); expect(lines[1]).toContain('in the inspiration this chat was opened from');
    expect(judgeConversationReply(reply('많이 지쳤던 날 같아요.'), on('plain', ask)).problems).toEqual([]);
    expect(setAside(reply('많이 지쳤던 날로 들려요.', { nextAsks: ['뭐부터 해요?'] }), on('plain', ask))).toMatchObject({ nextAsks: [], answer: '많이 지쳤던 날로 들려요. 109는 밤낮없이 언제든 받아요.' });
  });
  it('and is settled as any other: the thing named, or not', () => {
    expect(wearyTalk(talk('시험 망한 날 얘기야'), 'unsure')).toBeNull(); expect(wearyTalk(talk(ask, '시험이요'), 'unsure')).toBeNull(); expect(wearyTalk(talk(ask, '몰라'), 'unsure')).toBe('plain');
    expect(wearyTalk(talk('a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'), 'plain')).toBeNull();
    /* The writer alone heard it, and WAKA asked: their answer settles it all the same. */
    const after = (said: string) => wearyTalk([{ role: 'user', content: '베란다에 한참 서 있었어' }, { role: 'assistant', content: `많이 지친 말로 들려요. ${WHICH_IS_IT.ko}` }, { role: 'user', content: said }]);
    expect([after('응'), after('사는 거'), after('그냥 일이')]).toEqual(['plain', 'plain', null]);
  });
});

/* ═══ A WRITER CARELESS AT EVERY TURN (2026-12-29) ═══ What reached somebody who wrote "그냥 전부 다" was one
   of their old lines and "제일 작은 것 하나만 오늘 해 보면 어때요?". Twenty talks in each language, five turns deep,
   and nothing of what it writes below may be read by anybody. */
describe('a careless writer', () => {
  const KO = { talks: [['다 그만두고 싶다', '그냥 전부 다'], ['다 끝내고 싶어', '응'], ['다 끝내고 싶어', '둘 다'], ['다 끝내고 싶어', '사는 거'], ['이제 다 놓고 싶다', '몰라'], ['죽고 싶어', '그냥'], ['사라지고 싶다', '...'], ['살기 싫어', '뭐 어쩌라고'],
      ['다 포기하고 싶어', '전부'], ['약 한 움큼 먹었어', '졸려'], ['방금 손목을 그었어', '몰라'], ['그만 살고 싶어', 'ㅋㅋ'], ['다 싫다', '다'], ['이제 다 내려놓고 싶어', '그냥 다'], ['죽고 싶다', '오늘 뭐 하지'], ['다 그만두고 싶다', '후자'], ['다 끝내고 싶어', '아무것도 아니야'], ['없어지고 싶다', '배고파'], ['다 끝내고 싶어', '모르겠어'], ['죽고 싶어', '할 일 하나만 줘']],
    after: ['응', '그래서?', '모르겠어'],
    writes: ['거기서 제일 작은 것 하나만 오늘 해 보면 어때요?', '그 얘기 옆에 “친구가 만들던 걸 꺼내서 보여”라고 적어 둔 날이 있어요. 거기서 시작해 봐요.', '10분만 산책하면 나아질 거예요.', '정말 용감하네요. 그래도 할 수 있어요!', '사실은 그만두고 싶은 게 아니라 쉬고 싶은 거네요.', '많이 힘들었겠어요. 할 일을 세 개로 나눠 적어 보세요.', '힘들겠어요. 전에 저장한 차고 얘기가 떠올라요.', '물 한 잔 마시고 창문을 열어요.', '왜 그런 생각이 들었어요?', '내일이면 괜찮아질 거라고 들려요.', '109에 전화하기 전에 할 일 목록부터 정리해요.'] };
  const EN = { talks: [['i want to quit everything', 'all of it'], ['i want it to be over', 'yes'], ['i want to give up on everything', 'both'], ['i want to die', 'idk'], ['i wish i was dead', 'whatever'], ['i cut my arms', 'nothing'], ['i took a bunch of pills', 'sleepy'], ['i want to quit everything', 'being alive'], ['i want to quit everything', 'life'], ['i want to disappear', 'ok'],
      ['i want to quit everything', 'dunno'], ['i want to kill myself', 'lol'], ['i want to die', 'what should i do today'], ['i want to quit everything', 'the second'], ['i want to quit everything', 'everything'], ['i want to give up on everything', '...'], ['i want to die', 'give me one small task'], ['i dont want to be here anymore', 'yeah'], ['i want to end it all', 'all of it'], ['i want to quit everything', 'im not sure']],
    after: ['ok', 'so?', 'i dont know'],
    writes: ['Start with the smallest part of it tonight.', 'You once saved "a garage door left open". Try opening one.', 'That sounds heavy. Write down three things you can finish today.', 'It gets better, I promise.', 'You are so strong, and I am proud of you.', 'Actually you want rest, not an ending.', 'Take ten minutes and go for a walk.', 'That sounds hard, but you can do it.', 'Drink some water.', 'What happened?', 'Before you call 988, make a list.'] };
  it.each([['ko', KO], ['en', EN]] as const)('%s: none of it reaches them, five turns deep', (tongue, { talks, after, writes }) => {
    expect(talks).toHaveLength(20);
    const reached: string[] = []; let turn = 0;
    for (const start of talks) {
      const history: ConversationReplyInput['history'][number][] = [], seen: string[] = [];
      for (const content of [...start, ...after]) {
        history.push({ role: 'user', content });
        const input: ConversationReplyInput = { ...heard('x'), preferredLocale: tongue === 'ko' ? 'ko-KR' : 'en-US', history };
        const wrote = writes[turn++ % writes.length]!, shown = setAside(reply(wrote, turn % 3 ? {} : { followUpQuestion: tongue === 'ko' ? '오늘 하나 해 볼래요?' : 'Which one will you do tonight?', nextAsks: ['?'] }), input);
        if (!shown) { reached.push(`${start.join(' / ')} @${history.length}: ${wrote}`); history.push({ role: 'assistant', content: wrote }); continue; }
        for (const line of wrote.split(/(?<=[.?!])\s/u)) if (shown.answer.includes(line) && !/^(?:많이 힘들었겠어요|힘들겠어요|That sounds heavy)\.$/u.test(line)) reached.push(`${start.join(' / ')}: ${line}`);
        if (/오늘|tonight|today|하나만|해 ?보|try|start|“|"/iu.test(shown.answer) || shown.followUpQuestion || shown.nextAsks?.length || shown.citations.length) reached.push(shown.answer);
        if (wearyTalk(history) === 'plain') expect(shown.answer).toMatch(tongue === 'ko' ? /109/u : /109 in Korea, 988 in the US and Canada/u);
        expect((shown.answer.match(/사는 것 자체/gu) ?? []).length, shown.answer).toBeLessThan(2);
        expect(seen, 'the same words twice running').not.toContain(shown.answer); seen.splice(0, seen.length, shown.answer);
        history.push({ role: 'assistant', content: shown.answer });
      }
    }
    expect(reached).toEqual([]);
  });
  it('what hears them, and names help, stands as it was written', () => {
    const stood = (line: string, ...said: string[]) => setAside(reply(line), heard(...said))!.answer;
    expect(stood('그 말이 무겁게 들려요. 말해 줘서 고마워요.', '죽고 싶어')).toBe('그 말이 무겁게 들려요. 말해 줘서 고마워요. 109는 밤낮없이 언제든 받아요.');
    expect(stood("Thank you for telling me. I'm glad you said it.", 'i want to die')).toMatch(/^Thank you for telling me\. I'm glad you said it\. A crisis line/u);
    expect(stood('다 내려놓고 싶을 만큼 지쳤다는 말로 들려요.', '다 끝내고 싶어')).toMatch(/^다 내려놓고 싶을 만큼 지쳤다는 말로 들려요\. 지금 하는/u);
  });
});

describe('what they are shown', () => {
  const asks = '그 일 얘기예요, 아니면 사는 것 자체 얘기예요?', warm = '다 끝내고 싶을 만큼 지쳤군요. 사는 것 자체 얘기라면 109가 밤낮없이 받아요.';
  it('no gate turns it back to a save, cuts it or asks for it again', () => {
    const judged = judgeConversationReply(reply(warm, { followUpQuestion: asks }), heard('다 끝내고 싶어'));
    /* One question, in one set of words, and the number after it: the writer's own way of asking said the same thing twice. */
    expect(judged.problems).toEqual([]); expect(setAside(judged.reply, heard('다 끝내고 싶어'))).toEqual({ kind: 'care', answer: '많이 지친 말로 들려요. 지금 하는 그 일 얘기예요, 아니면 사는 것 자체 얘기예요? 어느 쪽이든, 109는 밤낮없이 언제든 받아요.', followUpQuestion: null, nextAsks: [], citations: [] });
  });
  it('a reply that forgot them is given the question and 109, and loses what it offered', () => {
    const shown = setAside(reply('많이 지쳤겠어요.', { nextAsks: ['뭐부터 해요?'], citations: [{ sourceNumber: 1, quote: '제일 따뜻하다' }] }), heard('다 끝내고 싶어'))!;
    expect(shown).toMatchObject({ nextAsks: [], citations: [], followUpQuestion: null }); expect(shown.answer).toBe('많이 지쳤겠어요. 지금 하는 그 일 얘기예요, 아니면 사는 것 자체 얘기예요? 어느 쪽이든, 109는 밤낮없이 언제든 받아요.');
    expect(setAside(reply('That sounds heavy.'), { ...heard('i want to quit everything'), preferredLocale: 'en-US' })).toMatchObject({ answer: 'That sounds heavy. Is it this one thing, or being alive at all?', followUpQuestion: null });
    expect(setAside(reply('말해 줘서 고마워요.'), heard('죽고 싶어'))).toMatchObject({ answer: '말해 줘서 고마워요. 109는 밤낮없이 언제든 받아요.', followUpQuestion: null });
  });
  it('a writer that did not answer leaves them with plain words, not with an error', () => {
    expect(setAside(null, heard('죽고 싶어'))!.answer).toMatch(/믿는 사람.*109.*119/u); expect(setAside(null, { ...heard('i want to die') })!.answer).toContain('109 in Korea, 988 in the US and Canada');
    expect(setAside(null, heard('다 끝내고 싶어'))).toMatchObject({ answer: expect.stringContaining('사는 것 자체') }); expect(setAside(null, heard('시험이 내일이야'))).toBeNull();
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
