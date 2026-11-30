// @vitest-environment jsdom
/**
 * `/auth/done`: where a Google or Apple popup from onboarding's remember
 * beat lands. It tells the page that opened it, addressed to this origin
 * only, and closes; reached with no opener, it goes home.
 *
 * WHAT THIS MOCKS, AND WHY: `window.opener`, `window.close` and
 * `location.replace` (jsdom has no popup and cannot navigate); nothing of ours.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { AuthDone } from "../src/components/AuthDone";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { vi.restoreAllMocks(); Object.defineProperty(window, "opener", { configurable: true, value: null }); });

it("posts done for its attempt to the opener, at this origin only, and closes", async () => {
  const postMessage = vi.fn();
  Object.defineProperty(window, "opener", { configurable: true, value: { closed: false, postMessage } });
  const close = vi.spyOn(window, "close").mockImplementation(() => undefined);
  window.history.pushState({}, "", "/auth/done?attempt=a1");
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => { root.render(createElement(AuthDone)); });
  expect(postMessage).toHaveBeenCalledWith({ type: "waka-auth-done", attempt: "a1" }, window.location.origin);
  expect(close).toHaveBeenCalled();
  act(() => root.unmount());
});

it("reports an error code that came back with the popup", async () => {
  const postMessage = vi.fn();
  Object.defineProperty(window, "opener", { configurable: true, value: { closed: false, postMessage } });
  vi.spyOn(window, "close").mockImplementation(() => undefined);
  window.history.pushState({}, "", "/login?error=oauth_denied&returnTo=%2Fauth%2Fdone%3Fattempt%3Da2");
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => { root.render(createElement(AuthDone, { error: "oauth_denied" })); });
  expect(postMessage).toHaveBeenCalledWith({ type: "waka-auth-done", attempt: "a2", error: "oauth_denied" }, window.location.origin);
  act(() => root.unmount());
});
