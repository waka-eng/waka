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
 * THE STYLESHEETS ARE PARSED, NOT GREPPED (code review, 2026-11-29). A regex
 * over the text finds the first matching rule and stops; this walks every
 * rule, including those nested in `@layer` and `@media`, and splits each
 * selector list so a check about `body` cannot be satisfied or dodged by a
 * rule for `html, body`.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). Nothing. It reads stylesheets and
 * component sources off disk as text, exactly as `type-scale.test.ts` and
 * `contrast.test.ts` do; the measurement it stands for was taken in a real
 * browser and is recorded in the audit.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../src");
const STYLES = resolve(SRC, "styles");
const SHEETS = readdirSync(STYLES).filter((name) => name.endsWith(".css"));

interface Rule {
  file: string;
  /** Each selector of the list, trimmed. */
  selectors: string[];
  /** The at-rules it sits inside, outermost first. */
  context: string[];
  decls: Array<[property: string, value: string]>;
}

/** Every style rule in a sheet, at any depth of `@layer` / `@media` / `@supports`. */
function parse(file: string): Rule[] {
  const text = readFileSync(resolve(STYLES, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, " ");
  const rules: Rule[] = [];
  const walk = (body: string, context: string[]): void => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf("{", i);
      if (open === -1) return;
      const head = body.slice(i, open).trim().replace(/^[;\s]+/, "");
      let depth = 1;
      let j = open + 1;
      while (j < body.length && depth > 0) {
        if (body[j] === "{") depth++;
        else if (body[j] === "}") depth--;
        j++;
      }
      const inner = body.slice(open + 1, j - 1);
      if (head.startsWith("@")) {
        if (!/^@(keyframes|font-face)/.test(head)) walk(inner, [...context, head]);
      } else {
        const tail = head.lastIndexOf(";");
        const selector = (tail === -1 ? head : head.slice(tail + 1)).trim();
        rules.push({
          file,
          selectors: splitSelectors(selector),
          context,
          decls: inner
            .split(";")
            .map((d) => d.trim())
            .filter((d) => d.includes(":"))
            .map((d) => [d.slice(0, d.indexOf(":")).trim().toLowerCase(), d.slice(d.indexOf(":") + 1).trim()] as [string, string]),
        });
      }
      i = j;
    }
  };
  walk(text, []);
  return rules;
}

/** A selector list split at top-level commas (not those inside `:is()` / `:where()`). */
function splitSelectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let k = 0; k < list.length; k++) {
    if (list[k] === "(") depth++;
    else if (list[k] === ")") depth--;
    else if (list[k] === "," && depth === 0) {
      out.push(list.slice(start, k).trim());
      start = k + 1;
    }
  }
  out.push(list.slice(start).trim());
  return out.map((s) => s.replace(/\s+/g, " ")).filter(Boolean);
}

const RULES = SHEETS.flatMap(parse);
const where = (r: Rule): string => `${r.file}: ${[...r.context, r.selectors.join(", ")].join(" › ")}`;
const value = (r: Rule, property: string): string | undefined => r.decls.findLast(([p]) => p === property)?.[1];
/** Rules naming exactly this selector (one entry of their list). */
const rulesFor = (selector: string): Rule[] => RULES.filter((r) => r.selectors.includes(selector.replace(/\s+/g, " ")));
/** The value a selector is given for a property, across every rule that names it. */
const declared = (selector: string, property: string): string[] =>
  rulesFor(selector).map((r) => value(r, property)).filter((v): v is string => v !== undefined);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}
const TSX = sources(SRC).filter((path) => path.endsWith(".tsx"));

describe("Korean keeps its words whole, and only Korean", () => {
  it("is set once, on whatever carries a Korean lang, and wraps long strings", () => {
    const carriers = RULES.filter((r) => value(r, "word-break") === "keep-all");
    expect(carriers.map(where).filter((w) => !w.includes('[lang|="ko"]') && !w.includes(".jar-share-inline"))).toEqual([]);
    expect(declared('[lang|="ko"]', "word-break")).toEqual(["keep-all"]);
    expect(declared('[lang|="ko"]', "overflow-wrap"), "an email or a URL in Korean text must still wrap").toEqual(["anywhere"]);
  });

  it("is never on body, html or the page root, where it would hold Chinese and Japanese on one line", () => {
    for (const selector of ["body", "html", ":root", "#root", ".onb", ".login-card"]) {
      expect(declared(selector, "word-break"), selector).toEqual([]);
    }
  });

  it("nothing breaks inside words or refuses to wrap, except a raw command", () => {
    const offenders = RULES.filter((r) => {
      const wb = value(r, "word-break");
      const ow = value(r, "overflow-wrap") ?? value(r, "word-wrap");
      const bad = (wb !== undefined && /^(break-all|break-word|normal)$/.test(wb)) || ow === "normal";
      return bad && !r.selectors.some((s) => s.includes("waka-mcp-commands"));
    }).map(where);
    expect(offenders).toEqual([]);
  });

  it("no component sets its own word breaking inline", () => {
    const inline = TSX.filter((path) => !path.endsWith("MobileChecks.tsx"))
      .filter((path) => /\b(wordBreak|lineBreak)\s*:/.test(readFileSync(path, "utf8")));
    expect(inline).toEqual([]);
  });

  it("saved sentences in the lists say when they are Korean", () => {
    /* Trash's rows are Settings' (2026-12-28, one Trash; `TrashRow` is gone),
       and theirs says it too. */
    expect(readFileSync(resolve(SRC, "components/SettingsTrash.tsx"), "utf8")).toMatch(/lang=\{textLang\(words\)\}>\{words\}/);
    for (const file of ["components/ArchiveDays.tsx", "components/ConversationsOverlay.tsx"]) {
      const source = readFileSync(resolve(SRC, file), "utf8");
      const leads = source.match(/<span className="waka-list-lead(?: [\w -]+)?"[^>]*>/g) ?? [];
      expect(leads.length, file).toBeGreaterThan(0);
      for (const lead of leads) expect(lead, file).toMatch(/lang=\{textLang\(/);
    }
  });
});

describe("one left edge inside a card", () => {
  /* REPLACED 2026-12-26 (founder: "Every single text and design component
     must earn its place so we strip out anything not absolutely
     necessary"; standing permission that day: simplicity wins). This case
     held Settings' and Connect's small headings 14px in, on their rows'
     words (2026-11-29). The headings are gone: Settings is one list. What
     it guards now is that they stay gone, so no edge can drift again. */
  it("Settings and Connect have no headings to misalign", () => {
    expect(RULES.filter((r) => r.selectors.some((s) => s.includes(".waka-settings-heading"))).map(where)).toEqual([]);
    for (const file of ["SettingsPanel.tsx", "ConnectTools.tsx"]) {
      expect(readFileSync(join(SRC, "components", file), "utf8"), file).not.toContain("waka-settings-heading");
    }
  });

  /* 2026-12-27 (desktop audit, SET-02): Retry is a word inside the trouble
     line, not a third thing under it, and the rule holds every page under
     Settings, not Connect alone: what stands under a group is on the rows'
     own inset. */
  it("a line under a group (loading, a note, a trouble) stands on the rows' inset, on every settings page", () => {
    expect(
      declared(".waka-account .waka-settings-section > :is(.waka-settings-note, .waka-account-failed)", "padding-inline"),
    ).toEqual(["var(--list-row-pad)"]);
  });

  it("Connect's groups keep the same 24px between them that Settings' do", () => {
    expect(rulesFor(".waka-connect .waka-settings-section + .waka-settings-section").map(where)).toEqual([]);
  });

  it("the first shelf tab's word starts on the column's edge without its press shrinking", () => {
    expect(declared(".waka-tabs", "margin-inline-start")).toContain("calc(-1 * var(--sp-14))");
    expect(declared(".waka-tab", "padding")).toContain("0 var(--sp-14)");
    const shrunk = RULES.filter((r) => r.selectors.some((s) => /^\.waka-tab(:first-child|:first-of-type)?$/.test(s) && s !== ".waka-tab") &&
      /^0/.test(value(r, "padding-inline-start") ?? ""));
    expect(shrunk.map(where), "the first tab's padding was taken away again").toEqual([]);
  });
});

describe("a heading stands apart from its form", () => {
  it("the set-up step's lone title carries the subtitle's 28px", () => {
    expect(declared("body .login-shell .login-card--setup > .login-title + :is(.login-form, .form-error)", "margin-top")).toEqual(["var(--sp-28)"]);
  });

  it("and only there: the door's error banner opens no second gap", () => {
    const unscoped = RULES.filter((r) => r.selectors.some((s) => /\.login-title \+/.test(s) && !s.includes(".login-card--setup")));
    expect(unscoped.map(where)).toEqual([]);
  });
});

describe("weights the product actually uses", () => {
  const WEIGHT = /\b(bold|bolder|[6-9]00)\b/;

  it("nothing is set heavier than 500, in font-weight or the font shorthand", () => {
    const heavy = RULES.filter((r) => r.decls.some(([p, v]) => (p === "font-weight" || p === "font") && WEIGHT.test(v))).map(where);
    expect(heavy).toEqual([]);
  });

  it("nor inline in a component", () => {
    const inline = TSX.filter((path) => /fontWeight\s*:\s*(['"]?(bold|bolder)['"]?|[6-9]00)\b/.test(readFileSync(path, "utf8")));
    expect(inline).toEqual([]);
  });

  it("headings and emphasis elements start at 500, not the browser's bold", () => {
    const base = rulesFor(":where(h1, h2, h3, h4, h5, h6, strong, b, th, dt)");
    expect(base.map((r) => value(r, "font-weight"))).toEqual(["500"]);
    expect(base[0]!.file).toBe("global.css");
  });

  it("legal headings say their weight", () => {
    expect(declared(".waka-legal-page h1", "font-weight")).toEqual(["400"]);
    expect(declared(".waka-legal-page h2", "font-weight")).toEqual(["500"]);
    expect(declared(".waka-legal-page h3", "font-weight")).toEqual(["500"]);
  });
});

describe("gutters and the size you write at", () => {
  it("the legal page keeps the product's 16px phone gutter and clears every safe area", () => {
    const padding = declared(".waka-legal-page", "padding").join(" ");
    for (const edge of ["top", "right", "bottom", "left"]) expect(padding).toContain(`env(safe-area-inset-${edge})`);
    expect(padding).toMatch(/max\(var\(--sp-16\), env\(safe-area-inset-right\)\)/);
    expect(padding).toMatch(/max\(var\(--sp-16\), env\(safe-area-inset-left\)\)/);
  });

  it("what you said in onboarding is set at the size you type, and the caret follows it", () => {
    expect(declared(".onb-said-words", "font-size")).toEqual(["var(--t-writing)"]);
    expect(declared(".onb-caret", "height")).toEqual(["1.1em"]);
  });
});
