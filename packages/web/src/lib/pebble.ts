/**
 * ═══ A PRESS ON A PEBBLE (design "WAKA dreamy pass", b. Buttons as light
 * pebbles) ═══
 *
 * One listener on the document, not one per button: a press on any control
 * in `PEBBLES` marks it `data-pressed` (it squishes 4% and comes up in
 * light), records where the finger is (`--press-x`, `--press-y`) so the
 * glow blooms there, and on release marks it `data-sprung` so it springs
 * back a touch past and settles. A finger that moves past 8px, or a scroll,
 * was not a press: it lets go with no spring. The two values alternate so a second press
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

/** How far a finger may travel and still be pressing, not scrolling. */
const SLOP = 8;
/** How long a still finger rests before the pebble answers it. */
const HOLD_MS = 60;

/** Installs the one listener. Returns its removal, for tests. */
export function installPebbles(root: Document = document): () => void {
  /* ONE PRESS AT A TIME, AND ONLY A PRESS (code review, 2026-11-29): the
     primary pointer only, tracked by its id; it answers after a short still
     hold, or on a quick tap's release, and a finger that travels past the
     slop or starts a scroll was never pressing anything. */
  let held: { pebble: HTMLElement; id: number; x: number; y: number; at: [string, string]; timer: number; shown: boolean } | null = null;
  const show = () => {
    if (!held || held.shown) return;
    held.shown = true;
    press(held.pebble, held.at[0], held.at[1]);
  };
  const drop = () => {
    if (!held) return;
    window.clearTimeout(held.timer);
    if (held.shown) {
      /* a press that turned into a scroll lets go without a spring */
      delete held.pebble.dataset.pressed;
      delete held.pebble.dataset.bloom;
    }
    held = null;
  };
  const down = (event: PointerEvent) => {
    if (event.button !== 0 || event.isPrimary === false || held) return;
    const pebble = pebbleAt(event.target);
    if (!pebble) return;
    const box = pebble.getBoundingClientRect();
    const x = box.width ? `${(((event.clientX - box.left) / box.width) * 100).toFixed(1)}%` : "50%";
    const y = box.height ? `${(((event.clientY - box.top) / box.height) * 100).toFixed(1)}%` : "50%";
    held = { pebble, id: event.pointerId, x: event.clientX, y: event.clientY, at: [x, y], timer: 0, shown: false };
    held.timer = window.setTimeout(show, HOLD_MS);
  };
  const move = (event: PointerEvent) => {
    if (!held || event.pointerId !== held.id) return;
    if (Math.hypot(event.clientX - held.x, event.clientY - held.y) > SLOP) drop();
  };
  const up = (event: PointerEvent) => {
    if (!held || event.pointerId !== held.id) return;
    window.clearTimeout(held.timer);
    show();
    release(held.pebble);
    held = null;
  };
  const cancel = (event: PointerEvent) => { if (held && event.pointerId === held.id) drop(); };
  const scroll = () => drop();
  const key = (event: KeyboardEvent) => {
    if (event.repeat || (event.key !== "Enter" && event.key !== " ")) return;
    const pebble = pebbleAt(event.target);
    if (!pebble) return;
    press(pebble, "50%", "50%");
    window.setTimeout(() => release(pebble), 90);
  };
  const listeners: Array<[string, EventListener]> = [
    ["pointerdown", down as EventListener], ["pointermove", move as EventListener],
    ["pointerup", up as EventListener], ["pointercancel", cancel as EventListener],
    ["scroll", scroll], ["keydown", key as EventListener],
  ];
  for (const [type, fn] of listeners) root.addEventListener(type, fn, { capture: true, passive: true });
  return () => { drop(); for (const [type, fn] of listeners) root.removeEventListener(type, fn, { capture: true }); };
}
