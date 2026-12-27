/**
 * TWO MEASURES ON A DESK: 560 AND 1040 (decision 1, 2026-12-27).
 *
 * The saves list had a width of its own (920, and 1120 past 1600). A page
 * with more than one column takes `--wide`; a page with one column stays on
 * the bar's 560. These cases read the stylesheets so a third width cannot
 * come back to the saves without one of them failing.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the shipped CSS.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const read = (name: string) => readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles", name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const system = read("system.css"), claims = read("claims.css");

it("names the wide measure once, at 1040", () => {
  expect([...system.matchAll(/--wide:\s*([^;]+);/g)].map((hit) => hit[1]!.trim())).toEqual(["1040px"]);
});

it("gives the saves list the wide measure at every desk width, and Trash the bar's column", () => {
  const set = [...claims.matchAll(/([^{}]*)\{[^{}]*--days-column:\s*([^;]+);/g)].map((hit) => [hit[1]!.trim().split("\n").pop()!.trim(), hit[2]!.trim()]);
  expect(set).toEqual([
    [".waka-over.waka-days-card", "var(--wide)"],
    [".waka-over.waka-days-card:has(> .waka-days-shelf-head)", "var(--bar-width)"],
  ]);
});
