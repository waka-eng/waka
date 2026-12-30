/**
 * INK CONTRAST, MEASURED — numbers, not impressions.
 *
 * goal: no-quiet-corners, Phase 8. The world speaks in light, so the ink
 * ramp is the meaning channel — and a meaning channel a reader cannot read
 * is a decoration. This suite computes the WCAG relative-luminance contrast
 * of every ink step against both grounds, from the tokens in `home.css`
 * itself (parsed, not copied — a retuned token re-measures on the next
 * run), and pins the policy:
 *
 *   - `--jar-ink` and `--jar-muted` must clear AA for normal text (≥ 4.5:1)
 *     on both the deep ground and the panel. Every sentence a person must
 *     READ — receipts, provenance rows, the grounds band, the antechamber,
 *     the reading — sits at muted or brighter, and a second check walks the
 *     named reading classes to hold that line.
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The stylesheet is read as
 * text and the arithmetic is WCAG's own — there is no seam here to replace.
 *
 *   - `--jar-faint` is NOT a reading ink and is not asked to clear AA. The
 *     exception, argued in writing: faint is de-emphasis — the eyebrow
 *     labels, the quiet rules, the dimmed surround whose full-ink partner
 *     carries the content. Raising it to 4.5:1 would land it on top of
 *     muted and collapse the three-step ramp to two, which destroys the
 *     very distinction (dim versus readable) the accessibility rule exists
 *     to protect. What the law requires is that nothing a person MUST read
 *     is set in it — which is exactly what the class walk asserts.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const CSS = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles/home.css"),
  "utf8",
);

function token(name: string): string {
  const match = CSS.match(new RegExp(`${name}:\\s*([^;]+);`));
  if (!match) throw new Error(`token ${name} not found in home.css`);
  return match[1]!.trim();
}

type Rgb = { r: number; g: number; b: number };

function parseColor(value: string): { color: Rgb; alpha: number } {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = Number.parseInt(hex[1]!, 16);
    return {
      color: { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff },
      alpha: 1,
    };
  }
  const rgba = value.match(/^rgba?\(([^)]+)\)$/);
  if (rgba) {
    const parts = rgba[1]!.split(",").map((p) => Number.parseFloat(p.trim()));
    return {
      color: { r: parts[0]!, g: parts[1]!, b: parts[2]! },
      alpha: parts[3] ?? 1,
    };
  }
  throw new Error(`unparseable color: ${value}`);
}

/** The ink as seen: alpha-composited over the ground it sits on. */
function composite(ink: string, ground: Rgb): Rgb {
  const { color, alpha } = parseColor(ink);
  return {
    r: alpha * color.r + (1 - alpha) * ground.r,
    g: alpha * color.g + (1 - alpha) * ground.g,
    b: alpha * color.b + (1 - alpha) * ground.b,
  };
}

function luminance({ r, g, b }: Rgb): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function ratio(ink: string, groundValue: string): number {
  const ground = parseColor(groundValue);
  /* the panel is itself translucent over the deep ground */
  const groundRgb =
    ground.alpha === 1
      ? ground.color
      : composite(groundValue, parseColor(token("--jar-deep")).color);
  const seen = composite(ink, groundRgb);
  const [hi, lo] = [luminance(seen), luminance(groundRgb)].sort((a, b) => b - a);
  return (hi! + 0.05) / (lo! + 0.05);
}

const round = (n: number) => Math.round(n * 100) / 100;

describe("the ink ramp is measured, and the reading inks clear AA", () => {
  it("ink and muted clear 4.5:1 on both grounds — the measured numbers", () => {
    const measured = {
      inkOnDeep: round(ratio(token("--jar-ink"), token("--jar-deep"))),
      mutedOnDeep: round(ratio(token("--jar-muted"), token("--jar-deep"))),
      faintOnDeep: round(ratio(token("--jar-faint"), token("--jar-deep"))),
      inkOnPanel: round(ratio(token("--jar-ink"), token("--jar-panel"))),
      mutedOnPanel: round(ratio(token("--jar-muted"), token("--jar-panel"))),
      faintOnPanel: round(ratio(token("--jar-faint"), token("--jar-panel"))),
    };
    // The record the goal log quotes — printed so a re-measure is one run.
    console.log("contrast:", JSON.stringify(measured));

    expect(measured.inkOnDeep).toBeGreaterThanOrEqual(4.5);
    expect(measured.inkOnPanel).toBeGreaterThanOrEqual(4.5);
    expect(measured.mutedOnDeep).toBeGreaterThanOrEqual(4.5);
    expect(measured.mutedOnPanel).toBeGreaterThanOrEqual(4.5);
    /* faint is de-emphasis by design — see the header. It must still be
       darker than muted, or the ramp has silently collapsed. */
    expect(measured.faintOnDeep).toBeLessThan(measured.mutedOnDeep);
  });

  it("every class a person must READ is set at muted or brighter, never faint", () => {
    /* The reading surfaces this and the sibling goals shipped: receipts, the
       provenance rows and their surround, and the grounds band.

       TWO WENT OUT WITH THE MACHINERY DOORS, 2026-10-12. This list also
       named `.jar-ante-candidate` — the antechamber's refused sentences —
       and `.jar-reading-line`, and both rules were deleted from `home.css`
       in the same pass as this edit: the three components that rendered them
       were removed at the founder's request, so neither class has had a
       renderer anywhere in `src` since.

       AND THEY HAD TO LEAVE TOGETHER, which is the point of this note. The
       loop below asserts that each selector HAS a rule in `home.css` and
       that the rule declares a colour — `${selector} has no rule in
       home.css`. That is deliberate and it is the right shape: a reading
       class whose rule quietly vanished would otherwise inherit whatever is
       above it and pass. It also means a deletion in the stylesheet turns
       this red, so the two cannot drift apart in either direction. If
       anything ever reads like the antechamber again, it goes back in this
       list on the day its rule is written.

       WHAT THE DELETED RULES WERE MEASURED AT, so the standard is not
       re-derived: `.jar-ante-candidate` was `--jar-muted` (NOT `--jar-faint`,
       and the rule carried its own argument for that — "the dim place stays
       dim by standing, not by being unreadable") and `.jar-reading-line` was
       full `--jar-ink`. Both cleared this case for their whole life. */
    const READING_CLASSES = [
      ".jar-receipt",
      ".jar-prov-text",
      ".jar-ground",
    ];
    for (const selector of READING_CLASSES) {
      const block = CSS.match(
        new RegExp(`(^|\\n)${selector.replace(".", "\\.")}\\s*\\{([^}]*)\\}`),
      );
      expect(block, `${selector} has no rule in home.css`).not.toBeNull();
      const body = block![2]!;
      const color = body.match(/(?:^|;|\s)color:\s*([^;]+);/);
      expect(color, `${selector} declares no color of its own`).not.toBeNull();
      expect(
        color![1]!.includes("--jar-faint"),
        `${selector} is read, and reading ink must be muted or brighter`,
      ).toBe(false);
    }
  });
});

/* WAKA'S BUBBLE IS THE ONE LIT GROUND WITH DARK INK ON IT (2026-12-30). Its
   small label was the ink at 60%, 4.4:1 at the bubble's brightest and 4.1:1 at
   its edge, under what words that size need. A browser walk could not say so:
   it did not know a gradient for a ground. */
describe("the soft ink on WAKA's light", () => {
  const claims = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles/claims.css"), "utf8");
  const material = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles/material.css"), "utf8");
  const contrastRatio = (a: Rgb, b: Rgb): number => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi! + 0.05) / (lo! + 0.05); };
  const mix = (a: Rgb, b: Rgb, part: number): Rgb => ({ r: a.r * part + b.r * (1 - part), g: a.g * part + b.g * (1 - part), b: a.b * part + b.b * (1 - part) });
  const lit = material.match(/\.chat-creature-says \{[\s\S]*?background: radial-gradient\(([\s\S]*?)\);/)![1]!;
  const live = parseColor(token("--jar-live")).color, deep = parseColor(token("--jar-deep")).color;
  const grounds = [...lit.matchAll(/var\(--jar-live\) ([\d.]+)%, var\(--jar-deep\)/g)].map((stop) => mix(live, deep, Number(stop[1]) / 100));
  const ink = parseColor(claims.match(/--waka-on-light:\s*([^;]+);/)![1]!.trim()).color;

  it("is read against every colour the bubble is made of", () => { expect(grounds.length).toBeGreaterThanOrEqual(4); });
  it.each([".jar-char-bubble-of", ".onb .waka-public-bubble .waka-public-title", ".waka-intro-fine", ".waka-ask--bubble .waka-ask-failed"])("%s clears AA at every one", (selector) => {
    const rule = claims.match(new RegExp(`(?:^|\\n)${selector.replace(/\./g, "\\.")} \\{([^}]*)\\}`));
    const part = rule?.[1]!.match(/color: color-mix\(in srgb, var\(--waka-on-light\) ([\d.]+)%, transparent\)/)?.[1];
    expect(part, `${selector} is not written in the soft ink`).toBeDefined();
    for (const ground of grounds) expect(contrastRatio(mix(ink, ground, Number(part) / 100), ground)).toBeGreaterThanOrEqual(4.5);
  });
});
