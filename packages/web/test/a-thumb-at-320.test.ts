/* THE SMALLEST PHONE HAS THE SAME THUMB (walked at 320, 2026-12-31): the picture
   and the microphone in home's bar were 36 wide there, the notepad's 저장 42, and
   the round buttons of the chats list stood out over a menu of one row.

   WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the stylesheet as shipped;
   jsdom lays nothing out, so the rules are held here. The boxes were measured in
   Chromium at 320, 360, 375 and 390, in both languages. */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const CSS = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles/claims.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/** Each `@media (max-width: N)` that a phone of `width` is under, with its rules. */
const phone = (width: number) => [...CSS.matchAll(/@media \(max-width: (\d+)px\) \{((?:[^{}]|\{[^{}]*\})*)\}/g)].filter(m => Number(m[1]) >= width).map(m => m[2]!).join("\n");

it("gives the picture and the microphone 44 on every phone there is, in both languages", () => {
  const widths = [...`${/^\.waka-home-bar-glyph \{[^}]*\}/m.exec(CSS)![0]}\n${phone(320)}`.matchAll(/\.waka-home-bar-glyph \{[^}]*?min-width: var\(--sp-(\d+)\)/g)].map(m => Number(m[1]));
  expect(widths.length).toBeGreaterThan(0);
  expect(Math.min(...widths), "a press narrower than a thumb").toBeGreaterThanOrEqual(44);
});
it("gives the notepad's Save 44 there", () => {
  expect(phone(320)).toMatch(/\.waka-compose-save\.waka-dock-tool \{ min-width: var\(--sp-44\)/);
});
it("raises a menu of one row over the round buttons behind it", () => {
  expect(CSS).toMatch(/\.jar-draft-menu > \.waka-add-row:only-child \{ min-height: calc\(var\(--sp-28\) \+ var\(--bar-height\)\)/);
});
