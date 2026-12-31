/**
 * ═══ AN ANSWER IS WRITTEN WHILE THEY LOOK (founder, 2026-12-30 and 2026-12-31) ═
 *
 * "it should load the message", "not show the full message from 0 to 1"; and a day later, of the
 * first answer in a new chat: "still doesnt reply with typing and shows everything at once so
 * response feels sudden". Two things were wrong. The answer to an offered question is written ahead
 * and comes with the press's own response, and a new chat is drawn again under its address: the page
 * that had asked was gone, and the one that drew the answer had asked nothing. And where an answer
 * did come in, all of it was there in a second.
 *
 * WHO ASKED IS KEPT HERE AND NOT IN THE PAGE (`askedHere`), for as long as they are on that chat.
 *
 * AT THE PACE OF TALKING: about 70 ms for a Korean letter at first, quicker as it goes on, and
 * never more than six seconds. The whole answer is laid out before its first word (nothing unread
 * is ever shown, no line moves), and light goes along it. Home's own lines keep theirs
 * (`answer-comes`).
 */
import { isHard, isLoss } from './hard-words';
import { somebodyToCall, weight } from './answer-comes';

export interface Stroke { text: string; at: number }
/** A stop after a sentence, a shorter one inside it, as so many letters. */
const STOP = 4, REST = 1.5;
const LONGEST = 6_000;
const rests = (text: string) => /[.!?。…]["'”’)]*\s*$/u.test(text) ? STOP : /[,:;、]["'”’)]*\s*$/u.test(text) ? REST : 0;
/** Into words, each with the space before it; joined again they are the very text. */
export const words = (text: string): string[] => text.match(/\s*\S+(?:\s+$)?/gu) ?? (text ? [text] : []);
/** With less motion asked for: a sentence at a time. */
export const sentences = (text: string): string[] => { const made: string[] = []; let held = ''; for (const word of words(text)) { if (held && /\n/u.test(word.match(/^\s*/u)![0])) { made.push(held); held = ''; } held += word; if (rests(word) === STOP) { made.push(held); held = ''; } } if (held) made.push(held); return made; };
/** How long so many letters take. */
const takes = (letters: number) => 20 * letters + 3_500 * (1 - Math.exp(-letters / 70));
const all = (whole: string) => words(whole).reduce((sum, word) => sum + weight(word) + rests(word), 0);
/** When its last word is there. */
export const writtenFor = (whole: string): number => Math.round(Math.min(LONGEST, takes(all(whole))));

/** When each part of an answer comes, given in the order they are read. */
export function writer(whole: string, still = false): { write(text: string): Stroke[]; /** when the next part comes */ now(): number } {
  const full = takes(all(whole)), slower = full > LONGEST ? LONGEST / full : 1; let done = 0;
  const now = () => Math.round(takes(done) * slower);
  return { now, write: text => (still ? sentences(text) : words(text)).map(part => { const at = now(); for (const word of words(part)) done += weight(word) + rests(word); return { text: part, at }; }) };
}

/** It stands whole at once: help, and anything said to somebody having a hard time. `theirs`: what they said last in their own words;
    `pressed`: the questions of WAKA's among it, which count where they are about a loss. */
export const standsWhole = (answer: { content: string; followUpQuestion?: string | null }, theirs: string, still: boolean, pressed = ''): boolean =>
  still || somebodyToCall([answer.content, answer.followUpQuestion].filter(Boolean).join('\n')) || isHard(theirs) || isLoss(pressed);

/** The chats somebody is waiting in, on the page they asked from. `left`: when that page went, to be drawn again or for good. */
interface Asked { left: number | null; writing: { id: string; since: number; heard?: boolean } | null }
const asked = new Map<string, Asked>();
/** A page drawn again under its new address is the same page; one opened a second later is not. */
const SAME_PAGE_MS = 1_000;
const standing = (chat: string): Asked | null => { const one = asked.get(chat); if (one && one.left !== null && performance.now() - one.left > SAME_PAGE_MS) { asked.delete(chat); return null; } return one ?? null; };
export const askedHere = {
  /** They asked something in this chat, and are looking. */
  asks(chat: string): void { const one = standing(chat); if (one) one.left = null; else asked.set(chat, { left: null, writing: null }); },
  waits: (chat: string): boolean => standing(chat) !== null,
  /** The answer is being written from this moment, or from when it began. */
  writes(chat: string, id: string): number { const one = standing(chat) ?? { left: null, writing: null }; asked.set(chat, one); if (one.writing?.id !== id) one.writing = { id, since: performance.now() }; return one.writing.since; },
  /** It stood on the page long enough for a screen reader to take it up. */
  heard(chat: string): void { const now = standing(chat)?.writing; if (now) now.heard = true; },
  wasHeard: (chat: string): boolean => Boolean(standing(chat)?.writing?.heard),
  over(chat: string): void { asked.delete(chat); },
  stays(chat: string): void { const one = standing(chat); if (one) one.left = null; },
  leaves(chat: string): void { const one = asked.get(chat); if (one) one.left = performance.now(); },
  /** Only for tests. */
  forget: (): void => asked.clear(),
};
