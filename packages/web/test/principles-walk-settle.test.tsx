// @vitest-environment jsdom
/**
 * THE WALK HOME WAITS FOR THE PAGE'S CREATURE TO LAND, AND NEVER STRANDS.
 *
 * A press may have the page's creature mid-move (`Companion`) when the walk
 * home is asked for. The walking body is drawn at rest, so the page's lands
 * first (eased, `FLOURISH_SETTLE_MS` at most) on every path, and the walk
 * starts from there. Turned round before it lands, nothing is left waiting:
 * Home's crossing state is let go, so the back gesture comes back.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` supplies `fetchSignals`,
 * `listClaims`, `fetchPrincipleStatus` and `fetchPrinciples`, the reads the
 * page is built from. Browser APIs: `requestAnimationFrame` and
 * `cancelAnimationFrame` run frames on a stated clock, `performance.now` is
 * that clock, `window.matchMedia` answers motion allowed, and
 * `HTMLCanvasElement.prototype.getBoundingClientRect` lays the creature out
 * (jsdom lays out nothing) while `getContext` records which canvases a walk
 * drew on. The page, the creature and the walk are real.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PrinciplesOverlay } from "../src/components/PrinciplesOverlay";
import { FLOURISH_SETTLE_MS } from "../src/character/flourish";
import { fetchPrincipleStatus, fetchPrinciples, fetchSignals, listClaims, type ApiPrinciple } from "../src/lib/api";

vi.mock("../src/lib/api", async (original) => ({
  ...await original<typeof import("../src/lib/api")>(),
  fetchSignals: vi.fn(),
  fetchPrincipleStatus: vi.fn(),
  listClaims: vi.fn(),
  fetchPrinciples: vi.fn(),
  createFeedback: vi.fn(),
}));

const PROFILE = "33333333-3333-4333-8333-333333333333";
const PRINCIPLE: ApiPrinciple = { id: "44444444-4444-4444-8444-444444444444", statement: "Choose what you can undo.", type: "maxim", state: "held",
  origin: "minted", rank: 1, locked: false, heldSince: null, conflictsWithId: null, createdAt: "2026-10-01T00:00:00Z", citedSignals: [] } as ApiPrinciple;
const HOME = { x: 640, y: 450, size: 100 };

let root: Root, host: HTMLDivElement;
let frames: FrameRequestCallback[] = [];
let clock = 1000;
let walksDrawn = 0;

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.mocked(fetchPrincipleStatus).mockResolvedValue({ phase: "waiting", eligible: false, signalCount: 0, topOfMindCount: 0 });
  vi.mocked(listClaims).mockResolvedValue({ claims: [], more: false });
  vi.mocked(fetchSignals).mockResolvedValue([]);
  vi.mocked(fetchPrinciples).mockResolvedValue([PRINCIPLE]);
  frames = []; clock = 1000; walksDrawn = 0;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }),
  });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
  vi.stubGlobal("cancelAnimationFrame", () => { /* the loops re-request what they need */ });
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockImplementation(() => new DOMRect(150, 100, 100, 100));
  /* No 2D context (jsdom has none), so a walk ends as soon as it starts;
     which canvases asked for one says whether a walk began at all. */
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    if (this.classList.contains("waka-crossing-being")) walksDrawn += 1;
    return null;
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function runTo(until: number): void {
  while (clock < until) {
    clock = Math.min(until, clock + 16);
    const due = frames;
    frames = [];
    act(() => { for (const frame of due) frame(clock); });
  }
}

const page = (crossing: { going: "in" | "out"; home: typeof HOME } | null, crossed: () => void) =>
  <PrinciplesOverlay locale="en-US" profileId={PROFILE} title="Principles" onClose={() => {}} onOpen={() => {}} crossing={crossing} onCrossed={crossed} />;
const creature = () => host.querySelector<HTMLElement>(".waka-held-hero .waka-companion")!;
const tap = () => act(() => { host.querySelector<HTMLButtonElement>(".waka-held-hero .waka-companion-press")!.click(); });

it("lands the page's creature before the walk home starts", async () => {
  const crossed = vi.fn();
  await act(async () => root.render(page(null, crossed)));
  tap();
  runTo(clock + 150);
  expect(creature().style.transform).not.toBe("");
  await act(async () => root.render(page({ going: "out", home: HOME }, crossed)));
  expect(walksDrawn).toBe(0);
  expect(crossed).not.toHaveBeenCalled();
  runTo(clock + FLOURISH_SETTLE_MS + 32);
  expect(creature().style.transform).toBe("");
  expect(walksDrawn).toBe(1);
  expect(crossed).toHaveBeenCalledTimes(1);
});

it("closed and reopened before it lands: no walk, and the crossing is let go at once", async () => {
  const crossed = vi.fn();
  await act(async () => root.render(page(null, crossed)));
  tap();
  runTo(clock + 150);
  const out = { going: "out" as const, home: HOME };
  const back = { going: "in" as const, home: HOME };
  await act(async () => root.render(page(out, crossed)));
  runTo(clock + FLOURISH_SETTLE_MS / 2);
  await act(async () => root.render(page(back, crossed)));
  /* each crossing let go by name: the close, then the reopen it never needed */
  expect(crossed.mock.calls).toEqual([[out], [back]]);
  runTo(clock + FLOURISH_SETTLE_MS * 2);
  expect(walksDrawn).toBe(0);
  expect(crossed).toHaveBeenCalledTimes(2);
  expect(creature().style.transform).toBe("");
});

/* HOME'S SIDE OF IT, AS HOME DOES IT: one crossing held at a time, and a
   finished one let go only if it is still the one held. */
type Crossing = { going: "in" | "out"; home: typeof HOME };
let setHeld: (next: Crossing | null) => void = () => undefined;
let held: Crossing | null = null;
function Home(): JSX.Element {
  const [crossing, setCrossing] = useState<Crossing | null>(null);
  setHeld = setCrossing;
  held = crossing;
  return <PrinciplesOverlay locale="en-US" profileId={PROFILE} title="Principles" onClose={() => {}} onOpen={() => {}}
    crossing={crossing} onCrossed={(crossed) => setCrossing((current) => (current === crossed ? null : current))} />;
}

it("closed, reopened and closed again before it lands: the last close still walks home", async () => {
  await act(async () => root.render(<Home />));
  tap();
  runTo(clock + 150);
  await act(async () => setHeld({ going: "out", home: HOME }));
  runTo(clock + 48);
  const reopen = { going: "in" as const, home: HOME };
  await act(async () => setHeld(reopen));
  /* the first close is over as it stands; the reopen needs no walk either */
  expect(held).toBeNull();
  runTo(clock + 48);
  const close = { going: "out" as const, home: HOME };
  await act(async () => setHeld(close));
  /* the reopen's release can never take this close with it */
  expect(held).toBe(close);
  runTo(clock + FLOURISH_SETTLE_MS + 32);
  expect(walksDrawn).toBe(1);
  expect(held).toBeNull();
});

it("is let go by Home only while it is still the crossing Home holds", () => {
  /* Home's own handler, read as written: the harness above is only true to
     Home if Home compares the crossing it is handed with the one it holds. */
  const home = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/pages/Home.tsx"), "utf8");
  /* (It also asks the world to settle in when the walk let go is the walk
     home it holds: `crossing-settle.test.ts`.) */
  expect(home).toMatch(/onCrossed=\{\(crossed, walked\) => \{[^}]*setPrinciplesCrossing\(\(current\) => \(current === crossed \? null : current\)\); \}\}/);
});

/** A 2D context that draws nothing, so a walk runs its frames. */
const blank = (): CanvasRenderingContext2D => new Proxy({} as Record<string | symbol, unknown>, {
  get: (target, key) => (key in target ? target[key] : () => undefined),
  set: (target, key, value) => { target[key] = value; return true; },
}) as unknown as CanvasRenderingContext2D;

it("lands the waiting ground's creature too, held where home had it, before the walk home", async () => {
  vi.mocked(fetchPrinciples).mockResolvedValue([]);
  vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(function (this: HTMLCanvasElement) {
    if (!this.classList.contains("waka-crossing-being")) return null;
    walksDrawn += 1;
    return blank();
  } as never);
  const crossed = vi.fn();
  /* walked in: the ground keeps the creature where home had it (`heldAt`) */
  await act(async () => root.render(page({ going: "in", home: HOME }, crossed)));
  runTo(clock + 6000);
  expect(crossed).toHaveBeenCalledTimes(1);
  const being = () => host.querySelector<HTMLElement>(".waka-ground .waka-companion")!;
  expect(being()).not.toBeNull();
  /* held where home had it: the path that used to skip the landing */
  expect(host.querySelector<HTMLElement>(".waka-ground-hero")!.style.translate).not.toBe("");
  act(() => { host.querySelector<HTMLButtonElement>(".waka-ground .waka-companion-press")!.click(); });
  runTo(clock + 150);
  expect(being().style.transform).not.toBe("");
  const before = walksDrawn;
  await act(async () => root.render(page({ going: "out", home: HOME }, crossed)));
  expect(walksDrawn).toBe(before);
  runTo(clock + FLOURISH_SETTLE_MS + 32);
  expect(being().style.transform).toBe("");
  expect(walksDrawn).toBe(before + 1);
});
