/**
 * WHAT THIS MOCKS, AND WHY (gate G6): Mocks `lib/auth-context` and
 * `lib/api/cohorts` with controlled deferred promises so synchronous
 * double-submit locking and `aria-busy` state on `LoginForm` and `JoinCohort`
 * can be verified deterministically without a live auth server or backend.
 */
// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const {
  mockLogin,
  mockGetPreview,
  mockJoinedCohortId,
  mockJoinCohort,
} = vi.hoisted(() => ({
  mockLogin: vi.fn(),
  mockGetPreview: vi.fn(),
  mockJoinedCohortId: vi.fn(),
  mockJoinCohort: vi.fn(),
}));

vi.mock("../src/lib/auth-context", () => ({
  useAuth: () => ({
    login: mockLogin,
    signup: vi.fn(),
    isAuthenticated: true,
    account: { id: "acc-1" },
    profile: { id: "prof-1", name: "Tester", preferredLocale: "en-US" },
  }),
}));
vi.mock("../src/lib/api/cohorts", () => ({
  getCohortJoinPreview: mockGetPreview,
  joinedCohortId: mockJoinedCohortId,
  joinCohort: mockJoinCohort,
  declineCohort: vi.fn().mockResolvedValue(undefined),
  seatBehindLink: vi.fn().mockResolvedValue(null),
  readGroupings: vi.fn().mockResolvedValue([]),
}));

import JoinCohort from "../src/pages/JoinCohort";
import { LoginForm } from "../src/pages/Login";

async function flush() {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => { await Promise.resolve(); });
  }
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

describe("LoginForm and JoinCohort synchronous double-submit guards", () => {
  it("LoginForm guards duplicate synchronous submits and sets aria-busy", async () => {
    let resolveLogin!: () => void;
    mockLogin.mockImplementation(
      () => new Promise((resolve) => {
        resolveLogin = () => resolve({ account: { id: "acc-1" } });
      }),
    );

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <LoginForm locale="en-US" onSignedIn={() => undefined} />
        </MemoryRouter>,
      );
    });

    const email = container.querySelector('input[name="email"]') as HTMLInputElement;
    const password = container.querySelector('input[name="password"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(email, "a@example.test");
      email.dispatchEvent(new Event("input", { bubbles: true }));
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(password, "secret1234");
      password.dispatchEvent(new Event("input", { bubbles: true }));
    });

    const form = container.querySelector("form") as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(mockLogin).toHaveBeenCalledTimes(1);
    expect(container.querySelector('button[type="submit"]')?.getAttribute("aria-busy")).toBe("true");

    await act(async () => {
      resolveLogin();
    });
    await flush();
    await act(async () => root.unmount());
  });

  it("JoinCohort guards duplicate synchronous join clicks and sets aria-busy", async () => {
    let resolveJoin!: () => void;
    mockGetPreview.mockResolvedValue({
      name: "Alpha Cohort",
      notice: { version: "v1", locale: "en-US", paragraphs: ["What is kept: shared items."] },
    });
    mockJoinedCohortId.mockResolvedValue(null);
    mockJoinCohort.mockImplementation(
      () => new Promise((resolve) => {
        resolveJoin = () => resolve({ cohort: { id: "c-1", name: "Alpha Cohort" } });
      }),
    );

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/join/CODE123"]}>
          <Routes>
            <Route path="/join/:code" element={<JoinCohort />} />
          </Routes>
        </MemoryRouter>,
      );
    });
    await flush();

    const btn = container.querySelector('[data-act="join"]') as HTMLButtonElement;
    await act(async () => {
      btn.click();
      btn.click();
    });

    expect(mockJoinCohort).toHaveBeenCalledTimes(1);
    expect(btn.getAttribute("aria-busy")).toBe("true");

    await act(async () => {
      resolveJoin();
    });
    await flush();
    await act(async () => root.unmount());
  });
});
