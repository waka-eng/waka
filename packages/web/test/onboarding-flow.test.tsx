// @vitest-environment jsdom
/**
 * ONBOARDING, END TO END IN THE BROWSER LAYER: the gate, the name, the intro,
 * resuming, and landing at home with onboarding stamped complete.
 *
 * Since 2026-12-15 onboarding asks nothing past the name and the intro
 * (founder: "we should just not ask for the things"): the intro's end stamps
 * onboarding and goes home, where the creature asks for the first save.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` — the HTTP client, the layer
 * directly under the page and the auth provider (the real module is spread
 * back in so `ApiError` stays the product's own class). `createInspiration`
 * is mocked so the suite can assert onboarding never saves anything. Left
 * real: `AuthProvider`, `RequireAuth`, the router, the page and every
 * control, which a test presses (Law 8).
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RequireAuth } from "../src/components/RequireAuth";
import {
  createInspiration,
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
    createInspiration: vi.fn(),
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

/* Real time, for the beats onboarding stages on purpose: the intro steps
   aside, and the scene fades before home. Generous on purpose — the suite
   asserts order, not timing. */
async function settle(ms: number): Promise<void> {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
  await flush();
}

/* Until the page reaches a state, in real time: the intro steps aside and
   the scene fades before the stamp, and the suite asserts order, not timing. */
async function until(reached: () => boolean, ms = 4000): Promise<void> {
  const end = Date.now() + ms;
  while (!reached() && Date.now() < end) await settle(50);
}

const atHome = () => Boolean(container?.textContent?.includes("HOME"));

/* THE FOUR STEPS (founder, 2027-01-01, "Please bring it back"; REPLACES the one page of 2026-12-26), then WAKA hops to the next page's place */
async function passIntro(): Promise<void> {
  for (const label of ["Next", "Next", "Next", "Start"]) press(label);
}

const completions = () => vi.mocked(updateAuthProfile).mock.calls.filter(([input]) => input.completeOnboarding === true);

beforeEach(() => {
  window.localStorage.clear();
  saved = 0;
  let current = viewer();
  vi.mocked(fetchCurrentViewer).mockImplementation(async () => current);
  vi.mocked(updateAuthProfile).mockImplementation(async (input) => {
    current = viewer({ name: input.name, done: input.completeOnboarding ? "2026-11-08T00:00:00.000Z" : current.account.onboardingCompletedAt });
    return current;
  });
  vi.mocked(fetchInspirationSnapshot).mockImplementation(async () => ({ profileId: "prof-1", total: saved, fingerprint: null }));
  vi.mocked(createInspiration).mockImplementation(async (input) => {
    saved += 1;
    return { id: `insp-${saved}`, profileId: "prof-1", text: input.text, kind: input.kind ?? "note", source: "app" } as never;
  });
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null; container = null;
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("the onboarding gate", () => {
  it("sends an unfinished account to onboarding and a finished one past it", async () => {
    let page = await render("/");
    expect(page.textContent).not.toContain("HOME");
    act(() => root?.unmount()); container?.remove();

    vi.mocked(fetchCurrentViewer).mockResolvedValue(viewer({ done: "2026-01-01T00:00:00.000Z" }));
    page = await render("/onboarding");
    expect(page.textContent).toContain("HOME");
  });

  it("confirms the name without finishing onboarding, then shows the intro, then goes home", async () => {
    vi.mocked(fetchCurrentViewer).mockResolvedValue(viewer({ name: "" }));
    const page = await render();
    const input = page.querySelector<HTMLInputElement>('input[name="name"]')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => { setter.call(input, "Mina"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => { page.querySelector("form")!.requestSubmit(); });
    await flush();
    expect(vi.mocked(updateAuthProfile).mock.calls[0]![0]).toEqual({ name: "Mina", preferredLocale: "en-US" });
    expect(page.textContent).toContain("How many things have you saved and never looked at again?");
    expect(completions()).toHaveLength(0);
    await passIntro();
    await until(atHome);
    expect(completions()).toHaveLength(1);
    expect(page.textContent).toContain("HOME");
  });
});

describe("the name step wears onboarding's own material", () => {
  /* Founder, 2026-11-29: the set-up step still had the old form (hard boxes,
     a native select). 2026-12-28: the language was two pebbles in the middle
     of the page, asked again right after the first page's quiet word for it.
     It is that same quiet word here, and only for whoever skipped that page. */
  it("offers the other language as the foot's quiet word, not a select, and speaks the choice", async () => {
    vi.mocked(fetchCurrentViewer).mockResolvedValue(viewer({ name: "" }));
    const page = await render();
    /* the onboarding-first board (2026-11-30): the creature asks in its bubble */
    expect(page.querySelector("main.onb.onb-entry"), "the name step is not onboarding's own scene").not.toBeNull();
    expect(page.querySelector("#onboarding-title")?.textContent).toBe("What should I call you?");
    expect(page.querySelector('select[name="preferredLocale"]'), "the native select came back").toBeNull();
    expect(page.querySelector('[role="radiogroup"]'), "the page asks the language again").toBeNull();
    const words = () => [...page.querySelectorAll<HTMLButtonElement>(".onb-foot-line button")];
    expect(words().map((word) => word.textContent)).toEqual(["Sign out", "한국어"]);
    await act(async () => { words()[1]!.click(); });
    expect(page.querySelector("#onboarding-title")?.textContent, "the page did not speak the choice").toBe("뭐라고 부르면 될까요?");
    expect(words().map((word) => word.textContent)).toEqual(["로그아웃", "English"]);
  });

  it("does not ask the language again of somebody the first page just offered it", async () => {
    window.sessionStorage.setItem("waka.onboarding.intro-before-account", "1");
    try {
      vi.mocked(fetchCurrentViewer).mockResolvedValue(viewer({ name: "" }));
      const page = await render();
      expect(page.querySelector('input[name="name"]')).not.toBeNull();
      expect([...page.querySelectorAll(".onb-foot-line button")].map((word) => word.textContent)).toEqual(["Sign out"]);
    } finally { window.sessionStorage.removeItem("waka.onboarding.intro-before-account"); }
  });
});

describe("resuming", () => {
  it("opens on the intro when the name was confirmed but the intro not seen", async () => {
    window.localStorage.setItem("waka.onboarding:acc-1", JSON.stringify({ named: true }));
    const page = await render();
    expect(page.textContent).toContain("How many things have you saved and never looked at again?");
    expect(page.querySelector('input[name="name"]')).toBeNull();
    expect(completions()).toHaveLength(0);
  });

  it("skips the name and intro this browser already passed, and goes home", async () => {
    window.localStorage.setItem("waka.onboarding:acc-1", JSON.stringify({ named: true, introSeen: true }));
    const page = await render();
    await until(atHome);
    expect(completions()).toHaveLength(1);
    expect(page.textContent).toContain("HOME");
  });

  it("goes home when the account already has saves, whatever this browser forgot", async () => {
    saved = 2;
    const page = await render();
    await until(atHome);
    expect(page.querySelector('input[name="name"]')).toBeNull();
    expect(completions()).toHaveLength(1);
    expect(page.textContent).toContain("HOME");
  });
});

describe("the intro's end is home", () => {
  beforeEach(() => {
    window.localStorage.setItem("waka.onboarding:acc-1", JSON.stringify({ named: true }));
  });

  it("stamps onboarding complete, lands at home, and saves nothing", async () => {
    const page = await render();
    await passIntro();
    await until(atHome);
    expect(completions()).toHaveLength(1);
    expect(completions()[0]![0]).toEqual({ name: "Mina", preferredLocale: "en-US", completeOnboarding: true });
    expect(page.textContent).toContain("HOME");
    expect(vi.mocked(createInspiration)).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("waka.onboarding:acc-1")).toBeNull();
  });

  it("says so when the stamp fails, and its Retry finishes", async () => {
    const pass = vi.mocked(updateAuthProfile).getMockImplementation()!;
    let refused = false;
    vi.mocked(updateAuthProfile).mockImplementation(async (input) => {
      if (input.completeOnboarding && !refused) { refused = true; throw new Error("down"); }
      return pass(input);
    });
    const page = await render();
    await passIntro();
    await until(() => Boolean(page.querySelector('[role="alert"]')));
    expect(page.textContent).not.toContain("HOME");
    expect(page.querySelector('[role="alert"]')?.textContent).toBe("Couldn’t save your name.");
    press("Try again");
    await until(atHome);
    expect(completions()).toHaveLength(2);
    expect(page.textContent).toContain("HOME");
    expect(vi.mocked(createInspiration)).not.toHaveBeenCalled();
  });
});
