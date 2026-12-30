/**
 * THE BUBBLE THAT WAS PRESSED IS THE ONE THAT OPENS (founder, 2026-12-30).
 *
 * A thought pressed on home went out, and its page came in with the same
 * sentence somewhere else. Now the page's bubble stands where home's stood
 * while home goes dark behind it, then goes to its own place with WAKA under it,
 * who was that near all along (the page's takes over from home's as the veil is
 * in, over the same spot, so there are never two), and what the
 * thought came from comes after it. With reduced motion, or a browser
 * without the platform's animation, it is simply in its place.
 */
import { CREATURE_MARK, CREATURE_PRESENT } from '../character/sizes';
import { prefersStillness } from './motion';

/** How long it stands before it goes: the veil's own time (`--veil-ms`). */
export const STANDS_MS = 260;
export const GOES_MS = 460;
/** The page's WAKA is there this much before home's goes: over the same spot, one is seen, and never none. */
export const BEFORE_MS = 40;

/** Home's bubble as it stands now, to be handed to the page it opens. */
export function bubbleNow(): DOMRect | null {
  const node = [...document.querySelectorAll<HTMLElement>('.jar-char-bubble > .jar-char-bubble-body')].find(one => one.getBoundingClientRect().height > 0);
  return node?.getBoundingClientRect() ?? null;
}

/** Home's WAKA stands this far under its bubble, to the middle of its body.
    MEASURED at 390x664 (74) and 1728x993 (77). */
const UNDER = 76;

export function comeAlong(bubble: HTMLElement, from: DOMRect, waka?: HTMLElement | null): void {
  if (prefersStillness() || typeof bubble.animate !== 'function') return;
  const to = bubble.getBoundingClientRect();
  if (!to.width || !from.width) return;
  const away = `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px)`;
  const all = STANDS_MS + GOES_MS, stands = STANDS_MS / all;
  bubble.animate([{ transform: away }, { transform: away, offset: stands, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }, { transform: 'none' }], { duration: all });
  const body = waka?.getBoundingClientRect();
  if (!waka || !body?.width) return;
  const here = (STANDS_MS - BEFORE_MS) / all;
  const under = `translate(${from.left + from.width / 2 - body.left - body.width / 2}px, ${from.bottom + UNDER - body.top - body.height / 2}px) scale(${CREATURE_PRESENT / CREATURE_MARK})`;
  waka.animate([{ opacity: 0, transform: under }, { opacity: 0, transform: under, offset: here }, { opacity: 1, transform: under, offset: here }, { opacity: 1, transform: under, offset: stands, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }, { opacity: 1, transform: 'none' }], { duration: all });
}
