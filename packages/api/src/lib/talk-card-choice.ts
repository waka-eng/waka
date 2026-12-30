/**
 * WHICH OF THE CARDS A TALK GAVE ARE SHOWN FIRST.
 *
 * The model is asked for more cards than a list needs and says how strong each
 * one is. The choice is made here, where it can be read and tested: the
 * strongest first, fewer from any one stretch of the talk, and a line that only
 * makes sense after another, or that any talk could have said, further back.
 * What is not chosen is handed over as spare cards the admin can add, but for
 * the ones anybody could say.
 */
import type { ExtractionPassage } from './model-provider.js';
import { mostlyKorean } from './talk-passage.js';

/** What a card is worth when the model did not say. */
export const STRENGTH_UNSAID = 3;
/** Under this a card is offered as a spare while enough others stand. */
const STRENGTH_ENOUGH = 3;
const FEWEST = 3;
/** Under this a card is not worth offering either. */
const STRENGTH_SPARE = 2;
const SHOWN_AT_LEAST = 5;
const SHOWN_MOST = 10;
export const ASKED_MOST = 14;

/**
 * How many cards a talk this long is asked for, and how many are shown first.
 * Korean says the same thing in about half the letters.
 */
export function cardsFor(passages: readonly ExtractionPassage[]): { ask: number; show: number } {
  const length = passages.reduce((sum, { text }) => sum + text.length * (mostlyKorean(text) ? 2 : 1), 0);
  const show = Math.min(SHOWN_MOST, SHOWN_AT_LEAST + Math.floor(length / 3_000));
  return { ask: Math.min(ASKED_MOST, show + Math.ceil(show / 2)), show };
}

/* It opens on something that was said before it, or reports the talk instead of saying the idea. */
const LEANS: readonly RegExp[] = [
  /^(?:and|but|so,?\s+(?:i|we|you|they|he|she|it|the|that)|also|because of this|that's why|this is why)\b/iu,
  /^(?:it|he|she|they|this|that|these|those)(?:'s|'re|\s+(?:is|are|was|were|means?|meant|makes?|made|has|had|have|will|can|did|does|said|says|told))\b/iu,
  /^(?:in (?:this|the|his|her|their) talk|(?:the|our) (?:speaker|founder|presenter|guest|host)\s+(?:\w+ly\s+)?(?:says?|said|explain\w*|argue\w*|share\w*|talk\w*|mention\w*|believe\w*|note\w*|suggest\w*|emphasi\w*|describe\w*))\b/iu,
  /^(?:그것[은이]|이것[은이]|그건|이건|그게|이게|그는|그녀는|그들은|그래서|그러니까|그런데|그리고|하지만|그러나|따라서)\s/u,
  /^(?:이 강연|이번 강연|강연에서|강연자[는가]|연사[는가]|발표자[는가]|화자[는가])/u,
];
/** It would puzzle somebody who reads this card and nothing else. */
export const leansOnSomethingElse = (body: string): boolean => {
  const opening = body.normalize('NFKC').trim().replace(/^["'“‘]+/u, '');
  return LEANS.some((one) => one.test(opening));
};

/* Advice any talk could have given. It sets a card back; it never removes one. */
const COMMON_ADVICE: readonly RegExp[] = [
  /\bnever give up\b/iu, /\bwork (?:really )?hard\b/iu, /\bfollow your (?:heart|passions?|dreams?)\b/iu,
  /\bbelieve in yourself\b/iu, /\b(?:listen|talk) to (?:your )?(?:users|customers)\.?$/iu, /\bfail fast\b/iu,
  /\bthink outside the box\b/iu, /\b(?:step|get) out(?:side)? of your comfort zone\b/iu, /\bbe yourself\b/iu,
  /\btrust the process\b/iu, /\bthe journey\b/iu, /\bconsistency is key\b/iu,
  /포기하지 (?:마|않는 것이)/u, /열심히 (?:하|노력|살)/u, /최선을 다/u, /꿈을 (?:향해|좇|쫓|포기)/u,
  /자신을 믿/u, /실패를 두려워하지/u, /노력은 배신하지/u, /도전을 두려워하지/u, /꾸준함이 (?:답|중요)/u,
];
const isCommonAdvice = (body: string) => COMMON_ADVICE.some((one) => one.test(body));

/** Three sentences on a phone. Korean says it in half the letters. */
const tooLong = (body: string) => body.length > (mostlyKorean(body) ? 200 : 360);

export function standing(body: string, strength: number | undefined): number {
  return (strength ?? STRENGTH_UNSAID)
    - (isCommonAdvice(body) ? 1.5 : 0) - (leansOnSomethingElse(body) ? 0.5 : 0) - (tooLong(body) ? 0.5 : 0);
}

export interface ChoosableCard { standing: number; passageAt: number; start: number }

/** The cards to show, in the order they were said, and the rest, best first. */
export function chooseCards<T extends ChoosableCard>(cards: readonly T[], show: number, passageCount: number): { chosen: T[]; spare: T[] } {
  const left = [...cards];
  const chosen: T[] = [];
  /* Two cards are close when they stand in the same tenth of the talk. */
  const reach = passageCount / 10;
  const worth = (card: T) => card.standing - chosen.reduce((sum, other) => {
    const apart = Math.abs(other.passageAt - card.passageAt);
    return sum + (apart === 0 ? 0.6 : apart < reach ? 0.4 : 0);
  }, 0);
  while (left.length > 0 && chosen.length < show) {
    const enough = chosen.length >= FEWEST ? left.filter((card) => card.standing >= STRENGTH_ENOUGH) : left;
    if (enough.length === 0) break;
    const next = enough.reduce((best, card) => (worth(card) > worth(best) ? card : best));
    chosen.push(next);
    left.splice(left.indexOf(next), 1);
  }
  return {
    chosen: chosen.sort((a, b) => a.passageAt - b.passageAt || a.start - b.start),
    spare: left.filter((card) => card.standing >= STRENGTH_SPARE).sort((a, b) => b.standing - a.standing || a.passageAt - b.passageAt || a.start - b.start),
  };
}
