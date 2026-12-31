// @vitest-environment jsdom
/**
 * WAKA'S OWN DRAWING NEVER TAKES THE PAGE IT STANDS ON (2026-12-31).
 *
 * In 3 of 16 chats the whole page went to "화면을 일부 불러오지 못했어요" in the
 * middle of an answer: an eye was asked for with a radius below zero, a real
 * canvas throws at that, and the throw came out of an effect. A stub that
 * takes any number could not show it, so the one here refuses what a browser
 * refuses.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing of ours. The canvas's 2D
 * context (jsdom has none; `helpers/canvas-stub`, with a browser's own refusal
 * put back), `requestAnimationFrame`, `cancelAnimationFrame`, `performance.now` and `matchMedia`, so a
 * frame can carry the time a browser gives it: that of its start, which is
 * before the press or the change that asked for it.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { Companion } from "../src/components/Companion";
import { SurfaceBoundary } from "../src/components/SurfaceBoundary";
import { installCanvasStub } from "./helpers/canvas-stub";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLElement, clock: number, frames: FrameRequestCallback[], eyes: Array<[number, number, number, number]>, fails: (x: number) => boolean;
beforeEach(() => {
  clock = 1000; frames = []; eyes = []; fails = () => false;
  vi.stubGlobal("matchMedia", (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("requestAnimationFrame", (one: FrameRequestCallback) => frames.push(one));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => { frames[id - 1] = () => {}; });
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  installCanvasStub();
  const real = HTMLCanvasElement.prototype.getContext;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement, ...args: unknown[]) {
    const pen = (real as (...a: unknown[]) => CanvasRenderingContext2D | null).apply(this, args);
    if (pen) pen.ellipse = (x, y, rx, ry) => {
      if (rx < 0 || ry < 0 || fails(x)) throw new DOMException("The radius provided is negative.", "IndexSizeError");
      eyes.push([x, y, rx, ry]);
    };
    return pen;
  } as never);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** Everything asked for so far, in one frame that began at `at`. */
const frame = (at: number) => { const due = frames.map((one, i) => { frames[i] = () => {}; return one; }); act(() => due.forEach(one => one(at))); };
const chat = (look: { x: number; y: number } | null, more: Partial<Parameters<typeof Companion>[0]> = {}) => act(() => root.render(
  <SurfaceBoundary surface="the world"><p>they said this</p><Companion size={96} pressable={false} look={look} {...more} /></SurfaceBoundary>));
const pair = () => eyes.slice(-2).map(eye => eye.map(n => Math.round(n * 100) / 100));

it("never looks further than it was asked to, whatever time a frame carries", () => {
  chat(null); const front = pair();
  chat({ x: 0, y: 1 }); frame(clock + 300); const down = pair();
  chat(null); frame(clock + 600);
  /* turned, and turned back at once: the way left is a hair, and the next frame began before it was asked for */
  for (const early of [2, 8, 16, 40]) {
    chat({ x: 0, y: 1 }); frame(clock + 0.1);
    eyes = []; chat(null); frame(clock - early);
    expect(host.textContent, `a frame ${early} ms early took the page`).toContain("they said this");
    for (const [, y] of eyes) { expect(y).toBeGreaterThanOrEqual(front[0]![1]! - 0.01); expect(y).toBeLessThanOrEqual(down[0]![1]! + 0.01); }
    frame(clock + 600); expect(pair()).toEqual(front);
  }
});

it("skips a frame that cannot be drawn, says so once, and stands as it stood", () => {
  chat(null); chat({ x: 1, y: 0 }); frame(clock + 60); const stood = pair();
  let bad = 0;
  /* every eye anywhere but where they stand is refused */
  fails = (x) => stood.every(eye => Math.abs(x - eye[0]!) > 0.01) && (bad += 1) > 0;
  eyes = []; frame(clock + 110); frame(clock + 160);
  expect(bad, "nothing was refused").toBeGreaterThan(1);
  expect(host.textContent).toContain("they said this"); expect(host.querySelector("canvas")).not.toBeNull();
  expect(pair(), "it is not as it stood").toEqual(stood);
  expect(vi.mocked(console.error).mock.calls.filter(([said]) => String(said).includes("WAKA"))).toHaveLength(1);
  fails = () => false; eyes = []; frame(clock + 900);
  expect(pair(), "it never moved again").not.toEqual(stood); expect(eyes.length).toBeGreaterThan(0);
});

it("leaves the page alone even where it cannot be drawn at all", () => {
  fails = () => true; chat(null); chat({ x: 1, y: 1 }); frame(clock + 60); chat(null, { pixel: true });
  expect(host.textContent).toContain("they said this");
});

it("asks for no round with a radius that could be below zero", () => {
  const loose: string[] = [];
  for (const file of readdirSync(join(__dirname, "../src/character"))) readFileSync(join(__dirname, "../src/character", file), "utf8").split("\n").forEach((line, i) => {
    for (const [round] of line.matchAll(/\bg\.(?:arc|ellipse)\([^;]+/g)) if (!round.includes("radius(") && !/\(0, 0, r,|, r \* 0\.86,|\(x, y, round,/.test(round)) loose.push(`${file}:${i + 1} ${round.slice(0, 60)}`);
  });
  expect(loose).toEqual([]);
});
