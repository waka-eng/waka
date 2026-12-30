/**
 * THE HELLO STANDS IN FRONT WHILE THE APP COMES IN BEHIND IT (2026-12-29).
 *
 * `first-hello.tsx` draws the first screen by itself, with the very components
 * the app draws it with, and the app is mounted unseen under it as it lands. The
 * press on the hello is the one moment they change places: the app puts up the
 * page that was asked for and, in that same frame, the hello is taken away
 * (`letIn`). Nothing moves until the person has moved it.
 */
import { useSyncExternalStore } from "react";

import { answeredNow } from "./press-origin";

/** What was pressed on the hello: Begin, or the sign-in line. */
export type Way = "account" | "sign-in";

/** What the document's line of script leaves for the hello (`pages-ahead.ts`). */
export interface HelloAhead {
  /** The hello's own sheet is here; false when it could not be had. */
  dressed: Promise<boolean>;
  /** The app's own, which can wait (`lib/dress.ts`). */
  sheets: string[];
  /** What is cut from that for the page a press opens. */
  door: string;
  /** Asks for that page's files, before the hello is drawn. */
  ahead: () => void;
  /** Asks for the typeface's files, once nothing else wants the line. */
  faces: () => void;
}
/** And for an invitation opened where nobody is known: the app's sheets, which can wait, and what is cut from them for it (`start.ts`). */
export interface InvitedAhead { sheets: string[]; door: string; /** The typeface's files, once the invitation can be pressed. */ faces: () => void }
declare global { interface Window { __wakaHello?: HelloAhead; __wakaInvited?: InvitedAhead } }

const HELLO = "hello";
let standing = false;
let way: Way | null = null;
let gone: () => void = () => undefined;
const listeners = new Set<() => void>();
const say = () => { for (const one of [...listeners]) one(); };

/** The hello's own place, over an app that is there and cannot be seen or reached. */
export function standInFront(): HTMLElement {
  const root = document.getElementById("root")!, host = document.createElement("div");
  host.id = HELLO;
  root.before(host);
  root.dataset.behind = "";
  /* Where motion is reduced everything has a transition a hundredth of a
     millisecond long, and the app would be one empty frame late. */
  root.style.setProperty("transition", "none", "important");
  root.inert = true;
  standing = true;
  return host;
}
/** Told when the hello has been taken away. */
export function whenGone(then: () => void): void { gone = then; }

let page: Promise<unknown> = Promise.resolve();
/** What the page a press opens is made of; everything the app only wants later waits for it. */
export function firstThisPage(coming: Promise<unknown>): void { page = coming.catch(() => undefined); }

let drawn: () => void = () => undefined;
/** An invitation that never says anything holds the rest back no longer than this. */
const INVITATION_MS = 15_000;
/** The app's sheet and the typeface leave once the invitation can be pressed: on a hall's
    line they went in front of its own words (five phones on one megabit, 2026-12-30). */
export function firstTheInvitation(coming: Promise<unknown>): void {
  firstThisPage(new Promise<void>((done) => { drawn = done; setTimeout(done, INVITATION_MS); coming.catch(() => done()); }).then(() => window.__wakaInvited?.faces()));
}
/** The invitation says something. */
export const invitationDrawn = (): void => drawn();
export const pageIsHere = (): Promise<unknown> => page;
export const helloStands = (): boolean => standing;

export function goThrough(next: Way): void { way = next; say(); }
/** The way that was pressed, for as long as the hello still stands. */
export function useWayThrough(): Way | null {
  return useSyncExternalStore((one) => { listeners.add(one); return () => { listeners.delete(one); }; }, () => (standing ? way : null));
}

/** The app is what is seen now. Called in the commit that draws what was asked for. */
export function letIn(): void {
  if (!standing) return;
  standing = false;
  if (way) answeredNow();
  const root = document.getElementById("root"), host = document.getElementById(HELLO);
  if (root && host) breatheAsOne(host, root);
  host?.remove();
  if (root) { delete root.dataset.behind; root.inert = false; }
  /* Not inside the app's own commit: this ends another tree. */
  setTimeout(() => { root?.style.removeProperty("transition"); gone(); say(); }, 100);
}

/** The creature is mid-breath: the one that takes its place goes on from there. */
function breatheAsOne(from: HTMLElement, to: HTMLElement): void {
  if (typeof document.getAnimations !== "function") return;
  const named = (one: Animation) => {
    const effect = one.effect as KeyframeEffect | null, node = effect?.target;
    return node ? { node, key: `${node.getAttribute("class") ?? node.tagName}|${effect.pseudoElement ?? ""}|${(one as CSSAnimation).animationName ?? ""}` } : null;
  };
  const at = new Map<string, CSSNumberish | null>(), all = document.getAnimations();
  for (const one of all) { const is = named(one); if (is && from.contains(is.node) && is.node.closest(".onb-lead")) at.set(is.key, one.currentTime); }
  for (const one of all) { const is = named(one); if (is && to.contains(is.node) && at.has(is.key)) one.currentTime = at.get(is.key)!; }
}
