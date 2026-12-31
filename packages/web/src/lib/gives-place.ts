import { useLayoutEffect, type RefObject } from 'react';

/** What stands under WAKA and can lie where the bar speaks: each gives its place whole. */
const UNDER = '.waka-under-acts > .jar-char-bubble-acts:not([data-helps]), .waka-feel, .waka-feel-says:has(> span)';
/** The way to somebody who answers: it never goes, for anything (2026-12-31, seen at 390 and 1000: "쓴 말이 아직 저장되지
    않았어요" hid it, over the very words it was for). It steps up, clear of what is said. */
const HELPS = '.waka-here-way, .waka-under-acts > .jar-char-bubble-acts[data-helps]', CLEAR = 4;
const AGAIN_MS = 200;
const meets = (a: DOMRect, b: DOMRect) => a.width > 0 && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * WHAT IS SAID OVER THE BAR LIES ON NOTHING (founder: "also overlapping buttons"; 2026-12-31).
 * MEASURED at 390x664: the way on under the faces ends at 544, and what the bar says begins at 525. Nothing of theirs
 * moves for it: what it would lie on is out of sight, and not pressed, for as long as it is said, and then back.
 * Only what it would lie on, and never the way to somebody. WAKA steps up and a dot brings another thought, so it is looked at again while it is said.
 */
export function useGivesPlace(said: RefObject<HTMLElement>, what: string | undefined) {
  useLayoutEffect(() => {
    if (!what) return undefined;
    const gave = new Set<Element>(), up = new Map<HTMLElement, number>();
    const look = () => {
      const over = said.current?.getBoundingClientRect();
      if (!over) return;
      for (const one of document.querySelectorAll<HTMLElement>(HELPS)) {
        const at = one.getBoundingClientRect(), was = up.get(one) ?? 0;
        const by = at.width > 0 && over.width > 0 && at.left < over.right && over.left < at.right ? Math.max(0, Math.ceil(at.bottom + was + CLEAR - over.top)) : 0;
        if (by !== was) { up.set(one, by); one.style.translate = by ? `0 -${by}px` : ''; }
      }
      for (const one of document.querySelectorAll(UNDER)) {
        const lies = (one.matches('.waka-feel') ? [...one.children] : [one]).some(part => meets(part.getBoundingClientRect(), over));
        if (lies !== one.hasAttribute('data-gives-place')) one.toggleAttribute('data-gives-place', lies);
        if (lies) gave.add(one);
      }
    };
    look();
    const again = window.setInterval(look, AGAIN_MS), under = document.querySelector('.waka-under');
    const drawn = under && typeof MutationObserver !== 'undefined' ? new MutationObserver(look) : null;
    drawn?.observe(under!, { childList: true, subtree: true });
    return () => { window.clearInterval(again); drawn?.disconnect(); gave.forEach(one => one.removeAttribute('data-gives-place')); up.forEach((_, one) => { one.style.translate = ''; }); };
  }, [said, what]);
}
