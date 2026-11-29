/**
 * ONE MATERIAL, AND IT IS NOT GRAINY (design "WAKA dreamy pass"; founder,
 * 2026-11-28: "the grainy feel looked a bit weird when implemented, so maybe
 * do more like bubbly but not like noisy gradient styles").
 *
 * The creature and its world keep their own film; no interface surface wears
 * a noise tile. The bar's buttons never fill. The creature's light fades to
 * nothing inside its own box. The surfaces the board names wear the shared
 * material rather than a fill of their own.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The stylesheets are read as
 * text, because the claim is about what they commit to.
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const STYLES = resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles");
const read = (name: string) => readFileSync(resolve(STYLES, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const SHEETS = readdirSync(STYLES).filter(name => name.endsWith(".css"));
const MATERIAL = read("material.css");
const rule = (selector: string) => {
  const at = MATERIAL.indexOf(`${selector} {`);
  expect(at, `${selector} has no rule in material.css`).toBeGreaterThanOrEqual(0);
  return MATERIAL.slice(at, MATERIAL.indexOf("}", at));
};

describe("no grain on the interface", () => {
  it("no sheet draws noise", () => {
    for (const sheet of SHEETS) expect(read(sheet), sheet).not.toMatch(/feTurbulence|fractalNoise/);
  });

  it("the grain tile is laid only on the world's own grain layer", () => {
    const uses = SHEETS.flatMap(sheet =>
      [...read(sheet).matchAll(/([^{}]*)\{[^}]*background(?:-image)?:[^;]*var\(--jar-grain\b/g)].map(m => `${sheet}: ${m[1]!.trim()}`));
    expect(uses.every(use => /^home\.css: \.jar-grain$/.test(use)), uses.join("\n")).toBe(true);
  });
});

describe("the material", () => {
  it("is worn by the bar, the sheets, the held cards and the bubble", () => {
    expect(rule(".waka-home-bar-pill,\n.waka-home-bar-chat")).toContain("background: var(--mat-raised)");
    expect(rule(".waka-page.waka-page--sheet,\n.waka-week-sheet")).toContain("background: var(--mat-sheet)");
    expect(rule(".waka-held-card")).toContain("background: var(--mat-card)");
    expect(rule(".waka-held-card")).toContain("border: 0");
    expect(rule(".jar-char-bubble-body")).toContain("radial-gradient(120% 95% at 50% 28%");
  });

  it("never fills a bar button: words and glyphs are dim or lit, never on a ground", () => {
    for (const sheet of SHEETS) {
      for (const m of read(sheet).matchAll(/([^{}]*\.waka-home-bar-door[^{}]*)\{([^}]*)\}/g)) {
        /* the press's bloom is light drawn over the pebble, not its ground */
        if (m[1]!.includes("::")) continue;
        expect(m[2], `${sheet}: ${m[1]!.trim()}`).not.toMatch(/(?<![-\w])background(?:-color)?\s*:\s*(?!\s|none|transparent)/);
      }
    }
  });

  it("the creature's light fades to nothing inside its own box", () => {
    for (const selector of [".waka-companion", ".waka-ground-being .waka-companion"]) {
      const body = rule(selector);
      expect(body).toContain("circle closest-side");
      expect(body).toMatch(/transparent min\(100%, /);
    }
    expect(MATERIAL).toMatch(/\.waka-over:has\(\.waka-companion\),\s*\.chat-scroll:has\(\.waka-companion\)\s*\{[^}]*mask-image:/);
  });
});
