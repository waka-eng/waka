// @vitest-environment jsdom
/**
 * A PRESS ON A PEBBLE ANSWERS IN LIGHT AND A SPRING (design "WAKA dreamy
 * pass", b).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The one document listener is
 * installed for real and real pointer and key events are dispatched; the
 * stylesheet is read as text, because the claim is that it draws the same
 * list the listener marks.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { groundOf, installPebbles, PEBBLES } from "../src/lib/pebble";

const MATERIAL = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles/material.css"), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "");

let remove: () => void;
beforeEach(() => { vi.useFakeTimers(); remove = installPebbles(document); });
afterEach(() => { remove(); document.body.innerHTML = ""; vi.useRealTimers(); });

const pointer = (type: string, target: Element, at: { x?: number; y?: number; id?: number; primary?: boolean } = {}) =>
  target.dispatchEvent(Object.assign(new Event(type, { bubbles: true }),
    { button: 0, clientX: at.x ?? 0, clientY: at.y ?? 0, pointerId: at.id ?? 1, isPrimary: at.primary ?? true }));

describe("the pebble", () => {
  it("is one list: the stylesheet keys on the attributes the listener sets, never a copy", () => {
    for (const selector of PEBBLES) expect(MATERIAL, `material.css names ${selector}`).not.toContain(`${selector}[data-`);
    expect(MATERIAL).not.toMatch(/\[data-(?:pressed|bloom|sprung)[^\]]*\][^{]*::(?:before|after)/);
    for (const state of ["[data-pressed]", "[data-bloom=\"a\"]", "[data-sprung=\"a\"]"]) expect(MATERIAL).toContain(state);
  });

  it("names each pebble by its ground", () => {
    document.body.innerHTML = `<div class="waka-home-bar"><button class="waka-home-bar-door">x</button></div>`
      + `<span class="jar-char-bubble-body"><button class="jar-char-bubble-act">Why?</button></span><button class="waka-tab">All</button>`;
    const [door, act, tab] = [...document.querySelectorAll("button")];
    expect(groundOf(door!)).toBe("bar");
    expect(groundOf(act!)).toBe("ink");
    /* 2026-12-28: a tag lights its word and draws nothing behind it. */
    expect(groundOf(tab!)).toBe("bar");
    pointer("pointerdown", door!); pointer("pointerup", door!);
    expect(door!.dataset.pebble).toBe("bar");
  });

  it("squishes on a press, blooms where the finger is, and springs on release", () => {
    document.body.innerHTML = `<button class="waka-home-bar-round waka-home-bar-chat"><svg></svg></button>`;
    const chat = document.querySelector("button")!;
    pointer("pointerdown", chat.querySelector("svg")!);
    vi.advanceTimersByTime(60);
    expect("pressed" in chat.dataset).toBe(true);
    expect(chat.dataset.bloom).toBe("a");
    expect(chat.style.getPropertyValue("--press-x")).toBeTruthy();
    pointer("pointerup", document.body);
    expect("pressed" in chat.dataset).toBe(false);
    expect(chat.dataset.sprung).toBe("a");
    /* a second press restarts both motions */
    pointer("pointerdown", chat);
    pointer("pointerup", chat);
    expect(chat.dataset.bloom).toBe("b");
    expect(chat.dataset.sprung).toBe("b");
  });

  it("a finger that travels, or a scroll, was not a press", () => {
    document.body.innerHTML = `<button class="waka-tab">All</button>`;
    const tab = document.querySelector("button")!;
    pointer("pointerdown", tab, { x: 0, y: 0 });
    vi.advanceTimersByTime(60);
    pointer("pointermove", tab, { x: 0, y: 12 });
    expect("pressed" in tab.dataset).toBe(false);
    pointer("pointerup", tab, { x: 0, y: 12 });
    expect(tab.dataset.sprung).toBeUndefined();
    pointer("pointerdown", tab);
    document.dispatchEvent(new Event("scroll"));
    pointer("pointerup", tab);
    expect(tab.dataset.sprung).toBeUndefined();
  });

  it("a scroll somewhere else does not cancel it; losing the window or the pointer does", () => {
    document.body.innerHTML = `<div class="list"></div><button class="waka-tab">All</button>`;
    const list = document.querySelector(".list")!;
    const tab = document.querySelector("button")!;
    pointer("pointerdown", tab);
    list.dispatchEvent(new Event("scroll"));
    pointer("pointerup", tab);
    expect(tab.dataset.sprung).toBe("a");
    pointer("pointerdown", tab);
    vi.advanceTimersByTime(60);
    window.dispatchEvent(new Event("blur"));
    expect("pressed" in tab.dataset).toBe(false);
    pointer("pointerdown", tab);
    vi.advanceTimersByTime(60);
    pointer("lostpointercapture", tab);
    expect("pressed" in tab.dataset).toBe(false);
  });

  it("an element's blur does not take the press away; the window's does", () => {
    document.body.innerHTML = `<input class="field"><button class="waka-tab">All</button>`;
    const field = document.querySelector("input")!;
    const tab = document.querySelector("button")!;
    pointer("pointerdown", tab);
    vi.advanceTimersByTime(60);
    field.dispatchEvent(new FocusEvent("blur"));
    expect("pressed" in tab.dataset).toBe(true);
    window.dispatchEvent(new Event("blur"));
    expect("pressed" in tab.dataset).toBe(false);
  });

  it("takes its light and spring off once they have played, so the control has its own back", () => {
    document.body.innerHTML = `<button class="waka-tab">All</button>`;
    const tab = document.querySelector("button")!;
    const ended = (animationName: string) => {
      const event = new Event("animationend", { bubbles: true });
      Object.assign(event, { animationName });
      tab.dispatchEvent(event);
    };
    pointer("pointerdown", tab);
    pointer("pointerup", tab);
    expect(tab.dataset.bloom).toBe("a");
    expect(tab.dataset.sprung).toBe("a");
    ended("waka-pebble-spring-a");
    expect(tab.dataset.sprung).toBeUndefined();
    ended("waka-pebble-bloom-a");
    expect(tab.dataset.bloom).toBeUndefined();
    /* held past its bloom: it comes off on the release */
    pointer("pointerdown", tab);
    vi.advanceTimersByTime(60);
    /* the light was off, so this press starts it afresh */
    expect(tab.dataset.bloom).toBe("a");
    ended("waka-pebble-bloom-a");
    expect(tab.dataset.bloom).toBe("a");
    pointer("pointerup", tab);
    expect(tab.dataset.bloom).toBeUndefined();
    expect(tab.dataset.sprung).toBe("b");
  });

  it("a new press drops one that was never let go", () => {
    document.body.innerHTML = `<button class="waka-tab">A</button><button class="waka-tab">B</button>`;
    const [a, b] = [...document.querySelectorAll("button")];
    pointer("pointerdown", a!, { id: 1 });
    vi.advanceTimersByTime(60);
    pointer("pointerdown", b!, { id: 2 });
    expect("pressed" in a!.dataset).toBe(false);
    vi.advanceTimersByTime(60);
    expect("pressed" in b!.dataset).toBe(true);
  });

  it("a quick tap still blooms and springs; a second finger is ignored", () => {
    document.body.innerHTML = `<button class="waka-tab">All</button><button class="waka-home-bar-round waka-home-bar-chat">x</button>`;
    const [tab, chat] = [...document.querySelectorAll("button")];
    pointer("pointerdown", tab!, { id: 1 });
    pointer("pointerdown", chat!, { id: 2, primary: false });
    pointer("pointerup", tab!, { id: 1 });
    expect(tab!.dataset.bloom).toBe("a");
    expect(tab!.dataset.sprung).toBe("a");
    expect(chat!.dataset.bloom).toBeUndefined();
  });

  it("leaves a control's own transition alone, and wins over the id-weighted back control", () => {
    expect(MATERIAL).toMatch(/:where\(\[data-pebble\]\) \{\s*transition:/);
    for (const m of MATERIAL.matchAll(/^(\[data-pebble[^{]*\[data-pressed\][^{]*)\{/gm)) expect(m[1], m[1]).toContain(":is(#pebble-weight, *)");
  });

  it("answers a keyboard press from its middle", () => {
    document.body.innerHTML = `<button class="jar-char-bubble-act">Why?</button>`;
    const act = document.querySelector("button")!;
    act.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(act.style.getPropertyValue("--press-x")).toBe("50%");
    vi.advanceTimersByTime(90);
    expect(act.dataset.sprung).toBe("a");
  });

  it("does not answer for a control that cannot be used, or one that is not a pebble", () => {
    document.body.innerHTML = `<button class="waka-home-bar-door" disabled>x</button><button class="other">y</button>`;
    const [door, other] = [...document.querySelectorAll("button")];
    pointer("pointerdown", door!);
    pointer("pointerdown", other!);
    expect(door!.dataset.bloom).toBeUndefined();
    expect(other!.dataset.bloom).toBeUndefined();
  });

  it("never fills: the bar's buttons light their glyph and words, nothing behind them", () => {
    for (const m of MATERIAL.matchAll(/([^{}]*\[data-pebble[^{}]*)\{([^}]*)\}/g)) {
      expect(m[2], m[1]).not.toMatch(/(?<![-\w])background(?:-color)?\s*:/);
      if (/bar/.test(m[1]!)) expect(m[2], m[1]).not.toMatch(/background/);
    }
    /* the bloom is drawn only on the night's and the ink's pebbles */
    for (const m of MATERIAL.matchAll(/([^{}]*)\{[^}]*background-image:[^}]*--bloom-r/g)) {
      expect(m[1]).toMatch(/\[data-pebble="(?:night|ink)"\]/);
    }
  });

  it("stands still under reduced motion: no squish, no spring, the bloom only fades", () => {
    const reduced = MATERIAL.slice(MATERIAL.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toMatch(/\[data-pebble\]:is\(\[data-pressed\], \[data-sprung\]\)[^{]*\{ scale: none; \}/);
    expect(reduced).toContain("animation: waka-pebble-glow");
  });

  /* 2026-12-28: held at 390x664, a save, a past chat, the star, the cog and
     every ⋯ changed nothing at all. */
  it("answers for every kind of thing that is pressed, and a wide one gives less", () => {
    const wide = ["waka-list-row", "waka-line-save", "waka-ground-save", "chat-save-card", "waka-settings-row"];
    const bare = ["waka-principles-spark", "waka-corner", "jar-note-actions-trigger", "chat-past", "waka-held-open", "waka-dock-tool"];
    document.body.innerHTML = [...wide, ...bare].map(name => `<button class="${name}">x</button>`).join("");
    for (const button of document.querySelectorAll("button")) {
      pointer("pointerdown", button);
      vi.advanceTimersByTime(60);
      expect("pressed" in button.dataset, button.className).toBe(true);
      expect("wide" in button.dataset, button.className).toBe(wide.includes(button.className));
      /* a glyph with nothing round it lights; no shape is drawn behind it */
      expect(button.dataset.pebble, button.className).toBe(wide.includes(button.className) ? "night" : "bar");
      pointer("pointerup", button);
    }
  });

  it("a line's save lies on the night though it hangs from the bubble; a card in the bubble is ink", () => {
    document.body.innerHTML = `<span class="jar-char-bubble-body"><button class="waka-line-save">x</button><button class="waka-ground-save">y</button></span>`;
    expect([...document.querySelectorAll("button")].map(groundOf)).toEqual(["night", "ink"]);
  });

  it("a sentence that opens gives under the finger with no light cut at its words; one that does not stays put", () => {
    document.body.innerHTML = `<span class="jar-char-bubble-body"><span class="jar-char-bubble-reading" data-opens="">opens</span><span class="jar-char-bubble-reading">says</span></span>`;
    const [opens, says] = [...document.querySelectorAll<HTMLElement>(".jar-char-bubble-reading")];
    for (const words of [opens!, says!]) { pointer("pointerdown", words); vi.advanceTimersByTime(60); }
    expect(says!.dataset.pebble).toBeUndefined();
    pointer("pointerup", says!);
    pointer("pointerdown", opens!); vi.advanceTimersByTime(60);
    expect("pressed" in opens!.dataset).toBe(true);
    expect(opens!.dataset.bloom).toBeUndefined();
  });
});
