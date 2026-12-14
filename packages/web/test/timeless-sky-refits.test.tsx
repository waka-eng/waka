// @vitest-environment jsdom
/**
 * THE PRINCIPLES' SKY IS MEASURED WHENEVER IT CHANGES (design audit,
 * 2026-12-06, Law 6: "nothing is measured once").
 *
 * The canvas was sized at mount and never again, so a turned phone or a
 * widened window stretched the stars into ovals and slid the pole off the
 * middle until the page was left and entered again. A resize now refits it
 * and redraws the sky at rest; nothing replays.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `helpers/canvas-stub` answers the 2D
 * context jsdom lacks; `ResizeObserver`, which jsdom lacks, is a stand-in
 * the test fires by hand, as a browser does on a resize; the element's
 * box is set through `clientWidth`/`clientHeight`, which jsdom lays out as
 * zero. The real `TimelessSky` runs.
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
  /* Already played today: the sky is drawn at rest at once, no sweep. */
  const now = new Date();
  window.localStorage.setItem("waka.timeless.played", `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`);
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
    await act(async () => root.render(<TimelessSky />));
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
