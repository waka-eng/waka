import { useEffect, useRef, type RefObject } from 'react';
import type { MakeWay } from './clear-below';

/** The browser's own text size is 16. Up to it nothing here runs, and WAKA stands where it always does. */
const wordsAreLarger = () => (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) > 16.5;

const UNDER = 8;
/** How far down from the top of the page a bubble reaches with all it says shown. */
export function spaceForWords(slot: HTMLElement): number | null {
  const body = slot.querySelector<HTMLElement>(':scope > .jar-char-bubble-body, :scope > * > .jar-char-bubble-body');
  if (!body || slot.hasAttribute('data-opened') || slot.querySelector('.waka-pair-pick')) return null;
  let tall = body.offsetHeight;
  for (const part of body.querySelectorAll<HTMLElement>('.jar-char-bubble-reading, .waka-reading-old, .jar-char-bubble-all, .waka-pair-own, .jar-pick-said, .waka-ask-edit')) {
    const most = parseFloat(getComputedStyle(part).maxHeight) || Infinity;
    tall += Math.max(0, Math.min(part.scrollHeight, most) - part.clientHeight);
  }
  /* And the 8px every bubble keeps from its own height (`max-height`, claims.css): without them the last line of three was cut. */
  return Math.ceil((parseFloat(getComputedStyle(slot).paddingTop) || 0) + tall + UNDER);
}

/** From WAKA's middle to the end of the lowest thing under it: the faces with their words, or the answers, on as many
    rows as they take (`styles/under-waka.css`). Where they are laid, and never where they are on their way to. */
export function underWaka(within: ParentNode): number {
  let end = 0;
  for (const one of within.querySelectorAll<HTMLElement>('.waka-feel-one, .waka-under-acts > .jar-char-bubble-acts, .waka-here-way')) if (getComputedStyle(one).visibility !== 'hidden') end = Math.max(end, one.offsetTop + one.offsetHeight);
  return end;
}
/** A bubble's foot stands over WAKA's middle by half of it and 12px, and 8px of night over the bar. */
const FOOT = 12, OVER_BAR = 8, REST_MS = 900;
/** The lowest a bubble's foot may stand, so that what is under WAKA is clear of the bar. */
const lowest = (within: HTMLElement, end: number) => {
  const bar = end ? document.querySelector('.waka-home-bar')?.getBoundingClientRect() : null;
  const over = end + (parseFloat(getComputedStyle(within).getPropertyValue('--jar-char')) || 120) / 2 + FOOT + OVER_BAR;
  return bar && bar.top > over ? bar.top - over : Infinity;
};

/**
 * THE WHOLE OF IT FITS (2026-12-30). At twice the size on a small phone a question of six words showed four, and
 * the third row was cut through its letters: nobody can answer what they cannot read. Where WAKA can stand no
 * lower, the letters give a little at a time until all of it is there, and never below the size everybody has.
 */
const FIT_STEP = 0.05, FIT_LEAST = 0.5;
function fitWords(within: HTMLElement, slot: HTMLElement, space: number, had: number): number {
  let fit = 1, need = had;
  while (need > space && fit > FIT_LEAST) {
    fit = Math.max(FIT_LEAST, fit - FIT_STEP);
    within.style.setProperty('--words-fit', fit.toFixed(2));
    need = spaceForWords(slot) ?? space;
  }
  return need;
}

/** What a bubble holds back says so: its foot fades until it has been read to the end. A line of `ReadingBubbleText`
    says it itself, since a press on it then opens the whole. */
const marksMore = (within: HTMLElement) => {
  for (const part of within.querySelectorAll<HTMLElement>('.jar-char-bubble-body > :is(.jar-char-bubble-reading, .waka-reading-old, .jar-char-bubble-all, .waka-pair-own), :is(.waka-broadcast-bubble-btn, .waka-ask--bubble) > .jar-char-bubble-reading, .jar-pick-said'))
    part.toggleAttribute('data-more', part.scrollHeight - part.scrollTop - part.clientHeight > 2);
};

/**
 * LARGER TEXT, AND WAKA STANDS LOWER (2026-12-29; docs/six-laws.md, Law 5). At
 * twice the text size home's bubble showed a line or two, over a third of a
 * screen with nothing in it. The words get that space. It takes the lowest place
 * any line so far has needed and keeps it, so a dot turns the line and not the
 * page; a window of another size starts again. Never so low that what is under
 * WAKA would lie on the bar (2026-12-30): words that would go past that are drawn smaller (`fitWords`), and what is still too long scrolls, and opens whole at a press.
 */
export function useSpaceForWords(place: RefObject<HTMLElement | null>, here: boolean, way: MakeWay) {
  const most = useRef(0), end = useRef(0);
  useEffect(() => {
    const within = place.current;
    if (!here || !within || typeof ResizeObserver === 'undefined' || typeof MutationObserver === 'undefined') return;
    let asked = false, seen: Element | null = null, frame = 0, rest = 0;
    const fit = () => {
      const slot = [...within.querySelectorAll<HTMLElement>('.jar-char-bubble')].at(-1);
      const larger = wordsAreLarger();
      within.toggleAttribute('data-larger', larger);
      marksMore(within);
      const body = slot?.querySelector('.jar-char-bubble-body') ?? null;
      if (body !== seen) { if (seen) sizes.unobserve(seen); seen = body; if (body) sizes.observe(body); }
      within.style.removeProperty('--words-fit');
      if (!larger) { most.current = end.current = 0; if (asked) { asked = false; way(null); } return; }
      const had = slot ? spaceForWords(slot) : null;
      if (!slot || had === null) return;
      end.current = Math.max(end.current, underWaka(within)); asked = true;
      const space = lowest(within, end.current);
      most.current = Math.max(most.current, fitWords(within, slot, space, had));
      way(Math.min(most.current, space), true);
      marksMore(within);
    };
    /* And once more when WAKA has come to rest: where it stands is where the way on is. */
    const soon = () => { cancelAnimationFrame(frame); window.clearTimeout(rest); frame = requestAnimationFrame(fit); rest = window.setTimeout(fit, REST_MS); };
    const sizes = new ResizeObserver(soon), drawn = new MutationObserver(soon);
    const again = () => { most.current = end.current = 0; soon(); };
    drawn.observe(within, { childList: true, subtree: true });
    const read = () => marksMore(within);
    window.addEventListener('resize', again); within.addEventListener('scroll', read, true);
    fit(); rest = window.setTimeout(fit, REST_MS);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(rest); sizes.disconnect(); drawn.disconnect(); window.removeEventListener('resize', again); within.removeEventListener('scroll', read, true); };
  }, [here, place, way]);
}
