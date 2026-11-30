// @vitest-environment jsdom
/**
 * `/auth/done`: where a Google or Apple popup from onboarding's remember
 * beat lands. It tells the page that opened it, addressed to this origin
 * only, and closes; reached with no opener, it goes home.
 *
 * WHAT THIS MOCKS, AND WHY: `window.opener` and `window.close` (jsdom has no
 * popup); nothing of ours. The popup's flag is set in sessionStorage as the
 * opener's copy would leave it.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { AuthDone } from "../src/components/AuthDone";
import { popupAttempt } from "../src/lib/auth-popup";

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

it("in a window that knows it is the popup, reports a /login error even when the API dropped the returnTo, and closes", async () => {
  const postMessage = vi.fn();
  Object.defineProperty(window, "opener", { configurable: true, value: { closed: false, postMessage } });
  const close = vi.spyOn(window, "close").mockImplementation(() => undefined);
  /* the flag copied from the opener's sessionStorage when it opened this window */
  window.sessionStorage.setItem("waka.auth.popup", "a2");
  window.history.pushState({}, "", "/login?error=signup_verification_required");
  expect(popupAttempt()).toBe("a2");
  const heard: unknown[] = [];
  const channel = new BroadcastChannel("waka-auth-done");
  channel.onmessage = (event) => heard.push(event.data);
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => { root.render(createElement(AuthDone)); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  expect(postMessage).toHaveBeenCalledWith({ type: "waka-auth-done", attempt: "a2", error: "signup_verification_required" }, window.location.origin);
  expect(heard).toEqual([{ type: "waka-auth-done", attempt: "a2", error: "signup_verification_required" }]);
  expect(close).toHaveBeenCalled();
  expect(window.sessionStorage.getItem("waka.auth.popup")).toBeNull();
  channel.close();
  act(() => root.unmount());
});

it("an ordinary window is not the popup", () => {
  window.sessionStorage.removeItem("waka.auth.popup");
  window.name = "";
  window.history.pushState({}, "", "/login?error=oauth_denied");
  expect(popupAttempt()).toBeNull();
});
