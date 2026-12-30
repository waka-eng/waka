// @vitest-environment jsdom

/**
 * WHO IS SIGNED IN, AND WHAT THAT OPENS.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). Two seams, and they are different kinds
 * of thing.
 *
 *   `lib/api` — the layer directly beneath the subject. `AuthProvider`,
 *   `RequireAuth` and the login page call the HTTP client themselves. Nothing
 *   sits between them and it: `lib/data` translates only the three layers of
 *   the world, and none of them appear on this screen. So the module
 *   immediately below the code under test is `lib/api`, and that is the one
 *   replaced. The real module is spread back in through `importOriginal` so
 *   that `ApiError` stays the class the product actually throws — the login
 *   page branches on it, and a look-alike would take the wrong branch.
 *
 *   `window.localStorage` — a browser API, not a layer of ours. The cached
 *   viewer is written there, and several cases below are about a stale cache
 *   losing a race with a fresh sign-in, which can only be stated if the test
 *   can see the store and empty it between runs.
 *
 * WHAT IS DELIBERATELY LEFT REAL, and this is the whole point of the file: the
 * session state machine. Every case runs through the real `AuthProvider`, the
 * real `RequireAuth` and a real router, because the bugs this suite exists for
 * are ORDERING bugs — a slow `/auth/me` answering after a login has already
 * succeeded and wiping it. Faking the provider would leave no order left to
 * get wrong, and the three cases about stale responses would all pass against
 * a provider that had no race in it because it had no logic in it.
 *
 * THIS SUITE NEVER MOUNTS THE WORLD, and that is what keeps the G6 incident
 * away from it. The protected routes below render a one-line `<main>`, not
 * `pages/Home`. `pages/Home` answers a failed load by replacing everything
 * with the dev fixture, so a suite that mocked `lib/api` and then mounted it
 * would be asserting against invented rows. Guarding a placeholder is the
 * honest subject here: whether the door opens, not what is behind it.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RequireAuth } from "../src/components/RequireAuth";
import {
  deleteAccount,
  fetchCurrentViewer,
  login,
  updateAuthPreferences,
  updateAuthProfile,
} from "../src/lib/api";
import type { ApiViewer } from "../src/lib/api";
import {
  AuthProvider,
  forgetSignedInHere,
  hasSignedInHere,
  useAuth,
  type AuthContextValue,
} from "../src/lib/auth-context";
import LoginPage, { SignupForm } from "../src/pages/Login";

vi.mock("../src/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/api")>();
  return {
    ...actual,
    fetchCurrentViewer: vi.fn(async () => null),
    fetchSignupAdmission: vi.fn(async()=>({mode:"off"})),
    login: vi.fn(),
    signup: vi.fn(),
    logout: vi.fn(async () => undefined),
    updateAuthPreferences: vi.fn(),
    updateAuthProfile: vi.fn(),
    deleteAccount: vi.fn(async () => undefined),
  };
});

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const STORAGE_KEY = "waka.auth.viewer";

/**
 * The two halves of "who is this session", built together so a test never
 * accidentally asserts against an account carrying a profile's fields.
 */
function viewer(input: {
  id: string;
  email: string;
  name: string;
  preferredLocale?: "en-US";
  onboardingCompletedAt?: string | null;
  isAdmin?: boolean;
}): ApiViewer {
  return {
    account: {
      id: `account-${input.id}`,
      email: input.email,
      onboardingCompletedAt:
        input.onboardingCompletedAt === undefined
          ? "2026-01-01T00:00:00.000Z"
          : input.onboardingCompletedAt,
      isAdmin: input.isAdmin === true,
    },
    profile: {
      id: `profile-${input.id}`,
      accountId: `account-${input.id}`,
      type: "human",
      name: input.name,
      avatarUrl: null,
      preferredLocale: input.preferredLocale ?? "en-US",
      publicHandle: null,
      publicProfileEnabled: false,
      publicTopOfMindEnabled: false,
    },
  };
}

const cachedViewer = viewer({
  id: "cached",
  email: "cached@example.com",
  name: "Cached User",
});

let mountedRoot: Root | null = null;
let mountedContainer: HTMLDivElement | null = null;
let storage: Record<string, string> = {};
let latestAuth: AuthContextValue | null = null;

function installMemoryLocalStorage(): void {
  storage = {};
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: vi.fn((key: string) => storage[key] ?? null),
      setItem: vi.fn((key: string, value: string) => {
        storage[key] = value;
      }),
      removeItem: vi.fn((key: string) => {
        delete storage[key];
      }),
    },
  });
}

beforeEach(() => {
  installMemoryLocalStorage();
  vi.mocked(fetchCurrentViewer).mockReset();
  vi.mocked(login).mockReset();
  vi.mocked(updateAuthPreferences).mockReset();
  vi.mocked(updateAuthProfile).mockReset();
  vi.mocked(deleteAccount).mockReset();
  latestAuth = null;
});

afterEach(() => {
  if (mountedRoot) {
    act(() => {
      mountedRoot?.unmount();
    });
  }
  mountedRoot = null;
  mountedContainer?.remove();
  mountedContainer = null;
  delete storage[STORAGE_KEY];
  vi.clearAllMocks();
});

async function flushReactWork(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

interface RenderAuthRoutesOptions {
  initialPath: string;
  loginElement?: JSX.Element;
}

function LoginActionProbe(): JSX.Element {
  latestAuth = useAuth();
  return createElement(
    "p",
    null,
    latestAuth.account ? `Signed in as ${latestAuth.account.email}` : "Sign in probe",
  );
}

async function renderAuthRoutes({
  initialPath,
  loginElement = createElement(LoginPage),
}: RenderAuthRoutesOptions): Promise<HTMLDivElement> {
  const container = document.createElement("div");
  document.body.append(container);
  window.history.pushState({}, "", initialPath);
  const root = createRoot(container);
  mountedRoot = root;
  mountedContainer = container;

  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: [initialPath] },
        createElement(
          AuthProvider,
          null,
          createElement(
            Routes,
            null,
            createElement(Route, {
              path: "/login",
              element: loginElement,
            }),
            /* Public now: signed out it is onboarding's first screen. */
            createElement(Route, {
              path: "/onboarding",
              element: createElement("main", null, "ONBOARDING"),
            }),
            createElement(Route, {
              path: "/days",
              element: createElement(
                RequireAuth,
                null,
                createElement("main", null, "DAYS DATA"),
              ),
            }),
            createElement(Route, {
              path: "/",
              element: createElement(
                RequireAuth,
                null,
                createElement("main", null, "PROTECTED HOME DATA"),
              ),
            }),
            createElement(Route, {
              path: "/told",
              element: createElement(
                RequireAuth,
                { requireAdmin: true, refused: createElement("main", null, "WHY NOT") },
                createElement("main", null, "ADMIN DATA"),
              ),
            }),
            createElement(Route, {
              path: "/admin",
              element: createElement(
                RequireAuth,
                { requireAdmin: true },
                createElement("main", null, "ADMIN DATA"),
              ),
            }),
          ),
        ),
      ),
    );
  });
  await flushReactWork();
  await flushReactWork();

  return container;
}

describe("auth boundary", () => {
  /* THE DOOR IS NOT AN ENTRY ANY MORE (founder, 2026-11-30). `/login` is
     the calm sign-in beat that onboarding's first screen opens: the creature
     says "Welcome." (2026-12-28: "Welcome back." only where someone has signed in), the ways are pebbles, and email and password unfold
     in place. There is no Create account here: making an account is the last
     beat of onboarding, which "I’m new here" returns to. */
  it("keeps the sign-in beat reachable for unauthenticated visitors", async () => {
    vi.mocked(fetchCurrentViewer).mockResolvedValue(null);

    const container = await renderAuthRoutes({ initialPath: "/login" });

    expect(container.querySelector("h1")?.textContent).toBe("Welcome.");
    expect(container.textContent).toContain("Continue with Google");
    expect(container.textContent).toContain("I’m new here");
    expect(container.textContent).not.toContain("Create account");
    expect(container.querySelector('button[type="submit"]'), "the fields come first again").toBeNull();
    expect(container.textContent).not.toContain("PROTECTED HOME DATA");
  });

  it("unfolds email and password in place, and folds them back", async () => {
    vi.mocked(fetchCurrentViewer).mockResolvedValue(null);
    const container = await renderAuthRoutes({ initialPath: "/login" });
    const button = (name: string) => [...container.querySelectorAll("button")].find((node) => node.textContent === name);

    await act(async () => { button("Use email")?.click(); });
    await flushReactWork();
    expect(container.querySelector('input[name="email"]')).not.toBeNull();
    expect(container.querySelector('button[type="submit"]')?.textContent).toBe("Sign in");

    await act(async () => { button("Back")?.click(); });
    await flushReactWork();
    /* folded, not thrown away: the fields are hidden and keep what was typed */
    expect(container.querySelector<HTMLElement>(".onb-unfold")?.hidden).toBe(true);
    expect(button("Use email")).toBeDefined();
  });

  it("honours returnTo after signing in with email and password", async () => {
    vi.mocked(fetchCurrentViewer).mockResolvedValue(null);
    vi.mocked(login).mockResolvedValue(cachedViewer);
    const container = await renderAuthRoutes({ initialPath: "/login?returnTo=%2Fdays" });
    await act(async () => { [...container.querySelectorAll("button")].find((node) => node.textContent === "Use email")?.click(); });
    await flushReactWork();
    const form = container.querySelector<HTMLFormElement>("form")!;
    const set = (name: string, value: string) => {
      const input = form.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    await act(async () => { set("email", "cached@example.com"); set("password", "synthetic-only"); });
    await act(async () => { form.requestSubmit(); });
    await flushReactWork();
    await flushReactWork();
    expect(container.textContent).toContain("DAYS DATA");
  });

  /* An existing account that signs in is not onboarded again. */
  it("sends an onboarded account that signs in home, not to onboarding", async () => {
    vi.mocked(fetchCurrentViewer).mockResolvedValue(null);
    vi.mocked(login).mockResolvedValue(cachedViewer);
    const container = await renderAuthRoutes({ initialPath: "/login" });
    await act(async () => { [...container.querySelectorAll("button")].find((node) => node.textContent === "Use email")?.click(); });
    await flushReactWork();
    const form = container.querySelector<HTMLFormElement>("form")!;
    for (const [name, value] of [["email", "cached@example.com"], ["password", "synthetic-only"]] as const) {
      const input = form.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
    await act(async () => { form.requestSubmit(); });
    await flushReactWork();
    await flushReactWork();
    expect(container.textContent).toContain("PROTECTED HOME DATA");
    expect(container.textContent).not.toContain("ONBOARDING");
  });

  it("renders the standalone SignupForm with email and password only", async () => {
    vi.mocked(fetchCurrentViewer).mockResolvedValue(null);

    const container = await renderAuthRoutes({
      initialPath: "/login",
      loginElement: createElement(SignupForm),
    });

    expect(container.querySelector('select[name="preferredLocale"]')).toBeNull();
    expect(container.querySelector('input[name="name"]')).toBeNull();
    expect(container.textContent).toContain("Create account");
  });

  /* A VISITOR WHO SIMPLY ARRIVES MEETS ONBOARDING (founder, 2026-11-30), not
     the sign-in beat; a link that needs an account still goes to sign in. */
  it("lands a visitor at / on onboarding when /auth/me returns nobody", async () => {
    vi.mocked(fetchCurrentViewer).mockResolvedValue(null);
    const container = await renderAuthRoutes({ initialPath: "/" });
    expect(container.textContent).toContain("ONBOARDING");
    expect(container.textContent).not.toContain("PROTECTED HOME DATA");
  });

  /* REPLACES "lands a visitor at / on onboarding" for a browser that was signed
     in: its session ended, and it is told so (2026-12-29). */
  it("clears the cache and tells somebody whose session ended, when /auth/me returns nobody", async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cachedViewer));
    vi.mocked(fetchCurrentViewer).mockResolvedValue(null);

    const container = await renderAuthRoutes({ initialPath: "/" });

    expect(container.textContent).toContain("You were signed out.");
    expect(container.textContent).not.toContain("ONBOARDING");
    expect(container.textContent).not.toContain("PROTECTED HOME DATA");
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("sends a deep link that needs an account to the sign-in beat", async () => {
    vi.mocked(fetchCurrentViewer).mockResolvedValue(null);
    const container = await renderAuthRoutes({ initialPath: "/days" });
    expect(container.querySelector("h1")?.textContent).toBe("Welcome.");
    expect(container.textContent).not.toContain("DAYS DATA");
  });

  it("does not treat a cached viewer as authenticated when initial /auth/me fails", async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cachedViewer));
    vi.mocked(fetchCurrentViewer).mockRejectedValue(new Error("server unavailable"));

    const container = await renderAuthRoutes({ initialPath: "/" });

    expect(container.textContent).toContain("ONBOARDING");
    expect(container.textContent).not.toContain("PROTECTED HOME DATA");
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it.each(["refresh", "profile", "preferences"])("does not restore a signed-out account from an older %s response", async (operation) => {
    vi.mocked(fetchCurrentViewer).mockResolvedValue(cachedViewer);
    await renderAuthRoutes({ initialPath: "/login", loginElement: createElement(LoginActionProbe) });
    let settle: (value: ApiViewer) => void = () => undefined;
    const response = new Promise<ApiViewer>((resolve) => { settle = resolve; });
    vi.mocked(fetchCurrentViewer).mockReturnValue(response);
    vi.mocked(updateAuthProfile).mockReturnValue(response);
    vi.mocked(updateAuthPreferences).mockReturnValue(response);
    let pending!: Promise<unknown>;
    await act(async () => {
      pending = operation === "refresh" ? latestAuth!.refresh()
        : operation === "profile" ? latestAuth!.updateProfile({ name: "New name" })
        : latestAuth!.updatePreferredLocale("en-US");
    });
    await act(async () => latestAuth!.logout());
    await act(async () => { settle(cachedViewer); await pending; });
    expect(latestAuth!.account).toBeNull();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("does not let a stale initial /auth/me response clear a newer login", async () => {
    let resolveInitialMe: (viewer: null) => void = () => undefined;
    vi.mocked(fetchCurrentViewer).mockReturnValue(
      new Promise((resolve) => {
        resolveInitialMe = resolve;
      }),
    );
    vi.mocked(login).mockResolvedValue({
      token: "test-token",
      ...viewer({ id: "fresh", email: "fresh@example.com", name: "Fresh User" }),
    });

    const container = await renderAuthRoutes({
      initialPath: "/login",
      loginElement: createElement(LoginActionProbe),
    });
    if (!latestAuth) throw new Error("LoginActionProbe did not capture auth context");
    await act(async () => {
      await latestAuth.login({ email: "fresh@example.com", password: "password123" });
    });
    expect(login).toHaveBeenCalledOnce();
    await flushReactWork();
    await flushReactWork();
    expect(container.textContent).toContain("Signed in as fresh@example.com");

    await act(async () => {
      resolveInitialMe(null);
    });
    await flushReactWork();

    expect(container.textContent).toContain("Signed in as fresh@example.com");
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}")).toMatchObject({
      account: { email: "fresh@example.com" },
      profile: { name: "Fresh User" },
    });
  });

  it("routes authenticated users with incomplete onboarding to onboarding", async () => {
    vi.mocked(fetchCurrentViewer).mockResolvedValue(
      viewer({
        id: "fresh",
        email: "fresh@example.com",
        name: "",
        onboardingCompletedAt: null,
      }),
    );

    const container = await renderAuthRoutes({ initialPath: "/" });

    expect(container.textContent).toContain("ONBOARDING");
    expect(container.textContent).not.toContain("PROTECTED HOME DATA");
  });

  it("redirects authenticated non-admin users away from admin routes", async () => {
    vi.mocked(fetchCurrentViewer).mockResolvedValue(
      viewer({ id: "fresh", email: "fresh@example.com", name: "Fresh User" }),
    );

    const container = await renderAuthRoutes({ initialPath: "/admin" });

    expect(container.textContent).toContain("PROTECTED HOME DATA");
    expect(container.textContent).not.toContain("ADMIN DATA");
  });

  it("tells a non-admin why, in place of the page, where a route has something to say", async () => {
    vi.mocked(fetchCurrentViewer).mockResolvedValue(
      viewer({ id: "fresh", email: "fresh@example.com", name: "Fresh User" }),
    );

    const container = await renderAuthRoutes({ initialPath: "/told" });

    expect(container.textContent).toBe("WHY NOT");
  });

  it("allows authenticated admin users through admin routes", async () => {
    vi.mocked(fetchCurrentViewer).mockResolvedValue(
      viewer({
        id: "admin",
        email: "admin@example.com",
        name: "Admin User",
        isAdmin: true,
      }),
    );

    const container = await renderAuthRoutes({ initialPath: "/admin" });

    expect(container.textContent).toContain("ADMIN DATA");
  });

  it("persists locale preference updates through auth state and localStorage", async () => {
    vi.mocked(fetchCurrentViewer).mockResolvedValue(
      viewer({ id: "fresh", email: "fresh@example.com", name: "Fresh User" }),
    );
    vi.mocked(updateAuthPreferences).mockResolvedValue(
      viewer({
        id: "fresh",
        email: "fresh@example.com",
        name: "Fresh User",
        preferredLocale: "en-US",
      }),
    );

    await renderAuthRoutes({
      initialPath: "/login",
      loginElement: createElement(LoginActionProbe),
    });
    if (!latestAuth) throw new Error("LoginActionProbe did not capture auth context");
    await act(async () => {
      await latestAuth.updatePreferredLocale("en-US");
    });

    expect(updateAuthPreferences).toHaveBeenCalledWith({ preferredLocale: "en-US" }, "profile-fresh"); /* REPLACES the call with one argument: the second is whose it is (2026-12-29) */
    expect(latestAuth.profile?.preferredLocale).toBe("en-US");
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}")).toMatchObject({
      profile: { preferredLocale: "en-US" },
    });
  });
});

/* Rehearsed as five people (2026-12-28): the one who erased the account was
   met at the door with "Good to see you again". */
it("greets a browser whose account was erased as a first visit", () => {
  window.localStorage.setItem("waka.auth.seenHere", "1");
  expect(hasSignedInHere()).toBe(true);
  forgetSignedInHere();
  expect(hasSignedInHere()).toBe(false);
});
