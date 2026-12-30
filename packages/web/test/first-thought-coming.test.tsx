// @vitest-environment jsdom
/**
 * THE FIRST ONE IS TOLD THAT A THOUGHT IS COMING (2026-12-30).
 *
 * On a busy evening the first thought takes half a minute, and "잘 들었어요. 여기 넣어
 * 둘게요." alone reads as the end of it. After six seconds, and only while the thought
 * is being written, the second line says so.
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

const HERE = "잘 들었어요.\n여기 넣어 둘게요.", COMING = "잘 들었어요.\n잠깐 생각해 볼게요.";
const show = (props: Partial<Parameters<typeof SaidBack>[0]> = {}) => act(async () => root.render(
  <SaidBack words first attachments={[]} doing="thinking" came={false} locale="ko-KR" {...props} />));
const pass = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });

it("what it heard is read first, then it says it is thinking, and keeps the first line", async () => {
  await show();
  await pass(HEARD_READ_MS - 100);
  expect(host.textContent).toBe(HERE);
  await pass(200);
  expect(host.textContent).toBe(COMING);
});

it("the room for the longer sentence is there from the start, so nothing jumps", async () => {
  await show();
  expect(host.querySelector(".waka-said-back")!.getAttribute("data-next")).toBe("잠깐 생각해 볼게요.");
  await pass(HEARD_READ_MS + 100);
  expect(host.querySelector(".waka-said-back")!.getAttribute("data-next")).toBe("잠깐 생각해 볼게요.");
});

it("nothing is being written, so nothing is promised; and when the writing ends without a thought it is taken back", async () => {
  await show({ doing: null });
  await pass(HEARD_READ_MS * 5);
  expect(host.textContent).toBe(HERE);
  await show();
  await pass(HEARD_READ_MS + 100);
  expect(host.textContent).toBe(COMING);
  await show({ doing: null });
  expect(host.textContent).toBe(HERE);
});

it("in the quiet days it says only that it heard", async () => {
  await show({ quiet: true });
  await pass(HEARD_READ_MS * 5);
  expect(host.textContent).toBe(HERE);
  expect(host.querySelector("[data-next]")).toBeNull();
});
