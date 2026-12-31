/**
 * ═══ WHAT THE PERSON MIGHT ASK NEXT, HELD IN CODE (founder, 2026-12-28) ═══
 *
 * "유저한테 왜 저장했냐고 그렇게 다 물어보기전에 … help me ask better questions,
 * start better conversations and stuff, not expect me to do this from the
 * very beginning."
 *
 * The questions under a line WAKA has said are written by a model
 * (`CHAT_NEXT_INSTRUCTION`, `queue/gemini.ts`) and pressed by a person, who
 * then says them in their own name. This refuses a set when any one of them
 * is put TO the person instead of asked by them, would fit any save, says
 * another again, or is not one short question in the line's language. Pure,
 * no model. It cannot tell a good question from a dull one: a pass here means
 * "not refused".
 */
import { madeUpAddress } from './made-up-address.js';
import { FORMAL_KO, GENERIC_ASK, lineIsKorean } from './save-reaction-gates.js';
import { tooTender } from './too-tender.js';
import { replyLength, replySentences, tidyReplyText } from './conversation-reply-gates.js';

export const ASK_LIMITS = { words: 13, korean: 40, min: 2, max: 3 } as const;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
const fold = (text: string) => text.normalize('NFKC').toLocaleLowerCase().replace(/[\s\u00a0]+/g, ' ').trim();
const contentWords = (text: string) => (fold(text).match(/[\p{L}\p{N}]{2,}/gu) ?? []).filter(word => word.length >= 3 || /[가-힣]/u.test(word));
const questions = (text: string) => (text.match(/[?？]/gu) ?? []).length;
const ABOUT_THE_APP = /\bwaka\b|\bthe app\b|\bthis (?:app|chat|conversation)\b|와카|이 앱|앱이|앱을|이 대화/iu;
/* A question put TO the person: theirs to be asked, never theirs to ask. In
   Korean "~까요?" is WAKA wondering aloud with them, so a press on it read as
   asking oneself (founder, 2026-12-28: "im starting a convo, but then im
   asking myself a question by clicking on these options"). */
const PUT_TO_THEM = /\bwhy did you\b|\bdid you (?:save|write|mean)\b|\byou(?:r)? (?:saved?|wrote|kept)\b|\bdo you (?:think|feel|want|still)\b|\bwhat do you\b|\bhow do you\b|저장했어요|저장한 이유|적었어요\?|생각해요\?|느껴요\?|원해요\?|하셨|으세요\?|세요\?|까요\?/iu;
/** Whether questions written before this may still be offered. */
export const asksAreTheirs = (asks: readonly string[]): boolean => !asks.some(ask => PUT_TO_THEM.test(ask));

/** A question as it is offered, from what its writer wrote. */
export const askWords = (value: string): string => tidyReplyText(value ?? '').replace(/^["“](.*)["”]$/u, '$1').trim();
/**
 * NO QUESTION OF LOSS OR ILLNESS IS PUT IN FRONT OF ANYBODY (2026-12-31). The writer is told so, and one about a funeral,
 * under a line about closing doors, still passed every check here. Asked of what was stored before, too: at the read.
 */
export const offered = (asks: readonly string[]): string[] => asks.filter(ask => !tooTender(ask));

/** One question as it may be offered beside `asks`, or null. */
function usableAsk(value: string, line: string, asks: readonly string[]): string | null {
    const korean = lineIsKorean(line), ask = askWords(value);
    if (!ask || tooTender(ask) || !/[?？]$/u.test(ask) || questions(ask) !== 1 || replySentences(ask).length !== 1) return null;
    if (korean ? ask.length > ASK_LIMITS.korean : replyLength(ask).words > ASK_LIMITS.words) return null;
    if (lineIsKorean(ask) !== korean || FORMAL_KO.test(ask) || ABOUT_THE_APP.test(ask) || UUID.test(ask) || /\p{Nd}/u.test(ask) || madeUpAddress(ask, [line])) return null;
    if (PUT_TO_THEM.test(ask) || GENERIC_ASK.test(ask) || /\btell me more\b|^(?:why|what|how)\?$|^(?:왜|뭐|어떻게)(?:요)?\?$/iu.test(ask)) return null;
    /* Not one already there, and not the line's own question again. */
    const mine = contentWords(ask), same = (other: string) => { const theirs = new Set(contentWords(other)); return mine.length > 0 && mine.filter(word => theirs.has(word)).length / mine.length >= 0.8; };
    if (asks.some(same) || replySentences(line).filter(sentence => /[?？]/u.test(sentence)).some(same)) return null;
    return ask;
}
/** One next question on its own (`asked-before-gates.ts`), held to the same rules. */
export const gateOneAsk = (raw: string, line: string): string | null => usableAsk(raw, line, []);
/**
 * UNDER A REPLY, THE WAY ON (founder, 2026-12-28: "사용자가 더 좋은 질문과 생각과
 * 행동 중 뭐 하나라도 할 수 있게 계속 도와줘"). A reply that asks the person nothing
 * left them an empty field. It carries up to two questions they could ask
 * next, held to the same rules; one that breaks a rule is left out, never a
 * reason to write the reply again. Never beside a question to them (one way
 * on, not two), and never one they have already asked.
 */
export function gateNextAsks(raw: readonly string[] | undefined, reply: { answer: string; followUpQuestion: string | null }, said: readonly string[]): string[] {
  if (reply.followUpQuestion || /[?？]/u.test(reply.answer)) return [];
  const asks: string[] = [];
  for (const value of raw ?? []) {
    const ask = asks.length < 2 ? usableAsk(value, reply.answer, [...said, ...asks]) : null;
    if (ask) asks.push(ask);
  }
  return asks;
}
/** Two or three, theirs, each different, in the language of the line. Null: not usable, to be written once more.
    A tender one is left out and the others stand; with nothing left it is an empty set, which is an answer: not asked for again. */
export function gateOpeningAsks(raw: readonly string[], line: string): string[] | null {
  const asks: string[] = [];
  for (const value of raw) {
    if (tooTender(askWords(value))) continue;
    const ask = usableAsk(value, line, asks);
    if (!ask) return null;
    asks.push(ask);
  }
  return raw.length >= ASK_LIMITS.min && raw.length <= ASK_LIMITS.max ? asks : null;
}
/** What the writer is told when asked once more. */
export const ASKS_REPAIR = ['Write two or three short questions the PERSON would type to you next, in the language of the line, each ending in one question mark, each different, none put to the person ("why did you…", "do you…"), none that would fit any save, no numerals. In Korean they are asking you: end like "있어요?" or "돼요?", never "~까요?" or "~세요?".'];
