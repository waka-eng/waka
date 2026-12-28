// @vitest-environment jsdom
/**
 * THE THING PRESSED BECOMES THE PLACE IT OPENS (`lib/carry`, 2026-12-28).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `document.startViewTransition`, which
 * jsdom does not have, by one that runs the callback and records what was
 * named before and after it, as a browser's two pictures would; and
 * `getBoundingClientRect`, because jsdom lays nothing out and a thing with no
 * size is rightly not carried; and `matchMedia`, to be the person who asked for
 * less motion. The module, its waiting and its naming run for
 * real. How it looks was filmed in Chromium, not here.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BACK_HOLD_MS, HOLD_MS, carryFromSave, carryToSave, lowerSheet, raiseSheet } from "../src/lib/carry";

const CLAIMS = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles/claims.css"), "utf8");

type Named = Record<string, string>;
const named = (): Named => Object.fromEntries([...document.querySelectorAll<HTMLElement>("*")]
  .filter(node => node.style.getPropertyValue("view-transition-name"))
  .map(node => [node.style.getPropertyValue("view-transition-name"), node.className]));

let pictures: Array<{ before: Named; after: Named }>;
let last: Promise<void>;
let reduced = false;
const CARD = `<button data-save="one"><span class="waka-list-lead">The kettle again</span></button>`;
const NOTE = `<article data-note="one"><textarea class="waka-note-page"></textarea></article>`;
const show = (html: string) => () => { document.body.innerHTML = html; };

function platform() {
  Object.assign(document, { startViewTransition: (run: () => Promise<void>) => {
    const one = { before: named(), after: {} as Named };
    pictures.push(one);
    const updateCallbackDone = Promise.resolve().then(run).then(() => { one.after = named(); });
    last = updateCallbackDone.then(() => new Promise<void>(next => { setTimeout(next, 0); }));
    return { updateCallbackDone, ready: updateCallbackDone, finished: updateCallbackDone, skipTransition: () => undefined };
  } });
}

beforeEach(() => {
  pictures = []; reduced = false;
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduced && query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ width: 100, height: 40, top: 10, left: 10, right: 110, bottom: 50, x: 10, y: 10, toJSON: () => ({}) });
});
afterEach(() => {
  delete (document as unknown as Record<string, unknown>).startViewTransition;
  document.body.innerHTML = ""; vi.restoreAllMocks(); vi.unstubAllGlobals();
});

describe("a save opened from a card", () => {
  it("simply opens where the platform cannot carry, once and at once", () => {
    const change = vi.fn();
    carryToSave("one", change);
    expect(change).toHaveBeenCalledTimes(1);
    expect(lowerSheet(document.body, "none", change)).toBe(false);
    expect(change).toHaveBeenCalledTimes(1);
  });

  it("simply opens for a person who asked for less motion", () => {
    platform(); reduced = true;
    const change = vi.fn();
    carryToSave("one", change); carryFromSave("one", change); raiseSheet(change, ".sheet");
    expect(change).toHaveBeenCalledTimes(3);
    expect(lowerSheet(document.body, "none", change)).toBe(false);
    expect(pictures).toHaveLength(0);
  });

  it("carries the card's words to the page's words, and the same back", async () => {
    platform();
    document.body.innerHTML = CARD;
    carryToSave("one", show(NOTE));
    await last;
    expect(pictures[0]).toEqual({ before: { "waka-words": "waka-list-lead" }, after: { "waka-words": "waka-note-page" } });
    expect(named()).toEqual({});
    carryFromSave("one", show(CARD));
    await last;
    expect(pictures[1]).toEqual({ before: { "waka-words": "waka-note-page" }, after: { "waka-words": "waka-list-lead" } });
    expect(named()).toEqual({});
  });

  it("another save's page is not taken for this one's", async () => {
    platform();
    document.body.innerHTML = CARD;
    carryToSave("one", show(NOTE.replace("one", "two")));
    await last;
    expect(pictures[0]!.after).toEqual({});
  });

  it("waits for the page's words, never past the hold", async () => {
    platform();
    document.body.innerHTML = CARD;
    const began = Date.now();
    carryToSave("one", show(`<article data-note="one"><p class="waka-note-loading"></p></article>`));
    await last;
    const took = Date.now() - began;
    expect(took).toBeGreaterThanOrEqual(HOLD_MS - 20);
    expect(document.querySelector("[data-note]")).not.toBeNull();
  });
});

describe("the way back", () => {
  const NOTE_PIC = `<article data-note="one"><button class="waka-note-picture-open"><img></button></article>`;
  const CARD_PIC = `<button data-save="one"><span class="waka-saved-photo"></span></button>`;
  it("never waits for a picture the list is asking for again, and carries nothing into its empty frame", async () => {
    platform();
    document.body.innerHTML = NOTE_PIC;
    const began = Date.now();
    carryFromSave("one", show(CARD_PIC));
    await last;
    expect(Date.now() - began).toBeLessThan(HOLD_MS);
    expect(BACK_HOLD_MS).toBeLessThan(HOLD_MS / 2);
    expect(pictures[0]).toEqual({ before: { "waka-picture": "waka-note-picture-open" }, after: {} });
  });
});

describe("the saves put away", () => {
  it("go back into what opened them with home already under them", async () => {
    platform();
    document.body.innerHTML = `<div class="sheet"></div>`;
    const card = document.querySelector<HTMLElement>(".sheet")!;
    expect(lowerSheet(card, "translate(1px, 2px) scale(0.1)", () => { card.remove(); })).toBe(true);
    expect(document.documentElement.style.getPropertyValue("--sheet-home")).toContain("scale(0.1)");
    await last;
    expect(pictures[0]!.before).toEqual({ "waka-sheet": "sheet" });
    expect(card.isConnected).toBe(false);
    expect(document.documentElement.style.getPropertyValue("--sheet-home")).toBe("");
  });
});

describe("a phone on its side (844x390)", () => {
  /* 2026-12-28: beside what it holds as well as what it asks, and on every
     page that stands on this skeleton, not on Principles' question alone. */
  it("stands WAKA beside what it says and holds, whole, on Principles, its waiting and the week", () => {
    const at = CLAIMS.indexOf(".waka-principles:has(> .waka-held-hero), .waka-ground:has(> .waka-ground-hero), .waka-week-hero {");
    expect(at).toBeGreaterThan(0);
    const block = CLAIMS.slice(CLAIMS.lastIndexOf("@media", at), CLAIMS.indexOf("\n}\n", at));
    expect(block).toMatch(/^@media \(max-height: 500px\) and \(min-width: 600px\) \{/);
    expect(block).toMatch(/display: grid; grid-template-columns: auto minmax\(0, 1fr\)/);
    expect(block).toMatch(/> \.waka-ground-being\.waka-ground-being \{ grid-column: 1; grid-row: 1;/);
    expect(block).toMatch(/> \.waka-ground-bubble\.waka-ground-bubble \{ grid-column: 2; grid-row: 1;/);
  });
});
