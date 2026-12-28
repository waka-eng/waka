/**
 * ═══ THE THING PRESSED BECOMES THE PLACE IT OPENS (2026-12-28) ════════════
 *
 * Every save opened the same way: the place it was pressed in vanished in one
 * frame, the screen stood empty for 100 to 250ms (three lights in a corner
 * while the page was read), and the page cleared in from nothing. Coming back
 * did it again. The eye lost the one thing it had chosen, twice per save.
 *
 * Now the old place stays, with the pressed card lit, until the page is ready
 * (never longer than `HOLD_MS`); then the card's own words or picture travel
 * to where the page keeps them while the two places cross. Back is the same
 * way in reverse, to the card it was opened from.
 *
 * ONE WAY FOR EVERY DOOR. A card is found by the save it stands for, in any
 * of the marks the product's cards carry, so no surface has a copy of this.
 *
 * WHERE THE PLATFORM CANNOT (no `startViewTransition`: a WebView before iOS
 * 18, jsdom), or the person asked for less motion, the change simply runs.
 */
import { prefersStillness } from "./motion";

/** How long the old place may wait for the new one before it goes anyway. */
export const HOLD_MS = 280;
/** And on the way back: a list asks for its pictures again as it returns
    (MEASURED at 390x664: 260ms), and a press on "<" may not wait for that. */
export const BACK_HOLD_MS = 90;
const LOOK_MS = 12;

const idIs = (mark: string, id: string) => `[${mark}="${typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id}"]`;
const cardsOf = (id: string) => ["data-save", "data-ground-save", "data-linked-save"].map(mark => `${idIs(mark, id)}:not(${idIs("data-note", id)} *)`).join(", ");
const pageOf = (id: string) => document.querySelector<HTMLElement>(idIs("data-note", id));

function onScreen(node: Element | null | undefined): node is HTMLElement {
  if (!(node instanceof HTMLElement)) return false;
  const box = node.getBoundingClientRect();
  return box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < window.innerHeight && box.right > 0 && box.left < window.innerWidth;
}
const firstOnScreen = (nodes: Iterable<Element>) => { for (const node of nodes) if (onScreen(node)) return node; return null; };

/** What of a card and of its page is the same thing: its picture where both
    show one, else its words. */
type Same = { picture: HTMLElement | null; words: HTMLElement | null };
function sameIn(node: HTMLElement | null, pictures: string, words: string): Same {
  return { picture: node ? firstOnScreen(node.querySelectorAll(pictures)) : null, words: node ? firstOnScreen(node.querySelectorAll(words)) : null };
}
const inCard = (id: string) => sameIn(firstOnScreen(document.querySelectorAll(cardsOf(id))), ".waka-saved-photo", ".waka-list-lead, .jar-char-bubble-close-to-words");
const inPage = (id: string) => sameIn(pageOf(id), ".waka-note-picture-open", ".waka-note-page");

/** Its picture, where it has one, has come: an empty frame is not the picture. */
const drawn = (of: Element) => { const frame = of.querySelector(".waka-note-picture-open, .waka-saved-photo"), image = frame?.querySelector("img");
  return !frame || Boolean(image?.complete && image.naturalWidth); };

let running: ViewTransition | null = null;

/** The crossing is the arrival: the new place's own fade in would play a
    second one under it. Loops (three lights) are left alone, and `keep` is a
    thing whose own arrival is the point. */
function settleArrivals(keep?: string): void {
  for (const one of document.getAnimations?.() ?? []) {
    const end = one.effect?.getComputedTiming().endTime, on = (one.effect as KeyframeEffect | null)?.target;
    if (keep && on?.matches(keep)) continue;
    if (one.playState === "running" && typeof end === "number" && Number.isFinite(end)) one.finish();
  }
}

function cross(change: () => void, ready: () => boolean, before: Same, after: () => Same, keep?: string, hold = HOLD_MS): void {
  if (typeof document.startViewTransition !== "function" || prefersStillness() || document.visibilityState === "hidden") { change(); return; }
  running?.skipTransition();
  /* One of the two is carried, and which is known from where it starts: the
     picture where the card shows one. */
  const kind = before.picture ? "picture" : "words";
  const named: HTMLElement[] = [];
  const name = (node: HTMLElement) => { node.style.setProperty("view-transition-name", `waka-${kind}`); named.push(node); };
  const clear = () => { for (const node of named.splice(0)) node.style.removeProperty("view-transition-name"); };
  const from = before[kind];
  if (from) name(from);
  let ran = false;
  const transition = document.startViewTransition(async () => {
    ran = true;
    change();
    const until = Date.now() + hold;
    while (!ready() && Date.now() < until) await new Promise(next => window.setTimeout(next, LOOK_MS));
    clear();
    const to = after()[kind];
    if (from && to) name(to);
    settleArrivals(keep);
  });
  running = transition;
  /* A crossing the platform refused still has to make the change. */
  transition.updateCallbackDone.catch(() => { if (!ran) change(); });
  transition.ready.catch(() => undefined);
  void transition.finished.catch(() => undefined).then(() => { clear(); if (running === transition) running = null; });
}

/** A save opened from any card that stands for it. */
export function carryToSave(id: string, change: () => void): void {
  cross(change, () => { const page = pageOf(id); return Boolean(page && !page.querySelector(".waka-note-loading") && drawn(page)); }, inCard(id), () => inPage(id));
}

/** An open save put down, onto the card it was opened from when that shows. */
export function carryFromSave(id: string, change: () => void): void {
  cross(change, () => { const card = document.querySelector(cardsOf(id)); return !pageOf(id) && Boolean(card && drawn(card)); }, inPage(id), () => { const card = inCard(id); /* nothing travels into an empty frame */ return card.picture && !drawn(card.picture.parentElement ?? card.picture) ? { ...card, picture: null } : card; }, undefined, BACK_HOLD_MS);
}

/** The saves, raised out of the control that opened them: home stays until
    they are there, then they grow over it (`SavesOverlay` draws the growing). */
export function raiseSheet(change: () => void, sheet: string): void {
  const none = { picture: null, words: null };
  cross(change, () => Boolean(document.querySelector(sheet)), none, () => none, sheet);
}

/** And put away: home is there under them as they go back into it. Says
    whether the platform took it, so the caller can do it by hand. */
export function lowerSheet(card: HTMLElement, toward: string, change: () => void): boolean {
  if (typeof document.startViewTransition !== "function" || prefersStillness() || document.visibilityState === "hidden") return false;
  const root = document.documentElement;
  running?.skipTransition();
  root.style.setProperty("--sheet-home", toward);
  card.style.setProperty("view-transition-name", "waka-sheet");
  let ran = false;
  const go = () => { if (!ran) { ran = true; change(); } };
  const transition = document.startViewTransition(async () => {
    go();
    const until = Date.now() + HOLD_MS;
    while (card.isConnected && Date.now() < until) await new Promise(next => window.setTimeout(next, LOOK_MS));
    settleArrivals();
  });
  running = transition;
  transition.updateCallbackDone.catch(go);
  transition.ready.catch(() => undefined);
  void transition.finished.catch(() => undefined).then(() => {
    card.style.removeProperty("view-transition-name");
    if (running === transition) { running = null; root.style.removeProperty("--sheet-home"); }
  });
  return true;
}
