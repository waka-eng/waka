/**
 * WHAT THIS MOCKS, AND WHY (gate G6): Mocks `lib/api/people-reports` network
 * calls so `AdminReports` double-submit locking can be tested synchronously
 * with a controlled deferred promise, and renders `AdminOverview` with minimal
 * fixture analytics inside `MemoryRouter` so URL search-param parsing, updates,
 * and default omission are verified without a live backend.
 */
// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const { mockFetchPeopleReports, mockDealWithPeopleReport } = vi.hoisted(() => ({
  mockFetchPeopleReports: vi.fn(),
  mockDealWithPeopleReport: vi.fn(),
}));

vi.mock("../src/lib/api/people-reports", () => ({
  fetchPeopleReports: mockFetchPeopleReports,
  dealWithPeopleReport: mockDealWithPeopleReport,
}));

import { AdminOverview } from "../src/components/admin/AdminOverview";
import { AdminReports } from "../src/components/admin/AdminReports";
import type { ApiAdminAnalytics, ApiAdminJourney, JourneyGroup } from "../src/lib/api/admin-analytics";

function emptyAnswers() {
  const zero = { me: 0, moved: 0, try: 0, think: 0, partly: 0, no: 0 };
  return { save: { ...zero }, guess: { ...zero }, home: { ...zero }, week: { ...zero } };
}

function emptyGroup(): JourneyGroup {
  const week = {
    joined: 0, took: 0, stayed: 0, fresh: 0, back: 0, quiet: 0,
    days: [0, 0, 0, 0, 0, 0, 0],
    times: Array.from({ length: 56 }, () => 0),
    answers: emptyAnswers(),
    ways: { words: 0, photo: 0, link: 0, share: 0, voice: 0, file: 0, chat: 0, list: 0 },
  };
  const joiner = {
    joined: 0,
    kept: [0, 0, 0, 0],
    steps: [0, 0, 0, 0],
    cameBack: 0,
    did: { answered: 0, savedThree: 0, chatted: 0, share: 0, photo: 0, voice: 0 },
    stops: Array.from({ length: 4 }, () => ({
      people: 0,
      cameBack: 0,
      saves: 0,
      did: { answered: 0, savedThree: 0, chatted: 0, share: 0, photo: 0, voice: 0 },
    })),
  };
  return {
    weeks: Array.from({ length: 13 }, () => structuredClone(week)),
    joiners: Array.from({ length: 13 }, () => structuredClone(joiner)),
  };
}

function makeAnalytics(): ApiAdminAnalytics {
  const journey: ApiAdminJourney = {
    weeks: Array.from({ length: 13 }, (_, i) => ({ from: `2026-10-${String(i + 1).padStart(2, "0")}`, to: `2026-10-${String(i + 7).padStart(2, "0")}` })),
    groups: { program: emptyGroup(), other: emptyGroup() },
  };
  return {
    asOf: "2027-01-02T00:00:00.000Z",
    days: { from: "2026-12-26", to: "2027-01-01" },
    running: { state: "failed" },
    journey: { state: "ok", ...journey },
    totals: { state: "failed" },
    sharedLists: { state: "off" },
    programs: { state: "ok", rows: [] },
  };
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="loc">{location.search}</output>;
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

describe("AdminOverview URL search-param sync", () => {
  it("hydrates who/span/metric from URL, updates params on click, and omits defaults", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/admin?who=program&span=12&metric=back&keep=1"]}>
          <AdminOverview data={makeAnalytics()} locale="en-US" />
          <LocationProbe />
        </MemoryRouter>,
      );
    });

    expect(container.querySelector('[data-choice="program"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector('[data-choice="12"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector('[data-metric="back"]')?.getAttribute("aria-pressed")).toBe("true");

    await act(async () => {
      (container.querySelector('[data-choice="all"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="loc"]')?.textContent).toBe("?span=12&metric=back&keep=1");

    await act(async () => {
      (container.querySelector('[data-choice="8"]') as HTMLButtonElement).click();
      (container.querySelector('[data-metric="part"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="loc"]')?.textContent).toBe("?keep=1");

    await act(async () => {
      (container.querySelector('[data-choice="other"]') as HTMLButtonElement).click();
      (container.querySelector('[data-choice="4"]') as HTMLButtonElement).click();
      (container.querySelector('[data-metric="joined"]') as HTMLButtonElement).click();
    });
    const finalParams = new URLSearchParams(container.querySelector('[data-testid="loc"]')?.textContent ?? "");
    expect(finalParams.get("who")).toBe("other");
    expect(finalParams.get("span")).toBe("4");
    expect(finalParams.get("metric")).toBe("joined");
    expect(finalParams.get("keep")).toBe("1");

    await act(async () => root.unmount());
  });
});

describe("AdminReports double-submit lock", () => {
  it("ignores synchronous duplicate confirm clicks while dealing with a report", async () => {
    let resolveDeal!: () => void;
    mockFetchPeopleReports.mockResolvedValue({
      reports: [
        {
          id: "rep-1",
          reason: "unkind",
          words: "Check this",
          at: "2027-01-01T00:00:00.000Z",
          late: false,
          talk: "open",
          person: "can",
          empty: false,
          copy: { line: "hello", answers: [], said: [] },
        },
      ],
      more: false,
      unreadable: false,
    });
    mockDealWithPeopleReport.mockImplementation(
      () => new Promise<void>((resolve) => { resolveDeal = resolve; }),
    );

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <AdminReports locale="en-US" onBack={() => undefined} />
        </MemoryRouter>,
      );
    });

    await act(async () => {
      (container.querySelector('[data-act="report-nothing"]') as HTMLButtonElement).click();
    });

    const confirmBtn = container.querySelector('[data-act="report-sure"]') as HTMLButtonElement;
    await act(async () => {
      confirmBtn.click();
      confirmBtn.click();
    });

    expect(mockDealWithPeopleReport).toHaveBeenCalledTimes(1);
    expect(confirmBtn.getAttribute("aria-busy")).toBe("true");

    await act(async () => {
      resolveDeal();
    });
    await act(async () => root.unmount());
  });
});
