/**
 * ONE MOTION LANGUAGE — the pinnable half (design "WAKA dreamy pass", e).
 *
 * The interface moves on the creature's curves: `lib/motion.ts` holds them
 * as functions, `styles/motion.css` holds them sampled into `linear()`, and
 * every other sheet names them by token. What a test can hold is that the two
 * spellings agree, that no sheet slips back to a bare `ease` / `linear` /
 * `cubic-bezier`, that reduced motion still collapses movement (only an
 * element that asks gets a soft fade), and that no new loop is added.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The stylesheets are read as
 * text, because the claim is about what they commit to.
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { CURVES, DUR, float, glide, settle, squish } from "../src/lib/motion";

const STYLES = resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles");
const read = (name: string) => readFileSync(resolve(STYLES, name), "utf8");
const uncommented = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const SHEETS = readdirSync(STYLES).filter(name => name.endsWith(".css"));
const MOTION = read("motion.css");

describe("the creature's curves", () => {
  it("start at rest and end at rest", () => {
    for (const fn of [float, settle, glide, squish]) {
      expect(fn(0)).toBeCloseTo(0, 6);
      expect(fn(1)).toBeCloseTo(1, 6);
    }
  });

  it("float and glide go a touch past the mark, settle never does", () => {
    const peak = (fn: (t: number) => number) => Math.max(...Array.from({ length: 101 }, (_, i) => fn(i / 100)));
    expect(peak(float)).toBeGreaterThan(1.04);
    expect(peak(float)).toBeLessThan(1.06);
    expect(peak(glide)).toBeGreaterThan(1.04);
    expect(peak(settle)).toBeLessThanOrEqual(1);
    /* the gather: the glide dips before it rises, as the creature crouches */
    expect(glide(0.1)).toBeLessThan(0);
  });

  it("motion.css carries exactly the sampled curves", () => {
    for (const [name, value] of Object.entries(CURVES)) {
      expect(MOTION, `${name} in motion.css is not lib/motion.ts's curve`).toContain(`${name}: ${value};`);
    }
  });

  it("motion.css carries the same durations", () => {
    for (const [name, ms] of Object.entries(DUR)) {
      expect(MOTION).toContain(`--dur-${name}: ${ms}ms;`);
    }
  });
});

describe("every sheet moves on the tokens", () => {
  it("names no easing of its own", () => {
    const stray: string[] = [];
    for (const sheet of SHEETS) {
      if (sheet === "motion.css") continue;
      const css = uncommented(read(sheet));
      for (const decl of css.matchAll(/(?<![\w-])(?:transition|animation)(?:-timing-function)?\s*:([^;{}]*)/g)) {
        const value = decl[1]!;
        const bare = value.match(/(?<![\w-])(ease-in-out|ease-out|ease-in|ease|linear)(?![\w(-])|cubic-bezier\(/);
        if (bare) stray.push(`${sheet}: ${decl[0]!.trim().slice(0, 90)}`);
      }
    }
    expect(stray, "a transition or animation names its own curve; use var(--ease-settle|float|glide|squish)").toEqual([]);
  });

  it("adds no loop (motion answers the person; a loop answers nothing)", () => {
    /* The count today. Lower it when a loop goes; never raise it. */
    const LOOPS = 19;
    const loops = SHEETS.reduce((n, sheet) => n + (uncommented(read(sheet)).match(/\binfinite\b/g)?.length ?? 0), 0);
    expect(loops).toBeLessThanOrEqual(LOOPS);
  });
});

describe("reduced motion", () => {
  it("still collapses every movement, and only an element that asks may fade", () => {
    const global = uncommented(read("global.css"));
    const reduced = global.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\*,\s*\*::before,\s*\*::after\s*\{([^}]*)\}/);
    expect(reduced, "the global reduced-motion rule is gone").not.toBeNull();
    expect(reduced![1]).toContain("animation-duration: var(--reduced-fade, 1ms) !important");
    expect(reduced![1]).toContain("transition-duration: 1ms !important");
    expect(MOTION).toMatch(/@property --reduced-fade\s*\{[^}]*inherits:\s*false[^}]*initial-value:\s*1ms/);
  });

  it("an element that opts into the fade only fades", () => {
    /* Every rule that sets --reduced-fade sits under reduced motion and its
       animation is one whose keyframes touch opacity alone. */
    const all = SHEETS.map(sheet => uncommented(read(sheet))).join("\n");
    const keyframes = new Map<string, string>();
    for (const m of all.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^}]*\})*)\s*\}/g)) keyframes.set(m[1]!, m[2]!);
    const optIns = [...all.matchAll(/\{([^{}]*--reduced-fade:[^{}]*)\}/g)].map(m => m[1]!);
    expect(optIns.length, "nothing opts into the soft fade").toBeGreaterThan(0);
    for (const body of optIns) {
      const names = [...(body.match(/animation(?:-name)?\s*:\s*([^;]+)/)?.[1] ?? "").matchAll(/(?<![\w-])((?:waka|jar|rm)-[\w-]+)/g)].map(m => m[1]!);
      expect(names.length, `an opt-in without an animation: ${body.trim()}`).toBeGreaterThan(0);
      for (const name of names) {
        const frames = keyframes.get(name);
        expect(frames, `@keyframes ${name} is missing`).toBeDefined();
        const props = [...frames!.matchAll(/([\w-]+)\s*:/g)].map(m => m[1]);
        /* opacity, or a light's own strength (`--bloom-a`): neither moves */
        expect(props.every(p => p === "opacity" || p === "--bloom-a"), `${name} moves more than light: ${props.join(", ")}`).toBe(true);
      }
    }
  });
});

/* A SLOW PHONE (2026-12-28): what loops for as long as a page is open may only
   change what the screen can do by itself. A colour or a shadow in a loop laid
   out and painted the page every frame, on Principles, with nothing moving. */
it("a loop changes nothing that has to be laid out or painted again", () => {
  const css = SHEETS.map(name => uncommented(read(name))).join("\n");
  const loops = new Set([...css.matchAll(/animation(?:-name)?:([^;{}]*\binfinite\b[^;{}]*)/g)]
    .flatMap(([, value]) => [...value!.matchAll(/[a-z][a-z0-9]*(?:-[a-z0-9]+)+/g)].map(([name]) => name!))
    .filter(name => css.includes(`@keyframes ${name}`)));
  expect(loops.size).toBeGreaterThan(5);
  const wrong: string[] = [];
  for (const name of loops) {
    const at = css.indexOf("{", css.indexOf(`@keyframes ${name}`));
    let depth = 0, end = at;
    do { depth += css[end] === "{" ? 1 : css[end] === "}" ? -1 : 0; end++; } while (depth > 0);
    for (const [, property] of css.slice(at + 1, end - 1).matchAll(/[{;]\s*([a-z-]+)\s*:/g))
      if (!["opacity", "transform", "translate", "scale", "rotate", "filter", "animation-timing-function"].includes(property!)) wrong.push(`${name}: ${property}`);
  }
  /* The one that may: the lit microphone, only while somebody is speaking into it. */
  expect(wrong.filter(one => one !== "waka-live-breathe: box-shadow")).toEqual([]);
});
