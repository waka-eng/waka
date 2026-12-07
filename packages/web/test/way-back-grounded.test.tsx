// @vitest-environment jsdom
/**
 * THE WAY BACK STANDS ON A GROUND WHILE THE PAGE RUNS UNDER IT (design
 * audit, 2026-12-06).
 *
 * The chevron is fixed on the bar's line, and a search's results scrolling
 * under it put a row's date straight through it. While there is more of the
 * surface below, the foot is marked held (`data-held`) and the sheet paints
 * a fading ground under it; at the end it is not. And it learns of rows that
 * arrive after it mounted, which a scroller's own size never reports.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): jsdom lays nothing out, so the
 * surface's `scrollHeight`, `clientHeight` and `scrollTop` are set by hand
 * as a browser would report them. The real `SurfaceHeader` and its hook run.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";

import { useState } from "react";
import { SurfaceHeader } from "../src/components/SurfaceHeader";
import { useHeldGround } from "../src/components/ArchiveDays";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
function lay(node: HTMLElement, box: { scrollHeight: number; clientHeight: number; scrollTop: number }): void {
  for (const [key, value] of Object.entries(box)) Object.defineProperty(node, key, { configurable: true, writable: true, value });
}

it("grounds the foot while more of the surface is below it, and not at the end", async () => {
  await act(async () => root.render(
    <section data-jar-surface="1">
      <SurfaceHeader locale="en-US" back={{ kind: "back", onBack: () => undefined }} title="Search" />
      <ul className="rows" />
    </section>,
  ));
  const surface = host.querySelector<HTMLElement>("[data-jar-surface]")!;
  const foot = host.querySelector<HTMLElement>(".waka-surface-foot")!;
  await act(async () => { await frame(); });
  expect(foot.hasAttribute("data-held"), "nothing below yet").toBe(false);

  /* The results arrive after the foot mounted: the list grows past the screen. */
  lay(surface, { scrollHeight: 1400, clientHeight: 664, scrollTop: 0 });
  await act(async () => { surface.querySelector("ul")!.append(document.createElement("li")); await Promise.resolve(); await frame(); });
  expect(foot.hasAttribute("data-held"), "rows run on under the way back").toBe(true);

  /* Scrolled to the end: the last row sits clear above it. */
  lay(surface, { scrollHeight: 1400, clientHeight: 664, scrollTop: 736 });
  await act(async () => { surface.dispatchEvent(new Event("scroll")); await frame(); });
  expect(foot.hasAttribute("data-held")).toBe(false);
});

/* A LIST THAT SCROLLS ON ITS OWN (design audit, 2026-12-07): the sky's
   principles scroll inside their own box with no surface round them. Marked
   `data-held-scroller`, the list is its own scroller and is held while more
   of it is below, so its foot fades and nine more principles never read as
   none. */
function List() {
  const [node, setNode] = useState<HTMLUListElement | null>(null);
  useHeldGround(node, "bottom");
  return <ul ref={setNode} data-held-scroller="1" className="list"><li /></ul>;
}

it("holds a list that scrolls by itself while more of it is below", async () => {
  lay(HTMLUListElement.prototype as unknown as HTMLElement, { scrollHeight: 1700, clientHeight: 540, scrollTop: 0 });
  try {
    await act(async () => root.render(<List />));
    const list = host.querySelector<HTMLElement>(".list")!;
    await act(async () => { await frame(); });
    expect(list.hasAttribute("data-held"), "more principles below").toBe(true);
    lay(list, { scrollHeight: 1700, clientHeight: 540, scrollTop: 1160 });
    await act(async () => { list.dispatchEvent(new Event("scroll")); await frame(); });
    expect(list.hasAttribute("data-held"), "at the last one").toBe(false);
  } finally {
    for (const key of ["scrollHeight", "clientHeight", "scrollTop"]) delete (HTMLUListElement.prototype as unknown as Record<string, unknown>)[key];
  }
});
