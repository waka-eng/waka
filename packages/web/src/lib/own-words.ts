/**
 * THEIR OWN WORDS, SHOWN TO BE HEARD (2026-12-29). Found by walking a new
 * person's first minute: they wrote a line, pressed Save, and for nine seconds
 * WAKA said "저장했어요". On the first three their sentence is lit over WAKA as it
 * was written, once, and WAKA answers it in words of its own.
 *
 * THE FIRST THREE, and then never: it answers one doubt, did it hear me, which is
 * gone by the third time. Nothing is picked out of what they wrote and nothing is
 * quoted from it (founder: "instead of rereading what I say maybe it should kind
 * of process it"), so nothing can be picked badly.
 */
export const FIRST_FEW = 3;

/** What they wrote, without the addresses in it; '' when there is not a word. How much
    of it is seen is the screen's to say (`SaidWhole`). */
export function ownWords(text: string): string {
  const words = text.normalize('NFC').replace(/(?:https?:\/\/|www\.)\S+/giu, ' ').replace(/\ufffc/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 400);
  return /[\p{L}\p{N}]/u.test(words) ? words : '';
}

/* A number to call, a code, an address: not what a day opens on. */
const NOT_A_LINE = /\d{4,}|\d[-. ]\d{3,}|\S+@\S+|비밀번호|비번|암호|\b(?:password|passcode|pin)\b/iu;
/** Whether another day may open on it: a line, and not a label or a code. */
export const isALine = (words: string): boolean => words.split(' ').length > 2 && !NOT_A_LINE.test(words);
