// @vitest-environment jsdom
/**
 * ONBOARDING BUGS A REVIEW FOUND, HELD SHUT — under StrictMode, which renders
 * the route guard twice.
 *
 *   A browser that keeps nothing must not ask the name forever.
 *   A share that arrived before onboarding must still be waiting, freshly,
 *   at home.
 *   A nameless profile must be asked its name before onboarding finishes,
 *   since finishing sends it.
 *
 * (The photo-answer, Talk about this and first-read cases left on 2026-12-15
 * with the screens they held shut: onboarding asks no questions now.)
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` — the HTTP client, the layer
 * directly under the page and the auth provider (the real module is spread
 * back in so `ApiError` stays the product's own class). And
 * `Storage.prototype.setItem`, a browser API, made to throw for the case
 * about a browser that keeps nothing. Left real: `AuthProvider`,
 * `RequireAuth`, the router, the page and every control, which a test
 * presses (Law 8).
 * One case stubs `matchMedia`, which says whether there is a mouse.
 */
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RequireAuth } from "../src/components/RequireAuth";
import {
  fetchCurrentViewer,
  fetchInspirationSnapshot,
  updateAuthProfile,
  type ApiViewer,
} from "../src/lib/api";
import { AuthProvider } from "../src/lib/auth-context";
import OnboardingPage from "../src/pages/Onboarding";

vi.mock("../src/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/api")>();
  return {
    ...actual,
    fetchCurrentViewer: vi.fn(),
    updateAuthProfile: vi.fn(),
    fetchInspirationSnapshot: vi.fn(),
  };
});

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function viewer(input: { name?: string; done?: string | null } = {}): ApiViewer {
  return {
    account: { id: "acc-1", email: "mina@example.test", onboardingCompletedAt: input.done ?? null, isAdmin: false },
    profile: {
      id: "prof-1", accountId: "acc-1", type: "human", name: input.name ?? "Mina", avatarUrl: null,
      preferredLocale: "en-US", publicHandle: null, publicProfileEnabled: false, publicTopOfMindEnabled: false,
    },
  };
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;
let saved = 0;
let current = viewer();

async function flush(): Promise<void> {
  for (let i = 0; i < 8; i += 1) await act(async () => { await Promise.resolve(); });
}

async function render(path = "/onboarding"): Promise<HTMLDivElement> {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <StrictMode><MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <Routes>
            <Route path="/onboarding" element={<RequireAuth><OnboardingPage /></RequireAuth>} />
            <Route path="/" element={<RequireAuth><main>HOME</main></RequireAuth>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter></StrictMode>,
    );
  });
  await flush();
  return container;
}

/* Real time, for the beats onboarding stages on purpose: the scene fades
   before home. Generous on purpose — the suite asserts order, not timing. */
async function settle(ms: number): Promise<void> {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
  await flush();
}

async function until(reached: () => boolean, ms = 4000): Promise<void> {
  const end = Date.now() + ms;
  while (!reached() && Date.now() < end) await settle(50);
}

const completions = () => vi.mocked(updateAuthProfile).mock.calls.filter(([input]) => input.completeOnboarding === true);

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("waka.onboarding:acc-1", JSON.stringify({ named: true, introSeen: true }));
  saved = 0;
  current = viewer();
  vi.mocked(fetchCurrentViewer).mockImplementation(async () => current);
  vi.mocked(updateAuthProfile).mockImplementation(async (input) => {
    current = viewer({ name: input.name, done: input.completeOnboarding ? "2026-11-08T00:00:00.000Z" : current.account.onboardingCompletedAt });
    return current;
  });
  vi.mocked(fetchInspirationSnapshot).mockImplementation(async () => ({ profileId: "prof-1", total: saved, fingerprint: null }));
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null; container = null;
  vi.clearAllMocks();
});

describe("naming, when this browser keeps nothing", () => {
  it("moves on to the intro instead of asking the name again forever", async () => {
    window.localStorage.clear();
    vi.mocked(fetchCurrentViewer).mockResolvedValue(viewer({ name: "" }));
    vi.mocked(updateAuthProfile).mockResolvedValue(viewer({ name: "Mina" }));
    const blocked = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
    try {
    const page = await render();
    const input = page.querySelector<HTMLInputElement>('input[name="name"]')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => { setter.call(input, "Mina"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => { page.querySelector("form")!.requestSubmit(); });
    await flush();
    expect(page.querySelector('input[name="name"]')).toBeNull();
    expect(page.textContent).toContain("How many things have you saved and never looked at again?");
    } finally { blocked.mockRestore(); }
  });
});

describe("a share that arrived before onboarding", () => {
  it("is still waiting, freshly, when onboarding hands over to home", async () => {
    saved = 3;
    const began = Date.now();
    const stale = began - 9 * 60 * 1000;
    sessionStorage.setItem("waka:shared", JSON.stringify({ title: "", text: "Words shared from a page", url: "", via: "share", at: stale }));
    try {
      const page = await render();
      await until(() => Boolean(page.textContent?.includes("HOME")));
      expect(page.textContent).toContain("HOME");
      expect(completions()).toHaveLength(1);
      const waiting = JSON.parse(sessionStorage.getItem("waka:shared") ?? "[]")[0];
      expect(waiting?.text).toBe("Words shared from a page");
      expect(waiting?.at).toBeGreaterThanOrEqual(began);
    } finally { sessionStorage.clear(); }
  });
});

describe("a nameless profile that has already answered", () => {
  it("is asked its name first, then goes home", async () => {
    saved = 2;
    current = viewer({ name: "" });
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: /pointer: fine/.test(query), media: query, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }));
    const page = await render();
    const input = page.querySelector<HTMLInputElement>('input[name="name"]');
    expect(input).not.toBeNull();
    expect(document.activeElement, "the one field on the page does not have the caret at a desk").toBe(input);
    vi.unstubAllGlobals();
    expect(completions()).toHaveLength(0);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => { setter.call(input!, "Mina"); input!.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => { page.querySelector("form")!.requestSubmit(); });
    await until(() => Boolean(page.textContent?.includes("HOME")));
    expect(page.textContent).toContain("HOME");
    expect(completions()).toHaveLength(1);
    expect(completions()[0]![0].name).toBe("Mina");
  });
});
