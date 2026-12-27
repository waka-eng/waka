/**
 * THE TWO SIDES OF A CHOICE (goal `principles-find-people`, phase 6).
 *
 * "The farmer's numbers over the middleman's price" and "the middleman's
 * price over the farmer's numbers" are the same words and the opposite
 * choice, and closeness of the two sentences cannot tell them apart
 * (baseline, 2026-12-27: 29 of 147 shown as the same). So a principle is
 * read here as two sides: what its owner chose, and what they chose it over
 * (`principles.chosen_over`, stored since phase 2, grounded in their own
 * saves or typed by them). Two people chose the same way when their chosen
 * sides share rare words and their passed-over sides do; they chose
 * opposite ways when one's chosen side is the other's passed-over side.
 *
 * Words only, in memory: no vector, no model call. A principle with no
 * stored passed-over side has one side, and is compared with nobody: WAKA
 * does not guess what somebody passed over. The same choice said in another
 * language shares no word and scores nothing here (known, deferred).
 */
import { wordsIn } from './placed-words.js';

export interface PrincipleSides {
  chosen: ReadonlySet<string>;
  over: ReadonlySet<string>;
}

/** Null when there is no passed-over side to read, or either side is left with no word. */
export function sidesOf(statement: string, chosenOver: string | null): PrincipleSides | null {
  if (!chosenOver?.trim()) return null;
  const over = wordsIn(chosenOver);
  const chosen = new Set([...wordsIn(statement)].filter((word) => !over.has(word)));
  return over.size && chosen.size ? { chosen, over } : null;
}

function shared(a: ReadonlySet<string>, b: ReadonlySet<string>, weight: (word: string) => number): number {
  let sum = 0;
  for (const word of a) if (b.has(word)) sum += weight(word) ** 2;
  return sum;
}

/**
 * Above zero: the same way. Below: opposite ways. Zero: nothing to say.
 * `weight` is how rare a word is among the sharers (`rareWeight`), so a word
 * every principle in the cohort holds counts for nothing.
 */
export function sameChoice(a: PrincipleSides, b: PrincipleSides, weight: (word: string) => number): number {
  return shared(a.chosen, b.chosen, weight) + shared(a.over, b.over, weight)
    - shared(a.chosen, b.over, weight) - shared(a.over, b.chosen, weight);
}
