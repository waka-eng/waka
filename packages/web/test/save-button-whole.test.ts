/* "영감 저장" STANDS WHOLE ON EVERY PHONE (2026-12-31): it read "영감 …" at 320, 360, 375 and 376. Its room had been set at each
   width for an older, shorter word.

   WHAT THIS MOCKS, AND WHY (gate G6): nothing. jsdom lays nothing out, so this adds the bar up from the stylesheet as shipped:
   what the row leaves the words when everything round them has given all it can. The words' own widths were measured in Chromium
   with the bar's face, and grow with the text; at every width here the sum below matched the room Chromium gave. */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import en from "../src/lib/i18n/messages/en-US.json";
import ko from "../src/lib/i18n/messages/ko-KR.json";

const read = (name: string) => readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles", name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const CSS = read("claims.css"), SYSTEM = read("system.css");
const token = (name: string): string => new RegExp(`--${name}: ([^;]+);`).exec(SYSTEM)![1]!;
const px = (value: string): number => { const of = /var\(--([\w-]+)\)/.exec(value); return of ? px(token(of[1]!)) : parseFloat(value); };
const AT = /@(media|container home-bar) ([^{]*)\{((?:[^{}]|\{[^{}]*\})*)\}/g;

/** The words' width at 16px. */
const WORDS = { ko: 68.5, en: 37.1 };

/** What a phone of `width`, its text at `text` times the usual size, gives the words. */
function room(width: number, text: number): number {
  const holds = (kind: string, asked: string) => !/hover|prefers|height/.test(asked) && [...asked.matchAll(/\((min|max)-width: ([\d.]+)(px|rem)\)/g)].every(([, end, n, unit]) => {
    const it = kind === "media" ? width : width - 32, at = Number(n) * (unit === "rem" ? 16 * text : 1);
    return end === "max" ? it <= at : it >= at;
  });
  /* Later stands over earlier, and what a width asks for stands over what every width has. */
  const base = CSS.replace(AT, ""), sheets = [base, ...[...CSS.matchAll(AT)].filter(m => holds(m[1]!, m[2]!)).map(m => m[3]!)];
  const last = (selector: string, property: string): string | undefined => sheets.flatMap(sheet => [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)])
    .filter(([, on]) => on!.split(",").some(one => new RegExp(`(^|[\\s>])\\.${selector}(\\.${selector})?$`).test(one.trim()) && !/picture|--page|:has|--away/.test(one)))
    .flatMap(([, , said]) => [...said!.matchAll(new RegExp(`(?:^|;|\\s)${property}: ([^;]+)`, "g"))].map(m => m[1]!)).at(-1);
  const sides = (value = "0") => { const parts = value.match(/var\([^)]*\)|[\d.]+(?:px)?/g)!; return px(parts[0]!) + px(parts[1] ?? parts[0]!); };
  const flat = (selector: string) => { const whole = last(selector, "padding"), inline = last(selector, "padding-inline");
    return inline ? sides(inline) : whole ? px(whole.match(/var\([^)]*\)/g)![1]!) + px(whole.match(/var\([^)]*\)/g)![3]!) : 0; };
  const round = px(last("waka-home-bar-round", "width")!), between = px(last("waka-home-bar-row", "gap")!);
  const glyphs = last("waka-home-bar-glyph", "display") === "none" ? 0 : 2;
  const glyph = px(last("waka-home-bar-glyph", "min-width") ?? last("waka-home-bar-glyph", "width")!);
  return width - 32 - 2 * round - 2 * between - flat("waka-home-bar-pill") - glyphs * (glyph + px(last("waka-home-bar-pill", "gap")!)) - flat("waka-home-bar-field");
}

it("says the words that were measured", () => {
  expect([ko.worldBarThoughtPrompt, en.worldBarThoughtPrompt], "measure the new words in a browser, then set WORDS").toEqual(["영감 저장", "Save"]);
});
it.each([320, 344, 360, 375, 376, 390, 393, 412, 430])("a phone of %i has room for the whole of the words, at every size of text", width => {
  for (const text of [1, 1.1, 1.15, 1.2, 1.25, 1.5, 2]) for (const [language, words] of Object.entries(WORDS))
    /* The bar's words stop growing at 20px. */
    expect(room(width, text), `${language}, text at ${text * 100}%`).toBeGreaterThanOrEqual(words * Math.min(16 * text, 20) / 16);
});
it("nothing round the words is of a fixed size, so a longer word takes the room before it is cut", () => {
  expect(CSS).toMatch(/\.waka-home-bar-field::before, \.waka-home-bar-field::after \{ content: ""; flex: 0 1 auto; width: /);
  /* A basis is not counted when the pill sizes itself to what is in it: it came out 32px too narrow at every width. */
  for (const [, rule] of CSS.matchAll(/\.waka-home-bar-(?:field|glyph)[^{}]*\{([^}]*)\}/g)) expect(rule).not.toMatch(/flex: [\d.]+ [\d.]+ (?!auto)/);
  expect(CSS).not.toMatch(/\.waka-home-bar-field[^{},]*\{[^}]*padding/);
});
