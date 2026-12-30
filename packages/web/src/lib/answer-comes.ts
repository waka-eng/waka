/**
 * ═══ AN ANSWER COMES IN AS SOMEBODY SAYS IT (founder, 2026-12-30) ═════════
 *
 * "이거 이후에 갑자기 답이 갑자기 나타나서 좀 i felt disoriented for a sec": the answer, its
 * inspirations and what to ask next all stood there in one frame. "it should load the message",
 * "not show the full message from 0 to 1".
 *
 * THE WHOLE ANSWER IS HERE BEFORE ITS FIRST WORD IS SHOWN. The server reads all of it before it
 * lets it go (help, held words), so nothing is streamed and nothing unread is ever seen. It is
 * laid out whole and only shown in pieces, so no line moves while it comes. A piece is a few
 * words, never a letter and never part of one word between spaces.
 *
 * WORDS OF HELP ARE NEVER HELD BACK, nor is a short plain answer: they stand at once (`standsAtOnce`).
 */
import { isHard } from './hard-words';

export interface Piece { text: string; at: number }
/** How wide a letter reads: a Korean syllable is about two of ours. */
const weight = (text: string) => { let sum = 0; for (const ch of text) sum += /\s/u.test(ch) ? 0 : /[ㄱ-힣一-龥ぁ-ヿ]/u.test(ch) ? 1 : 0.45; return sum; };
/** The whole of it, by how much there is to read: quicker than anybody reads. */
export const comesFor = (text: string): number => { const all = weight(text); return all <= 150 ? 450 + all * 12 : Math.min(3_600, 2_250 + (all - 150) * 7); };
/** A piece takes about this much, and always ends where a phrase does. */
const ENOUGH = 7;
/** A breath after a sentence. */
const BREATH = 5;

/** Text in pieces, spaces and all: joined again they are the very text. */
export function pieces(text: string): string[] {
  const words = text.match(/\s*\S+(?:\s+$)?/gu);
  if (!words) return text ? [text] : [];
  const made: string[] = []; let held = '';
  for (const word of words) {
    held += word;
    if (weight(held) >= ENOUGH || /[.!?。…,:;]["'”’)]*\s*$/u.test(word)) { made.push(held); held = ''; }
  }
  if (held) made.push(held);
  return made;
}

/** When each piece of an answer comes, given in the order they are read. */
export function sayer(whole: string): { say(text: string): Piece[]; /** when the next piece comes */ now(): number; ends: number } {
  const all = weight(whole) + (whole.match(/[.!?。…](?=\s|$)/gu)?.length ?? 0) * BREATH, ends = comesFor(whole);
  let said = 0;
  return { ends, now: () => all ? Math.round(ends * said / all) : 0, say: text => pieces(text).map(piece => {
    const at = all ? Math.round(ends * said / all) : 0;
    said += weight(piece) + (/[.!?。…]["'”’)]*\s*$/u.test(piece) ? BREATH : 0);
    return { text: piece, at };
  }) };
}

/** What has been said on this device since the app opened: a line comes in once, and stands from then on. */
const heard = new Set<string>();
/** Whether a line WAKA says outside a chat comes in now. Not one heard before, nor one that must stand at once. It always rests on something of theirs, so it is never the short plain reply. */
export const comesIn = (line: string, theirs: string, still: boolean): boolean => Boolean(line) && !heard.has(line) && !standsAtOnce({ content: line, citations: [theirs] }, theirs, still);
export const wasHeard = (line: string): void => { heard.add(line); };
/** Only for tests: the app opened again. */
export const forgetHeard = (): void => heard.clear();

/** Somebody to call, in any of the ways the server gives one. */
const SOMEBODY_TO_CALL = /(?<!\d)(?:109|112|119|911|988|999|1366|1388|1577-?0199|1588-?9191)(?!\d)|\bemergency\b/iu;
/** So little that it is read in a glance: a goodbye, or a plain "I can't do that here". */
const A_GLANCE = 24;
/** It stands whole at once: help, anything said to somebody having a hard time, and what is read in a glance. */
export function standsAtOnce(answer: { content: string; followUpQuestion?: string | null; citations?: readonly unknown[]; nextAsks?: readonly string[] }, asked: string, still: boolean): boolean {
  const words = `${answer.content} ${answer.followUpQuestion ?? ''}`;
  return still || SOMEBODY_TO_CALL.test(words) || isHard(asked) || weight(words) <= A_GLANCE
    || !answer.citations?.length && !answer.nextAsks?.length && !answer.followUpQuestion && !answer.content.includes('\n') && weight(words) <= 70 && (answer.content.match(/[.!?。…](?=\s|$)/gu)?.length ?? 0) <= 2;
}
