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
let last: { node: Element; at: number } | null = null;

function note(event: Event): void {
  const target = event.target;
  if (!(target instanceof Element)) return;
  last = { node: target.closest("button, a, [role='button']") ?? target, at: Date.now() };
}

if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", note, true);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") note(event);
  }, true);
}

/** The control pressed within `withinMs`, if it is still on screen. */
export function recentPress(withinMs = 1500): Element | null {
  if (!last || Date.now() - last.at > withinMs || !last.node.isConnected) return null;
  return last.node;
}
