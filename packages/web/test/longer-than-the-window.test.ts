/**
 * WHAT THIS MOCKS, AND WHY (gate G6)
 * Nothing. It reads the sheets that ship; no layer stands between.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const sheet = (name: string) => readFileSync(resolve(import.meta.dirname, "../src/styles", name), "utf8");

/* Looked at in a browser with the text at 200%, at 320x568 and 390x664 (2026-12-31). jsdom lays nothing out, so what is held here is the rule. */
it("what waits under WAKA's sentence does not stand in the middle of it once the text is much larger", () => {
  const opened = sheet("opened.css");
  const waits = opened.indexOf(".jar-char-bubble-acts { position: sticky;");
  const own = opened.search(/\.waka-over-one\[data-larger\][^\n]*> \.jar-char-bubble-acts \{ position: static;/);
  expect(waits).toBeGreaterThan(-1);
  expect(own, "after the one it takes the place of").toBeGreaterThan(waits);
  expect(readFileSync(resolve(import.meta.dirname, "../src/components/SavesOverlay.tsx"), "utf8")).toMatch(/data-larger=\{wordsAreMuchLarger\(\) \? "" : undefined\}/);
});

it("a sentence longer than Principles goes out softly at both ends", () => {
  expect(sheet("claims.css")).toMatch(/\.waka-page--timeless > \.waka-over\.waka-over--principles:has\(\.waka-ground-being\) \{[^}]*\n  mask-image: linear-gradient\(to bottom, transparent 0, black 48px, black calc\(100% - 24px\), transparent\)/);
});

it("what WAKA is doing in a chat grows down, never up onto WAKA", () => {
  expect(sheet("chat.css")).toMatch(/\.chat-messages \.chat-waiting \.chat-thinking \{ height: auto; min-height: calc\(var\(--t-chat\) \* 1\.6\); \}/);
});

it("writing beside a picture never touches WAKA's bubble", () => {
  const gaps = [...sheet("opened.css").matchAll(/\[style\*="--over-waka"\][^\n]*> \.jar-char-bubble-body \{[^}\n]*margin-top: var\(--sp-(\d+)\) !important/g)].map(m => Number(m[1]));
  expect(gaps).toEqual([20, 12]);
});
