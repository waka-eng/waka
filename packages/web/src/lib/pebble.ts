/**
 * ═══ A PRESS ON A PEBBLE (design "WAKA dreamy pass", b. Buttons as light
 * pebbles) ═══
 *
 * One listener on the document, not one per button: a press on any control
 * in `PEBBLES` marks it `data-pressed` (it squishes 4% and comes up in
 * light), records where the finger is (`--press-x`, `--press-y`) so the
 * glow blooms there, and on release marks it `data-sprung` so it springs
 * back a touch past and settles. The two values alternate so a second press
 * restarts the motion. A keyboard press (Enter or Space) blooms from the
 * middle. Every motion here answers the person's own press and stops.
 *
 * `material.css` draws all of it for the same list; `pebble.test.ts` holds
 * the two lists to each other.
 */

export const PEBBLES = [
  ".waka-home-bar-door",
  ".waka-home-bar-chat",
  ".waka-home-bar-pull",
  ".jar-char-bubble-act",
  ".waka-sheet-grab",
  ".waka-week-grab",
  ".waka-surface-back",
  ".waka-held-share",
  ".waka-tab",
  ".waka-action-sheet-group > button",
  ".waka-action-sheet-cancel",
  ".waka-note-bar-action",
] as const;

const SELECTOR = PEBBLES.join(", ");
const flip = (value: string | undefined) => (value === "a" ? "b" : "a");
/** The last spring each pebble played, kept apart from the attribute,
    which a press clears so the squish is not held by the spring's fill. */
const lastSpring = new WeakMap<HTMLElement, string>();

function pebbleAt(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const pebble = target.closest<HTMLElement>(SELECTOR);
  if (!pebble || (pebble as HTMLButtonElement).disabled) return null;
  return pebble;
}

function press(pebble: HTMLElement, x: string, y: string) {
  pebble.style.setProperty("--press-x", x);
  pebble.style.setProperty("--press-y", y);
  pebble.dataset.pressed = "";
  delete pebble.dataset.sprung;
  pebble.dataset.bloom = flip(pebble.dataset.bloom);
}

function release(pebble: HTMLElement) {
  if (!("pressed" in pebble.dataset)) return;
  delete pebble.dataset.pressed;
  const next = flip(lastSpring.get(pebble));
  lastSpring.set(pebble, next);
  pebble.dataset.sprung = next;
}

/** Installs the one listener. Returns its removal, for tests. */
export function installPebbles(root: Document = document): () => void {
  let held: HTMLElement | null = null;
  const down = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const pebble = pebbleAt(event.target);
    if (!pebble) return;
    const box = pebble.getBoundingClientRect();
    const x = box.width ? `${(((event.clientX - box.left) / box.width) * 100).toFixed(1)}%` : "50%";
    const y = box.height ? `${(((event.clientY - box.top) / box.height) * 100).toFixed(1)}%` : "50%";
    held = pebble;
    press(pebble, x, y);
  };
  const up = () => { if (held) release(held); held = null; };
  const key = (event: KeyboardEvent) => {
    if (event.repeat || (event.key !== "Enter" && event.key !== " ")) return;
    const pebble = pebbleAt(event.target);
    if (!pebble) return;
    press(pebble, "50%", "50%");
    window.setTimeout(() => release(pebble), 90);
  };
  root.addEventListener("pointerdown", down, true);
  root.addEventListener("pointerup", up, true);
  root.addEventListener("pointercancel", up, true);
  root.addEventListener("keydown", key, true);
  return () => {
    root.removeEventListener("pointerdown", down, true);
    root.removeEventListener("pointerup", up, true);
    root.removeEventListener("pointercancel", up, true);
    root.removeEventListener("keydown", key, true);
  };
}
