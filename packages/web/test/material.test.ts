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
/** Every block in material.css whose selector list holds this selector as a
    whole entry, joined: a rule shared with another surface (the empty chat's
    bubble wears the creature bubble's own rule) still counts as its own. */
const rule = (selector: string) => {
  const blocks = [...MATERIAL.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, head]) => {
      const entries = head!.replace(/\/\*[\s\S]*?\*\//g, "").split(",").map(entry => entry.trim());
      return selector.split(",").every(wanted => entries.includes(wanted.trim()));
    })
    .map(([, head, body]) => `${head!.trim()} {${body}`);
  expect(blocks.length, `${selector} has no rule in material.css`).toBeGreaterThan(0);
  return blocks.join("}\n");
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

describe("an entrance leaves nothing behind", () => {
  it("no entrance holds a filter or a transform once it has played", () => {
    /* a held filter or translate traps fixed children (the composer's leave
       prompt and its draft menu) and makes a stacking context */
    for (const m of MATERIAL.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?\})\s*\}/g)) {
      const end = m[2]!.match(/(?:to|100%)\s*\{([^}]*)\}/)?.[1] ?? "";
      expect(end, m[1]).not.toMatch(/blur\(0\)|translate:\s*0 0/);
    }
    for (const m of MATERIAL.matchAll(/animation:\s*([^;]+);/g)) {
      for (const part of m[1]!.split(",")) {
        if (/(?:^|\s)(?:jar-bubble-(?:well|clear|focus)|waka-sheet-(?:rise|clear)|waka-soft-in|waka-modal-focus)(?:-b)?\s/.test(part)) expect(part, part).not.toMatch(/\bboth\b|\bforwards\b/);
      }
    }
  });
});

describe("the material", () => {
  it("is worn by the bar, the sheets, the held cards and the bubble", () => {
    expect(rule(".waka-home-bar-pill,\n.waka-home-bar-round")).toContain("background: var(--mat-raised)");
    expect(rule(".waka-week-sheet")).toContain("background: var(--mat-sheet)");
    /* The inspirations days (2026-11-30) are the night, barely warmed, and
       fill the whole window: the founder took the card away ("This box makes
       it very 답답해"), so no corners and no shadow come back. */
    const claims = read("claims.css");
    const card = claims.slice(claims.indexOf(".waka-over.waka-days-card {"), claims.indexOf("}", claims.indexOf(".waka-over.waka-days-card {")));
    /* 2026-12-28, the second look: "barely warmed" was a ground of the
       list's own, over a blurred home; it stands on the page's night now
       (`--bg`), the ground Settings, a chat and the past chats stand on. */
    expect(card).toContain("--days-ground: var(--bg)");
    expect(card).toContain("--days-veil: var(--days-ground)");
    expect(card).toContain("width: 100%; height: 100%");
    expect(card).toContain("border-radius: 0; box-shadow: none");
    expect(rule(".waka-held-card")).toContain("background: var(--mat-card)");
    expect(rule(".waka-held-card")).toContain("border: 0");
    /* The sentence sits in the middle of the LIT card: the shaded foot gets
       more padding than the top (2026-11-29, "the text sits low"). */
    expect(rule(".waka-held-card")).toContain("padding-block: var(--sp-16) var(--sp-24)");
    expect(rule(".jar-char-bubble-body")).toContain("radial-gradient(120% 95% at 50% 28%");
  });

  /* BARELY A LIFT (founder, 2026-11-29, on the saves sheet: "too bright
     imo"). Every warm stop a surface is filled with stays at or under the
     ceiling it was brought down to, so no surface drifts back to a grey
     slab over the night. Edge light and shadow are not fills and are not
     held here. */
  it("keeps every surface only just above the world", () => {
    const token = (name: string) => {
      const at = MATERIAL.indexOf(`${name}:`);
      expect(at, `${name} is not declared`).toBeGreaterThanOrEqual(0);
      return MATERIAL.slice(at, MATERIAL.indexOf(";", at));
    };
    const warmest = (body: string) => Math.max(...[...body.matchAll(/var\(--mat-(?:warm|catch)\) ([\d.]+)%/g)].map(m => Number(m[1])));
    expect(warmest(token("--mat-sheet")), "the sheet's fill").toBeLessThanOrEqual(3);
    expect(warmest(token("--mat-card")), "a held card's fill").toBeLessThanOrEqual(4);
    expect(warmest(token("--mat-well")), "a well over a sheet").toBeLessThanOrEqual(3.5);
    expect(warmest(token("--mat-catch-light")), "the light caught on a surface").toBeLessThanOrEqual(5);
    const raised = readFileSync(resolve(STYLES, "claims.css"), "utf8").match(/--waka-raised: color-mix\(in srgb, var\(--bg\) [\d.]+%, var\(--moon-warm\) ([\d.]+)%\)/);
    expect(Number(raised?.[1]), "the opaque raised surface (menus, Settings)").toBeLessThanOrEqual(4.5);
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
    /* The sign-in door once drew its own creature light (`door.css`, gone
       2026-12-26: nothing rendered it). The skeleton that replaced it stands
       the real creature in its own light, so the law holds there as long as
       the skeleton's sheet never draws a light of its own over it. */
    for (const m of read("onboarding.css").matchAll(/([^{}]*\.waka-companion(?![\w-])[^{}]*)\{([^}]*)\}/g)) {
      expect(m[2], `onboarding.css: ${m[1]!.trim()}`).not.toMatch(/(?<![-\w])background(?:-image)?\s*:/);
    }
    /* only the scrolling lists, only their top edge: never a header, the
       note bar or a share control */
    const masked = [...MATERIAL.matchAll(/([^{}]+)\{[^}]*mask-image:([^;]+);/g)];
    expect(masked.length).toBeGreaterThan(0);
    for (const [, selector, value] of masked) {
      expect(selector!.trim()).toMatch(/^(\.waka-page--timeless > \.waka-over:has\(\.waka-ground-being\)|\.chat-page\[data-paper\] \.chat-scroll),?/m);
      expect(value).toBe(" linear-gradient(to bottom, transparent 0, black 48px)");
    }
  });
});
