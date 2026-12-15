// @vitest-environment jsdom
/**
 * THE ONE CREATURE ACROSS EVERY STEP.
 *
 * However many screens onboarding passes through — the name, then the four
 * intro beats — there is one creature, the same element, never two. (This
 * file also held the handoff after each onboarding question's Save; the
 * questions left on 2026-12-15 — founder: "we should just not ask for the
 * things" — and those cases with them.)
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` — the HTTP client, the layer
 * directly under the page and the auth provider (the real module is spread
 * back in so `ApiError` stays the product's own class). Left real:
 * `AuthProvider`, `RequireAuth`, the router, the page and every control,
 * which a test presses (Law 8). Also `getBoundingClientRect`, because jsdom
 * lays nothing out and the creature stands where its slot's box is.
 */
import { act } from "react";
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

async function flush(): Promise<void> {
  for (let i = 0; i < 8; i += 1) await act(async () => { await Promise.resolve(); });
}

async function render(path = "/onboarding"): Promise<HTMLDivElement> {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <Routes>
            <Route path="/onboarding" element={<RequireAuth><OnboardingPage /></RequireAuth>} />
            <Route path="/" element={<RequireAuth><main>HOME</main></RequireAuth>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );
  });
  await flush();
  return container;
}

function press(label: string): void {
  const button = [...container!.querySelectorAll("button")].find((node) =>
    node.textContent?.trim() === label || node.getAttribute("aria-label") === label);
  if (!button) throw new Error(`No control named ${label}: ${container!.textContent}`);
  act(() => { button.click(); });
}

beforeEach(() => {
  window.localStorage.clear();
  vi.mocked(fetchCurrentViewer).mockResolvedValue(viewer({ name: "" }));
  vi.mocked(updateAuthProfile).mockImplementation(async (input) => viewer({ name: input.name, done: input.completeOnboarding ? "2026-11-08T00:00:00.000Z" : null }));
  vi.mocked(fetchInspirationSnapshot).mockResolvedValue({ profileId: "prof-1", total: 0, fingerprint: null });
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null; container = null;
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("one creature", () => {
  it("is one element from the name through every intro beat, never two", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const slot = this.classList.contains("onb-slot");
      return { x: 10, y: 10, left: 10, top: 10, width: slot ? 116 : 0, height: slot ? 86 : 0, right: 126, bottom: 96, toJSON() { return {}; } } as DOMRect;
    });
    const page = await render();
    const creatures = () => page.querySelectorAll('[data-testid="onboarding-creature"]');
    expect(page.querySelector('input[name="name"]'), "did not open on the name").not.toBeNull();
    expect(creatures()).toHaveLength(1);
    const first = creatures()[0];

    const input = page.querySelector<HTMLInputElement>('input[name="name"]')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => { setter.call(input, "Mina"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => { page.querySelector("form")!.requestSubmit(); });
    await flush();
    expect(page.textContent).toContain("How many things have you saved and never looked at again?");
    expect(creatures()).toHaveLength(1);
    expect(creatures()[0]).toBe(first);

    for (let beat = 0; beat < 3; beat += 1) {
      press("Next");
      await flush();
      expect(creatures()).toHaveLength(1);
      expect(creatures()[0]).toBe(first);
    }
  });
});
