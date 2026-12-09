/**
 * YOUR DAYS LIGHT UP OUTSIDE THE WORLD (design audit, 2026-12-06).
 *
 * `/days` showed every date as the same grey ring with twenty saves on the
 * day: the dot was a browser button (its 2px outset border was all that was
 * drawn), and its light was `--jar-live`, which only `.jar` and two other
 * pages named, so every colour mixed with it was invalid off the home. jsdom
 * computes neither, so this reads the sheets: the world's light has a value
 * on every page, and the dot is a dot.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; it reads two stylesheets.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const STYLES = resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles");
const sheet = (file: string) => readFileSync(resolve(STYLES, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/** Every declaration block whose whole selector matches this pattern,
    joined: a sheet may write the same selector more than once. */
const block = (css: string, selector: string) => [...css.matchAll(new RegExp(`(?:^|\\})\\s*${selector}\\s*\\{([^}]*)\\}`, "g"))].map(hit => hit[1]).join("\n");

it("names the world's light on every page, not only inside the home", () => {
  /* Read from the raw sheet: the token block opens at `:root, body {` and
     the light must be declared before that block closes. */
  const raw = readFileSync(resolve(STYLES, "chrome.css"), "utf8");
  const opens = raw.search(/:root,\s*body\s*\{/);
  const named = raw.indexOf("--jar-live: var(--moon-warm);", opens);
  expect(opens, "the token block").toBeGreaterThan(-1);
  expect(named, "a page outside `.jar` spends `--jar-live` and gets nothing").toBeGreaterThan(opens);
  expect(raw.slice(opens, named).replace(/\/\*[\s\S]*?\*\//g, ""), "declared after the token block closed").not.toContain("}");
});

it("draws a date as a dot, not as the browser's button", () => {
  const dot = block(sheet("claims.css"), "\\.waka-day");
  expect(dot).toMatch(/appearance:\s*none/);
  expect(dot).toMatch(/border:\s*0/);
  expect(dot).toMatch(/padding:\s*0/);
});
