// @vitest-environment jsdom
/**
 * HOME IS HOME FOR EVERYONE (2026-12-28; docs/six-laws.md, Law 2). The
 * home-screen icon opens `/`, and `/` is home: for a cohort member too.
 *
 * 2026-12-28: this file held the ruling that replaced, "A COHORT MEMBER
 * OPENING WAKA LANDS ON THE WEEK" (goal `the-week-comes-home`; audit
 * 2026-12-23 finding 6): a seen seat sent a plain open of `/` to /week. It
 * now pins the opposite, and what is left of the gate: a student who joined
 * by link and never did onboarding is still not walked through it (they are
 * let into home, where the week is one word away); anyone else who never
 * did it goes to onboarding as before; the week's own address still opens
 * for a member.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetchCurrentViewer` in `lib/api` (no
 * server: the session) and `listMyCohorts` in `lib/api/cohorts` (the
 * cohort door). The real AuthProvider, RequireAuth, router and profile
 * storage run. Names mix Korean and English.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const net = vi.hoisted(() => ({ cohorts: [] as Array<{ id: string; name: string }>, asked: 0, done: null as string | null }));
vi.mock("../src/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/api")>(),
  fetchCurrentViewer: vi.fn(async () => ({
    account: { id: "acc-1", email: "jimin@example.test", onboardingCompletedAt: net.done, isAdmin: false },
    profile: { id: "prof-1", accountId: "acc-1", type: "human", name: "지민 Jimin", avatarUrl: null, preferredLocale: "ko-KR", publicHandle: null, publicProfileEnabled: false, publicTopOfMindEnabled: false },
  })),
}));
vi.mock("../src/lib/api/cohorts", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/api/cohorts")>(),
  listMyCohorts: async () => { net.asked += 1; return net.cohorts; },
}));

import { RequireAuth } from "../src/components/RequireAuth";
import { AuthProvider } from "../src/lib/auth-context";
import { forgetCohortMembership } from "../src/lib/cohort-membership";
import { writeProfileText } from "../src/lib/profile-storage";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => {
  localStorage.clear(); forgetCohortMembership();
  Object.assign(net, { cohorts: [], asked: 0, done: null });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

async function open(path: string) {
  await act(async () => root.render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<RequireAuth><main>HOME</main></RequireAuth>} />
          <Route path="/week" element={<RequireAuth cohortPlace><main>WEEK</main></RequireAuth>} />
          <Route path="/onboarding" element={<main>ONBOARDING</main>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  ));
  for (let i = 0; i < 12; i += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  return host.textContent;
}

it("a member's / is home: a seat this device has seen sends nobody anywhere, and nothing is asked", async () => {
  net.done = "2027-01-10T00:00:00Z";
  writeProfileText({ accountId: "acc-1", profileId: "prof-1" }, "weekSeat", JSON.stringify({ id: "c-1", timezone: "Asia/Seoul", moments: [] }));
  expect(await open("/")).toBe("HOME");
  expect(net.asked).toBe(0);
  await act(async () => root.unmount()); root = createRoot(host);
  expect(await open("/week"), "the week's own address still opens").toBe("WEEK");
});

it('joined by link, never onboarded: a cohort member is let into home, anyone else goes to onboarding', async () => {
  net.cohorts = [{ id: "c-1", name: "기수 1" }];
  expect(await open("/")).toBe("HOME");
  await act(async () => root.unmount()); root = createRoot(host); forgetCohortMembership();
  /* a seat already seen answers without the network */
  writeProfileText({ accountId: "acc-1", profileId: "prof-1" }, "weekSeat", JSON.stringify({ id: "c-1", timezone: "Asia/Seoul", moments: [] }));
  net.asked = 0;
  expect(await open("/")).toBe("HOME");
  expect(net.asked).toBe(0);
  await act(async () => root.unmount()); root = createRoot(host); forgetCohortMembership(); localStorage.clear();
  net.cohorts = [];
  expect(await open("/")).toBe("ONBOARDING");
});

it('an onboarded person with no seat stays home; an address with a view in it is left alone', async () => {
  net.done = "2027-01-10T00:00:00Z";
  expect(await open("/")).toBe("HOME");
  await act(async () => root.unmount()); root = createRoot(host);
  writeProfileText({ accountId: "acc-1", profileId: "prof-1" }, "weekSeat", JSON.stringify({ id: "c-1" }));
  expect(await open("/?open=saves")).toBe("HOME");
});
