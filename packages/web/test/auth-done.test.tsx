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
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthDone } from "../src/components/AuthDone";
import { returnPageAttempt, watchAuthPopups } from "../src/lib/auth-popup";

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
  expect(returnPageAttempt()).toBe("a2");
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

it("an ordinary window is not a popup's return page, whatever its name", () => {
  window.sessionStorage.removeItem("waka.auth.popup");
  window.name = "waka-auth";
  expect(returnPageAttempt("/", "")).toBeNull();
  expect(returnPageAttempt("/login", "?error=oauth_denied")).toBeNull();
  /* a /login error whose returnTo is the popup's return page IS one */
  expect(returnPageAttempt("/login", `?error=oauth_denied&returnTo=${encodeURIComponent("/auth/done?attempt=a3")}`)).toBe("a3");
  window.name = "";
});

it("no loop when the window will not close: the flag is cleared first, so '/' is an ordinary page", async () => {
  vi.spyOn(window, "close").mockImplementation(() => undefined);
  window.sessionStorage.setItem("waka.auth.popup", "a4");
  window.history.pushState({}, "", "/");
  expect(returnPageAttempt()).toBe("a4");
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => { root.render(createElement(AuthDone)); });
  expect(window.sessionStorage.getItem("waka.auth.popup")).toBeNull();
  expect(returnPageAttempt("/", "")).toBeNull();
  act(() => root.unmount());
});

describe("the remember beat's watch", () => {
  const popup = (closed: boolean) => ({ closed, close: vi.fn() }) as unknown as Window;
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const send = (data: unknown) => { const channel = new BroadcastChannel("waka-auth-done"); channel.postMessage(data); channel.close(); };

  it("an error from the newest attempt finishes it: no 'closed' after", async () => {
    const onDone = vi.fn(), onClosed = vi.fn();
    const watch = watchAuthPopups({ onDone, onClosed });
    watch.start("n1", popup(true));
    send({ type: "waka-auth-done", attempt: "n1", error: "oauth_denied" });
    await wait(3700);
    expect(onDone).toHaveBeenCalledWith("oauth_denied");
    expect(onClosed).not.toHaveBeenCalled();
    watch.stop();
  }, 10_000);

  it("an error still wins after 'closed' was said", async () => {
    const onDone = vi.fn(), onClosed = vi.fn();
    const watch = watchAuthPopups({ onDone, onClosed });
    watch.start("n2", popup(true));
    await wait(3700);
    expect(onClosed).toHaveBeenCalledOnce();
    send({ type: "waka-auth-done", attempt: "n2", error: "apple_oauth_denied" });
    await wait(50);
    expect(onDone).toHaveBeenCalledWith("apple_oauth_denied");
    watch.stop();
  }, 10_000);

  it("a second attempt leaves the first window open, and its answer still counts", async () => {
    const onDone = vi.fn();
    const watch = watchAuthPopups({ onDone, onClosed: vi.fn() });
    const first = popup(false);
    watch.start("p1", first);
    watch.start("p2", popup(false));
    expect(first.close).not.toHaveBeenCalled();
    send({ type: "waka-auth-done", attempt: "p1" });
    await wait(50);
    expect(onDone).toHaveBeenCalledOnce();
    watch.stop();
  });

  it("each answer is taken once: its second copy (window and channel) is ignored", async () => {
    const onDone = vi.fn();
    const watch = watchAuthPopups({ onDone, onClosed: vi.fn() });
    watch.start("d1", popup(false));
    send({ type: "waka-auth-done", attempt: "d1", error: "oauth_denied" });
    send({ type: "waka-auth-done", attempt: "d1", error: "oauth_denied" });
    await wait(50);
    expect(onDone).toHaveBeenCalledTimes(1);
    watch.start("d2", popup(false));
    send({ type: "waka-auth-done", attempt: "d2" });
    send({ type: "waka-auth-done", attempt: "d2" });
    await wait(50);
    expect(onDone).toHaveBeenCalledTimes(2);
    watch.stop();
  });
});
