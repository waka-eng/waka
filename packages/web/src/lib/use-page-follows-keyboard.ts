import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * ═══ THE PAGE FOLLOWS THE KEYBOARD ON iOS (audit f2afcbe2, mob) ═════════════
 *
 * iOS does not shrink the LAYOUT viewport for its keyboard, so a page fixed to
 * it keeps its foot (a chat's bar, the chats list's bar) under the keys. While
 * a keyboard is up (the visual viewport is a keyboard's height shorter than
 * the layout one, at scale 1, with a field in focus) the enclosing
 * `.waka-page` is pinned to the visual viewport and marked `data-keyboard`,
 * so its bar stands on the keys and drops the safe-area reserve under it.
 * Android resizes the layout viewport with its keyboard and a desk has none,
 * so for both the difference is ~0 and nothing is written.
 *
 * Lifted out of `ConversationPanel` (2026-11-30) so a chat and the chats list
 * stand on one rule; `onUpdate` is the panel's own follow-up (its height
 * variables and its pin to the latest message).
 */
/** HOW TALL THE PAGE IS WITH NO KEYBOARD. Safari keeps `innerHeight` at that
    while its keyboard is up; Chrome on an iPhone shrinks `innerHeight` WITH
    the keyboard while a fixed page keeps its full height, so the difference
    read 0 and the bar stayed under the keys (founder's phone, 2026-12-26:
    "what im typing is not visible"). So the tallest height seen at this width
    counts too; turning the phone starts it again. */
let tallest = { width: 0, height: 0 };
function fullHeight(viewport: VisualViewport): number {
  const seen = Math.max(window.innerHeight, document.documentElement.clientHeight, viewport.height);
  tallest = tallest.width === window.innerWidth ? { width: tallest.width, height: Math.max(tallest.height, seen) } : { width: window.innerWidth, height: seen };
  return tallest.height;
}

/** A KEYBOARD, NOT A PINCH. Pinch-zoom shrinks the visual viewport too (a
    page pinned to a zoomed viewport would fight the zoom; review): a
    keyboard leaves `scale` at 1, takes over 120px and has a field in focus
    to type into. Shared with `DialogSurface` (a writing sheet's bar). */
export function keyboardUp(viewport: VisualViewport): boolean {
  const active = document.activeElement;
  return Math.abs((viewport.scale ?? 1) - 1) < 0.01 && fullHeight(viewport) - viewport.height > 120 &&
    active instanceof HTMLElement && (active.isContentEditable || /^(TEXTAREA|INPUT|SELECT)$/.test(active.tagName));
}

export function usePageFollowsKeyboard(inside: RefObject<HTMLElement | null>, onUpdate?: (viewport: VisualViewport) => void, /** false until the page is drawn; the week draws nothing while it asks for the seat */ drawn = true): void {
  const follow = useRef(onUpdate); follow.current = onUpdate;
  useLayoutEffect(() => {
    const viewport = window.visualViewport, node = inside.current;
    if (!viewport || !node) return;
    const page = node.parentElement?.closest<HTMLElement>('.waka-page') ?? null;
    const release = () => {
      if (!page) return;
      page.style.removeProperty('top'); page.style.removeProperty('height'); page.style.removeProperty('bottom'); delete page.dataset.keyboard;
    };
    const update = () => {
      if (!Number.isFinite(viewport.height) || viewport.height <= 0 || !Number.isFinite(viewport.offsetTop)) return;
      if (page) {
        if (keyboardUp(viewport)) { page.style.top = `${viewport.offsetTop}px`; page.style.height = `${viewport.height}px`; page.style.bottom = 'auto'; page.dataset.keyboard = '1'; }
        else release();
      }
      follow.current?.(viewport);
    };
    update();
    viewport.addEventListener('resize', update); viewport.addEventListener('scroll', update);
    /* Focus moving into or out of a field is the other half of "a keyboard is
       up", and a viewport that has already settled fires no resize for it. */
    const focus = () => update();
    document.addEventListener('focusin', focus); document.addEventListener('focusout', focus);
    return () => {
      viewport.removeEventListener('resize', update); viewport.removeEventListener('scroll', update);
      document.removeEventListener('focusin', focus); document.removeEventListener('focusout', focus);
      release();
    };
  }, [inside, drawn]);
}
