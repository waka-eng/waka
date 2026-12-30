import { useEffect, useRef, type RefObject } from 'react';
import type { MakeWay } from './clear-below';

/** The browser's own text size is 16. Up to it nothing here runs, and WAKA stands where it always does. */
const wordsAreLarger = () => (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) > 16.5;

/** How far down from the top of the page a bubble reaches with all it says shown. */
export function spaceForWords(slot: HTMLElement): number | null {
  const body = slot.querySelector<HTMLElement>(':scope > .jar-char-bubble-body, :scope > * > .jar-char-bubble-body');
  if (!body || slot.hasAttribute('data-opened') || slot.querySelector('.waka-pair-pick')) return null;
  let tall = body.offsetHeight;
  for (const part of body.querySelectorAll<HTMLElement>('.jar-char-bubble-reading, .waka-pair-own')) {
    const most = parseFloat(getComputedStyle(part).maxHeight) || Infinity;
    tall += Math.max(0, Math.min(part.scrollHeight, most) - part.clientHeight);
  }
  return Math.ceil((parseFloat(getComputedStyle(slot).paddingTop) || 0) + tall);
}

/** From a bubble's foot to the lowest thing under WAKA (`styles/under-waka.css`): WAKA itself, and the smile, or the
    answers in words. MEASURED at 390 and 320 with the text at 200%: the answers begin 168 under it, and are
    44 tall, or 68 where one takes two lines. */
const SMILE = 232, TO_ANSWERS = 172;
const lowest = () => {
  const answers = document.querySelector<HTMLElement>('.waka-under-acts > .jar-char-bubble-acts');
  const under = document.querySelector('.waka-feel') ? SMILE : answers ? TO_ANSWERS + answers.offsetHeight : 0;
  const bar = under ? document.querySelector('.waka-home-bar')?.getBoundingClientRect() : null;
  return bar && bar.top > under ? bar.top - under : Infinity;
};

/**
 * LARGER TEXT, AND WAKA STANDS LOWER (2026-12-29; docs/six-laws.md, Law 5). At
 * twice the text size home's bubble showed a line or two, over a third of a
 * screen with nothing in it. The words get that room. It takes the lowest place
 * any line so far has needed and keeps it, so a dot turns the line and not the
 * page; a window of another size starts again. Never so low that what is under
 * WAKA would lie on the bar (2026-12-30): words past that open whole at a press.
 */
export function useSpaceForWords(place: RefObject<HTMLElement | null>, here: boolean, way: MakeWay) {
  const most = useRef(0);
  useEffect(() => {
    const within = place.current;
    if (!here || !within || typeof ResizeObserver === 'undefined' || typeof MutationObserver === 'undefined') return;
    let asked = false, seen: Element | null = null, frame = 0;
    const fit = () => {
      const slot = [...within.querySelectorAll<HTMLElement>('.jar-char-bubble')].at(-1);
      const larger = wordsAreLarger();
      within.toggleAttribute('data-larger', larger);
      if (!larger) { most.current = 0; if (asked) { asked = false; way(null); } return; }
      const need = slot ? spaceForWords(slot) : null;
      if (!slot || need === null) return;
      const body = slot.querySelector('.jar-char-bubble-body')!;
      if (body !== seen) { if (seen) sizes.unobserve(seen); seen = body; sizes.observe(body); }
      most.current = Math.max(most.current, need); asked = true;
      way(Math.min(most.current, lowest()), true);
    };
    const soon = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); };
    const sizes = new ResizeObserver(soon), drawn = new MutationObserver(soon);
    const again = () => { most.current = 0; soon(); };
    drawn.observe(within, { childList: true, subtree: true });
    window.addEventListener('resize', again);
    fit();
    return () => { cancelAnimationFrame(frame); sizes.disconnect(); drawn.disconnect(); window.removeEventListener('resize', again); };
  }, [here, place, way]);
}
