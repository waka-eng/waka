// @vitest-environment jsdom
/**
 * Unified Admin Console tests (`/admin`, `/admin/analytics`, `/admin/send`,
 * `/admin/programs`, `/admin/c/:groupId`, and single Settings row;
 * goal `admin-console`, Phase 3).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/auth-context` (verified admin
 * session), `lib/api/admin-analytics`, and `lib/api/lists` (HTTP client layer).
 * Mocking at the API client boundary lets this jsdom suite drive every UI state
 * — cohorts off, isolated section failures, null/Under 5 rendering, owner-only
 * `runs` gating, and unknown-outcome retry preserving `requestId` — while real
 * route/SQL behavior is covered by `admin-analytics.db.test.ts`,
 * `broadcast-lists.db.test.ts`, and `tools/e2e/admin.ts`.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../src/lib/api/http";
import type { ApiAdminAnalytics, ApiAdminAnalyticsStatus } from "../src/lib/api/admin-analytics";
import type { ApiAdminCohort, ApiBroadcastToCohortsResult } from "../src/lib/api/lists";

const mocks = vi.hoisted(() => ({
  fetchAdminAnalyticsStatus: vi.fn(),
  fetchAdminAnalytics: vi.fn(),
  fetchAdminCohorts: vi.fn(),
  createAdminCohort: vi.fn(),
  broadcastToAdminCohorts: vi.fn(),
  fetchAdminCohortLists: vi.fn(),
  createAdminCohortList: vi.fn(),
  updateAdminCohortList: vi.fn(),
  publishAdminCohortList: vi.fn(),
  archiveAdminCohortList: vi.fn(),
}));

vi.mock("../src/lib/auth-context", () => ({
  useAuth: () => ({
    profile: { id: "admin-p", accountId: "admin-a", type: "human", name: "Admin", preferredLocale: "en-US" },
    account: { id: "admin-a", email: "team@waka.im", emailVerified: true, isAdmin: true },
  }),
}));

vi.mock("../src/lib/api/admin-analytics", () => ({
  fetchAdminAnalyticsStatus: (...args: unknown[]) => mocks.fetchAdminAnalyticsStatus(...args),
  fetchAdminAnalytics: (...args: unknown[]) => mocks.fetchAdminAnalytics(...args),
}));

vi.mock("../src/lib/api/lists", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/api/lists")>("../src/lib/api/lists");
  return {
    ...actual,
    fetchAdminCohorts: (...args: unknown[]) => mocks.fetchAdminCohorts(...args),
    createAdminCohort: (...args: unknown[]) => mocks.createAdminCohort(...args),
    broadcastToAdminCohorts: (...args: unknown[]) => mocks.broadcastToAdminCohorts(...args),
    fetchAdminCohortLists: (...args: unknown[]) => mocks.fetchAdminCohortLists(...args),
    createAdminCohortList: (...args: unknown[]) => mocks.createAdminCohortList(...args),
    updateAdminCohortList: (...args: unknown[]) => mocks.updateAdminCohortList(...args),
    publishAdminCohortList: (...args: unknown[]) => mocks.publishAdminCohortList(...args),
    archiveAdminCohortList: (...args: unknown[]) => mocks.archiveAdminCohortList(...args),
  };
});

import AdminHub from "../src/pages/AdminHub";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

const SAMPLE_COHORTS: ApiAdminCohort[] = [
  {
    id: "10000000-0000-4000-8000-000000000001",
    name: "SNU January",
    timezone: "Asia/Seoul",
    joinCode: "SNUJAN27",
    people: 120,
    seated: true,
    runs: true,
    talks: [
      {
        id: "20000000-0000-4000-8000-000000000001",
        title: "Opening Keynote",
        speaker: "Kim",
        startsAt: "2027-01-23T10:00:00+09:00",
        endsAt: "2027-01-23T11:00:00+09:00",
      },
    ],
  },
  {
    id: "10000000-0000-4000-8000-000000000002",
    name: "Founders Spring",
    timezone: "Asia/Seoul",
    joinCode: "FNDSPR27",
    people: 40,
    seated: true,
    runs: false,
    talks: [],
  },
];

const SAMPLE_STATUS_ON: ApiAdminAnalyticsStatus = {
  asOf: "2027-01-20T03:00:00.000Z",
  cohorts: true,
  running: {
    state: "ok",
    needsLook: [],
    waiting: { overdue: 0, oldestMs: 0, stuck: 0 },
    failed: [],
    answerTime: { line: { medianMs: 8000, p90Ms: 41000 }, reply: { medianMs: null, p90Ms: null } },
    atHourlyLimit: 0,
    signups: { mode: "limited", busiestHour: 12, limit: 50 },
    spend: [],
  },
};

const SAMPLE_ANALYTICS: ApiAdminAnalytics = {
  asOf: "2027-01-20T03:00:00.000Z",
  days: { from: "2027-01-13", to: "2027-01-19" },
  running: SAMPLE_STATUS_ON.running,
  people: {
    state: "ok",
    newAccounts: { yesterday: null, earlier: null, week: 12 },
    firstDay: { saved: 7, gotLine: null },
    active: { yesterday: 10, week: 15 },
  },
  memory: { state: "failed" },
  sharedLists: {
    state: "ok",
    lists: [
      {
        id: "30000000-0000-4000-8000-000000000001",
        groupId: SAMPLE_COHORTS[0]!.id,
        programName: "SNU January",
        title: "Day 1 quotes",
        couldOpen: 120,
        opened: 90,
        saved: 42,
        lines: [{ position: 0, savers: 30 }],
      },
    ],
    afterSaving: { savers: 42, withThought: 18, settled: 30, ownSaveWithin7Days: 22 },
  },
  programs: {
    state: "ok",
    rows: [
      {
        id: SAMPLE_COHORTS[0]!.id,
        name: "SNU January",
        runs: true,
        belowFloor: false,
        students: 120,
        figures: {
          saved: 96,
          putInCohort: 50,
          givenReading: 90,
          answeredReading: 65,
          readingTrueOrPartly: 58,
          metSomeone: 70,
          bothKeepTalking: 40,
          inPod: 80,
          podMetTwice: 35,
          podMadeSomething: 20,
        },
      },
      {
        id: SAMPLE_COHORTS[1]!.id,
        name: "Founders Spring",
        runs: false,
        belowFloor: true,
        students: null,
        figures: null,
      },
    ],
  },
};

let renderSeq = 0;

function renderAt(path: string) {
  const key = ++renderSeq;
  return act(async () => {
    root.render(
      <MemoryRouter key={key} initialEntries={[path]}>
        <Routes>
          <Route path="/admin" element={<AdminHub view="home" />} />
          <Route path="/admin/analytics" element={<AdminHub view="analytics" />} />
          <Route path="/admin/send" element={<AdminHub view="send" />} />
          <Route path="/admin/programs" element={<AdminHub view="programs" />} />
          <Route path="/admin/c/:groupId" element={<AdminHub view="program" />} />
        </Routes>
      </MemoryRouter>,
    );
  });
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function setInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("unified Admin Console (/admin*)", () => {
  it("leaves /admin open with Analytics only when cohorts are off, and shows all three doors when cohorts are on", async () => {
    mocks.fetchAdminAnalyticsStatus.mockResolvedValue({ ...SAMPLE_STATUS_ON, cohorts: false });
    await renderAt("/admin");
    await flush();

    expect(mocks.fetchAdminCohorts).not.toHaveBeenCalled();
    expect(host.querySelector('[data-admin-status="ok"]')?.textContent).toBe("Everything is running.");
    expect(host.querySelector('[data-door="analytics"]')).not.toBeNull();
    expect(host.querySelector('[data-door="send"]')).toBeNull();
    expect(host.querySelector('[data-door="programs"]')).toBeNull();

    mocks.fetchAdminAnalyticsStatus.mockResolvedValue({
      ...SAMPLE_STATUS_ON,
      cohorts: true,
      running: { ...SAMPLE_STATUS_ON.running, needsLook: ["failed"] },
    });
    await renderAt("/admin");
    await flush();

    expect(host.querySelector('[data-admin-status="look"]')?.textContent).toBe("Something needs a look.");
    expect(host.querySelector('[data-door="analytics"]')).not.toBeNull();
    expect(host.querySelector('[data-door="send"]')).not.toBeNull();
    expect(host.querySelector('[data-door="programs"]')).not.toBeNull();
  });

  it("shows a plain cohorts-off notice on /admin/send and /admin/programs without closing the hub", async () => {
    mocks.fetchAdminCohorts.mockRejectedValue(new ApiError({ status: 404, message: "Not found" }));
    await renderAt("/admin/send");
    await flush();
    expect(host.querySelector("[data-programs-off]")?.textContent).toContain("Programs are turned off");

    await renderAt("/admin/programs");
    await flush();
    expect(host.querySelector("[data-programs-off]")?.textContent).toContain("Programs are turned off");
  });

  it("renders Analytics with per-section failure isolation, Under 5 for null (never 0), and owner-only program links", async () => {
    mocks.fetchAdminAnalytics.mockResolvedValue(SAMPLE_ANALYTICS);
    await renderAt("/admin/analytics");
    await flush();

    // Failed section shows its own failure message without blanking others
    expect(host.querySelector('[data-group-failed="memory"]')).not.toBeNull();
    expect(host.querySelector('[data-number-group="running"]')?.textContent).toContain("None late");
    expect(host.querySelector('[data-number-group="running"]')?.textContent).toContain("8 s · slowest tenth 41 s");

    // Null counts render "Under 5", never "0"
    const peopleText = host.querySelector('[data-number-group="people"]')?.textContent ?? "";
    expect(peopleText).toContain("New accounts yesterdayUnder 5");
    expect(peopleText).toContain("Got a first line on day oneUnder 5");
    expect(peopleText).toContain("New accounts (this week)12");

    // Program links ONLY appear for runs === true
    expect(host.querySelector(`[data-program-numbers-link="${SAMPLE_COHORTS[0]!.id}"]`)?.getAttribute("href")).toBe(
      `/cohort-console/c/${SAMPLE_COHORTS[0]!.id}/numbers`,
    );
    expect(host.querySelector(`[data-program-numbers-link="${SAMPLE_COHORTS[1]!.id}"]`)).toBeNull();
    expect(host.querySelector(`[data-analytics-program="${SAMPLE_COHORTS[1]!.id}"]`)?.textContent).toContain("Under 5");
  });

  it("shows Manage program on /admin/c/:groupId ONLY when runs === true, and owner-only note when seated as member", async () => {
    mocks.fetchAdminCohorts.mockResolvedValue(SAMPLE_COHORTS);
    mocks.fetchAdminCohortLists.mockResolvedValue({ cohort: SAMPLE_COHORTS[1], lists: [] });

    await renderAt(`/admin/c/${SAMPLE_COHORTS[1]!.id}`);
    await flush();
    expect(host.querySelector('[data-act="open-console"]')).toBeNull();
    expect(host.querySelector("[data-owner-only-note]")).not.toBeNull();

    mocks.fetchAdminCohortLists.mockResolvedValue({ cohort: SAMPLE_COHORTS[0], lists: [] });
    await renderAt(`/admin/c/${SAMPLE_COHORTS[0]!.id}`);
    await flush();
    expect(host.querySelector('[data-act="open-console"]')?.getAttribute("href")).toBe(
      `/cohort-console/c/${SAMPLE_COHORTS[0]!.id}`,
    );
    expect(host.querySelector("[data-owner-only-note]")).toBeNull();
  });

  it("on /admin/send: nothing is preselected, confirm names every chosen program, and unknown outcome retries the identical requestId", async () => {
    mocks.fetchAdminCohorts.mockResolvedValue(SAMPLE_COHORTS);
    await renderAt("/admin/send");
    await flush();

    // Nothing preselected
    const checks = [...host.querySelectorAll<HTMLInputElement>('[data-send-program-list] input[type="checkbox"]')];
    expect(checks).toHaveLength(2);
    expect(checks.every((box) => !box.checked)).toBe(true);

    // Fill title + paste 2 lines
    const titleInput = host.querySelector<HTMLInputElement>('input[aria-label="Title"]')!;
    const pasteBox = host.querySelector<HTMLTextAreaElement>('[data-bulk-paste] textarea')!;
    await act(async () => {
      setInputValue(titleInput, "Opening Night");
      setInputValue(pasteBox, "Build small tools.\n\nKeep what stays.");
    });

    // Select 1 program -> talk picker appears; select 2nd -> talk picker disappears
    await act(async () => { checks[0]!.click(); });
    expect(host.querySelector('select[aria-label="Talk (optional)"]')).not.toBeNull();
    await act(async () => { checks[1]!.click(); });
    expect(host.querySelector('select[aria-label="Talk (optional)"]')).toBeNull();

    // Press "Share with 2 programs" -> inline confirm names BOTH programs
    const shareBtn = host.querySelector<HTMLButtonElement>('[data-act="send-publish"]')!;
    expect(shareBtn.textContent).toBe("Share with 2 programs");
    await act(async () => { shareBtn.click(); });
    const confirmEl = host.querySelector("[data-send-confirm]")!;
    expect(confirmEl.textContent).toContain("SNU January");
    expect(confirmEl.textContent).toContain("Founders Spring");

    // Simulate network drop (unknown outcome) on first confirm
    mocks.broadcastToAdminCohorts.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="confirm-send"]')!.click();
    });
    await flush();

    expect(mocks.broadcastToAdminCohorts).toHaveBeenCalledTimes(1);
    const firstPayload = mocks.broadcastToAdminCohorts.mock.calls[0]![0] as { requestId: string; groupIds: string[]; publish: boolean };
    expect(firstPayload.groupIds).toEqual([SAMPLE_COHORTS[0]!.id, SAMPLE_COHORTS[1]!.id]);
    expect(firstPayload.publish).toBe(true);

    // Form locks and shows ONLY Try again
    expect(host.querySelector("[data-send-unknown]")?.textContent).toContain("We don't know if this went through");
    expect(titleInput.disabled).toBe(true);
    expect(checks[0]!.disabled).toBe(true);

    // Press Try again -> sends the EXACT SAME requestId and renders results linking to each program
    const okResult: ApiBroadcastToCohortsResult = {
      requestId: firstPayload.requestId,
      replayed: true,
      people: 150,
      results: [
        { groupId: SAMPLE_COHORTS[0]!.id, groupName: "SNU January", listId: "l1", status: "published", people: 120 },
        { groupId: SAMPLE_COHORTS[1]!.id, groupName: "Founders Spring", listId: "l2", status: "published", people: 40 },
      ],
    };
    mocks.broadcastToAdminCohorts.mockResolvedValueOnce(okResult);
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="retry-send"]')!.click();
    });
    await flush();

    expect(mocks.broadcastToAdminCohorts).toHaveBeenCalledTimes(2);
    expect(mocks.broadcastToAdminCohorts.mock.calls[1]![0]).toEqual(firstPayload);
    expect(host.querySelector("[data-send-replayed]")).not.toBeNull();
    expect(host.querySelector(`[data-send-result-row="${SAMPLE_COHORTS[0]!.id}"] a`)?.getAttribute("href")).toBe(
      `/admin/c/${SAMPLE_COHORTS[0]!.id}`,
    );
  });
});
