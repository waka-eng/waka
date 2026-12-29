/**
 * THE SHARE'S LOOKS START ON THE COLUMN'S EDGE (design audit, 2026-12-06).
 *
 * On a desk the principle's share puts its controls in a column beside the
 * card. The four looks were centred in that column while "Show my name",
 * Edit and Customize start at its edge, so the row stood ~40px in from
 * everything under it. They start on the edge, and the row is not pulled
 * past it, which cut the chosen look's frame off on a phone.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; it reads chrome.css.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const chrome = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles/chrome.css"), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "");

it("starts the looks on the edge everything under them starts on", () => {
  const own = [...chrome.matchAll(/(?:^|\})\s*\.jar-share-looks\s*\{([^}]*)\}/g)].map(hit => hit[1]!).join(";");
  expect(own).toMatch(/justify-content:\s*flex-start/);
  expect(own).not.toMatch(/justify-content:\s*center/);
  expect(own).not.toMatch(/margin(-inline-start|-left)?:[^;]*-/);
});

it("makes the column no wider than a card a short window made smaller, from 640px up", () => {
  const card = chrome.match(/\.jar-principle-share \.jar-share-preview img \{ max-height:min\(var\(--share-col\), max\(200px, (100dvh - \d+px)\)\)/)![1]!;
  const at = chrome.lastIndexOf(".jar-seek.jar-principle-share { --share-col:");
  expect(chrome.slice(0, at).trimEnd().endsWith("@media (min-width:640px) {")).toBe(true);
  expect(at, "the sheet's own measure comes after it and wins").toBeGreaterThan(chrome.indexOf(".jar-seek.jar-thing-share, .jar-seek.jar-principle-share { --share-col:"));
  expect(chrome.slice(at, chrome.indexOf("}", at))).toContain(card);
});
