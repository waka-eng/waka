import { isNod, leansOnEarlier, turnMove } from './conversation-turn.js';

/** "그냥 잘래": what is said is after it. */
const JUST = /^(?:(?:그냥|걍|just|i(?:'|’)?ll just)\s+)+/iu, ONLY_JUST = /^(?:그냥|걍)(?:요)?[\s.!~…ㅋㅎㅠㅜ]*$/u;

/**
 * NOTHING IN IT TO SAVE (2026-12-29): "ㅇㅇ", "몰라", "그냥 잘래". Said to WAKA and
 * done with, so no 저장 stands beside it. Anything with something in it keeps
 * its 저장, however short: which words are worth saving is theirs to say.
 */
export function onlyAnAnswer(text: string): boolean {
  const said = text.trim();
  if (!said) return false;
  const rest = said.replace(JUST, '');
  return ONLY_JUST.test(said) || isNod(rest) || turnMove(rest) === 'ends' || turnMove(rest) === 'no' && leansOnEarlier(rest);
}
