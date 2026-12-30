/**
 * THE WEEK PAGE AND THE ORGANIZER'S PAGE, AS LAID OUT (2026-12-28;
 * docs/six-laws.md, Law 5, "ONE TALK IS THE PAGE").
 *
 * What the pictures at 390 by 844 showed, held as the declarations that fix
 * it: the asking bubble held only a press (it stands under WAKA since 2026-12-30); what is written in had no edge; the bar held an unseen
 * circle and leaned left; and the organizer's page hid all it could not fit,
 * with its words running through the way back.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The stylesheet is read from disk.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const css = readFileSync(resolve(__dirname, "../src/styles/claims.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (selector: string) => css.split("}").map((part) => part.split("{")).filter(([head]) => head?.trim() === selector).map(([, body]) => body).join(";");

it("draws no bubble where there is only a press: with nothing said, the way to ask stands under WAKA alone", () => {
  expect(readFileSync(resolve(__dirname, "../src/components/WeekSaid.tsx"), "utf8")).toContain("hidden={!says}");
  expect(rule(".waka-ground-bubble[hidden]")).toContain("display: none");
});

it("gives the talk's note an edge, lit while it is written in, and stands its two acts side by side", () => {
  expect(rule(".waka-moment-note-paper")).toContain("box-shadow: var(--act-ring-rest)");
  expect(rule(".waka-moment-note-paper:focus-within")).toContain("box-shadow: var(--act-ring)");
  expect(rule(".waka-moment-note-row > .waka-public-choice")).toContain("margin-block: 0");
  expect(rule(".waka-moment-note-row > .waka-public-choice")).not.toMatch(/margin-(left|inline):[^;]*auto/);
});

it("puts the way back at the column's start and the save at its end, and holds no circle unseen", () => {
  expect(rule(".waka-home-bar--page > .waka-home-bar-row")).toContain("justify-content: space-between");
  expect(css).not.toMatch(/\.waka-home-bar--page [^{]*\{[^}]*visibility: hidden/);
});

it("lets the organizer's page scroll, and nothing on either page runs under the way back", () => {
  expect(rule(".waka-page.waka-console")).toContain("overflow-y: auto");
  for (const ground of [rule(".waka-console > .waka-surface-head .waka-surface-foot::before"), rule(".waka-cohort-week::after")])
    expect(ground).toContain("linear-gradient(to top, var(--bg) calc(100% - var(--sp-40)), transparent)");
  /* the foot's ground is only drawn on a page that says it scrolls (`useHeldGround`) */
  expect(readFileSync(resolve(__dirname, "../src/components/console/ConsoleFrame.tsx"), "utf8")).toContain("data-console data-held-scroller");
});

it("asks who sees a talk's line under its whole row, so its export mark is not pushed onto a line of its own", () => {
  expect(css).toMatch(/@media \(min-width: 640px\) \{\s*\.waka-moment-note-row > \.waka-public-choice-ask \{ order: 1; \}/);
});
