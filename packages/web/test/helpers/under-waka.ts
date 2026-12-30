/** WHAT CAN BE PRESSED ABOUT WHAT WAKA SAYS (2026-12-30): the bubble's label opens where it came from (`BubbleOf`), and the rest stands under WAKA (`components/UnderWaka`). */
const DOOR = '.jar-char-bubble-door', ACTS = ':is(.waka-under, .waka-under-flow) .jar-char-bubble-act';
type Within = Document | Element;
export const underWaka = (within: Within = document) => [...within.querySelectorAll<HTMLButtonElement>(`${DOOR}, ${ACTS}`)];
/** What a press says it gives: a label's is its title, since its name begins with the label. */
export const actName = (one: Element) => one.matches(DOOR) ? one.getAttribute('title') ?? '' : one.getAttribute('aria-label') || (one.textContent ?? '').trim();
/** The way on from it: the answer in words, the label that shows where it came from, or the words themselves. */
export const wayOn = (within: Within = document) => within.querySelector<HTMLButtonElement>(ACTS)
  ?? within.querySelector<HTMLButtonElement>(DOOR) ?? within.querySelector<HTMLButtonElement>('.jar-char-bubble [role="button"][data-opens]');
