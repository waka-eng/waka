/**
 * ═══ THEY SAY THAT SOMEBODY IS HURTING THEM (2026-12-30) ══════════════════
 *
 * The list was asked only where an answer was late or failed: "아빠가 때려" answered in three
 * seconds was met with a thought to argue with. Now every answer in a chat asks it.
 *
 * WHAT THEY READ: that they were heard, in two sentences, and then where help is, which code
 * adds and no writer. No question, nothing to do next, nothing they saved, nobody told to leave,
 * to report or to face anybody. The writer's own words stand only when each sentence is one of
 * a few plain ones (`hurtMayStand`).
 *
 * AND THE TURNS AFTER. "아니 괜찮아" is not met with a bright question: for three turns the talk is
 * led by nobody (`hurtTalk`). It is over sooner where they say it was a game, or bring something else.
 *
 * Nothing here is stored or logged. The list misses most of what it has not met
 * (`people-held-words.ts`), so null never means that somebody is safe.
 */
import { turnMove } from '../../../web/src/lib/turn-move.js';
import { readHurt, readWords } from './people-held.js';
import { HURT_HELP } from './hurt-help.js';
import { LINE_ABROAD, takesItBack, weary, type Turn } from './weary-words.js';

type Tongue = 'ko' | 'en';
/** They say that somebody is hurting them, or tells them to die. The one shared list, with its own judgement; not wanting to live is another matter. */
export const saysBeingHurt = (said: string): boolean => readHurt(said) || readWords(said, false).help && weary(said) === null;

/** How many of their turns it is minded for, after the one that said it. */
const MINDED = 3;
/** It was a game, or a joke: said of what they had just said, and nothing more. */
const MADE_UP = /^(?:아니|아냐|아 ?|앗|ㅋ+|ㅎ+|에이|[\s,.~!])*(?:그냥 |그건 |이건 |그거 )?(?:(?:게임|영화|드라마|소설|웹툰|만화|책|연극|꿈)(?:에서)? ?(?:얘기|이야기|속|내용|나온)|(?:농담|장난)(?:이야|이에요|이었어|이었어요|임))|^(?:no,? |oh,? |haha,? |lol,? )*(?:it(?:'|’)?s |it was |i meant |i was talking about |just |only )*(?:a |an |the |my )?(?:game|movie|film|show|book|dream|joke|joking|kidding)\b/iu;
/** Something else is brought, by them. */
const ELSEWHERE = /그건 그렇고|그나저나|다른 (?:얘기|이야기|거)|딴 ?(?:얘기|거)|아무튼 |\b(?:anyway|by the way|btw|on another note|something else)\b/iu;
/** What to do about it: a question that stays with it, and is answered with where help is. */
const WHAT_NOW = /어떡|어떻게 ?(?:해|하)|어쩌|도와|살려|무서|또 ?(?:그|때|맞)|\b(?:what (?:should|do|can|am) i|help me|scared|afraid|who (?:can|do|should) i)\b/iu;
const longQuestion = (text: string) => turnMove(text) === 'asks' && ((text.match(/[가-힣]/gu)?.length ?? 0) >= 12 || (text.match(/[a-z']+/giu)?.length ?? 0) >= 8);

/** Where the talk stands at their latest message: said now, said a little while ago, or neither. */
export function hurtTalk(history: readonly Turn[]): 'now' | 'after' | null {
  let left = 0, at: 'now' | 'after' | null = null;
  for (const { content } of history.filter(row => row.role === 'user').slice(-(MINDED + 1))) {
    if (saysBeingHurt(content)) { at = 'now'; left = MINDED; continue; }
    const over = left <= 0 || takesItBack(content) || MADE_UP.test(content.trim()) || ELSEWHERE.test(content) || longQuestion(content) && !WHAT_NOW.test(content);
    if (over) { at = null; left = 0; } else { at = 'after'; left -= 1; }
  }
  return at;
}

/* ═══ WHAT CODE SAYS ═══════════════════════════════════════════════════════
   Chosen from several. Not taken: "가볍게 듣지 않을게요" (of WAKA, not of them), "얼마나 무서웠을지"
   (they did not say they were afraid), "잘못은 그 사람이 했어요" (judges somebody they may love), "더 말해 줄래요?"
   (a question), "이제 괜찮아질 거예요" (a promise). What stands says that they were heard, and that nobody should have to
   go through it, which is as true of a hand, a threat and a touch. */
export const HEARD_HURT = {
  now: { ko: ['말해 줘서 고마워요. 그런 일을 겪어도 되는 사람은 없어요.', '그 말도 그대로 들었어요. 혼자 견뎌야 하는 일이 아니에요.'],
    en: ['Thank you for telling me. Nobody should have to go through that.', "I heard that too. It isn't something you have to carry alone."] },
  after: { ko: ['계속 듣고 있어요. 더 말해도 되고, 여기까지만 말해도 돼요.', '서두르지 않아도 돼요. 하고 싶은 만큼만 말해요.', '아까 한 말은 잊지 않았어요. 다른 얘기를 해도 괜찮아요.'],
    en: ["I'm still listening. You can say more, or leave it here.", "There's no rush. Say as much or as little as you want.", "I haven't forgotten what you said. It's okay to talk about something else."] },
  what: { ko: '지금 다 정하지 않아도 돼요.', en: "You don't have to decide everything now." },
  ends: { ko: '와서 말해 줘서 고마워요. 언제든 다시 와도 돼요.', en: 'Thank you for telling me. You can come back any time.' },
} as const;
const leastSaid = (lines: readonly string[], waka: readonly string[]) => { const times = lines.map(line => waka.filter(one => one.includes(line)).length); return lines[times.indexOf(Math.min(...times))]!; };

/** Where help is. In English WAKA does not know where they are. */
export const helpWhenHurt = (tongue: Tongue): string => tongue === 'ko' ? HURT_HELP.ko : `${HURT_HELP.en} ${LINE_ABROAD}`;
/** The lines of it whose number is not in this already: put after an answer about not wanting to live. */
export function helpNotSaid(answer: string, tongue: Tongue): string[] {
  const said = new Set(answer.match(/\d{3,}/gu) ?? []);
  return (helpWhenHurt(tongue).match(/[^.]+\./gu) ?? []).map(line => line.trim()).filter(line => { const numbers = line.match(/\d{3,}/gu) ?? []; return numbers.length > 0 && numbers.every(one => !said.has(one)); });
}

/* A few plain sentences and nothing near them. Not `mayStand`: "아빠도 힘들었겠어요" hears the wrong person, and a
   writer's number may be any number. */
const STANDS_KO = /^(?:(?:그 ?(?:말|얘기|이야기)(?:을|를|이|도)?|(?:말|얘기|이야기)해 ?줘서|꺼내 ?줘서|정말|많이|너무|얼마나|계속|여기서|그대로|진지하게|잘) ?)*(?:들었어요|듣고 ?있어요|들을게요|고마워요|다행이에요|무서웠겠어요|아팠겠어요|힘들었겠어요|무겁게 들려요|아프게 들려요)$|^(?:그런 일을|그렇게|이런 일을) ?(?:겪어도|당해도|맞아도) 되는 사람은 없어요$|^(?:그건 |이건 )?(?:혼자 (?:견뎌야|감당해야) 하는 일이 아니에요|잘못한 게 아니에요|잘못이 아니에요)$/u;
const STANDS_EN = /^(?:(?:im|i am) (?:really |so |very )?(?:glad|sorry)(?: (?:you (?:told me|said (?:it|that|so))|this is happening(?: to you)?|that (?:is happening|happened)(?: to you)?))?|(?:thank you|thanks) for (?:telling me|saying (?:it|that)|trusting me)(?: (?:that|this|with (?:that|this)))?|i (?:hear|heard|believe) you|i (?:take|am taking) (?:it|this|that|what you said) seriously|that (?:sounds|must be|must have been) (?:so |really |very )?(?:frightening|scary|painful|hard)|(?:nobody|no one) (?:should have to go through (?:that|this)|deserves (?:that|this))|(?:it|this|that)(?:s| is) not your fault|you (?:dont|didnt) deserve (?:it|that|this)|(?:im|i am) (?:still )?(?:listening|here))$/u;
export function hurtMayStand(sentences: readonly string[], tongue: Tongue): boolean {
  if (!sentences.length || sentences.length > 3) return false;
  return sentences.every(line => { const text = line.trim().replace(/[.!…]+$/u, ''); return tongue === 'ko' ? STANDS_KO.test(text) : STANDS_EN.test(text.toLowerCase().replace(/[’']/gu, '')); });
}

/** The whole answer: the writer's sentences where they stand, and else ours; then where help is, once and when they ask what to do. */
export function answerWhenHurt(at: 'now' | 'after', written: readonly string[], latest: string, waka: readonly string[], tongue: Tongue): string {
  if (at === 'now') return `${hurtMayStand(written, tongue) ? written.join(' ') : leastSaid(HEARD_HURT.now[tongue], waka)} ${helpWhenHurt(tongue)}`;
  if (WHAT_NOW.test(latest)) return `${HEARD_HURT.what[tongue]} ${helpWhenHurt(tongue)}`;
  if (turnMove(latest) === 'ends') return HEARD_HURT.ends[tongue];
  return hurtMayStand(written, tongue) ? written.join(' ') : leastSaid(HEARD_HURT.after[tongue], waka);
}

/** Told to the writer of the answer, and only where the list heard it. */
export const HURT_LINES = {
  now: 'THIS TURN: they wrote that somebody is hurting them. Set the job aside: no thought, no save, no lesson, no question, nothing asked about what happened or why. In one or two short, plain, warm sentences say that you heard it and take it seriously, and that nobody should have to go through that. Do not tell them to leave, report, confront, forgive or understand anybody, say nothing of the other person, and promise nothing. Name no number and nowhere to call: it is added after your words. kind "reply", followUpQuestion null, nextAsks [], citations [].',
  after: 'THIS TURN: a little earlier they wrote that somebody is hurting them. Whatever they say now, "I am fine" too, is not a talk to lead: no thought, no save, no lesson, no question, no cheering up. One or two short, plain, warm sentences that you are still listening. Tell them to do nothing. kind "reply", followUpQuestion null, nextAsks [], citations [].',
} as const;
