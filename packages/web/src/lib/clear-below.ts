import { useLayoutEffect, useRef, type RefObject } from 'react';

/** The world's answer to an opened bubble: the creature stands clear of it, or is out of sight. */
export type MakeWay = (need: number | null, stay?: boolean) => 'clear' | 'out' | undefined;

/** Room for the two a person picks between, under the bubble that asks
    (`PairToFind`): the one thing home still draws there. */
export function useClearBelow(line: RefObject<HTMLElement | null>, open: boolean, way?: MakeWay) {
  /* THE CREATURE MAKES ROOM (`SimApi.makeWay`): told how far down the bubble
     and what is under it reach, it stands wholly clear below them, or is out
     of sight. The bubble stands at the top it always keeps (`--line-top`). */
  const makeWay = useRef(way);
  makeWay.current = way;
  useLayoutEffect(() => {
    const inside = line.current?.closest<HTMLElement>('.jar-char-bubble-body'), slot = inside?.closest<HTMLElement>('.jar-char-bubble');
    if (!open || !inside || !slot) return;
    const highest = parseFloat(getComputedStyle(slot).paddingTop) || 0;
    slot.style.setProperty('--line-top', `${Math.round(highest)}px`);
    slot.setAttribute('data-opened', '');
    const fit = () => {
      const saves = inside.querySelector<HTMLElement>('.waka-pair-pick');
      const tall = Math.ceil(Math.max(inside.offsetHeight, saves ? saves.offsetTop + saves.offsetHeight : 0));
      const place = makeWay.current?.(Math.ceil(highest + tall));
      slot.toggleAttribute('data-over', place === 'out');
    };
    fit();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    observer?.observe(inside);
    /* What stands under it can change while the bubble keeps its size. */
    const swapped = typeof MutationObserver === 'undefined' ? null : new MutationObserver(fit);
    swapped?.observe(inside, { childList: true });
    window.addEventListener('resize', fit);
    return () => {
      observer?.disconnect(); swapped?.disconnect(); window.removeEventListener('resize', fit);
      /* Back to where it hangs from the creature at once: the slot's own slow
         growth would carry the words down and up again. */
      slot.style.transition = 'none';
      slot.removeAttribute('data-opened'); slot.removeAttribute('data-over'); slot.style.removeProperty('--line-top');
      makeWay.current?.(null);
      void slot.offsetHeight;
      slot.style.transition = '';
    };
  }, [open, line]);
}
