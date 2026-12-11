/**
 * ═══ THE MAIN SCREEN AND THE PRINCIPLES PAGE NEVER SCROLL ══════════════
 *
 * Founder, 2026-12-11, three screenshots: "it scrolls down weirdly when
 * coming to home from chat or from inspirations", and then: "just dont make
 * the main screen and principles page scrollable no matter what". Coming
 * home, Safari's bars were expanded and the creature sat under the Save pill;
 * a moment later the bars had collapsed, which iOS does only when the
 * DOCUMENT scrolls, and the world re-laid itself under the person's eye.
 * Law 6: nothing moves unless the user moved it.
 *
 * Home, the principles, the saves and the chats are all fixed layers inside
 * the world (`pages/Home.tsx`), each scrolling inside itself if at all, so
 * while the world is mounted the document has nothing to scroll. It still
 * could: `100vh` on iOS is the height with the bars COLLAPSED, so with them
 * expanded the body was taller than the screen by the bars' height, and a
 * scroll chaining out of a list left the document offset.
 *
 * So while the world is mounted the document cannot scroll at all, by two
 * means that do not share a failure: `html.waka-still` takes away overflow
 * and overscroll (`global.css`), and any offset that appears anyway is put
 * back at once. A focused field is still lifted above the keyboard: iOS does
 * that by moving the VISUAL viewport, which this does not touch.
 */
export const STILL_CLASS = "waka-still";

export function pinDocumentScroll(): () => void {
  const root = document.documentElement;
  const pin = () => {
    if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
  };
  root.classList.add(STILL_CLASS);
  pin();
  window.addEventListener("scroll", pin, { passive: true });
  window.addEventListener("pageshow", pin);
  return () => {
    root.classList.remove(STILL_CLASS);
    window.removeEventListener("scroll", pin);
    window.removeEventListener("pageshow", pin);
  };
}
