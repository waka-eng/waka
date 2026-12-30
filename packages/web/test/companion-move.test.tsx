// @vitest-environment jsdom
/**
 * A PRESSED CREATURE MOVES, AS A TAPPED ONE DOES AT HOME.
 *
 * Founder, 2026-11-28: "When tapping on the character in principle, it should
 * also like move and react even if the speech bubble is same every time."
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): browser APIs only. `requestAnimationFrame`
 * and `cancelAnimationFrame` so frames run on a stated clock, `performance.now`
 * as that clock, and `window.matchMedia` for reduced motion. The last case also has `helpers/canvas-stub`
 * answer for the canvas jsdom lacks. Nothing of ours is replaced.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Companion, type CompanionHandle } from "../src/components/Companion";
import "../src/character/answers";
import { GESTURE_EASE_MS } from "../src/character/gesture";
import { FLARE_SECONDS } from "../src/character/raster";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
let frames: FrameRequestCallback[] = [];
let clock = 1000;
let reduce = false;
let listeners: Array<() => void> = [];
/** The person switches reduced motion, and the media query says so. */
function setReduce(on: boolean): void {
  reduce = on;
  act(() => { for (const changed of listeners) changed(); });
}

function mount(node: JSX.Element): HTMLDivElement {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(node));
  return host;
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

/** The element holding the body and its light: what a move moves. */
const holder = (page: HTMLElement) => page.querySelector<HTMLElement>(".waka-companion")!;
const tap = (page: HTMLElement) => act(() => { page.querySelector("button")!.click(); });
/** The longest a press lasts: rolled over by five of them. */
const LONGEST = 1500;
const offset = (transform: string) => {
  const m = /translate\(([-\d.e]+)px, ([-\d.e]+)px\)/.exec(transform);
  return m ? { x: Number(m[1]), y: Number(m[2]) } : { x: 0, y: 0 };
};

beforeEach(() => {
  frames = [];
  clock = 1000;
  reduce = false;
  listeners = [];
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      get matches() { return reduce && query.includes("reduce"); },
      media: query,
      addEventListener(_type: string, changed: () => void) { listeners.push(changed); },
      removeEventListener(_type: string, changed: () => void) { listeners = listeners.filter((one) => one !== changed); },
    }),
  });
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
  it("moves its body, its light and its press target together, as one transform", () => {
    const page = mount(<Companion size={96} />);
    expect(holder(page).style.transform).toBe("");
    tap(page);
    runTo(clock + 120);
    const moved = holder(page);
    expect(moved.style.transform).toMatch(/^translate\(.*\) rotate\(.*\) matrix\(.*\) scale\(.*\)$/);
    /* the light is this element's own (`--waka-companion-reach`), and the
       body and the button are inside it: all three travel with the move */
    expect(moved.style.getPropertyValue("--waka-companion-reach")).not.toBe("");
    expect(moved.contains(page.querySelector("canvas"))).toBe(true);
    expect(moved.contains(page.querySelector("button"))).toBe(true);
    expect(page.querySelector("canvas")!.style.transform).toBe("");
  });

  /* 2026-12-30: one of seventeen tricks was drawn by lot at every press. */
  it("gives way from the side it was pressed, and rolls over at five quick ones", () => {
    const page = mount(<Companion size={96} />), press = page.querySelector("button")!;
    page.querySelector("canvas")!.getBoundingClientRect = () => new DOMRect(0, 0, 96, 96);
    const at = (x: number, y = 48) => act(() => { press.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1, clientX: x, clientY: y })); });
    const turned = () => Number(/rotate\(([-\d.e]+)rad/.exec(holder(page).style.transform)?.[1] ?? 0);
    at(20); runTo(clock + 90);
    expect(offset(holder(page).style.transform).x).toBeGreaterThan(2);
    runTo(clock + 2000);
    at(76); runTo(clock + 90);
    expect(offset(holder(page).style.transform).x).toBeLessThan(-2);
    runTo(clock + 2000);
    for (let i = 0; i < 5; i += 1) { at(20); runTo(clock + 60); }
    runTo(clock + 400);
    expect(Math.abs(turned()), "it is still standing").toBeGreaterThan(0.8);
    runTo(clock + LONGEST);
    expect(holder(page).style.transform).toBe("");
  });

  it("comes back exactly to rest when the move is over, and stops asking for frames", () => {
    const page = mount(<Companion size={96} />);
    tap(page);
    runTo(clock + Math.max(LONGEST, FLARE_SECONDS * 1000) + 50);
    expect(holder(page).style.transform).toBe("");
    expect(frames).toHaveLength(0);
  });

  it("chains fast taps without a jump and still settles to rest once they stop", () => {
    const page = mount(<Companion size={96} />);
    let prev = offset("");
    let worst = 0;
    for (let i = 0; i < 10; i += 1) {
      tap(page);
      for (let f = 0; f < 3; f += 1) {
        runTo(clock + 16);
        const now = offset(holder(page).style.transform);
        worst = Math.max(worst, Math.abs(now.x - prev.x), Math.abs(now.y - prev.y));
        prev = now;
      }
    }
    /* well under a body's leap (0.4 of 96px) in any one frame */
    expect(worst).toBeLessThan(96 * 0.2);
    runTo(clock + LONGEST * 3 + FLARE_SECONDS * 1000);
    expect(holder(page).style.transform).toBe("");
  });

  it("holds one still pose under reduced motion, and is back", () => {
    reduce = true;
    const page = mount(<Companion size={96} />);
    tap(page);
    expect(holder(page).hasAttribute("data-lit")).toBe(true);
    const seen = new Set<string>(), until = clock + 560;
    while (clock < until) { runTo(clock + 16); seen.add(holder(page).style.transform); }
    expect([...seen], "it moved").toHaveLength(1); expect([...seen][0]).not.toBe("");
    runTo(clock + 200);
    expect(holder(page).style.transform).toBe(""); expect(frames).toHaveLength(0);
  });

  it("eases to rest when reduced motion is switched on mid-move: no jump, no finishing the move", () => {
    const page = mount(<Companion size={96} />);
    tap(page);
    runTo(clock + 200);
    const before = offset(holder(page).style.transform);
    setReduce(true);
    runTo(clock + 16);
    const after = offset(holder(page).style.transform);
    expect(Math.abs(after.y - before.y)).toBeLessThan(96 * 0.1);
    runTo(clock + GESTURE_EASE_MS);
    expect(holder(page).style.transform).toBe("");
  });

  it("never moves when it takes no press", () => {
    const page = mount(<Companion size={96} pressable={false} />);
    expect(page.querySelector("button")).toBeNull();
    act(() => { page.querySelector("canvas")!.click(); });
    runTo(clock + 200);
    expect(holder(page).style.transform).toBe("");
  });

  it("a page's flareKey only lights it; a move is the tap's", () => {
    const page = mount(<Companion size={96} flareKey={0} />);
    act(() => root!.render(<Companion size={96} flareKey={1} />));
    runTo(clock + 120);
    expect(holder(page).hasAttribute("data-lit")).toBe(true);
    expect(holder(page).style.transform).toBe("");
  });

  it("lands before the walk home reads where it stands: eased, then told", () => {
    const handle = { current: null as CompanionHandle | null };
    const page = mount(<Companion size={96} handle={handle} />);
    expect(handle.current!.spot()).toBeNull(); // jsdom lays nothing out
    tap(page);
    runTo(clock + 150);
    expect(holder(page).style.transform).not.toBe("");
    const done = vi.fn();
    handle.current!.settle(done);
    expect(done).not.toHaveBeenCalled();
    runTo(clock + GESTURE_EASE_MS + 32);
    expect(done).toHaveBeenCalledTimes(1);
    expect(holder(page).style.transform).toBe("");
    /* already still: at once */
    const now = vi.fn();
    handle.current!.settle(now);
    expect(now).toHaveBeenCalledTimes(1);
  });

  it("only lights on a press while it is landing for the walk home, so the walk is never held up", () => {
    const handle = { current: null as CompanionHandle | null };
    const page = mount(<Companion size={96} handle={handle} />);
    tap(page);
    runTo(clock + 150);
    const done = vi.fn();
    handle.current!.settle(done);
    for (let i = 0; i < 5; i += 1) { tap(page); runTo(clock + 16); }
    expect(holder(page).hasAttribute("data-lit")).toBe(true);
    runTo(clock + GESTURE_EASE_MS);
    expect(done).toHaveBeenCalledTimes(1);
    expect(holder(page).style.transform).toBe("");
  });

  it("still tells whoever waits on it when it goes away mid-landing, after the commit, never through the dying one", async () => {
    const handle = { current: null as CompanionHandle | null };
    const page = mount(<Companion size={96} handle={handle} />);
    tap(page);
    runTo(clock + 150);
    let seen: CompanionHandle | null | "untold" = "untold";
    const done = vi.fn(() => { seen = handle.current; });
    handle.current!.settle(done);
    act(() => root!.unmount());
    root = null;
    expect(done).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(done).toHaveBeenCalledTimes(1);
    expect(seen).toBeNull();
  });

  it("answers a landing cut short by a replacement with the replacement in place", async () => {
    const handle = { current: null as CompanionHandle | null };
    const page = mount(<div><Companion key="first" size={96} handle={handle} /></div>);
    tap(page);
    runTo(clock + 150);
    const first = handle.current;
    let seen: CompanionHandle | null = null;
    const done = vi.fn(() => { seen = handle.current; });
    first!.settle(done);
    act(() => root!.render(<div><Companion key="second" size={88} handle={handle} /></div>));
    await Promise.resolve();
    expect(done).toHaveBeenCalledTimes(1);
    expect(seen).not.toBeNull();
    expect(seen).not.toBe(first);
  });

  it("tells a waiting walk it landed when a reduced-motion press finds the landing already over", () => {
    const handle = { current: null as CompanionHandle | null };
    const page = mount(<Companion size={96} handle={handle} />);
    tap(page);
    runTo(clock + 150);
    const done = vi.fn();
    handle.current!.settle(done);
    /* the landing ends with no frame run to notice it, then a press under
       reduced motion cancels the loop: the walk must still hear */
    clock += GESTURE_EASE_MS + 50;
    frames = [];
    setReduce(true);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    tap(page);
    expect(done).toHaveBeenCalledTimes(1);
  });
});

/* WHICH WAY IT FACES IS WHAT IT IS ATTENDING TO (2026-12-29). jsdom has no
   canvas: `helpers/canvas-stub` answers for one, and the eyes are where the
   body's ellipses were asked for. */
describe("Companion, looking", () => {
  it("turns its head to something over a few frames, back again, at once with less motion, and rests between", async () => {
    const { installCanvasStub } = await import("./helpers/canvas-stub");
    installCanvasStub();
    const drawn: number[] = [], real = HTMLCanvasElement.prototype.getContext;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement, ...args: unknown[]) {
      const pen = (real as (...a: unknown[]) => CanvasRenderingContext2D | null).apply(this, args);
      if (pen) { const ellipse = pen.ellipse; pen.ellipse = (...at: Parameters<typeof ellipse>) => { drawn.push(at[0]); }; }
      return pen;
    } as never);
    const page = mount(<Companion size={96} pressable={false} />);
    const eyes = () => (drawn.at(-1)! + drawn.at(-2)!) / 2, front = eyes();
    act(() => root!.render(<Companion size={96} pressable={false} look={{ x: 1, y: 0 }} />));
    runTo(clock + 40); const part = eyes();
    runTo(clock + 900); const full = eyes();
    expect(part, "it jumps there").toBeLessThan(full); expect(full - front, "nobody could see it").toBeGreaterThan(5);
    drawn.length = 0; runTo(clock + 500);
    expect(drawn, "it draws while nothing moves").toEqual([]);
    act(() => root!.render(<Companion size={96} pressable={false} look={null} />)); runTo(clock + 900);
    expect(eyes()).toBeCloseTo(front, 1);
    setReduce(true); act(() => root!.render(<Companion size={96} pressable={false} look={{ x: 1, y: 0 }} />)); runTo(clock + 20);
    expect(eyes()).toBeCloseTo(full, 1); expect(page.querySelector("canvas")).not.toBeNull();
  });
});
