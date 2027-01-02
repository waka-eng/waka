// @vitest-environment jsdom
/**
 * THE FIRST ONE IS TOLD THAT A THOUGHT IS COMING (2026-12-30).
 *
 * On a busy evening the first thought takes half a minute. Confirm that it saved
 * immediately. After six seconds, and only while the thought is being written,
 * the second line says so.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing is replaced. The clock is turned by hand.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { HEARD_READ_MS, SaidBack } from "../src/components/SaidBack";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers(); });

const HERE = "저장했어요", COMING = "저장했어요.\n잠깐 생각해 볼게요.";
const show = (props: Partial<Parameters<typeof SaidBack>[0]> = {}) => act(async () => root.render(
  <SaidBack words first attachments={[]} doing="thinking" came={false} locale="ko-KR" {...props} />));
const pass = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });

it("the save is confirmed first, then only real ongoing thinking gets a second line", async () => {
  await show();
  await pass(HEARD_READ_MS - 100);
  expect(host.textContent).toBe(HERE);
  await pass(200);
  expect(host.textContent).toBe(COMING);
});

it("pending work reserves the longer sentence width from the start", async () => {
  await show();
  expect(host.querySelector(".waka-said-back")!.getAttribute("data-next")).toBe("잠깐 생각해 볼게요.");
  await pass(HEARD_READ_MS + 100);
  expect(host.querySelector(".waka-said-back")!.getAttribute("data-next")).toBe("잠깐 생각해 볼게요.");
});

it("nothing is being written, so nothing is promised; and when the writing ends without a thought it is taken back", async () => {
  await show({ doing: null });
  await pass(HEARD_READ_MS * 5);
  expect(host.textContent).toBe(HERE);
  expect(host.querySelector("[data-next]")).toBeNull();
  await show();
  await pass(HEARD_READ_MS + 100);
  expect(host.textContent).toBe(COMING);
  await show({ doing: null });
  expect(host.textContent).toBe(HERE);
});

it("in the quiet days it says only that it saved", async () => {
  await show({ quiet: true });
  await pass(HEARD_READ_MS * 5);
  expect(host.textContent).toBe(HERE);
  expect(host.querySelector("[data-next]")).toBeNull();
});


it("a completed photo, recording, link or later written inspiration gets the same factual receipt", async () => {
  for (const type of ["image", "audio", "link"] as const) {
    await show({ words: false, attachments: [{ type }], doing: null });
    expect(host.textContent).toBe(HERE);
    expect(host.querySelector("[data-next]")).toBeNull();
  }
  await show({ first: false, doing: null });
  expect(host.textContent).toBe(HERE);
  await show({ words: false, attachments: [{ type: "image" }], doing: "reading", quiet: true });
  expect(host.textContent).toBe(HERE);
});

it("real media reading and later comparison still have a progress message", async () => {
  await show({ words: false, attachments: [{ type: "image" }], doing: "reading", locale: "en-US" });
  expect(host.textContent).toBe("Saved.\nLet me read it first.");
  await show({ first: false, doing: "comparing", locale: "en-US" });
  expect(host.textContent).toBe("Let me see if it connects to anything.");
});
