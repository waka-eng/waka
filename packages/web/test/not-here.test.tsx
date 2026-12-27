// @vitest-environment jsdom
/**
 * AN ADDRESS WITH NOTHING AT IT SAYS SO (audit ADDR-01, 2026-12-27).
 *
 * Any unknown address used to draw home (signed in) or the first-run hello
 * (signed out) without a word. These cases hold the page that replaced the
 * silence: one sentence, one way to WAKA, in both languages, and the same
 * page for a one-word address that is not a handle.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6).
 *
 *   `lib/auth-context`, for `useOptionalAuth` only: the page reads the
 *   reader's language from it and nothing else, and the real provider would
 *   call the server. `lib/api` is spread back in whole except
 *   `fetchPublicProfile`, which must not be called here at all: a one-word
 *   address without `@` is not a handle, and asking the server about it
 *   would be the bug.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const reader = vi.hoisted(() => ({ locale: "en-US" as "en-US" | "ko-KR" }));
vi.mock("../src/lib/auth-context", () => ({
  useOptionalAuth: () => ({ isAuthenticated: false, profile: { preferredLocale: reader.locale } }),
}));
vi.mock("../src/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/api")>()),
  fetchPublicProfile: vi.fn(),
}));

import { fetchPublicProfile } from "../src/lib/api";
import NotHere from "../src/pages/NotHere";
import PublicProfilePage from "../src/pages/PublicProfile";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  reader.locale = "en-US";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

async function visit(at: string): Promise<void> {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route path="/" element={<p>home</p>} />
          <Route path="/:handle" element={<PublicProfilePage />} />
          <Route path="*" element={<NotHere />} />
        </Routes>
      </MemoryRouter>,
    );
  });
}

describe("an address with nothing at it", () => {
  it("says the page is not here and gives the way to WAKA", async () => {
    await visit("/no/such/page");
    expect(host.querySelector("h1")?.textContent).toBe("This page is not here");
    const go = host.querySelector<HTMLAnchorElement>('[data-act="go-home"]')!;
    expect(go.textContent).toBe("Go to WAKA");
    await act(async () => go.click());
    expect(host.textContent).toBe("home");
  });

  it("says it in Korean to a Korean reader", async () => {
    reader.locale = "ko-KR";
    await visit("/no/such/page");
    expect(host.querySelector("h1")?.textContent).toBe("페이지를 찾을 수 없어요");
    expect(host.querySelector('[data-act="go-home"]')?.textContent).toBe("WAKA로 가기");
  });

  it("is the same page for a one-word address that is not a handle, and the server is not asked", async () => {
    await visit("/nothing-here");
    expect(host.querySelector("h1")?.textContent).toBe("This page is not here");
    expect(host.querySelector('[data-act="go-home"]')).not.toBeNull();
    expect(fetchPublicProfile).not.toHaveBeenCalled();
  });
});
