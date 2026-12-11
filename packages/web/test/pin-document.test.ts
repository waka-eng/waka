// @vitest-environment jsdom
/**
 * THE MAIN SCREEN AND THE PRINCIPLES PAGE NEVER SCROLL (founder, 2026-12-11:
 * "it scrolls down weirdly when coming to home from chat or from
 * inspirations"; "just dont make the main screen and principles page
 * scrollable no matter what").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `scrollTo`: jsdom does not lay
 * out or scroll, so the stub moves `window.scrollY` the way a browser would,
 * and records the calls. The stylesheet rule is read as source, because jsdom
 * does not apply `overflow` either; the claim is that the rule exists for the
 * class the hook sets.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pinDocumentScroll, STILL_CLASS } from "../src/lib/pin-document";

function scrollTo(y: number) {
  Object.defineProperty(window, "scrollY", { configurable: true, value: y });
}
afterEach(() => { vi.unstubAllGlobals(); scrollTo(0); });
const stubScroll = () => { const fn = vi.fn((_x: number, y: number) => scrollTo(y)); vi.stubGlobal("scrollTo", fn); return fn; };

describe("the world's document never scrolls", () => {
  it("is locked while the world is mounted, and unlocked after", () => {
    stubScroll();
    const off = pinDocumentScroll();
    expect(document.documentElement.classList.contains(STILL_CLASS)).toBe(true);
    off();
    expect(document.documentElement.classList.contains(STILL_CLASS)).toBe(false);
  });

  it("puts back an offset it arrived with, and one that appears later, even while typing", () => {
    const calls = stubScroll();
    scrollTo(88); /* the bars' height, left by a page the person came home from */
    const off = pinDocumentScroll();
    expect(window.scrollY, "home opened on a scrolled document").toBe(0);
    const field = document.createElement("textarea");
    document.body.appendChild(field);
    field.focus();
    scrollTo(40);
    window.dispatchEvent(new Event("scroll"));
    expect(window.scrollY, "the document moved under the world").toBe(0);
    expect(calls).toHaveBeenCalledTimes(2);
    off();
    scrollTo(30);
    window.dispatchEvent(new Event("scroll"));
    expect(window.scrollY, "the lock outlived the world").toBe(30);
    field.remove();
  });

  it("takes away the document's overflow and overscroll for that class", () => {
    const css = readFileSync(resolve(__dirname, "../src/styles/global.css"), "utf8");
    const rule = css.match(new RegExp(`html\\.${STILL_CLASS}[^{]*\\{([^}]*)\\}`));
    expect(rule, "no rule holds the document still").not.toBeNull();
    expect(rule![1]).toMatch(/overflow:\s*hidden/);
    expect(rule![1]).toMatch(/overscroll-behavior:\s*none/);
  });

  it("is mounted by the world", () => {
    const home = readFileSync(resolve(__dirname, "../src/pages/Home.tsx"), "utf8");
    expect(home).toMatch(/useLayoutEffect\(\(\) => pinDocumentScroll\(\), \[\]\)/);
  });
});
