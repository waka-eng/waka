/**
 * THE DOOR'S PEBBLES AND WELLS KEEP THEIR PROMISES — read off the sheet.
 *
 * Code review, 2026-11-29, round 3: a disabled submit dimmed its own words,
 * a refused field that took focus showed no focus, the focus light vanished
 * under a hover or a press, and chrome.css's flat-doorway hover dimmed the
 * verb under the keyboard. Each of those is a fact a stylesheet commits to,
 * so each is pinned here.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. `door.css` and `chrome.css`
 * are read as text; the contrast is WCAG's own arithmetic.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const STYLES = resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles");
const DOOR = readFileSync(resolve(STYLES, "door.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const CHROME = readFileSync(resolve(STYLES, "chrome.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const SCOPE = "body .login-shell.waka-door";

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
  const disabled = only(DOOR, `${SCOPE} .login-card .btn-doorway:disabled`).body;

  it("dims the fill, never the label", () => {
    const opacity = disabled.match(/(?:^|;)\s*opacity:\s*([\d.]+)/);
    expect(opacity, "the disabled pebble must state its opacity, or chrome.css's 0.4 reaches it").not.toBeNull();
    expect(Number(opacity![1])).toBe(1);
  });

  it("keeps its words at 4.5:1 or better on its dimmed fill", () => {
    const ink = disabled.match(/(?:^|;)\s*color:\s*(#[0-9a-f]{6})/i)?.[1];
    const fill = disabled.match(/background:[^;]*?(#[0-9a-f]{6})\s*;/i)?.[1];
    expect(ink, "no ink on the disabled pebble").toBeDefined();
    expect(fill, "no solid fill on the disabled pebble").toBeDefined();
    expect(contrast(ink!, fill!)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("a refused field that takes focus", () => {
  it("shows the focus rim, written after the refused rule so it wins", () => {
    const refused = only(DOOR, `${SCOPE} .field-input[aria-invalid="true"]`);
    const focused = only(DOOR, `${SCOPE} .field-input[aria-invalid="true"]:focus`);
    const plainFocus = only(DOOR, `${SCOPE} .field-input:focus`).body;
    expect(focused.index).toBeGreaterThan(refused.index);
    const rim = plainFocus.match(/inset 0 0 0 1\.5px rgba\([^)]*\)/)?.[0];
    expect(rim, "the plain focus rule lost its rim").toBeDefined();
    expect(focused.body).toContain(rim!);
  });
});

describe("the focus light on the two pebbles", () => {
  for (const pebble of ["btn-doorway", "btn-google"]) {
    it(`lives on ${pebble}'s own layer, so hover and press cannot erase it`, () => {
      const lit = only(DOOR, `${SCOPE} .login-card .${pebble}:focus-visible::after`).body;
      expect(lit).toMatch(/opacity:\s*1/);
      const layer = only(DOOR, `${SCOPE} .login-card .${pebble}::after`).body;
      expect(layer).toContain("var(--door-rim)");
      /* the hover and press rules redraw the pebble's shadow, never the layer */
      for (const state of [":hover:not(:disabled)", ":active:not(:disabled)"]) {
        expect(rules(DOOR, `${SCOPE} .login-card .${pebble}${state}::after`)).toEqual([]);
      }
    });
  }
});

describe("keyboard focus never dims the verb", () => {
  it("overrides chrome.css's 0.88 under focus", () => {
    const chrome = only(CHROME, "body .login-card .btn-doorway:focus-visible:not(:disabled)").body;
    expect(chrome, "chrome.css changed; re-read what the door is overriding").toMatch(/opacity:\s*0\.88/);
    const door = only(DOOR, `${SCOPE} .login-card .btn-doorway:focus-visible:not(:disabled)`).body;
    expect(door).toMatch(/opacity:\s*1\b/);
  });
});
