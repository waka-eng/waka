/**
 * THE RHYTHM THE 2026-11-29 CRAFT AUDIT MEASURED, PINNED.
 *
 * Each case below is a defect measured in a real browser at 390 and 1280
 * (docs/audits/craft-spacing-type-2026-11-29.md) and fixed in a stylesheet.
 * jsdom has no layout engine, so these read the stylesheets as TEXT, the
 * way `type-scale.test.ts` and `contrast.test.ts` do: they assert that the
 * rule which produces the measured geometry is still there, and that the
 * rule which broke it has not come back.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). Nothing. It reads stylesheets off disk
 * as text, exactly as `type-scale.test.ts` and `contrast.test.ts` do; the
 * measurement it stands for was taken in a real browser and is recorded in
 * the audit.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const STYLES = resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles");
const css = (file: string): string =>
  readFileSync(resolve(STYLES, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, " ");
const ALL = ["global.css", "system.css", "home.css", "chrome.css", "claims.css", "chat.css", "onboarding.css", "legal.css"];

/** The declarations of the first rule whose selector is exactly `selector`. */
function rule(file: string, selector: string): string {
  const source = css(file);
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  const match = new RegExp(`(?:^|[}\\s])${escaped}\\s*\\{([^}]*)\\}`, "m").exec(source);
  expect(match, `no rule for \`${selector}\` in ${file}`).not.toBeNull();
  return match![1]!;
}

describe("Korean keeps its words whole on every surface", () => {
  it("is inherited from body, not restated per screen", () => {
    const bodies = [...css("global.css").matchAll(/(?:^|\})\s*body\s*\{([^}]*)\}/g)].map((m) => m[1]!).join("\n");
    expect(bodies, "body must say `word-break: keep-all`, or the saves sheet cuts 앞/으로 mid-word again").toMatch(/word-break:\s*keep-all/);
    expect(bodies).toMatch(/overflow-wrap:\s*break-word/);
  });

  it("no surface switches it back to breaking inside a Korean word, except a raw command", () => {
    const offenders: string[] = [];
    for (const file of ALL) {
      for (const m of css(file).matchAll(/([^{}]+)\{[^}]*word-break:\s*(break-all|normal)[^}]*\}/g)) {
        const selector = m[1]!.trim();
        if (/waka-mcp-commands/.test(selector)) continue; // a shell command, not a sentence
        offenders.push(`${file}: ${selector}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("one left edge inside a card", () => {
  it("Settings and Connect headings stand on their rows' words, 14px in", () => {
    const source = css("claims.css");
    expect(source).toMatch(
      /\.waka-account :is\(\.waka-settings-block, \.waka-connect \.waka-settings-section\) > \.waka-settings-heading \{ padding-inline: var\(--sp-14\); \}/,
    );
    expect(source, "the 4px heading inset is back").not.toMatch(/\.waka-settings-heading \{ padding-inline: var\(--sp-4\); \}/);
  });

  it("Connect's groups keep the same 24px between them that Settings' do", () => {
    expect(css("claims.css")).not.toMatch(/\.waka-connect \.waka-settings-section \+ \.waka-settings-section/);
  });

  it("the first shelf tab starts on the column's edge", () => {
    expect(rule("claims.css", ".waka-tab:first-child")).toMatch(/padding-inline-start:\s*0/);
  });
});

describe("a heading stands apart from its form", () => {
  it("a title with no subtitle carries the subtitle's 28px", () => {
    expect(rule("chrome.css", "body .login-shell .login-title + :is(.login-form, .form-error)")).toMatch(
      /margin-top:\s*var\(--sp-28\)/,
    );
  });
});

describe("weights and gutters the product actually uses", () => {
  it("nothing is set heavier than 500", () => {
    const heavy: string[] = [];
    for (const file of ALL) {
      for (const m of css(file).matchAll(/font-weight:\s*(600|700|800|900|bold|bolder)\b/g)) heavy.push(`${file}: ${m[0]}`);
    }
    expect(heavy).toEqual([]);
  });

  it("legal headings say their weight instead of inheriting the browser's bold", () => {
    expect(rule("legal.css", ".waka-legal-page h1")).toMatch(/font-weight:\s*400/);
    expect(css("legal.css")).toMatch(/\.waka-legal-page h2,\s*\.waka-legal-page h3\s*\{[^}]*font-weight:\s*500/);
  });

  it("the legal page keeps the product's 16px phone gutter", () => {
    expect(rule("legal.css", ".waka-legal-page")).toMatch(
      /padding:\s*var\(--sp-24\) max\(var\(--sp-16\), env\(safe-area-inset-right\)\) var\(--sp-64\) max\(var\(--sp-16\), env\(safe-area-inset-left\)\)/,
    );
  });

  it("what you said in onboarding is set at the size you type", () => {
    expect(rule("onboarding.css", ".onb-said-words")).toMatch(/font-size:\s*var\(--t-writing\)/);
  });
});
