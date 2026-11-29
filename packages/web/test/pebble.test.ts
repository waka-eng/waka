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

import { installPebbles, PEBBLES } from "../src/lib/pebble";

const MATERIAL = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles/material.css"), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "");

let remove: () => void;
beforeEach(() => { vi.useFakeTimers(); remove = installPebbles(document); });
afterEach(() => { remove(); document.body.innerHTML = ""; vi.useRealTimers(); });

const pointer = (type: string, target: Element) =>
  target.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { button: 0, clientX: 0, clientY: 0 }));

describe("the pebble", () => {
  it("is the same list in the stylesheet and the listener", () => {
    const list = `:is(${PEBBLES.join(", ")})`;
    expect(MATERIAL).toContain(`${list}[data-pressed]`);
    expect(MATERIAL).toContain(`${list}[data-sprung="a"]`);
    expect(MATERIAL).toContain(`${list}[data-bloom="a"]::after`);
  });

  it("squishes on a press, blooms where the finger is, and springs on release", () => {
    document.body.innerHTML = `<button class="waka-home-bar-chat"><svg></svg></button>`;
    const chat = document.querySelector("button")!;
    pointer("pointerdown", chat.querySelector("svg")!);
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

  it("never fills: no pebble state paints a background", () => {
    for (const rule of MATERIAL.matchAll(/\[data-(?:pressed|sprung|bloom)[^\]]*\](?!::after)[^{]*\{([^}]*)\}/g)) {
      expect(rule[1], rule[0]).not.toMatch(/(?<![-\w])background(-color)?\s*:/);
    }
  });

  it("stands still under reduced motion: no squish, no spring, the bloom only fades", () => {
    const reduced = MATERIAL.slice(MATERIAL.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toMatch(/\[data-pressed\], \[data-sprung\]\) \{ scale: none; animation: none; \}/);
    expect(reduced).toContain("animation: waka-pebble-glow");
  });
});
