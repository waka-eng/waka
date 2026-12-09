/**
 * EVERY BUBBLE THE CREATURE SPEAKS IN IS ITS LIGHT (design audit,
 * 2026-12-06, Law 5: "Speech bubble doesn't match the grainy texture of the
 * character and the product").
 *
 * The empty chat's "What's on your mind?" was a flat cream slab on a black
 * drop shadow: the one bubble that was not the creature's light. It now
 * shares the bubble's own rules in `material.css`; chat.css only places it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; it reads two stylesheets.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const STYLES = resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles");
const sheet = (file: string) => readFileSync(resolve(STYLES, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

it("draws the empty chat's bubble with the creature bubble's own rules", () => {
  const material = sheet("material.css");
  const heads = [...material.matchAll(/([^{}]+)\{/g)].map(hit => hit[1]!.trim());
  expect(heads.some(head => /\.jar-char-bubble-body\s*,\s*\.chat-page\[data-paper\] \.chat-creature-says$/.test(head)), "fill, glow and shape").toBe(true);
  expect(heads.some(head => /\.jar-char-bubble-body::before\s*,\s*\.chat-page\[data-paper\] \.chat-creature-says::before$/.test(head)), "the caught light").toBe(true);
});

it("gives it no fill or shadow of its own to outrank them", () => {
  const chat = sheet("chat.css");
  const own = [...chat.matchAll(/\.chat-page\[data-paper\] \.chat-creature-says\s*\{([^}]*)\}/g)].map(hit => hit[1]!).join(";");
  expect(own).not.toMatch(/(^|;)\s*background\s*:/);
  expect(own).not.toMatch(/box-shadow\s*:/);
});
