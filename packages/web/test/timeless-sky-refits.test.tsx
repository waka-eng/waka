// @vitest-environment jsdom
/**
 * THE SKY OF THE WALK TO PRINCIPLES: MEASURED WHENEVER IT CHANGES (design
 * audit, 2026-12-06, Law 6: "nothing is measured once"), AND GONE WHEN THE
 * WALK IS (founder, 2026-12-30: "못생겼고 헷갈림").
 *
 * The canvas was sized at mount and never again, so a turned phone or a
 * widened window stretched the stars into ovals and slid the pole off the
 * middle until the page was left and entered again. A resize refits it, and
 * the next frame draws it there. REPLACES the sky at rest and the sweep once a
 * day: nothing is drawn after the walk.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `helpers/canvas-stub` answers the 2D
 * context jsdom lacks (the walk's test has one that writes down when it is drawn on); `ResizeObserver`, which jsdom lacks, is a stand-in
 * the test fires by hand, as a browser does on a resize; the element's
 * box is set through `clientWidth`/`clientHeight`, which jsdom lays out as
 * zero; the clock and the frames
 * (`requestAnimationFrame`, `cancelAnimationFrame`) are the test's, so a walk is
 * over at once.
 * The real `TimelessSky` runs.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { TimelessSky } from "../src/components/TimelessSky";
import { installCanvasStub } from "./helpers/canvas-stub";

let host: HTMLDivElement;
let root: Root;
const observers: Array<{ fire: () => void; watching: Element[] }> = [];

beforeEach(() => {
  installCanvasStub();
  vi.stubGlobal("ResizeObserver", class {
    watching: Element[] = [];
    constructor(private readonly callback: () => void) { observers.push({ fire: () => this.callback(), watching: this.watching }); }
    observe(node: Element) { this.watching.push(node); }
    unobserve() {}
    disconnect() { this.watching.length = 0; }
  });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  observers.length = 0;
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

function sizeTo(node: HTMLCanvasElement, width: number, height: number): void {
  Object.defineProperty(node, "clientWidth", { configurable: true, value: width });
  Object.defineProperty(node, "clientHeight", { configurable: true, value: height });
}

it("refits its canvas when the page it fills changes size", async () => {
  const proto = HTMLCanvasElement.prototype;
  const before = { w: Object.getOwnPropertyDescriptor(proto, "clientWidth"), h: Object.getOwnPropertyDescriptor(proto, "clientHeight") };
  Object.defineProperty(proto, "clientWidth", { configurable: true, get: () => 390 });
  Object.defineProperty(proto, "clientHeight", { configurable: true, get: () => 844 });
  try {
    await act(async () => root.render(<TimelessSky dir={1} going="in" />));
    const canvas = host.querySelector<HTMLCanvasElement>("canvas.waka-timeless")!;
    const portrait = { width: canvas.width, height: canvas.height };
    expect(portrait.width).toBeGreaterThan(0);
    expect(observers.some(o => o.watching.includes(canvas)), "the sky watches its own box").toBe(true);

    /* The phone turns. */
    sizeTo(canvas, 844, 390);
    await act(async () => { for (const o of observers) if (o.watching.includes(canvas)) o.fire(); });
    expect(canvas.width / canvas.height).toBeCloseTo(844 / 390, 1);
    expect(canvas.width).not.toBe(portrait.width);
  } finally {
    if (before.w) Object.defineProperty(proto, "clientWidth", before.w); else delete (proto as unknown as Record<string, unknown>).clientWidth;
    if (before.h) Object.defineProperty(proto, "clientHeight", before.h); else delete (proto as unknown as Record<string, unknown>).clientHeight;
  }
});

it.each(["in", "out"] as const)("goes by while WAKA walks %s, and then draws nothing and asks for no more frames", async (going) => {
  let now = 0, frames: FrameRequestCallback[] = [];
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => frames.push(run));
  vi.stubGlobal("cancelAnimationFrame", () => { frames = []; });
  const drawn: number[] = [], nothing = () => undefined;
  const context = { setTransform: nothing, clearRect: nothing, beginPath: nothing, moveTo: nothing, lineTo: nothing, stroke: () => { drawn.push(now); } };
  const get = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
  await act(async () => root.render(<TimelessSky dir={going === "in" ? 1 : -1} going={going} />));
  for (now = 0; now < 8_000; now += 100) { const due = frames; frames = []; for (const run of due) run(now); }
  expect(drawn.length, "nothing went by").toBeGreaterThan(0);
  expect(drawn.at(-1)!, "it stood there after the walk").toBeLessThan(5_000);
  expect(frames).toEqual([]);
  expect(window.localStorage.length, "it still remembers a sweep once a day").toBe(0);
  get.mockRestore(); vi.restoreAllMocks();
});
