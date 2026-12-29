// @vitest-environment jsdom
/**
 * THE HELLO IS ONE PAGE, AND ONE PRESS PASSES IT.
 *
 * This file held the 2026-11-26 ruling (the iOS audit, "do all 6"): a quiet
 * Skip, and a swipe between the intro's four beats. Founder, 2026-12-26, of
 * the first-run pages: "I took screenshots of all the things that look
 * 'off'", and the bar, "Every single text and design component must earn its
 * place so we strip out anything not absolutely necessary", with standing
 * permission that simplicity replaces an earlier ruling. The four beats are
 * one page now, so there is nothing to skip and nothing to swipe to; what
 * that ruling protected (nobody is held in the intro) is held here instead:
 * one press goes on, at once.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. `OnboardingIntro` is rendered
 * alone, the way `Onboarding` mounts it.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OnboardingIntro } from "../src/components/onboarding/OnboardingIntro";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

it("passes on one press, with no Skip, no dots and no second page", async () => {
  const done = vi.fn();
  await act(async () => root.render(<OnboardingIntro locale="en-US" onDone={done} />));
  expect(host.querySelector(".onb-skip, .onb-dots, .onb-dot")).toBeNull();
  const buttons = [...host.querySelectorAll("button")];
  expect(buttons.map((button) => button.textContent), "signed in, the hello has exactly one act").toEqual(["Start"]);
  await act(async () => buttons[0]!.click());
  expect(done, "the pebble did not go on at once").toHaveBeenCalledTimes(1);
});

/* REPLACED 2026-12-27 ("now two things to read"): this held "a sentence and
   one line". The hello is one sentence; see `first-run.test.tsx`.
   2026-12-28: over the bubble stands what the sentence was made from, an
   example (`.onb-shown`), and nothing else. */
/* THE PROMISE IS THE PICTURE OF THE MOMENT (2026-12-29): two inspirations, a light
   between them and what WAKA makes of them, as the page a line opens has them. */
it("stands a light between the two, as their own two have it", async () => {
  await act(async () => root.render(<OnboardingIntro locale="ko-KR" onDone={() => undefined} />));
  const rows = [...host.querySelectorAll(".onb-shown > ul > li")];
  expect(rows.map((row) => row.className)).toEqual(["", "waka-line-light", ""]);
  expect(rows[1]!.getAttribute("aria-hidden"), "a light is read out as an empty item").toBe("true");
});

it("says one thing in one voice: the creature's bubble, one sentence", async () => {
  for (const locale of ["en-US", "ko-KR"] as const) {
    await act(async () => root.render(<OnboardingIntro locale={locale} onDone={() => undefined} />));
    const bubble = host.querySelector(".onb-say")!;
    expect(bubble.querySelectorAll("h1, p")).toHaveLength(1);
    /* nothing is said outside the bubble but the act */
    const outside = [...host.querySelectorAll("h1, h2, p")].filter((node) => !bubble.contains(node));
    expect(outside.splice(0, 1).map((node) => node.parentElement?.className)).toEqual(["onb-shown"]);
    expect(outside).toEqual([]);
  }
});
