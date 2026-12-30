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

import { BreathWords, heldTogether, phrases } from "../src/components/BreathWords";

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

it("a sentence that changes is new spans, never old spans holding new words", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("span");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<BreathWords text="The first thing said, and its end." />));
  const before = host.querySelector(".jar-bubble-ph");
  act(() => root.render(<BreathWords text="Something else, said on its own." />));
  expect(host.querySelector(".jar-bubble-ph")).not.toBe(before);
  act(() => root.unmount());
  host.remove();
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
  expect(MATERIAL).toMatch(/\.jar--breath-a \.jar-char-bubble \.jar-bubble-ph \{\s*animation: jar-bubble-focus var\(--dur-focus\) var\(--ease-settle\) backwards;\s*animation-delay: calc\(180ms \+ var\(--ph, 0\) \* var\(--dur-stagger\)\);/);
  /* nothing else animates the phrases: a sentence that arrives on its own
     simply appears */
  const animated = [...MATERIAL.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media[\s\S]*$/, "").matchAll(/([^{}]*\.jar-bubble-ph[^{}]*)\{[^}]*animation:/g)].map(m => m[1]!.trim());
  for (const selector of animated) expect(selector).toMatch(/^\.jar--breath-[ab] /);
  const reduced = MATERIAL.slice(MATERIAL.indexOf("@media (prefers-reduced-motion: reduce)"));
  expect(reduced).toMatch(/\.jar:is\(\.jar--breath-a, \.jar--breath-b\) \.jar-char-bubble \.jar-bubble-ph,[\s\S]*?\{ animation: none; \}/);
});

/* 2026-12-30: "꺼내 보여 / 주는 자리가" with room left on the line. */
it("keeps a small word on the line of the one it leans on, and changes no letter of it", () => {
  const host = document.createElement("span");
  document.body.append(host);
  const root = createRoot(host);
  for (const [said, held] of [["생각을 꺼내 보여 주는 자리가 필요했던 것 같아요", ["보여 주는", "필요했던 것"]], ["혼자 있을 때 다 풀려요", ["있을 때", "다 풀려요"]], ["You came back to the shop twice", ["to the shop"]]] as const) {
    act(() => root.render(<BreathWords text={said} />));
    expect(host.textContent).toBe(said);
    const boxes = [...host.querySelectorAll(".waka-held-together")].map(node => node.textContent!);
    for (const pair of held) expect(boxes.some(box => box.includes(pair)), `${pair} may part, in ${boxes.join(" | ")}`).toBe(true);
  }
  act(() => root.unmount());
  host.remove();
});

/* THE FIRST SENTENCE EVERY STUDENT SEES (January 10 walked, 2026-12-30): "한 말이든," and "하나만" were held as a
   pair across the break between them, so they stood as two rows in the middle of one line and the sentence
   could not be read. */
it("never holds two words together across a written line break", () => {
  const said = "캡처든 누가 한 말이든,\n하나만 저장해 볼래요?";
  const host = document.createElement("div"), root = createRoot(host);
  act(() => root.render(<BreathWords text={said} />));
  expect(host.textContent).toBe(said);
  const held = [...host.querySelectorAll(".waka-held-together")].map((box) => box.textContent);
  expect(held.length).toBeGreaterThan(0);
  expect(held.filter((words) => words!.includes("\n"))).toEqual([]);
  act(() => root.unmount());
  expect(heldTogether("하나만 저장해 볼래요?")).toBeTruthy();
});
