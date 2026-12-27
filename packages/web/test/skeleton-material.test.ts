/**
 * THE DOOR'S PEBBLES AND WELLS KEEP THEIR PROMISES: read off the sheet.
 *
 * Code review, 2026-11-29, round 3: a disabled submit dimmed its own words,
 * a refused field that took focus showed no focus, the focus light vanished
 * under a hover or a press, and chrome.css's flat-doorway hover dimmed the
 * verb under the keyboard. Each of those is a fact a stylesheet commits to,
 * so each is pinned here.
 *
 * REPOINTED 2026-12-26. These four promises were first pinned on `door.css`,
 * which dressed `.login-shell.waka-door`. Nothing has rendered that since
 * sign-in and sign-up moved to the one skeleton (`.onb`, `onboarding.css`),
 * so the sheet is gone and every promise is now asserted on the rules that
 * dress the door a person sees today. None was dropped.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The stylesheets are read as
 * text; the contrast is WCAG's own arithmetic.
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const STYLES = resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles");
const strip = (name: string) => readFileSync(resolve(STYLES, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const SHEETS = readdirSync(STYLES).filter((name) => name.endsWith(".css"));
const SKELETON = strip("onboarding.css");
/** The submit under the unfolded fields, and the lit pebble: the one act. */
const SUBMIT = ".onb .onb-unfold .btn-primary";

/** Every rule whose selector list contains `selector` exactly, in order. */
function rules(css: string, selector: string): { index: number; body: string }[] {
  const found: { index: number; body: string }[] = [];
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  for (let match = pattern.exec(css); match; match = pattern.exec(css)) {
    const list = match[1]!.split(",").map((one) => one.trim());
    if (list.includes(selector)) found.push({ index: match.index, body: match[2]! });
  }
  return found;
}
function only(css: string, selector: string): { index: number; body: string } {
  const found = rules(css, selector);
  expect(found.length, `no rule for ${selector}`).toBeGreaterThan(0);
  return found[found.length - 1]!;
}
/** Every rule in a sheet as its selector entries and its body. */
function every(css: string): { entries: string[]; body: string; index: number }[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ entries: m[1]!.split(",").map((one) => one.trim()), body: m[2]!, index: m.index! }));
}
function luminance(hex: string): number {
  const channels = hex.replace("#", "").match(/../g)!.map((pair) => parseInt(pair, 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe("the door's submit, disabled", () => {
  const disabled = only(SKELETON, `${SUBMIT}:disabled`).body;

  it("dims the fill, never the label", () => {
    /* chrome.css dims every disabled button to 0.4; the skeleton states 1
       for every button it holds, the submit among them */
    const opacity = only(SKELETON, ".onb button[type=\"submit\"]:disabled").body.match(/(?:^|;)\s*opacity:\s*([\d.]+)/);
    expect(opacity, "a disabled button on the skeleton must state its opacity, or chrome.css's 0.4 reaches it").not.toBeNull();
    expect(Number(opacity![1])).toBe(1);
    expect(disabled, "the disabled submit dims itself again").not.toMatch(/(?:^|;)\s*opacity:/);
  });

  it("keeps its words at 4.5:1 or better on its dimmed fill", () => {
    const ink = disabled.match(/(?:^|;)\s*color:\s*(#[0-9a-f]{6})/i)?.[1];
    const fill = disabled.match(/background:\s*(#[0-9a-f]{6})\s*;/i)?.[1];
    expect(ink, "no ink on the disabled pebble").toBeDefined();
    expect(fill, "no solid fill on the disabled pebble").toBeDefined();
    expect(contrast(ink!, fill!)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("a refused field that takes focus", () => {
  it("shows the focus rim, and no refused rule is written over it", () => {
    const focus = only(SKELETON, ".onb .onb-unfold .field-input:focus-visible");
    const rim = focus.body.match(/inset 0 0 0 1\.5px rgba\([^)]*\)/)?.[0];
    expect(rim, "the field's focus rule lost its rim").toBeDefined();
    /* The skeleton says a refusal in words under the field and never redraws
       the well, so a refused field in focus is simply a field in focus. If a
       sheet ever dresses the refused well, the rim must survive it. */
    for (const sheet of SHEETS) {
      for (const rule of every(strip(sheet))) {
        const refused = rule.entries.filter((entry) => entry.includes(".field-input[aria-invalid"));
        if (refused.length === 0 || !/box-shadow|outline/.test(rule.body)) continue;
        expect(refused.every((entry) => entry.includes(":focus")) && rule.body.includes(rim!), `${sheet}: ${refused.join(", ")} redraws the well's edge without the focus rim`).toBe(true);
      }
    }
  });
});

describe("the focus light on the pebbles", () => {
  /* The old door drew focus as a box-shadow on a layer of its own, because
     its hover and press rules redrew the pebble's shadow. The skeleton said
     `outline: 2px solid` instead, and that never rendered: `layers.css`
     holds an unlayered `:focus-visible { outline: none }`, which beats every
     layer. MEASURED with the keyboard on `/login`, 2026-12-26: both acts
     computed `outline-style: none` and no shadow. So the light is the old
     door's rim again, as a shadow, and the promise is that nothing a pebble
     wears redraws it. */
  it("is a rim of light on each pebble, never an outline the cascade erases", () => {
    const rim = SKELETON.match(/--onb-rim:\s*([^;}]+)[;}]/)?.[1];
    expect(rim, "the skeleton lost its rim of light").toBeDefined();
    expect(rim).toMatch(/0 0 0 2px rgba\(/);
    for (const pebble of [".onb .onb-peb", SUBMIT]) {
      expect(only(SKELETON, `${pebble}:focus-visible`).body, pebble).toMatch(/box-shadow:\s*var\(--onb-rim\)/);
    }
    /* the floor that erases an outline is still there, so an outline would be no light at all */
    expect(strip("layers.css")).toMatch(/\n:focus-visible\s*\{\s*outline:\s*none;\s*\}/);
    for (const rule of every(SKELETON)) {
      if (!rule.entries.some((entry) => entry.includes(":focus"))) continue;
      expect(rule.body, `${rule.entries.join(", ")} says focus with an outline, which never renders`).not.toMatch(/(?:^|;|\s)outline:\s*(?!none|0)/);
    }
  });

  it("is never redrawn by a pebble's own rules, at rest, under hover or under a press", () => {
    for (const rule of every(SKELETON)) {
      const pebble = rule.entries.filter((entry) => /\.onb-peb\b|\.btn-primary\b/.test(entry) && !entry.includes(":focus-visible"));
      if (pebble.length === 0) continue;
      expect(rule.body, pebble.join(", ")).not.toMatch(/(?:^|;|\s)box-shadow\s*:/);
    }
  });
});

describe("keyboard focus never dims the verb", () => {
  it("no rule on the skeleton lowers a pebble's opacity", () => {
    for (const rule of every(SKELETON)) {
      const pebble = rule.entries.filter((entry) => /\.onb-peb\b|\.btn-primary\b/.test(entry));
      if (pebble.length === 0) continue;
      const opacity = rule.body.match(/(?:^|;|\s)opacity:\s*([\d.]+)/);
      if (opacity) expect(Number(opacity[1]), pebble.join(", ")).toBe(1);
    }
  });

  it("chrome.css's 0.88 under focus stays inside the flat card the skeleton does not wear", () => {
    /* `test/walk-three.test.tsx` holds that the door draws no `.login-card` */
    let seen = 0;
    for (const sheet of SHEETS) {
      for (const rule of every(strip(sheet))) {
        const focused = rule.entries.filter((entry) => entry.includes(".btn-doorway") && !entry.includes(":not(.btn-doorway)") && /:focus-visible|:hover/.test(entry));
        const opacity = rule.body.match(/(?:^|;|\s)opacity:\s*([\d.]+)/);
        if (focused.length === 0 || !opacity || Number(opacity[1]) === 1) continue;
        seen += 1;
        for (const entry of focused) expect(entry, `${sheet}: a dimmed focus that can reach the skeleton's submit`).toContain(".login-card ");
      }
    }
    expect(seen, "chrome.css changed; re-read what the skeleton is standing clear of").toBeGreaterThan(0);
  });
});
