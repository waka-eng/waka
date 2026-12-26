// @vitest-environment jsdom
/**
 * IS A KEYBOARD UP (founder's iPhone, 2026-12-26: "what im typing is not
 * visible"). Safari keeps `innerHeight` while its keyboard is up; Chrome on
 * an iPhone shrinks it with the keyboard, so comparing the two said no.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The window's and the visual
 * viewport's sizes are set by hand, because jsdom has no keyboard; the rule
 * itself is real.
 */
import { afterEach, beforeEach, expect, it } from "vitest";
import { keyboardUp } from "../src/lib/use-page-follows-keyboard";

const size = (width: number, height: number) => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
};
const view = (height: number, scale = 1) => ({ height, scale, offsetTop: 0 }) as VisualViewport;
let field: HTMLTextAreaElement;
beforeEach(() => { size(1, 1); keyboardUp(view(1)); field = document.body.appendChild(document.createElement("textarea")); field.focus(); });
afterEach(() => field.remove());

it("Safari: the window keeps its height, the viewport loses the keyboard's", () => {
  size(390, 750);
  expect(keyboardUp(view(750))).toBe(false);
  expect(keyboardUp(view(420))).toBe(true);
});
it("Chrome on an iPhone: both shrink together, and it is still a keyboard", () => {
  size(390, 750);
  expect(keyboardUp(view(750))).toBe(false);
  size(390, 420);
  expect(keyboardUp(view(420))).toBe(true);
  size(390, 750);
  expect(keyboardUp(view(750))).toBe(false);
});
it("not a turned phone, a pinch, an address bar, or a page with no field in focus", () => {
  size(390, 750); keyboardUp(view(750));
  size(750, 390);
  expect(keyboardUp(view(390))).toBe(false);
  size(390, 750);
  expect(keyboardUp(view(375, 2))).toBe(false);
  expect(keyboardUp(view(690))).toBe(false);
  field.blur();
  expect(keyboardUp(view(420))).toBe(false);
});
