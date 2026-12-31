// @vitest-environment jsdom
/**
 * THE APP'S OWN GOOGLE SHEET, STARTED ON ONBOARDING'S REMEMBER BEAT.
 *
 * The answers given before an account exists live only in memory, so the
 * sheet's round trip must come back to onboarding, never away from it: a
 * success binds exactly the account the exchange returned and goes to
 * /onboarding (where they upload); a failure or a cancel ends the keep and
 * returns to the remember beat with the error, not to /login (which would let
 * the answers go). And the keep is set only once the sheet really started,
 * and ends on Cancel, on the browser being dismissed, or on a start that threw.
 *
 * WHAT THIS MOCKS, AND WHY: `lib/platform` (no iOS: the app's link listener
 * is captured so a deep link can be delivered), `lib/platform/google-sign-in`
 * (no Keychain, no browser, no exchange), `lib/auth-context`'s `refresh` (no
 * server). `VITE_APP_ID` and `VITE_PUBLIC_WEB_URL` select the app's links.
 * The real MobileShell, GoogleSignInButton and onboarding answers store run.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({
  link: null as null | ((raw: string) => void),
  refresh: vi.fn(),
  start: vi.fn(),
  complete: vi.fn(),
  cancel: vi.fn(async () => undefined),
  pending: vi.fn(async () => true),
}));
vi.mock("../src/lib/platform", () => ({
  isMobileBuild: true,
  mobileDiagnosticsEnabled: false,
  platformServices: async () => ({
    identity: async () => ({}), health: async () => ({ connected: true }), files: { write: async () => undefined },
    listenForLinks: async (listener: (raw: string) => void) => { f.link = listener; return () => undefined; },
  }),
}));
vi.mock("../src/lib/platform/google-sign-in", () => ({
  noteNativeAuthorizationCallback: vi.fn(),
  hasNativeGoogleSignIn: f.pending,
  completeNativeGoogleSignInFor: f.complete,
  cancelNativeGoogleSignIn: f.cancel,
  startNativeGoogleSignIn: f.start,
}));
vi.mock("../src/lib/auth-context", () => ({ useAuth: () => ({ refresh: f.refresh }) }));

import { GoogleSignInButton } from "../src/components/GoogleSignIn";
import { MobileShell } from "../src/components/MobileShell";
import { currentKeep, discardHeldAnswers, keepNative } from "../src/lib/onboarding-answers";
import { t } from "../src/lib/locales";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement, here = "";
function Where() { const location = useLocation(); here = `${location.pathname}${location.search}`; return null; }
const flush = async () => { for (let i = 0; i < 10; i += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); }); };

beforeEach(() => {
  vi.stubEnv("VITE_APP_ID", "im.waka.app");
  vi.stubEnv("VITE_PUBLIC_WEB_URL", "https://waka.im");
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  discardHeldAnswers();
  f.link = null; vi.clearAllMocks(); f.pending.mockResolvedValue(true);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllEnvs(); });

describe("the deep link back from the sheet", () => {
  const mount = async () => {
    await act(async () => { root.render(createElement(MemoryRouter, { initialEntries: ["/onboarding"] }, createElement(MobileShell), createElement(Where))); });
    await flush();
  };

  it("a success from remember binds the returned account and stays on /onboarding", async () => {
    keepNative();
    f.complete.mockResolvedValue({ destination: "/onboarding", profileId: "prof-1" });
    f.refresh.mockResolvedValue({ account: { id: "acc-1" }, profile: { id: "prof-1" } });
    await mount();
    await act(async () => { f.link!("im.waka.app://auth/callback?code=c&state=s"); });
    await flush();
    expect(currentKeep()).toEqual({ state: "for", profileId: "prof-1" });
    expect(here).toBe("/onboarding");
  });

  it("a session that does not revalidate at once never ends the keep: it stays bound to the exchange's profile", async () => {
    keepNative();
    f.complete.mockResolvedValue({ destination: "/onboarding", profileId: "prof-1" });
    f.refresh.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(null).mockResolvedValue({ account: { id: "acc-1" }, profile: { id: "prof-1" } });
    await mount();
    await act(async () => { f.link!("im.waka.app://auth/callback?code=c&state=s"); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1500)); });
    await flush();
    expect(f.refresh).toHaveBeenCalledTimes(3);
    expect(currentKeep()).toEqual({ state: "for", profileId: "prof-1" });
    expect(here).toBe("/onboarding");
  });

  it("when every revalidation fails it still stays on onboarding, never a guarded address", async () => {
    keepNative();
    f.complete.mockResolvedValue({ destination: "/days", profileId: "prof-1" });
    f.refresh.mockRejectedValue(new Error("offline"));
    await mount();
    await act(async () => { f.link!("im.waka.app://auth/callback?code=c&state=s"); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1500)); });
    await flush();
    expect(f.refresh).toHaveBeenCalledTimes(3);
    expect(currentKeep()).toEqual({ state: "for", profileId: "prof-1" });
    expect(here).toBe("/onboarding");
  });

  it("a failure from remember ends the keep and returns to the remember beat with the error, not /login", async () => {
    keepNative();
    f.complete.mockRejectedValue(new Error("exchange failed"));
    await mount();
    await act(async () => { f.link!("im.waka.app://auth/callback?code=c&state=s"); });
    await flush();
    expect(currentKeep()).toBeNull();
    expect(here).toBe("/onboarding?error=native_sign_in_failed");
  });

  it("a failure of an ordinary sign in still goes to /login", async () => {
    f.complete.mockRejectedValue(new Error("exchange failed"));
    await mount();
    await act(async () => { f.link!("im.waka.app://auth/callback?code=c&state=s"); });
    await flush();
    expect(here).toBe("/login?error=native_sign_in_failed");
  });
});

describe("the keep follows the sheet itself", () => {
  const button = async (props: Record<string, unknown>) => {
    await act(async () => { root.render(createElement(MemoryRouter, null, createElement(GoogleSignInButton, { locale: "en-US", ...props }))); });
    await flush();
  };
  const press = async (label: string) => {
    const find = () => [...host.querySelectorAll("button")].find((item) => item.textContent?.includes(label) || item.getAttribute("aria-label") === label)!;
    /* which phone this is comes in a piece of its own, and the button after it */
    await act(() => vi.waitFor(() => expect(find()).toBeTruthy(), 20_000)); const node = find();
    await act(async () => { node.click(); });
    await flush();
  };

  it("starts only when the sheet really started, and ends on Cancel", async () => {
    const started = vi.fn(), ended = vi.fn();
    f.pending.mockResolvedValue(false);
    f.start.mockResolvedValue(undefined);
    await button({ onNativeStarted: started, onNativeEnded: ended, returnTo: "/onboarding" });
    await press("Continue with Google");
    expect(f.start).toHaveBeenCalledWith("/onboarding", "en-US", expect.any(Function));
    expect(started).toHaveBeenCalledOnce();
    await press(t("en-US", "nativeCancelSignIn"));
    expect(ended).toHaveBeenCalledOnce();
  });

  it("ends when the browser is dismissed with no answer", async () => {
    const ended = vi.fn();
    f.pending.mockResolvedValue(false);
    f.start.mockResolvedValue(undefined);
    await button({ onNativeEnded: ended });
    await press("Continue with Google");
    const dismissed = f.start.mock.calls[0]![2] as () => void;
    await act(async () => { dismissed(); });
    expect(ended).toHaveBeenCalledOnce();
  });

  it("never starts (and ends) when the start throws", async () => {
    const started = vi.fn(), ended = vi.fn();
    f.pending.mockResolvedValue(false);
    f.start.mockRejectedValue(new Error("no browser"));
    await button({ onNativeStarted: started, onNativeEnded: ended });
    await press("Continue with Google");
    expect(started).not.toHaveBeenCalled();
    expect(ended).toHaveBeenCalledOnce();
  });
});
