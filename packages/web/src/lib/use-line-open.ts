import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** What the home bar and the air over it take of the window's foot. */
const FOOT_TAKEN = 120;

/** The world's answer to an opened bubble: the creature stands clear of it, or is out of sight. */
export type MakeWay = (need: number | null) => 'clear' | 'out' | undefined;

/**
 * ═══ A LINE, PRESSED, OPENS WHAT IT STANDS ON (founder, 2026-12-27) ═══════
 *
 * At rest the creature's sentence stands alone. A press anywhere on its
 * bubble that is not a control shows the whole of it and the saves it came
 * from, under the bubble; the same press again, a press outside the bubble, or Escape puts it back. A right
 * click, or a long press where the browser makes one of it, opens the same
 * bubble and nothing else: no act is behind it alone (2026-12-28, "길게
 * 누르면 이게 보인다는건 전혀 유저가 모를 듯"). A new sentence starts shut:
 * nothing opens that the person did not open.
 */
export function useLineOpen(line: RefObject<HTMLElement | null>, text: string, opens: boolean, way?: MakeWay) {
  const [opened, setOpened] = useState<string | null>(null);
  const open = opens && opened === text;
  const close = useCallback(() => setOpened(null), []);
  const toggle = useCallback(() => setOpened(was => was === text ? null : text), [text]);
  useEffect(() => {
    const inside = line.current?.closest<HTMLElement>('.jar-char-bubble-body');
    if (!opens || !inside) return;
    /* A press that puts the ⋯'s menu away does only that. */
    let hadMenu = false;
    const down = () => { hadMenu = inside.querySelector('[role="menu"]') !== null; };
    const press = (event: MouseEvent) => {
      if (hadMenu) { hadMenu = false; return; }
      if (event.target instanceof Element && event.target.closest('button, a, input, textarea')) return;
      /* Words being selected are not a press. */
      if (window.getSelection?.()?.toString()) return;
      toggle();
    };
    const reach = (event: MouseEvent) => { event.preventDefault(); setOpened(text); };
    window.addEventListener('pointerdown', down, true);
    inside.addEventListener('click', press);
    inside.addEventListener('contextmenu', reach);
    return () => { window.removeEventListener('pointerdown', down, true); inside.removeEventListener('click', press); inside.removeEventListener('contextmenu', reach); };
  }, [opens, line, text, toggle]);
  useClearBelow(line, open, way);
  useEffect(() => {
    if (!open) return;
    const bubble = () => line.current?.closest('.jar-char-bubble-body') ?? null;
    /* A PRESS ON A PAGE STANDING OVER HOME IS NOT A PRESS OUTSIDE THE BUBBLE:
       a save opened from it, and its way back, leave it open as it was. */
    const covered = () => document.querySelector('.waka-over--note') !== null;
    const away = (event: PointerEvent) => { const inside = bubble(); if (inside && !covered() && event.target instanceof Node && !inside.contains(event.target)) close(); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && !covered()) close(); };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', key); };
  }, [open, close, line]);
  return { open, toggle, close };
}

/** Room for the saves under a bubble, while `open`: a line that was pressed,
    or the pair a save has just made (`SavesMeet`). */
export function useClearBelow(line: RefObject<HTMLElement | null>, open: boolean, way?: MakeWay, /** Stands at the top it always keeps from the start: what is under it is still growing. */ atTop = false) {
  /* THE WORDS BEING READ STAY WHERE THEY ARE; THE CREATURE MAKES ROOM
     (`SimApi.makeWay`). Told how far down the bubble and the saves under it
     reach, it stands wholly clear below them, or is out of sight. Only when
     they cannot fit from where the bubble stands does the bubble rise, and
     then no further than the top it always keeps (`--line-top`). */
  const makeWay = useRef(way);
  makeWay.current = way;
  useLayoutEffect(() => {
    const inside = line.current?.closest<HTMLElement>('.jar-char-bubble-body'), slot = inside?.closest<HTMLElement>('.jar-char-bubble');
    if (!open || !inside || !slot) return;
    const highest = parseFloat(getComputedStyle(slot).paddingTop) || 0;
    let rest = atTop ? highest : Math.max(highest, inside.getBoundingClientRect().top - slot.getBoundingClientRect().top);
    const stand = (top: number) => slot.style.setProperty('--line-top', `${Math.round(top)}px`);
    stand(rest);
    slot.setAttribute('data-opened', '');
    const fit = () => {
      const saves = inside.querySelector<HTMLElement>('.waka-line-saves');
      /* `data-tall`: on its way to this height, so the creature goes there once. */
      const tall = Number(inside.dataset.tall) || Math.ceil(Math.max(inside.offsetHeight, saves ? saves.offsetTop + saves.offsetHeight : 0));
      let top = rest, place = makeWay.current?.(Math.ceil(top + tall));
      if (place === 'out' && rest > highest) { top = highest; place = makeWay.current?.(Math.ceil(top + tall)); }
      /* Out of sight either way: then the words need not have moved, if all of it stands over the bar. */
      if (place === 'out' && rest + tall < window.innerHeight - FOOT_TAKEN) top = rest;
      stand(top);
      slot.toggleAttribute('data-over', place === 'out');
    };
    fit();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    observer?.observe(inside);
    /* What stands under it can change while the bubble keeps its size. */
    const swapped = typeof MutationObserver === 'undefined' ? null : new MutationObserver(fit);
    swapped?.observe(inside, { childList: true });
    const resized = () => { rest = highest; fit(); };
    window.addEventListener('resize', resized);
    return () => {
      observer?.disconnect(); swapped?.disconnect(); window.removeEventListener('resize', resized);
      /* Back to where it hangs from the creature at once: the slot's own slow
         growth would carry the words down and up again. */
      slot.style.transition = 'none';
      slot.removeAttribute('data-opened'); slot.removeAttribute('data-over'); slot.style.removeProperty('--line-top');
      makeWay.current?.(null);
      void slot.offsetHeight;
      slot.style.transition = '';
    };
  }, [open, line, atTop]);
}
