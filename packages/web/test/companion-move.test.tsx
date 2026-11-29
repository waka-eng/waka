// @vitest-environment jsdom
/**
 * A PRESSED CREATURE MOVES, AS A TAPPED ONE DOES AT HOME.
 *
 * Founder, 2026-11-28: "When tapping on the character in principle, it should
 * also like move and react even if the speech bubble is same every time."
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): browser APIs only. `requestAnimationFrame`
 * and `cancelAnimationFrame` so frames run on a stated clock, `performance.now`
 * as that clock, `window.matchMedia` for reduced motion, and `Math.random` so
 * which move plays can be stated. Nothing of ours is replaced.
 * What is asserted is the transform `Companion` writes on its body's canvas.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Companion, restingRect } from "../src/components/Companion";
import { FLOURISH_MS } from "../src/character/flourish";
import { FLARE_SECONDS } from "../src/character/raster";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
let frames: FrameRequestCallback[] = [];
let clock = 1000;

function mount(node: JSX.Element): HTMLDivElement {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(node));
  return host;
}

function reducedMotion(on: boolean): void {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: on && query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} }),
  });
}

/** Runs the frame loop to `until` (ms on the mocked clock), a frame each 16ms. */
function runTo(until: number): void {
  while (clock < until) {
    clock = Math.min(until, clock + 16);
    const due = frames;
    frames = [];
    act(() => { for (const frame of due) frame(clock); });
  }
}

const body = (page: HTMLElement) => page.querySelector<HTMLCanvasElement>("canvas")!;
const LONGEST = Math.max(...Object.values(FLOURISH_MS));

beforeEach(() => {
  frames = [];
  clock = 1000;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
  vi.stubGlobal("cancelAnimationFrame", () => { /* the loop re-requests what it needs */ });
  vi.spyOn(performance, "now").mockImplementation(() => clock);
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null; host = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Companion, tapped", () => {
  it("plays a move on a tap, as a transform on its own body pivoting at its feet", () => {
    reducedMotion(false);
    const page = mount(<Companion size={96} />);
    expect(body(page).style.transform).toBe("");
    act(() => { page.querySelector("button")!.click(); });
    runTo(clock + 120);
    expect(body(page).style.transform).toMatch(/translate\(.*rotate\(.*scale\(/);
    /* the feet: the canvas's bleed above the bottom, never its centre */
    expect(body(page).style.transformOrigin).toMatch(/^50% \d+px$/);
    expect(parseFloat(body(page).style.transformOrigin.split(" ")[1]!)).toBeGreaterThan(96 / 2);
  });

  it("plays a different move on the next tap, even when chance would repeat it", () => {
    reducedMotion(false);
    /* Chance always says "the first one": a repeat unless the last is excluded. */
    vi.spyOn(Math, "random").mockReturnValue(0);
    const page = mount(<Companion size={96} />);
    const seen: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      act(() => { page.querySelector("button")!.click(); });
      const began = clock;
      runTo(began + 160);
      seen.push(body(page).style.transform);
      runTo(began + LONGEST + 100);
    }
    expect(seen[0]).not.toBe(seen[1]);
    expect(seen[1]).not.toBe(seen[2]);
  });

  it("comes back exactly to rest when the move is over, and stops asking for frames", () => {
    reducedMotion(false);
    const page = mount(<Companion size={96} />);
    act(() => { page.querySelector("button")!.click(); });
    runTo(clock + Math.max(LONGEST, FLARE_SECONDS * 1000) + 50);
    expect(body(page).style.transform).toBe("");
    expect(frames).toHaveLength(0);
  });

  it("chains fast taps and still settles to rest once they stop", () => {
    reducedMotion(false);
    const page = mount(<Companion size={96} />);
    for (let i = 0; i < 10; i += 1) {
      act(() => { page.querySelector("button")!.click(); });
      runTo(clock + 50);
      expect(body(page).style.transform).not.toBe("");
    }
    runTo(clock + LONGEST + FLARE_SECONDS * 1000);
    expect(body(page).style.transform).toBe("");
  });

  it("only lights, never moves, under reduced motion", () => {
    reducedMotion(true);
    vi.useFakeTimers();
    const page = mount(<Companion size={96} />);
    act(() => { page.querySelector("button")!.click(); });
    expect(page.querySelector(".waka-companion")!.hasAttribute("data-lit")).toBe(true);
    expect(frames).toHaveLength(0);
    act(() => { vi.advanceTimersByTime(200); });
    expect(body(page).style.transform).toBe("");
  });

  it("never moves when it takes no press", () => {
    reducedMotion(false);
    const page = mount(<Companion size={96} pressable={false} />);
    expect(page.querySelector("button")).toBeNull();
    act(() => { body(page).click(); });
    runTo(clock + 200);
    expect(body(page).style.transform).toBe("");
    expect(body(page).style.transformOrigin).toBe("");
  });

  it("a page's flareKey only lights it; a move is the tap's", () => {
    reducedMotion(false);
    const page = mount(<Companion size={96} flareKey={0} />);
    act(() => root!.render(<Companion size={96} flareKey={1} />));
    runTo(clock + 120);
    expect(page.querySelector(".waka-companion")!.hasAttribute("data-lit")).toBe(true);
    expect(body(page).style.transform).toBe("");
  });

  it("is measured at rest mid-move, for the crossing to land on, and keeps the move", () => {
    reducedMotion(false);
    const page = mount(<Companion size={96} />);
    act(() => { page.querySelector("button")!.click(); });
    runTo(clock + 120);
    const canvas = body(page);
    const moving = canvas.style.transform;
    let seen = "unmeasured";
    vi.spyOn(canvas, "getBoundingClientRect").mockImplementation(() => { seen = canvas.style.transform; return new DOMRect(0, 0, 10, 10); });
    restingRect(canvas);
    expect(seen).toBe("");
    expect(canvas.style.transform).toBe(moving);
  });
});
