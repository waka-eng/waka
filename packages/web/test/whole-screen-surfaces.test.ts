/**
 * A WHOLE-SCREEN SURFACE REACHES THE FOOT, AND KEEPS THE WAY BACK CLEAR
 * (design audit, 2026-12-06).
 *
 * Every surface is capped at 100dvh less 48px (`[data-jar-surface]`,
 * home.css), right for a card and wrong for a page pinned to all four edges:
 * the review's whole-screen reader and an introduction's chat stopped 48px
 * short, a band of the world showing under them. And the reader kept only
 * 28px at its foot, so the way back (`.waka-surface-foot`, fixed on the
 * bar's line) sat over "Not really". This reads every `DialogSurface`'s
 * classes out of the components and holds both, so a page added later
 * cannot miss either.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; it reads the components'
 * source and the stylesheets.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../src");
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
  .flatMap(entry => entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]);
const styles = files(join(SRC, "styles")).filter(file => file.endsWith(".css"))
  .map(file => readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")).join("\n");

/** Every class a `DialogSurface` is given, written as a plain string. */
const surfaceClasses = [...new Set(files(SRC).filter(file => file.endsWith(".tsx"))
  .flatMap(file => [...readFileSync(file, "utf8").matchAll(/<DialogSurface[^>]*?className="([^"]+)"/g)])
  .flatMap(hit => hit[1]!.split(/\s+/).filter(Boolean)))];

/** The declarations of every rule written for this class alone. */
const own = (name: string) => [...styles.matchAll(new RegExp(`(?:^|\\})\\s*\\.${name}\\s*\\{([^}]*)\\}`, "g"))].map(hit => hit[1]!).join(";");

it("finds the surfaces it is about", () => {
  expect(surfaceClasses).toEqual(expect.arrayContaining(["waka-review-reader", "waka-intro-chat"]));
});

it("lifts the card's height cap off every surface pinned to all four edges", () => {
  const whole = surfaceClasses.filter(name => {
    const rule = own(name);
    return /position:\s*fixed/.test(rule) && /inset:\s*0\s*[;}]?/.test(rule);
  });
  expect(whole.length).toBeGreaterThan(0);
  expect(whole.filter(name => !/max-height:\s*none/.test(own(name)))).toEqual([]);
});

it("keeps the way back's room at the end of any surface that carries it", () => {
  expect(styles).toMatch(/\[data-jar-surface\]:has\(\.waka-surface-foot\)[^{]*\{[^}]*padding-bottom:\s*calc\(var\(--bar-bottom\)\s*\+\s*var\(--bar-height\)/);
});
