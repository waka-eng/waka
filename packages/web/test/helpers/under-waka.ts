/** WHAT CAN BE PRESSED ABOUT WHAT WAKA SAYS (2026-12-30): it stands under WAKA and never in the bubble (`components/UnderWaka`). */
const UNDER = ':is(.waka-under, .waka-under-flow) :is(.waka-hand, .jar-char-bubble-act)';
type Within = Document | Element;
export const underWaka = (within: Within = document) => [...within.querySelectorAll<HTMLButtonElement>(UNDER)];
/** All of what a press says it is: a hand wears one short word, and its name is the sentence. */
export const actName = (one: Element) => one.getAttribute('aria-label') || (one.textContent ?? '').trim();
/** The way on from it: the answer in words, the hand that answers, the one that shows where it came from, or the words themselves. */
export const wayOn = (within: Within = document) => within.querySelector<HTMLButtonElement>(':is(.waka-under, .waka-under-flow) .jar-char-bubble-act')
  ?? within.querySelector<HTMLButtonElement>('.waka-hand[data-hand="talk"]') ?? within.querySelector<HTMLButtonElement>('.waka-hand[data-hand="from"]') ?? within.querySelector<HTMLButtonElement>('.jar-char-bubble [role="button"][data-opens]');
