// @vitest-environment jsdom
/**
 * THE BUBBLE'S WORDS COME INTO FOCUS PHRASE BY PHRASE, AND STAY ONE SENTENCE
 * (design "WAKA dreamy pass", a).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; the component renders into a
 * real DOM and the stylesheet is read as text.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";

import { BreathWords, phrases } from "../src/components/BreathWords";

const MATERIAL = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles/material.css"), "utf8");

it("cuts after punctuation or every few words, never more than five, and loses nothing", () => {
  const said = "You save the moments people choose less, so one thing can matter more.";
  const parts = phrases(said);
  expect(parts.join("")).toBe(said);
  expect(parts.length).toBeGreaterThan(1);
  expect(parts.length).toBeLessThanOrEqual(5);
  const long = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
  expect(phrases(long).length).toBeLessThanOrEqual(5);
  expect(phrases(long).join("")).toBe(long);
  const ko = "얼마나 위대하고 싶은지 = 얼마나 포기 할 수 있는지";
  expect(phrases(ko).join("")).toBe(ko);
  expect(phrases("Hi.")).toEqual(["Hi."]);
});

it("reads as one sentence to a screen reader and to textContent", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("span");
  document.body.append(host);
  const root = createRoot(host);
  const said = "You save the moments people choose less, so one thing can matter more.";
  act(() => root.render(<BreathWords text={said} />));
  expect(host.textContent).toBe(said);
  const spans = [...host.querySelectorAll<HTMLElement>(".jar-bubble-ph")];
  expect(spans.length).toBeGreaterThan(1);
  expect(spans.map(span => span.style.getPropertyValue("--ph"))).toEqual(spans.map((_, at) => String(at)));
  act(() => root.unmount());
  host.remove();
});

it("is staggered by the motion tokens and still under reduced motion", () => {
  /* only for what the person caused: a breath (a tap, an answer) or the
     walk to Principles */
  expect(MATERIAL).toMatch(/\.jar-char-bubble--breath-a \.jar-bubble-ph,\s*\.waka-ground-bubble \.jar-bubble-ph \{\s*animation: jar-bubble-focus var\(--dur-focus\) var\(--ease-settle\) backwards;\s*animation-delay: calc\(180ms \+ var\(--ph, 0\) \* var\(--dur-stagger\)\);/);
  expect(MATERIAL).not.toMatch(/(?<![-\w])\.jar-char-bubble-body \.jar-bubble-ph \{/);
  const reduced = MATERIAL.slice(MATERIAL.indexOf("@media (prefers-reduced-motion: reduce)"));
  expect(reduced).toMatch(/\.jar-char-bubble-body \.jar-bubble-ph,[\s\S]*?\{ animation: none; \}/);
});
