/**
 * WHAT STANDS IN A NOTE PAGE'S TOP ROW — asked structurally, because the
 * regression does not arrive wearing the old name.
 *
 * Founder, three separate times about a control in that position: "why is
 * this still here?", then "remove the all inspirations thing", then "I still
 * don't get why you have this carrot button when I do new inspiration,
 * because I can just go to all the inspirations using the bottom panel. So
 * don't do that." The row holds a date, and on a saved note one verb about
 * the note, and nothing else you can press.
 *
 * AND THEN THE BAR STOPPED NAMING THE ARCHIVE (2026-10-15). Founder: "at the
 * bottom bar just keep inspiration and chat and clicking on it leads to new
 * inspiration and new chat, and user can go to inspiration list and chat
 * list ONLY from that new page." So a NEW note now holds exactly one press
 * up here — `.jar-note-see-all`, "Back", in words — and a saved
 * note still holds none. Callers assert the exact list (`['jar-note-see-all']`
 * or `[]`), so a chevron or anything else arriving beside it still fails.
 *
 * THIS REPLACES THREE COUNTS OF THREE DEAD CLASS NAMES. `one-note.test.tsx`
 * and `inspiration-composer.test.tsx` between them asserted that
 * `.jar-note-back`, `.waka-over-back`, `.jar-note-tools` and `.jar-note-save`
 * each rendered zero times. Measured on 2026-10-11: zero occurrences of any
 * of the four anywhere in `src` outside the stylesheets, and `jar-note-save`
 * absent from the entire repository but those tests. An assertion that
 * something absent is absent cannot fail, and six of them had been standing
 * in for the guard somebody believed was there.
 *
 * The project's "asserted as absence" idiom is good and is kept — the
 * regression genuinely is a control coming BACK. It is only as strong as the
 * name surviving a rename, and four names did not. So the question is asked
 * about the slot rather than the spelling: whoever restores a way back in
 * 2026 writes `waka-dock-*`, `waka-corner-*`, `waka-over-*`, or no class at
 * all, and this sees all of them.
 *
 * THE TRAILING VERB IS EXEMPT BY ITS SLOT, NOT BY ITS NAME. `NotePage` puts
 * it in `.jar-note-verb`, and which page may have one and what it may say is
 * `one-note.test.tsx`'s own next case. Anything a page puts up there OUTSIDE
 * that slot is what this is watching for.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It is a DOM query its callers
 * run against a tree they rendered themselves.
 */
export function pressesInTopRow(root: ParentNode): string[] {
  const top = root.querySelector(".waka-surface-head");
  /* A SAVED NOTE HAS NO TOP ROW SINCE 2026-11-30 (founder: a saved
     inspiration "should match" the save page). Its top is its date line,
     `.waka-note-day`, and what is asked is the same: anything pressable
     before it in the note's column, or a header standing over it. */
  if (!top) {
    const day = root.querySelector(".waka-note-day");
    /* NO ROW AND NO DATE LINE IS A FAILURE, NOT AN EMPTY LIST. A page that
       lost both would otherwise read as "nothing to press up there" — the
       vacuous pass this helper exists to replace, committed by the helper
       itself. */
    if (!day?.parentElement) return ["there is no .waka-surface-head or .waka-note-day on this page at all"];
    return [...day.parentElement.querySelectorAll<HTMLElement>(
      'a[href], button, input, select, textarea, [role="button"], [tabindex]',
    )]
      .filter((node) => Boolean(day.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_PRECEDING))
      .map((node) => node.className || node.tagName.toLowerCase());
  }
  return [...top.querySelectorAll<HTMLElement>(
    'a[href], button, input, select, textarea, [role="button"], [tabindex]',
  )]
    /* the shared "<" and the one right-hand verb are the row's by rule */
    .filter((node) => !node.closest(".jar-note-verb, .waka-surface-right") && !node.classList.contains("waka-surface-back"))
    .map((node) => node.className || node.tagName.toLowerCase());
}

/**
 * THE WRITING PAGE HAS NO TOP ROW AT ALL (founder, 2026-11-30: "make [Later]
 * part of the action bar at the bottom"; nothing in the top corners). What a
 * person could press above its words: anything pressable that comes before
 * the day line, or a shared header on it. Empty is the answer wanted.
 */
export function pressesAboveTheWords(root: ParentNode): string[] {
  const page = root.querySelector(".jar-inspiration-composer");
  if (!page) return ["there is no writing page here"];
  const day = page.querySelector(".waka-compose-day");
  if (!day) return ["the page has no day line to read from"];
  const head = page.querySelector(".waka-surface-head") ? ["a shared header stands over the page"] : [];
  return [...head, ...[...page.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [role="button"]')]
    .filter((node) => Boolean(day.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_PRECEDING) && !node.closest(".waka-compose-drop"))
    .map((node) => node.getAttribute("aria-label") || node.textContent?.trim() || node.tagName.toLowerCase())];
}
