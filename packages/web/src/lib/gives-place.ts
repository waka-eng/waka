import { useLayoutEffect, type RefObject } from 'react';

/** What stands under WAKA and can lie where the bar speaks: each gives its place whole. */
const UNDER = '.waka-under-acts > .jar-char-bubble-acts, .waka-here-way > .jar-char-bubble-act, .waka-feel, .waka-feel-says:has(> span)';
const AGAIN_MS = 200;
const meets = (a: DOMRect, b: DOMRect) => a.width > 0 && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * WHAT IS SAID OVER THE BAR LIES ON NOTHING (founder: "also overlapping buttons"; 2026-12-31).
 * MEASURED at 390x664: the way on under the faces ends at 544, and what the bar says begins at 525. Nothing of theirs
 * moves for it: what it would lie on is out of sight, and not pressed, for as long as it is said, and then back.
 * Only what it would lie on. WAKA steps up and a dot brings another thought, so it is looked at again while it is said.
 */
export function useGivesPlace(said: RefObject<HTMLElement>, what: string | undefined) {
  useLayoutEffect(() => {
    if (!what) return undefined;
    const gave = new Set<Element>();
    const look = () => {
      const over = said.current?.getBoundingClientRect();
      if (!over) return;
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
    return () => { window.clearInterval(again); drawn?.disconnect(); gave.forEach(one => one.removeAttribute('data-gives-place')); };
  }, [said, what]);
}
