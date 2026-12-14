/**
 * LATER IS A LINE OF ITS OWN (design audit, 2026-12-06).
 *
 * "Later" sat 20px under the round Chat about this, centred, and read as
 * that circle's caption. It stays under the answers (founder, 2026-11-29),
 * a clear step below them. jsdom lays nothing out, so this reads the sheet.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; it reads one stylesheet.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles/claims.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

it("keeps Later a step below the answers, not tucked under the Chat circle", () => {
  const rule = css.match(/(?:^|\})\s*\.jar-pick-later\s*\{([^}]*)\}/)?.[1] ?? "";
  expect(rule).toMatch(/margin:\s*var\(--sp-(2[4-9]|[3-9]\d)\)\s+auto\s+0/);
});
