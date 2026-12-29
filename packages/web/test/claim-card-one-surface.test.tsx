// @vitest-environment jsdom
/**
 * A CLAIM CARD IS ONE CARD, AND ITS KOREAN KEEPS ITS WORDS (founder,
 * 2026-12-23, of a principle card: "idk y but this is so ugly").
 *
 * Two faults on one card. The card material is nearly clear glass, so the
 * next card in the pile showed THROUGH the front one as a second, smaller
 * card inside it. And under `<html lang="en">` nothing marked the Korean
 * sentence as Korean, so it broke inside a word: "어 / 려워질".
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; it renders the slip and the
 * bubble's words, and reads one stylesheet.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { expect, it } from "vitest";
import { ClaimSlip } from "../src/components/ClaimSlip";
import { BreathWords } from "../src/components/BreathWords";

const STYLES = resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles");
const sheet = (file: string) => readFileSync(resolve(STYLES, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/* REPLACED 2026-12-27 (founder: "why not centered", "i also think this design
   can be prettier"): the next card's edge behind the front one (2026-10-15)
   went with the dark slip. A sitting is one bubble over the creature, and a
   bubble has nothing behind it. */
it("draws no second card behind the one being asked", () => {
  expect(sheet("claims.css")).not.toMatch(/\.jar-pick-behind|\.jar-pick--low/);
});


it("marks a Korean statement as Korean, and an English one as English", async () => {
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host);
  const slip = (label: string) => <ClaimSlip id="c" tone="reading" label={label} labelKeep="Yes" labelNot="Not really"
    savingLabel="Saving…" failureLabel="Failed" onAnswer={async () => {}}><span className="jar-pick-statement">{label}</span></ClaimSlip>;
  await act(async () => root.render(slip("사람이 많은 기업은 효율을 내기 어려워질 거라고 생각해요.")));
  expect(host.querySelector(".jar-pick-slip")?.getAttribute("lang")).toBe("ko");
  await act(async () => root.render(slip("Big companies will find it harder to stay efficient.")));
  /* 2026-12-29: it said nothing, and a Korean voice read it out */
  expect(host.querySelector(".jar-pick-slip")?.getAttribute("lang")).toBe("en");
  await act(async () => root.unmount()); host.remove();
});

it("marks a Korean line the creature says as Korean, once for the whole sentence", async () => {
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<span><BreathWords text="두 번 다 자기 손으로 만드는 사람을 남겼어요." /></span>));
  const phrases = [...host.querySelectorAll(".jar-bubble-ph")];
  expect(phrases.length).toBeGreaterThan(0);
  /* one element holds the phrases, and is one stop for VoiceOver (2026-12-29) */
  const whole = phrases[0]!.parentElement!;
  expect([whole.getAttribute("lang"), whole.getAttribute("role"), whole.children.length]).toEqual(["ko", "text", phrases.length]);
  await act(async () => root.render(<span><BreathWords text="You kept the long way home twice." /></span>));
  expect(host.querySelector(".jar-bubble-ph")!.parentElement!.getAttribute("lang")).toBe("en");
  await act(async () => root.unmount()); host.remove();
});
