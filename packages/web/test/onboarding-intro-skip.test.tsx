// @vitest-environment jsdom
/**
 * THE INTRO IS FOUR STEPS, AND NOBODY IS HELD IN IT.
 *
 * Founder, 2027-01-01: "I really liked my old onboarding experience ... the 4
 * things of like inspirations being fleeting ... Please bring it back." This
 * file held that ruling's first form (2026-11-26: a quiet Skip, and a swipe
 * between the steps), then its opposite (2026-12-26: one page), and holds the
 * four again.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. `OnboardingIntro` is rendered
 * alone with fake timers, the way `Onboarding` mounts it.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OnboardingIntro } from "../src/components/onboarding/OnboardingIntro";
import { TRAVEL_MS } from "../src/components/onboarding/CreatureStage";
import en from "../src/lib/i18n/messages/en-US.json";
import ko from "../src/lib/i18n/messages/ko-KR.json";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers(); });

const beat = () => host.querySelector("main")!.getAttribute("data-beat");
const act1 = () => host.querySelector<HTMLButtonElement>(".onb-peb")!;
const press = (button: HTMLButtonElement) => act(async () => button.click());
const pass = (ms = TRAVEL_MS) => act(async () => { vi.advanceTimersByTime(ms); });
const pointer = (type: string, clientX: number) => act(async () => { host.querySelector("main")!.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, clientY: 300 })); });
const welcome = { onLocale: () => undefined, onSignIn: () => undefined };

it.each([["en-US", en], ["ko-KR", ko]] as const)("says the four things, one at a time, then goes on: %s", async (locale, words) => {
  const done = vi.fn();
  await act(async () => root.render(<OnboardingIntro locale={locale} onDone={done} welcome={welcome} />));
  const titles = [words.onboardingPileTitle, words.onboardingTapTitle, words.onboardingReadTitle, words.onboardingPeopleTitle];
  const acts = [words.onboardingBegin, words.onboardingNext, words.onboardingNext, words.onboardingStart];
  for (let at = 0; at < 4; at += 1) {
    expect([...host.querySelectorAll("h1")].map((one) => one.textContent)).toEqual([titles[at]]);
    expect(act1().textContent).toBe(acts[at]);
    if (at === 0) expect(host.querySelector(".onb-say")?.textContent).toBe(words.onboardingHello);
    expect([...host.querySelectorAll(".onb-dot")].map((dot) => dot.classList.contains("onb-dot--on"))).toEqual([0, 1, 2, 3].map((dot) => dot === at));
    expect(done).not.toHaveBeenCalled();
    await press(act1());
  }
  await press(act1());
  await pass();
  expect(done, "Start did not go on, or went on twice").toHaveBeenCalledTimes(1);
});

it("contrasts the familiar saving thought with what actually happened", async () => {
  await act(async () => root.render(<OnboardingIntro locale="ko-KR" onDone={() => undefined} welcome={welcome} />));
  expect([...host.querySelectorAll(".onb-bit p")].map((one) => one.textContent)).toEqual([ko.onboardingPileLine, ko.onboardingPileLight, ko.onboardingPileRead, ko.onboardingPileWalk, ko.onboardingPilePlace]);
  expect(host.querySelector(".onb-say")!.textContent).toBe(ko.onboardingHello);
  await press(act1());
  expect(host.querySelector(".onb-say"), "the hello stood on into the next step").toBeNull();
});

it("skips straight on from any step but the last, which has only Start", async () => {
  const done = vi.fn();
  await act(async () => root.render(<OnboardingIntro locale="en-US" onDone={done} />));
  for (let at = 0; at < 3; at += 1) {
    expect(host.querySelector("[data-skip]")?.textContent).toBe("Skip");
    await press(act1());
  }
  expect(host.querySelector("[data-skip]"), "Skip stood beside Start").toBeNull();
  await act(async () => root.render(<OnboardingIntro key="again" locale="en-US" onDone={done} />));
  await press(host.querySelector<HTMLButtonElement>("[data-skip]")!);
  await pass();
  expect(done).toHaveBeenCalledTimes(1);
});

it("steps with a swipe and with the arrow keys, and stops at both ends", async () => {
  const done = vi.fn();
  await act(async () => root.render(<OnboardingIntro locale="en-US" onDone={done} />));
  await pointer("pointerdown", 100); await pointer("pointerup", 220);
  expect(beat()).toBe("0");
  await pointer("pointerdown", 300); await pointer("pointerup", 200);
  expect(beat(), "a swipe left did not step on").toBe("1");
  await pointer("pointerdown", 100); await pointer("pointerup", 120);
  expect(beat(), "a small move stepped").toBe("1");
  await pointer("pointerdown", 100); await pointer("pointerup", 220);
  expect(beat(), "a swipe right did not step back").toBe("0");
  for (let i = 0; i < 6; i += 1) await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" })); });
  await pass();
  expect([beat(), done.mock.calls.length], "an arrow key left the intro").toEqual(["3", 0]);
});

it("puts WAKA where the next page has it before that page comes", async () => {
  await act(async () => root.render(<OnboardingIntro locale="en-US" onDone={() => undefined} welcome={welcome} />));
  expect(host.querySelectorAll("[data-creature-slot]")).toHaveLength(1);
  await press(host.querySelector<HTMLButtonElement>(".onb-quiet")!);
  const slots = host.querySelectorAll("[data-creature-slot]");
  expect(slots).toHaveLength(1);
  expect(slots[0]!.parentElement!.className).toBe("onb-entry-top");
});

it("says so when what was pressed cannot be had, and the one act is to try again", async () => {
  const again = vi.fn();
  await act(async () => root.render(<OnboardingIntro locale="ko-KR" waitsFor="account" onDone={again} welcome={welcome} />));
  expect([beat(), act1().disabled]).toEqual(["3", true]);
  await act(async () => root.render(<OnboardingIntro locale="ko-KR" trouble onDone={again} welcome={welcome} />));
  expect(host.querySelector("[role=alert]")!.textContent).toBe(ko.notReached);
  expect(host.querySelector("main")!.hasAttribute("data-leaving"), "the scene stayed faded over the news").toBe(false);
  expect(act1().textContent).toBe(ko.worldRetry);
  await press(act1());
  expect(again).toHaveBeenCalledTimes(1);
});
