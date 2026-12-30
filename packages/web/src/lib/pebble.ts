/**
 * ═══ A PRESS ON A PEBBLE (design "WAKA dreamy pass", b. Buttons as light
 * pebbles) ═══
 *
 * One listener on the document, not one per button. A press on any control
 * in `PEBBLES` names it a pebble (`data-pebble`, and what ground it sits
 * on), marks it `data-pressed` (it squishes 4% and comes up in light),
 * records where the finger is (`--press-x`, `--press-y`) so the light
 * blooms there, and on release marks it `data-sprung` so it springs back a
 * touch past and settles. The values alternate so a second press restarts
 * the motion. A keyboard press (Enter or Space) blooms from the middle.
 * Every motion here answers the person's own press and stops.
 *
 * ONE SOURCE OF TRUTH: `material.css` keys on these attributes only, never
 * on a copy of this list. What the light is depends on the ground:
 *
 *   bar    the home bar's buttons, and the tags over the saves. Founder: the bar's buttons never fill.
 *          The glyph and the words come up in light; nothing is drawn
 *          behind them.
 *   ink    the speech bubble's acts, on its light ground.
 *   night  everything else: a soft bloom of light under the finger.
 *
 * ONE PRESS AT A TIME, AND ONLY A PRESS (code review, 2026-11-29): the
 * primary pointer only, tracked by its id; it answers after a short still
 * hold, or on a quick tap's release; a finger that travels past the slop,
 * a scroll of something the pebble sits in, the window losing focus or the
 * pointer being taken away all let go without a spring.
 */

import { prefersStillness } from "./motion";

/** A save, a chat, a row: something wide, so it gives less under the finger. */
const PEBBLE_CARDS = [
  ".waka-list-row",
  ".waka-line-save",
  ".chat-save-card",
  ".chat-ask",
  "button.waka-became-ask",
  ".waka-settings-row",
  ".waka-add-row",
  ".waka-note-picture-open",
  ".jar-char-bubble-reading[data-opens]",
  ".waka-together-card",
  ".waka-together-now",
] as const;
/** Drawn as a word or a glyph with nothing round it: it lights, and no light
    is drawn in the shape of a button that is not there. A line of theirs to press is one
    of them: 56px high, it cut the light flat above and below (2026-12-29). */
const BARE = ".waka-felt, .waka-feel-one, .jar-char-line-go, .waka-principles-spark, .waka-corner, .waka-days-find-open, .waka-dock-tool, .jar-note-actions-trigger, .chat-past, .waka-held-open, .jar-principle-actions button, .jar-principle-quiet, .waka-settings-edit, .waka-settings-foot-word, .onb-quiet, .waka-tab, .waka-bl-save-btn, .waka-bl-open-btn, .waka-bl-copy, .waka-phrase-line";

/** The sentence that opens its saves: its box ends at its words, so a light
    under the finger would be cut flat there. It only gives. */
const WORDS = ".jar-char-bubble-reading";

export const PEBBLES = [
  ".waka-home-bar-door",
  ".waka-home-bar-round",
  ".jar-char-bubble-act",
  ".waka-felt",
  ".waka-feel-one",
  ".waka-week-grab",
  ".waka-back",
  ".waka-held-share",
  ".waka-tab",
  ".waka-note-bar-action",
  ".waka-intro-act",
  ".waka-intro-end",
  ".waka-intro-send",
  /* EVERY PRESS ANSWERS (2026-12-28). Held for a tenth of a second at
     390x664, 26 kinds of control on eleven screens changed nothing at all: every
     save, every past chat, the star, the cog, every ⋯, the tools of a note.
     The light was the bar's alone. */
  ".waka-principles-spark",
  ".waka-corner",
  ".jar-char-bubble-more",
  ".jar-char-line-go",
  ".waka-days-find-open",
  ".waka-dock-tool",
  ".jar-note-actions-trigger",
  ".chat-past",
  ".waka-held-open",
  ".jar-principle-actions button",
  ".jar-principle-quiet",
  ".waka-settings-edit",
  ".waka-settings-foot-word",
  ".onb-quiet",
  ".waka-bl-mode-btn",
  ".waka-bl-save-btn",
  ".waka-bl-open-btn",
  ".waka-bl-copy",
  ".waka-bl-pager-btn",
  ...PEBBLE_CARDS,
] as const;

export type PebbleGround = "bar" | "ink" | "night";

const SELECTOR = PEBBLES.join(", ");
const CARDS = PEBBLE_CARDS.join(", ");
/** How far a finger may travel and still be pressing, not scrolling. */
const SLOP = 8;
/** How long a still finger rests before the pebble answers it. */
const HOLD_MS = 60;
const flip = (value: string | undefined) => (value === "a" ? "b" : "a");
/** The last spring each pebble played, kept apart from the attribute,
    which a press clears so the squish is not held by the spring's fill. */
const lastSpring = new WeakMap<HTMLElement, string>();

/** What ground a pebble sits on, which decides what its light is. */
export function groundOf(pebble: Element): PebbleGround {
  if (pebble.closest(".waka-home-bar")) return "bar";
  /* A line's saves hang from the bubble but lie on the night. */
  if (pebble.matches(".waka-line-save")) return "night";
  if (pebble.closest(".jar-char-bubble-body")) return "ink";
  /* A tab's press is 44px and its ring 30, so a bloom stood past the ring
     and was cut flat (founder, 2026-12-28). Its word lights, as a bar's does. */
  if (pebble.matches(BARE)) return "bar";
  return "night";
}

function pebbleAt(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const pebble = target.closest<HTMLElement>(SELECTOR);
  if (!pebble || (pebble as HTMLButtonElement).disabled) return null;
  return pebble;
}

function press(pebble: HTMLElement, x: string, y: string) {
  pebble.dataset.pebble = groundOf(pebble);
  if (pebble.matches(CARDS)) pebble.dataset.wide = "";
  pebble.style.setProperty("--press-x", x);
  pebble.style.setProperty("--press-y", y);
  pebble.dataset.pressed = "";
  delete pebble.dataset.sprung;
  delete pebble.dataset.bloomed;
  if (!pebble.matches(WORDS)) pebble.dataset.bloom = flip(pebble.dataset.bloom);
}

function release(pebble: HTMLElement) {
  if (!("pressed" in pebble.dataset)) return;
  delete pebble.dataset.pressed;
  if ("bloomed" in pebble.dataset) { delete pebble.dataset.bloomed; delete pebble.dataset.bloom; }
  /* nothing springs under reduced motion */
  if (prefersStillness()) return;
  const next = flip(lastSpring.get(pebble));
  lastSpring.set(pebble, next);
  pebble.dataset.sprung = next;
}

/** Installs the one listener. Returns its removal, for tests. */
export function installPebbles(root: Document = document): () => void {
  const view = root.defaultView ?? window;
  let held: { pebble: HTMLElement; id: number; x: number; y: number; at: [string, string]; timer: number; shown: boolean } | null = null;
  const show = () => {
    if (!held || held.shown) return;
    held.shown = true;
    press(held.pebble, held.at[0], held.at[1]);
  };
  /** Lets go without a spring: it was not a press after all. */
  const drop = () => {
    if (!held) return;
    view.clearTimeout(held.timer);
    if (held.shown) {
      delete held.pebble.dataset.pressed;
      delete held.pebble.dataset.bloom;
      delete held.pebble.dataset.bloomed;
    }
    held = null;
  };
  const down = (event: PointerEvent) => {
    if (event.isPrimary === false) return;
    /* a new primary press: whatever was held before is stale */
    drop();
    if (event.button !== 0) return;
    const pebble = pebbleAt(event.target);
    if (!pebble) return;
    const box = pebble.getBoundingClientRect();
    const x = box.width ? `${(((event.clientX - box.left) / box.width) * 100).toFixed(1)}%` : "50%";
    const y = box.height ? `${(((event.clientY - box.top) / box.height) * 100).toFixed(1)}%` : "50%";
    held = { pebble, id: event.pointerId, x: event.clientX, y: event.clientY, at: [x, y], timer: 0, shown: false };
    held.timer = view.setTimeout(show, HOLD_MS);
  };
  const move = (event: PointerEvent) => {
    if (!held || event.pointerId !== held.id) return;
    if (Math.hypot(event.clientX - held.x, event.clientY - held.y) > SLOP) drop();
  };
  const up = (event: PointerEvent) => {
    if (!held || event.pointerId !== held.id) return;
    view.clearTimeout(held.timer);
    show();
    release(held.pebble);
    held = null;
  };
  const lost = (event: PointerEvent) => { if (held && event.pointerId === held.id) drop(); };
  /* Only a scroll of something the pebble sits in moves it from under the
     finger; a list scrolling elsewhere does not. */
  const scroll = (event: Event) => {
    if (!held) return;
    const target = event.target;
    if (target === root || target === view || (target instanceof Node && target.contains(held.pebble))) drop();
  };
  /* Capture sees every element's blur too; only the WINDOW losing focus
     takes the press away (code review, 2026-11-29). */
  const away = (event: Event) => { if (event.target === view || !(event.target instanceof Node)) drop(); };
  /* The light and the spring are attributes only while they play: once
     each has ended it comes off, so the control has its own background
     and animation back. */
  const ended = (event: AnimationEvent) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !("pebble" in target.dataset)) return;
    const name = event.animationName;
    if (/^waka-pebble-(?:bloom|glow)/.test(name)) {
      /* still held: it comes off on the release instead */
      if ("pressed" in target.dataset) target.dataset.bloomed = "";
      else delete target.dataset.bloom;
    }
    if (/^waka-pebble-spring/.test(name)) delete target.dataset.sprung;
  };
  const hidden = () => { if (root.visibilityState === "hidden") drop(); };
  const key = (event: KeyboardEvent) => {
    if (event.repeat || (event.key !== "Enter" && event.key !== " ")) return;
    const pebble = pebbleAt(event.target);
    if (!pebble) return;
    press(pebble, "50%", "50%");
    view.setTimeout(() => release(pebble), 90);
  };
  const listeners: Array<[EventTarget, string, EventListener]> = [
    [root, "pointerdown", down as EventListener],
    [root, "pointermove", move as EventListener],
    [root, "pointerup", up as EventListener],
    [root, "pointercancel", lost as EventListener],
    [root, "lostpointercapture", lost as EventListener],
    [root, "scroll", scroll],
    [root, "keydown", key as EventListener],
    [root, "animationend", ended as EventListener],
    [root, "visibilitychange", hidden],
    [view, "blur", away],
  ];
  for (const [target, type, fn] of listeners) target.addEventListener(type, fn, { capture: true, passive: true });
  return () => {
    drop();
    for (const [target, type, fn] of listeners) target.removeEventListener(type, fn, { capture: true });
  };
}
