/**
 * WHERE THE LAST PRESS LANDED, so a surface can open out of the control that
 * opened it.
 *
 * Founder law: motion explains, never decorates. A card that eases in from
 * the creature or the bar's handle says where it came from and where it goes
 * back to; a card that fades up in the middle of the screen says nothing.
 *
 * WHY NOT `document.activeElement`. Safari does not focus a button on a
 * click, so on the device the founder uses most the opener would read as the
 * page body. The press itself is the honest record: the element under the
 * pointer, or the one Enter or Space was pressed on.
 */
let lastAt = 0;
let last: { node: Element; at: number } | null = null;

function note(event: Event): void {
  const target = event.target;
  if (!(target instanceof Element)) return;
  lastAt = Date.now();
  last = { node: target.closest("button, a, [role='button']") ?? target, at: Date.now() };
}

if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", note, true);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") note(event);
  }, true);
  /* A screen reader or a switch may send the click alone. */
  document.addEventListener("click", note, true);
}

/** The control pressed within `withinMs`, if it is still on screen. */
export function recentPress(withinMs = 1500): Element | null {
  if (!last || Date.now() - last.at > withinMs || !last.node.isConnected) return null;
  return last.node;
}

/** Something was pressed within `withinMs`, whether or not it is still here: a page that is new now was asked for. */
export const pressedLately = (withinMs = 1500): boolean => Date.now() - lastAt <= withinMs;

/** A press made a while ago is answered only now (`front-door.ts`). */
export function answeredNow(): void { lastAt = Date.now(); }

/** The last thing pressed, when it is a control that focus can go back to without raising a keyboard. */
export function pressedControl(withinMs?: number): HTMLElement | null {
  const node = recentPress(withinMs);
  return node instanceof HTMLElement && node.matches("button, a[href], [role='button']") ? node : null;
}

/**
 * FOCUS FOR THE EAR (2026-12-29). A finger's focus is never drawn (it would be
 * a ring nobody asked for, `desk-focus`), but VoiceOver reads from wherever
 * focus is, so it still has to be somewhere. The mark goes with the focus.
 */
export function focusQuietly(node: HTMLElement): void {
  node.dataset.focusQuiet = "";
  node.addEventListener("blur", () => { delete node.dataset.focusQuiet; }, { once: true });
  node.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
}
