// @vitest-environment jsdom
/**
 * Unified Admin Console tests (`/admin`, `/admin/analytics`, `/admin/send`,
 * `/admin/programs`, `/admin/c/:groupId`, and single Settings row;
 * goal `admin-console`, Phase 3).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/auth-context` (verified admin
 * session), `lib/api/admin-analytics`, `lib/api/lists`, `lib/api/admin-members`,
 * `lib/api/cohorts` (how a program's talks, groupings and meetings stand), and
 * `lib/api/people-reports` (HTTP client layer).
 * Mocking at the API client boundary lets this jsdom suite drive every UI state
 * — cohorts off, isolated section failures, null/Held back rendering, owner-only
 * `runs` gating, draft reload/key isolation, 409 non-rearming, and unknown-outcome
 * retry preserving `requestId` — while real route/SQL behavior is covered by
 * `admin-analytics.db.test.ts`, `broadcast-lists.db.test.ts`, and `tools/e2e/admin.ts`.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../src/lib/api/http";
import type { ApiAdminAnalytics, ApiAdminAnalyticsStatus } from "../src/lib/api/admin-analytics";
import type {
  ApiAdminCohort,
  ApiBroadcastExtractionResult,
  ApiBroadcastToCohortsResult,
} from "../src/lib/api/lists";
import { clearUnsentDrafts } from "../src/lib/draft-eviction";
import en from "../src/lib/i18n/messages/en-US.json";
import ko from "../src/lib/i18n/messages/ko-KR.json";
import { profileStorageKey } from "../src/lib/profile-storage";

const mocks = vi.hoisted(() => ({
  fetchAdminAnalyticsStatus: vi.fn(),
  fetchAdminAnalytics: vi.fn(),
  fetchAdminCohorts: vi.fn(),
  createAdminCohort: vi.fn(),
  broadcastToAdminCohorts: vi.fn(),
  extractAdminBroadcastCards: vi.fn(),
  fetchAdminBroadcastSources: vi.fn(),
  fetchTiroWorkspaces: vi.fn(),
  fetchTiroRecordings: vi.fn(),
  fetchAdminCohortLists: vi.fn(),
  createAdminCohortList: vi.fn(),
  updateAdminCohortList: vi.fn(),
  publishAdminCohortList: vi.fn(),
  archiveAdminCohortList: vi.fn(),
  fetchAdminCohortMembers: vi.fn(),
  fetchAdminUsersDirectory: vi.fn(),
  addAdminCohortMembers: vi.fn(),
  addAdminCohortMembersByProfileIds: vi.fn(),
  removeAdminCohortMember: vi.fn(),
  fetchReportsWaiting: vi.fn(),
  readCohortRoster: vi.fn(),
  locale: "en-US",
}));

vi.mock("../src/lib/auth-context", () => ({
  useAuth: () => ({
    profile: { id: "admin-p", accountId: "admin-a", type: "human", name: "Admin", preferredLocale: mocks.locale },
    account: { id: "admin-a", email: "team@waka.im", emailVerified: true, isAdmin: true },
  }),
}));

vi.mock("../src/lib/api/admin-analytics", () => ({
  fetchAdminAnalyticsStatus: (...args: unknown[]) => mocks.fetchAdminAnalyticsStatus(...args),
  fetchAdminAnalytics: (...args: unknown[]) => mocks.fetchAdminAnalytics(...args),
}));

vi.mock("../src/lib/api/cohorts", async () => ({
  ...(await vi.importActual<typeof import("../src/lib/api/cohorts")>("../src/lib/api/cohorts")),
  listCohortMoments: async () => [],
  readGroupingTotals: async () => [],
  readMeetingTotals: async () => ({ suggested: 0, answered: 0, mutual: 0, people: 0 }),
  readCohortRoster: (...args: unknown[]) => mocks.readCohortRoster(...args),
}));

vi.mock("../src/lib/api/people-reports", () => ({
  fetchReportsWaiting: (...args: unknown[]) => mocks.fetchReportsWaiting(...args),
}));

vi.mock("../src/lib/api/lists", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/api/lists")>("../src/lib/api/lists");
  return {
    ...actual,
    fetchAdminCohorts: (...args: unknown[]) => mocks.fetchAdminCohorts(...args),
    createAdminCohort: (...args: unknown[]) => mocks.createAdminCohort(...args),
    broadcastToAdminCohorts: (...args: unknown[]) => mocks.broadcastToAdminCohorts(...args),
    extractAdminBroadcastCards: (...args: unknown[]) => mocks.extractAdminBroadcastCards(...args),
    fetchAdminBroadcastSources: (...args: unknown[]) => mocks.fetchAdminBroadcastSources(...args),
    fetchTiroWorkspaces: (...args: unknown[]) => mocks.fetchTiroWorkspaces(...args),
    fetchTiroRecordings: (...args: unknown[]) => mocks.fetchTiroRecordings(...args),
    fetchAdminCohortLists: (...args: unknown[]) => mocks.fetchAdminCohortLists(...args),
    createAdminCohortList: (...args: unknown[]) => mocks.createAdminCohortList(...args),
    updateAdminCohortList: (...args: unknown[]) => mocks.updateAdminCohortList(...args),
    publishAdminCohortList: (...args: unknown[]) => mocks.publishAdminCohortList(...args),
    archiveAdminCohortList: (...args: unknown[]) => mocks.archiveAdminCohortList(...args),
  };
});

vi.mock("../src/lib/api/admin-members", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/api/admin-members")>("../src/lib/api/admin-members");
  return {
    ...actual,
    fetchAdminCohortMembers: (...args: unknown[]) => mocks.fetchAdminCohortMembers(...args),
    fetchAdminUsersDirectory: (...args: unknown[]) => mocks.fetchAdminUsersDirectory(...args),
    addAdminCohortMembers: (...args: unknown[]) => mocks.addAdminCohortMembers(...args),
    addAdminCohortMembersByProfileIds: (...args: unknown[]) => mocks.addAdminCohortMembersByProfileIds(...args),
    removeAdminCohortMember: (...args: unknown[]) => mocks.removeAdminCohortMember(...args),
  };
});

import { parseBulkEmails } from "../src/lib/api/admin-members";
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
    totalAccounts: 48,
    newAccounts: { yesterday: 3, earlier: 9, week: 12 },
    firstDay: { saved: 7, gotLine: 4 },
    active: { yesterday: 10, week: 15, month: 28 },
    returningWeek: 8,
    guests: { live: 14, withSaves: 8, saves: 23, startedYesterday: 6 },
    daily: [
      { day: "2027-01-13", activeUsers: 6, newAccounts: 0, savedInspirations: 14 },
      { day: "2027-01-14", activeUsers: 4, newAccounts: 0, savedInspirations: 9 },
      { day: "2027-01-15", activeUsers: 11, newAccounts: 5, savedInspirations: 22 },
      { day: "2027-01-16", activeUsers: 9, newAccounts: 0, savedInspirations: 18 },
      { day: "2027-01-17", activeUsers: 8, newAccounts: 0, savedInspirations: 15 },
      { day: "2027-01-18", activeUsers: 12, newAccounts: 7, savedInspirations: 29 },
      { day: "2027-01-19", activeUsers: 10, newAccounts: 0, savedInspirations: 21 },
    ],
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
        belowFloor: false,
        students: 3,
        figures: {
          saved: 2,
          putInCohort: 1,
          givenReading: 2,
          answeredReading: 1,
          readingTrueOrPartly: 1,
          metSomeone: 0,
          bothKeepTalking: 0,
          inPod: 0,
          podMetTwice: 0,
          podMadeSomething: 0,
        },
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
          <Route path="/admin/people" element={<AdminHub view="people" />} />
          <Route path="/admin/send" element={<AdminHub view="send" />} />
          <Route path="/admin/programs" element={<AdminHub view="programs" />} />
          <Route path="/admin/c/:groupId" element={<AdminHub view="program" />} />
          <Route path="/admin/c/:groupId/people" element={<AdminHub view="program-people" />} />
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
  mocks.locale = "en-US";
  localStorage.clear();
  mocks.fetchAdminAnalyticsStatus.mockResolvedValue(SAMPLE_STATUS_ON);
  mocks.fetchAdminAnalytics.mockResolvedValue(SAMPLE_ANALYTICS);
  mocks.fetchAdminCohorts.mockResolvedValue(SAMPLE_COHORTS);
  mocks.fetchAdminBroadcastSources.mockResolvedValue({ tiro: false });
  mocks.fetchTiroWorkspaces.mockResolvedValue([]);
  mocks.fetchTiroRecordings.mockResolvedValue({ workspaceId: "", recordings: [], nextCursor: null });
  mocks.fetchAdminUsersDirectory.mockResolvedValue({ users: [], nextCursor: null, totalMatching: 0 });
  mocks.fetchReportsWaiting.mockResolvedValue(null);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("how each number is counted", () => {
  const people = SAMPLE_ANALYTICS.people as Extract<ApiAdminAnalytics["people"], { state: "ok" }>;
  const activeCard = () => host.querySelector("[data-took-part]")!.closest("article")!;

  it("opens the meaning and the SQL that ran from the card's own button, and closes on Escape", async () => {
    mocks.fetchAdminAnalytics.mockResolvedValue({
      ...SAMPLE_ANALYTICS,
      people: {
        ...people, activeSince: "2026-12-01", tookPart: { yesterday: 4, week: 9, month: 20 }, countedAt: "2027-01-20T03:00:00.000Z",
        queries: [{ id: "accounts", sql: "SELECT 'accounts'" }, { id: "active", sql: "SELECT 'active'" }],
      },
    });
    await renderAt("/admin/analytics");
    await flush();
    const button = host.querySelector<HTMLButtonElement>('[data-card-query="adminHowActive"]')!;
    act(() => button.click());
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.textContent).toContain("A person is active on a day they open WAKA while signed in.");
    expect(dialog.textContent).toContain("SELECT 'active'");
    expect(dialog.textContent).not.toContain("SELECT 'accounts'");
    act(() => { dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("gives every card with numbers on it a button", async () => {
    await renderAt("/admin/analytics");
    await flush();
    const cards = [...host.querySelectorAll("article.waka-adm-card, [data-number-group='shared-lists'], [data-number-group='programs']")];
    expect(cards.length).toBeGreaterThan(10);
    for (const card of cards) expect(card.querySelector("[data-card-query]"), card.querySelector("h3")?.textContent ?? "").not.toBeNull();
  });

  it("says since when openings were recorded, and gives no share of users for part of a week", async () => {
    mocks.fetchAdminAnalytics.mockResolvedValue({
      ...SAMPLE_ANALYTICS,
      people: { ...people, activeSince: "2027-01-18", returningWeek: null, tookPart: { yesterday: 4, week: 9, month: 20 } },
    });
    await renderAt("/admin/analytics");
    await flush();
    expect(activeCard().querySelector("[data-active-since]")?.textContent).toBe("Openings have been recorded since 2027-01-18. Earlier days are not known.");
    expect(activeCard().textContent).not.toContain("% of users");
    expect(activeCard().textContent).toContain("Returning (prior 3 wks)—");
    expect(activeCard().textContent).toContain("Saved, chatted or answered9");
  });

  it("says nothing about it once four whole weeks are recorded", async () => {
    mocks.fetchAdminAnalytics.mockResolvedValue({
      ...SAMPLE_ANALYTICS,
      people: { ...people, activeSince: "2026-12-23", tookPart: { yesterday: 4, week: 9, month: 20 } },
    });
    await renderAt("/admin/analytics");
    await flush();
    expect(activeCard().querySelector("[data-active-since]")).toBeNull();
    expect(activeCard().textContent).toContain("31% of users");
  });

  it("takes a share of those who could: true or partly out of those who answered", async () => {
    await renderAt("/admin/analytics");
    await flush();
    const row = host.querySelector(`[data-analytics-program="${SAMPLE_COHORTS[0]!.id}"]`)!;
    expect(row.textContent).toContain("58 89%");
    expect(row.textContent).toContain("40 57%");
  });
});

describe("what needs doing, on the admin home", () => {
  const over = () => ({ ...SAMPLE_COHORTS[0]!.talks[0]!, startsAt: new Date(Date.now() - 7_200_000).toISOString(), endsAt: new Date(Date.now() - 3_600_000).toISOString(), shared: false });

  it("lists it above the numbers, and opens the list screen with that talk chosen", async () => {
    mocks.fetchAdminCohorts.mockResolvedValue([{ ...SAMPLE_COHORTS[0]!, drafts: 0, talks: [over()] }, SAMPLE_COHORTS[1]!]);
    await renderAt("/admin");
    await flush();
    const row = host.querySelector<HTMLAnchorElement>('[data-todo="talks"]')!;
    expect(row.textContent).toBe("Share a list from “Opening Keynote”SNU January");
    await renderAt(row.getAttribute("href")!);
    await flush();
    expect(host.querySelector<HTMLSelectElement>("select")?.value).toBe(SAMPLE_COHORTS[0]!.talks[0]!.id);
  });

  it("says so when there is nothing, and says nothing when the programs could not be read", async () => {
    mocks.fetchAdminCohorts.mockResolvedValue([SAMPLE_COHORTS[1]!]);
    await renderAt("/admin");
    await flush();
    expect(host.querySelector("[data-admin-todo]")?.textContent).toContain("Nothing needs doing right now.");
    mocks.fetchAdminCohorts.mockRejectedValue(new Error("offline"));
    await renderAt("/admin");
    await flush();
    expect(host.querySelector("[data-admin-todo]")).toBeNull();
  });
});

describe("unified Admin Console (/admin*)", () => {
  it("leaves /admin open with Analytics only when cohorts are off, shows all doors when on, and shows retryable error on failure", async () => {
    mocks.fetchAdminAnalytics.mockResolvedValue({
      ...SAMPLE_ANALYTICS,
      sharedLists: { state: "off" },
      programs: { state: "off" },
    });
    await renderAt("/admin");
    await flush();

    expect(mocks.fetchAdminCohorts).not.toHaveBeenCalled();
    expect(mocks.fetchAdminAnalyticsStatus).not.toHaveBeenCalled();
    expect(host.querySelector('[data-admin-status="ok"]')?.textContent).toBe("Everything is running.");
    expect(host.querySelector('[data-door="analytics"]')).not.toBeNull();
    expect(host.querySelector('[data-door="send"]')).toBeNull();
    expect(host.querySelector('[data-door="programs"]')).toBeNull();

    mocks.fetchAdminAnalytics.mockResolvedValue({
      ...SAMPLE_ANALYTICS,
      running: { ...SAMPLE_STATUS_ON.running, needsLook: ["failed"] },
    });
    await renderAt("/admin");
    await flush();

    expect(host.querySelector('[data-admin-status="look"]')?.textContent).toBe("Something needs a look.");
    expect(host.querySelector('[data-door="analytics"]')).not.toBeNull();
    expect(host.querySelector('[data-door="send"]')).not.toBeNull();
    expect(host.querySelector('[data-door="programs"]')).not.toBeNull();

    // Network/server error on /admin renders clear error card + Retry instead of going blank
    mocks.fetchAdminAnalytics.mockRejectedValueOnce(new ApiError({ status: 500, message: "Boom" }));
    await renderAt("/admin");
    await flush();
    expect(host.querySelector("[data-admin-home-error]")).not.toBeNull();
    expect(host.querySelector('[data-act="retry-admin-home"]')).not.toBeNull();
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

  it("renders Analytics with per-section failure isolation, Held back for null (never 0), needsLook reasons, and owner-only program links", async () => {
    mocks.fetchAdminAnalytics.mockResolvedValue({
      ...SAMPLE_ANALYTICS,
      running: { ...SAMPLE_ANALYTICS.running, needsLook: ["failed"] } as ApiAdminAnalytics["running"],
    });
    await renderAt("/admin/analytics");
    await flush();

    // Failed section shows its own failure message without blanking others, and Core KPI strip shows "—" for failed memory while keeping live people numbers
    expect(host.querySelector('[data-group-failed="memory"]')).not.toBeNull();
    const kpiText = host.querySelector("[data-core-kpis]")?.textContent ?? "";
    expect(kpiText).toContain("Total users");
    expect(kpiText).toContain("48");
    expect(kpiText).toContain("31% of users");
    expect(kpiText).toContain("Last 4 weeks28");
    expect(kpiText).toContain("Returning (prior 3 wks)8");
    expect(kpiText).toContain("Active guest trials14");
    const guestText = host.querySelector("[data-guest-metrics]")?.textContent ?? "";
    expect(guestText).toContain("Guest inspirations23");
    expect(guestText).toContain("Guests who saved8 · 57%");
    expect(guestText).toContain("New guest visits yesterday6");
    expect(host.querySelector("[data-daily-trend-chart]")).not.toBeNull();
    expect(host.querySelector('[data-trend-series="activeUsers"]')?.getAttribute("aria-selected")).toBe("true");
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-trend-series="savedInspirations"]')!.click();
    });
    expect(host.querySelector('[data-trend-series="savedInspirations"]')?.getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector('[data-analytics-window]')?.textContent).toContain("Finished days (Seoul): 2027-01-13 to 2027-01-19");
    expect(host.querySelector('[data-admin-alert]')?.textContent).toContain("Needs a look: Failed work.");
    expect(host.querySelector('[data-number-group="running"]')?.textContent).toContain("Needs a look: Failed work.");
    expect(host.querySelector('[data-number-group="running"]')?.textContent).toContain("None late");
    expect(host.querySelector('[data-number-group="running"]')?.textContent).toContain("8 s · slowest tenth 41 s");
    expect(host.querySelector('[data-number-group="running"]')?.textContent).toContain("No data yet");

    // Counts under 5 render exact numbers directly (no under-5 floor hiding)
    expect(kpiText).toContain("New accounts (this week)12");
    expect(kpiText).toContain("New accounts yesterday3");
    const peopleText = host.querySelector('[data-number-group="people"]')?.textContent ?? "";
    expect(peopleText).toContain("Signups 2027-01-13 → 2027-01-18 (full first day)");
    expect(peopleText).toContain("Got a first line on day one4 · 44%");

    // Program links ONLY appear for runs === true; small (<5) cohort renders its exact numbers directly
    expect(host.querySelector(`[data-program-numbers-link="${SAMPLE_COHORTS[0]!.id}"]`)?.getAttribute("href")).toBe(
      `/admin/c/${SAMPLE_COHORTS[0]!.id}/numbers`,
    );
    expect(host.querySelector(`[data-program-numbers-link="${SAMPLE_COHORTS[1]!.id}"]`)).toBeNull();
    expect(host.querySelector(`[data-analytics-program="${SAMPLE_COHORTS[1]!.id}"]`)?.textContent).toContain("Founders Spring32 67%");

    // When memory succeeds, Core KPI strip & Four-layer memory depth render real volumes, chats, principles, and MCP reads
    mocks.fetchAdminAnalytics.mockResolvedValueOnce({
      ...SAMPLE_ANALYTICS,
      memory: {
        state: "ok",
        inspirations: { total: 420, week: 86, yesterday: 19, ownWeek: 62, fromListsWeek: 24 },
        layers: {
          peopleWithInspirations: 36,
          peopleWithSignals: 22,
          activeSignals: 95,
          peopleWithTopOfMind: 18,
          peopleWithPrinciples: 9,
          heldPrinciples: 14,
        },
        chats: { peopleWeek: 12, messagesWeek: 74, totalMessages: 310 },
        mcp: { peopleMonth: 6, readsMonth: 45 },
        savers: 14,
        medianPerSaver: 3,
        waysToSave: { words: 12, link: 6, photo: 8, voice: null, file: 0, chat: 5 },
        fromSharedLists: 7,
        answers: { true: 15, partly: 6, notTrue: 0 },
        weekReadings: { given: 12, answered: 8 },
        putRight: 6,
      },
    });
    await renderAt("/admin/analytics");
    await flush();
    const okKpi = host.querySelector("[data-core-kpis]")?.textContent ?? "";
    expect(okKpi).toContain("420");
    expect(okKpi).toContain("This week: Own 62 · Lists 24");
    expect(okKpi).toContain("74Messages");
    expect(okKpi).toContain("Avg per chatter6.2");
    const layersText = host.querySelector("[data-memory-layers]")?.textContent ?? "";
    expect(layersText).toContain("36 (75%)");
    expect(layersText).toContain("95 patterns");
    expect(layersText).toContain("14 principles");
    expect(layersText).toContain("45 MCP reads");
  });

  it("runs a program from /admin/c/:groupId itself: its doors ONLY when runs === true, and owner-only note when seated as member", async () => {
    mocks.fetchAdminCohorts.mockResolvedValue(SAMPLE_COHORTS);
    mocks.fetchAdminCohortLists.mockResolvedValue({ cohort: SAMPLE_COHORTS[1], lists: [] });

    await renderAt(`/admin/c/${SAMPLE_COHORTS[1]!.id}`);
    await flush();
    expect(host.querySelector("[data-console-hub]")).toBeNull();
    expect(host.querySelector("[data-owner-only-note]")).not.toBeNull();

    mocks.fetchAdminCohortLists.mockResolvedValue({ cohort: SAMPLE_COHORTS[0], lists: [] });
    await renderAt(`/admin/c/${SAMPLE_COHORTS[0]!.id}`);
    await flush();
    /* Every door stays inside the admin menu; people and lists are already on this page. */
    expect([...host.querySelectorAll("[data-console-hub] a")].map((door) => door.getAttribute("href"))).toEqual(
      ["talks", "groupings", "meetings", "pods", "numbers"].map((page) => `/admin/c/${SAMPLE_COHORTS[0]!.id}/${page}`),
    );
    expect(host.querySelector('a[href^="/cohort-console"]')).toBeNull();
    /* The roster names everybody and writes a line for each: opening this page must not read it. */
    expect(mocks.readCohortRoster).not.toHaveBeenCalled();
    expect(host.querySelector("[data-owner-only-note]")).toBeNull();
  });

  /* The month running out was told on `/cohort-console/c/:id` alone, and organizers are led here. */
  it("says how far the month is under the doors, in the console's own words and both languages, and never from the roster", async () => {
    mocks.fetchAdminCohortLists.mockResolvedValue({ cohort: SAMPLE_COHORTS[0], lists: [] });
    const open = async (spent: ApiAdminCohort["spent"]) => {
      mocks.fetchAdminCohorts.mockResolvedValue([{ ...SAMPLE_COHORTS[0]!, spent }, SAMPLE_COHORTS[1]!]);
      await renderAt(`/admin/c/${SAMPLE_COHORTS[0]!.id}`);
      await flush();
      return host.querySelector("[data-program-spent]");
    };
    expect(await open(undefined)).toBeNull();
    expect(await open(null)).toBeNull();
    for (const [locale, words] of [["en-US", en], ["ko-KR", ko]] as const) {
      mocks.locale = locale;
      for (const [step, key] of [["half", "consoleSpentHalf"], ["most", "consoleSpentMost"], ["all", "consoleSpentAll"]] as const) {
        const said = (await open(step))!;
        expect(said.textContent).toBe(words[key]);
        expect(host.querySelector("[data-console-hub]")!.compareDocumentPosition(said) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      }
    }
    expect(mocks.readCohortRoster).not.toHaveBeenCalled();
  });

  it("says a program's days on the program's own clock, wherever the admin is", async () => {
    const morningInSeoul = { ...SAMPLE_COHORTS[0]!, talks: [
      { ...SAMPLE_COHORTS[0]!.talks[0]!, startsAt: "2027-01-24T00:30:00+09:00", endsAt: "2027-01-24T01:00:00+09:00" },
      { ...SAMPLE_COHORTS[0]!.talks[0]!, id: "last", startsAt: "2027-01-28T00:30:00+09:00", endsAt: "2027-01-28T01:00:00+09:00" },
    ] };
    mocks.fetchAdminCohorts.mockResolvedValue([morningInSeoul]);
    await renderAt("/admin/programs");
    await flush();
    expect(host.querySelector("[data-admin-program]")?.textContent).toContain("Jan 24 to Jan 28");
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

    // Interactive student preview steps through all pasted cards
    expect(host.querySelector("[data-preview-step]")?.textContent).toBe("1 of 2");
    expect(host.querySelector("[data-send-live-preview]")?.textContent).toContain("Build small tools.");
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="preview-next"]')!.click();
    });
    expect(host.querySelector("[data-preview-step]")?.textContent).toBe("2 of 2");
    expect(host.querySelector("[data-send-live-preview]")?.textContent).toContain("Keep what stays.");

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

  it("restores /admin/send draft with attached talk & rows without key collisions, persists pendingPayload before send, handles 409 safely, and evicts on sign-out", async () => {
    const scope = { accountId: "admin-a", profileId: "admin-p" };
    const storageKey = profileStorageKey(scope, "broadcastDraft:send")!;
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        editor: {
          id: null,
          status: "draft",
          revision: 1,
          title: "Restored Talk List",
          intro: "",
          groupMomentId: SAMPLE_COHORTS[0]!.talks[0]!.id,
          items: [
            { key: "row-1", kind: "text", body: "Original first line", secondaryText: "", attribution: "", url: "" },
          ],
        },
        bulkRaw: "",
        selectedIds: [SAMPLE_COHORTS[0]!.id],
        requestId: "44444444-4444-4444-8444-444444444444",
      }),
    );

    // Resolve cohorts asynchronously AFTER initial mount to prove talk isn't cleared before load completes
    let resolveCohorts!: (rows: ApiAdminCohort[]) => void;
    mocks.fetchAdminCohorts.mockImplementationOnce(
      () => new Promise<ApiAdminCohort[]>((resolve) => { resolveCohorts = resolve; }),
    );
    await renderAt("/admin/send");
    await flush();
    await act(async () => { resolveCohorts(SAMPLE_COHORTS); });
    await flush();

    // Attached talk survived reload!
    const talkSelect = host.querySelector<HTMLSelectElement>('select[aria-label="Talk (optional)"]')!;
    expect(talkSelect.value).toBe(SAMPLE_COHORTS[0]!.talks[0]!.id);

    // Adding a second row, editing it, and removing it MUST NOT overwrite or delete the first restored row
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="add-item"]')!.click();
    });
    const textareas = [...host.querySelectorAll<HTMLTextAreaElement>('[data-draft-item] textarea')];
    expect(textareas).toHaveLength(2);
    await act(async () => { setInputValue(textareas[1]!, "Second line added after reload"); });
    expect(textareas[0]!.value).toBe("Original first line");
    expect(textareas[1]!.value).toBe("Second line added after reload");
    const removeButtons = [...host.querySelectorAll<HTMLButtonElement>('[data-act="remove-item"]')];
    await act(async () => { removeButtons[1]!.click(); });
    const remaining = [...host.querySelectorAll<HTMLTextAreaElement>('[data-draft-item] textarea')];
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.value).toBe("Original first line");

    // Singular English pluralization on confirm
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="send-publish"]')!.click();
    });
    expect(host.querySelector("[data-send-confirm]")?.textContent).toContain("Share 1 inspiration with 1 program (120 people total)?");

    // Persist pendingPayload BEFORE the request settles, while showing calm Sending (NEVER the failure alert)
    let rejectSend!: (err: unknown) => void;
    mocks.broadcastToAdminCohorts.mockImplementationOnce(
      () => new Promise<ApiBroadcastToCohortsResult>((_resolve, reject) => { rejectSend = reject; }),
    );
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="confirm-send"]')!.click();
    });
    expect(host.querySelector("[data-send-unknown]")).toBeNull();
    expect(host.querySelector("[data-send-sending]")?.textContent).toBe("Sending…");
    const storedMidFlight = JSON.parse(localStorage.getItem(storageKey) ?? "null") as { pendingPayload?: { requestId: string } } | null;
    expect(storedMidFlight?.pendingPayload?.requestId).toBe("44444444-4444-4444-8444-444444444444");

    await act(async () => { rejectSend(new ApiError({ status: 409, code: "already_sent", message: "Conflict" })); });
    await flush();
    expect(host.querySelector("[data-send-conflict]")).not.toBeNull();
    expect(host.querySelector(`[data-send-conflict-list] a[href="/admin/c/${SAMPLE_COHORTS[0]!.id}"]`)).not.toBeNull();
    expect(host.querySelector('[data-act="send-publish"]')).toBeNull();
    expect(localStorage.getItem(storageKey)).toBeNull();

    // Sign-out clears account-scoped broadcast drafts cleanly
    localStorage.setItem(storageKey, JSON.stringify({ title: "Leftover" }));
    await clearUnsentDrafts(scope);
    expect(localStorage.getItem(storageKey)).toBeNull();
  });

  it("parses single, comma, Gmail angle-bracket, full-width, and spreadsheet bulk emails while matching server validation", () => {
    const parsed = parseBulkEmails(
      [
        "Alice Kim\talice@snu.ac.kr",
        "Bob Park <BOB@snu.ac.kr>, alice@snu.ac.kr",
        "Dana Lee, dana@snu.ac.kr",
        "Dr. Kim, drkim@snu.ac.kr",
        "mailto:o'brien@snu.ac.kr.",
        "Email:[bracket@snu.ac.kr]\u200B",
        "홍길동 <hong@snu.ac.kr> extra@snu.ac.kr",
        "full1@snu.ac.kr，full2@snu.ac.kr；full3@snu.ac.kr、full4@snu.ac.kr",
        "carol@snu.ac.kr; bad-token",
        "good@snu.ac.kr, bobsnu.ac.kr",
        "Eve <broken@nope>",
        "a..b@snu.ac.kr",
        "김철수@snu.ac.kr",
      ].join("\n"),
    );
    expect(parsed.valid).toEqual([
      "alice@snu.ac.kr",
      "bob@snu.ac.kr",
      "dana@snu.ac.kr",
      "drkim@snu.ac.kr",
      "o'brien@snu.ac.kr",
      "bracket@snu.ac.kr",
      "hong@snu.ac.kr",
      "extra@snu.ac.kr",
      "full1@snu.ac.kr",
      "full2@snu.ac.kr",
      "full3@snu.ac.kr",
      "full4@snu.ac.kr",
      "carol@snu.ac.kr",
      "good@snu.ac.kr",
    ]);
    expect(parsed.duplicatesRemoved).toBe(1);
    expect(parsed.invalid).toEqual(["bad-token", "bobsnu.ac.kr", "broken@nope", "a..b@snu.ac.kr", "김철수@snu.ac.kr"]);
  });

  it("on /admin/c/:groupId/people: supports single add, bulk add with confirm, unverified/nameless flags, failed refresh preservation, and 2-tap removal (404/409)", async () => {
    const cohort = SAMPLE_COHORTS[0]!;
    mocks.fetchAdminCohortMembers.mockResolvedValue({
      cohort,
      members: [
        { profileId: "admin-p", name: "Admin", email: "team@waka.im", role: "owner", joinedAt: "2027-01-01T00:00:00Z", consented: false, verified: true },
        { profileId: "p-alice", name: "Alice", email: "alice@snu.ac.kr", role: "member", joinedAt: "2027-01-02T00:00:00Z", consented: false, verified: false },
      ],
    });
    mocks.addAdminCohortMembers.mockResolvedValue({
      added: [{ profileId: "p-bob", email: "bob@snu.ac.kr", name: "", verified: false }],
      alreadyIn: [{ profileId: "p-alice", email: "alice@snu.ac.kr", name: "Alice", verified: false }],
      notFound: ["missing@snu.ac.kr"],
      invalid: [],
      people: 2,
    });
    mocks.removeAdminCohortMember.mockResolvedValue(undefined);

    await renderAt(`/admin/c/${cohort.id}/people`);
    await flush();

    // Owner row has no Remove button; unverified member row shows badge & descriptive aria-label
    expect(host.querySelector('[data-member-row="admin-p"] [data-act="remove-member"]')).toBeNull();
    const aliceRow = host.querySelector('[data-member-row="p-alice"]')!;
    expect(aliceRow.textContent).toContain("Email not verified");
    expect(aliceRow.querySelector<HTMLButtonElement>('[data-act="remove-member"]')!.getAttribute("aria-label")).toBe("Remove Alice");

    // Open collapsible paste-emails drawer: single email submits directly without bulk confirm
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="toggle-paste"]')!.click();
    });
    const box = host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Email addresses"]')!;
    await act(async () => { setInputValue(box, "solo@snu.ac.kr"); });
    await act(async () => { host.querySelector<HTMLButtonElement>('[data-act="add-members"]')!.click(); });
    await flush();
    expect(mocks.addAdminCohortMembers).toHaveBeenCalledWith(cohort.id, ["solo@snu.ac.kr"]);
    expect(host.querySelector("[data-add-confirm]")).toBeNull();

    // Paste 3 emails -> live preview + bulk confirmation required before adding (role=group, not status)
    mocks.addAdminCohortMembers.mockClear();
    await act(async () => {
      setInputValue(box, "alice@snu.ac.kr\nBob <bob@snu.ac.kr>\nmissing@snu.ac.kr\nalice@snu.ac.kr\nalice@snu.ac.kr");
    });
    expect(host.querySelector("[data-parsed-preview]")?.textContent).toContain("3 emails ready · 2 duplicates skipped");
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="add-members"]')!.click();
    });
    const confirmBox = host.querySelector("[data-add-confirm]")!;
    expect(confirmBox.getAttribute("role")).toBe("group");
    expect(confirmBox.textContent).toContain("Add 3 people to SNU January");

    // Simulate a refresh failure right after a successful add -> result card MUST stay visible with inline retry!
    mocks.fetchAdminCohortMembers.mockRejectedValueOnce(new ApiError({ status: 0, message: "Offline" }));
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="confirm-add-members"]')!.click();
    });
    await flush();
    expect(mocks.addAdminCohortMembers).toHaveBeenCalledWith(cohort.id, [
      "alice@snu.ac.kr",
      "bob@snu.ac.kr",
      "missing@snu.ac.kr",
    ]);
    expect(host.querySelector("[data-result-added]")?.textContent).toContain("bob@snu.ac.kr");
    expect(host.querySelector("[data-result-added]")?.textContent).toContain("Email not verified");
    expect(host.querySelector("[data-result-added]")?.textContent).toContain("No name yet");
    expect(host.querySelector("[data-result-already]")?.textContent).toContain("alice@snu.ac.kr");
    expect(host.querySelector("[data-result-not-found]")?.textContent).toContain("missing@snu.ac.kr");
    expect(host.querySelector("[data-refresh-error]")).not.toBeNull();

    // 2-tap removal: 404 treats member as already gone and refreshes cleanly
    mocks.removeAdminCohortMember.mockRejectedValueOnce(new ApiError({ status: 404, message: "Not found" }));
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-member-row="p-alice"] [data-act="remove-member"]')!.click();
    });
    expect(mocks.removeAdminCohortMember).not.toHaveBeenCalled();
    const confirmRemove = host.querySelector<HTMLButtonElement>('[data-act="confirm-remove-member"]')!;
    expect(confirmRemove.textContent).toBe("Confirm remove");
    expect(confirmRemove.getAttribute("aria-label")).toBe("Confirm removing Alice");
    await act(async () => {
      confirmRemove.click();
    });
    await flush();
    expect(mocks.removeAdminCohortMember).toHaveBeenCalledWith(cohort.id, "p-alice");
    expect(host.querySelector("[data-remove-error]")).toBeNull();

    // 409 owner-protected remove surfaces clear owner error
    mocks.removeAdminCohortMember.mockRejectedValueOnce(new ApiError({ status: 409, code: "owner", message: "Owner" }));
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-member-row="p-alice"] [data-act="remove-member"]')!.click();
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="confirm-remove-member"]')!.click();
    });
    await flush();
    expect(host.querySelector("[data-remove-error]")?.textContent).toContain("owner");
  });

  it("on /admin/c/:groupId/people: says who has yet to agree to the notice, never how they came, and hands over their emails and the link", async () => {
    const cohort = { ...SAMPLE_COHORTS[0]!, joinOpen: false };
    const person = (id: string, consented: boolean) => ({ profileId: id, name: id, email: `${id}@snu.ac.kr`, role: "member", joinedAt: "2027-01-02T00:00:00Z", consented, verified: true });
    mocks.fetchAdminCohortMembers.mockResolvedValue({ cohort, members: [person("yes", true), person("wait", false)] });
    const copied: string[] = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => { copied.push(text); } } });
    await renderAt(`/admin/c/${cohort.id}/people`);
    await flush();
    const rows = () => [...host.querySelectorAll("[data-member-row]")].map((row) => row.getAttribute("data-member-row"));
    expect(rows()).toEqual(["yes", "wait"]);
    expect(host.querySelector('[data-member-row="yes"] [data-waiting]')).toBeNull();
    expect(host.querySelector('[data-member-row="yes"]')!.textContent).toContain("Joined Jan 2");
    expect(host.querySelector("[data-link-closed]")).not.toBeNull();
    await act(async () => { host.querySelector<HTMLButtonElement>('[data-act="only-waiting"]')!.click(); });
    expect(rows()).toEqual(["wait"]);
    expect(host.querySelector("[data-link-closed]")).toBeNull();
    await act(async () => { host.querySelector<HTMLButtonElement>('[data-act="copy-waiting"]')!.click(); });
    expect(copied).toEqual(["wait@snu.ac.kr"]);
    await act(async () => { setInputValue(host.querySelector<HTMLInputElement>('[data-roster-dropzone] input[type="search"]')!, "zzz"); });
    expect(host.querySelector("[data-roster-empty]")!.textContent).toBe("Nobody here matches.");
  });

  it("on /admin/c/:groupId/people: handles seat_required 403 and missing 404 distinctly", async () => {
    const cohort = SAMPLE_COHORTS[0]!;
    mocks.fetchAdminCohortMembers.mockRejectedValueOnce(
      new ApiError({ status: 403, code: "seat_required", message: "Seat required" }),
    );
    await renderAt(`/admin/c/${cohort.id}/people`);
    await flush();
    expect(host.querySelector("[data-seat-required]")).not.toBeNull();
    expect(host.querySelector(`a[href="/admin/c/${cohort.id}"]`)).not.toBeNull();

    mocks.fetchAdminCohortMembers.mockRejectedValueOnce(new ApiError({ status: 404, message: "Not found" }));
    await renderAt(`/admin/c/other-id/people`);
    await flush();
    expect(host.querySelector("[data-people-missing]")?.textContent).toContain("This program isn't available right now.");
  });

  it("on /admin/people: supports directory search/checkboxes/Shift+click batch placement by profileIds and Undo toast", async () => {
    const cohort = SAMPLE_COHORTS[0]!;
    mocks.fetchAdminCohortMembers.mockResolvedValue({
      cohort,
      members: [
        { profileId: "admin-p", name: "Admin", email: "team@waka.im", role: "owner", joinedAt: "2027-01-01T00:00:00Z", consented: false, verified: true },
      ],
    });
    mocks.fetchAdminUsersDirectory.mockResolvedValue({
      users: [
        { profileId: "u-1", name: "Jiyeon Kim", email: "jiyeon@snu.ac.kr", verified: true, createdAt: "2027-01-02T00:00:00Z", cohorts: [] },
        { profileId: "u-2", name: "Minho Park", email: "minho@snu.ac.kr", verified: true, createdAt: "2027-01-02T00:00:00Z", cohorts: [] },
        { profileId: "u-3", name: "Soyeon Lee", email: "soyeon@snu.ac.kr", verified: false, createdAt: "2027-01-02T00:00:00Z", cohorts: [] },
      ],
      nextCursor: null,
      totalMatching: 3,
    });
    mocks.addAdminCohortMembersByProfileIds.mockResolvedValue({
      added: [
        { profileId: "u-1", name: "Jiyeon Kim", email: "jiyeon@snu.ac.kr", verified: true },
        { profileId: "u-2", name: "Minho Park", email: "minho@snu.ac.kr", verified: true },
        { profileId: "u-3", name: "Soyeon Lee", email: "soyeon@snu.ac.kr", verified: false },
      ],
      alreadyIn: [],
      notFound: [],
      invalid: [],
      people: 3,
    });
    mocks.removeAdminCohortMember.mockResolvedValue(undefined);

    await renderAt("/admin/people");
    await flush();

    // Auto-selects first seated cohort and renders directory users + drag handles
    expect(host.querySelector('[data-cohort-bucket="' + cohort.id + '"]')).not.toBeNull();
    expect(host.querySelector('[data-drag-handle="u-1"]')).not.toBeNull();

    // Click row 1, then Shift+click row 3 -> selects all 3 users and reveals sticky batch bar
    await act(async () => {
      host.querySelector<HTMLDivElement>('[data-directory-user="u-1"]')!.click();
    });
    await act(async () => {
      const row3 = host.querySelector<HTMLDivElement>('[data-directory-user="u-3"]')!;
      row3.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
    });
    expect(host.querySelector("[data-selection-bar]")?.textContent).toContain("3 selected");

    // Batch add uses profileIds directly (no bulk confirm for <=10) and offers Undo toast
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="add-selected-users"]')!.click();
    });
    await flush();
    expect(mocks.addAdminCohortMembersByProfileIds).toHaveBeenCalledWith(cohort.id, ["u-1", "u-2", "u-3"]);
    expect(host.querySelector("[data-admin-toast]")?.textContent).toContain("Added 3 to SNU January");

    // Undo reports partial failure honestly instead of claiming success when a 500 occurs
    mocks.removeAdminCohortMember
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new ApiError({ status: 500, message: "Server error" }))
      .mockResolvedValueOnce(undefined);
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="undo-placement"]')!.click();
    });
    await flush();
    expect(mocks.removeAdminCohortMember).toHaveBeenCalledTimes(3);
    expect(host.querySelector("[data-admin-toast]")?.textContent).toContain("Undid 2 of 3. 1 couldn't be removed.");

    // Retry undo only retries the 1 failed profileId and succeeds cleanly
    mocks.removeAdminCohortMember.mockClear();
    mocks.removeAdminCohortMember.mockResolvedValueOnce(undefined);
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="undo-placement"]')!.click();
    });
    await flush();
    expect(mocks.removeAdminCohortMember).toHaveBeenCalledTimes(1);
    expect(mocks.removeAdminCohortMember).toHaveBeenCalledWith(cohort.id, "u-2");
    expect(host.querySelector("[data-admin-toast]")?.textContent).toContain("Undid change");

    // Switching target cohort preserves selected checkboxes so "select first, pick program second" works
    await act(async () => {
      host.querySelector<HTMLDivElement>('[data-directory-user="u-1"]')!.click();
    });
    expect(host.querySelector("[data-selection-bar]")?.textContent).toContain("1 selected");
    await act(async () => {
      host.querySelector<HTMLButtonElement>(`[data-cohort-bucket="${SAMPLE_COHORTS[1]!.id}"]`)!.click();
    });
    await flush();
    expect(host.querySelector("[data-selection-bar]")?.textContent).toContain("1 selected");
  });

  it("extracts cards from a talk in /admin/send with bilingual preview, Replace/Undo, Append/50-cap, late-tab safety, error retention, and zero raw transcript persistence", async () => {
    const scope = { accountId: "admin-a", profileId: "admin-p" };
    const storageKey = profileStorageKey(scope, "broadcastDraft:send")!;
    const rawSecret = "RAW_TALK_TRANSCRIPT_SHOULD_STAY_MEMORY_ONLY";

    await renderAt("/admin/send");
    await flush();

    // Open From a talk tab, paste text, choose en_ko + speaker
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="toggle-extract"]')!.click();
    });
    const talkInput = host.querySelector<HTMLTextAreaElement>("[data-talk-extract-input]")!;
    const speakerInput = host.querySelector<HTMLInputElement>('input[aria-label="Speaker (optional)"]')!;
    await act(async () => {
      setInputValue(talkInput, rawSecret);
      setInputValue(speakerInput, "Jiyeon Park");
      host.querySelector<HTMLButtonElement>('[data-extract-lang="en_ko"]')!.click();
    });

    // Server error keeps pasted text and chosen language intact
    mocks.extractAdminBroadcastCards.mockRejectedValueOnce(
      new ApiError({ status: 504, code: "extract_timed_out", message: "Timed out" }),
    );
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="extract-run"]')!.click();
    });
    await flush();
    expect(host.querySelector("[data-extract-error]")?.textContent).toContain("took too long");
    expect(talkInput.value).toBe(rawSecret);
    expect(host.querySelector('[data-extract-lang="en_ko"]')?.getAttribute("aria-checked")).toBe("true");

    // Empty editor auto-loads straight into Edit cards and shows bilingual preview
    const firstResult: ApiBroadcastExtractionResult = {
      title: "Small sharp tools",
      intro: "Notes from the opening keynote.",
      sourceKind: "external",
      items: [
        {
          kind: "text",
          body: "Build one small sharp tool for one real annoyance.",
          secondaryText: "실제 불편 하나를 푸는 작은 도구를 만드세요.",
          attribution: "Jiyeon Park",
        },
        {
          kind: "text",
          body: "Good tools stay quiet until you reach for them.",
          secondaryText: "좋은 도구는 손이 갈 때까지 조용히 기다립니다.",
          attribution: "Jiyeon Park",
        },
      ],
      meta: { format: "plain", truncated: false, candidateCount: 2, droppedCount: 0 },
    };
    mocks.extractAdminBroadcastCards.mockResolvedValueOnce(firstResult);
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="extract-run"]')!.click();
    });
    await flush();

    expect(mocks.extractAdminBroadcastCards).toHaveBeenLastCalledWith(
      {
        source: { kind: "text", text: rawSecret },
        language: "en_ko",
        speaker: "Jiyeon Park",
      },
      expect.any(AbortSignal),
    );
    expect(host.querySelector("[data-item-details]")).not.toBeNull();
    expect(host.querySelector("[data-send-live-preview]")?.textContent).toContain(
      "Build one small sharp tool for one real annoyance.",
    );
    expect(host.querySelector("[data-send-live-preview]")?.textContent).toContain(
      "실제 불편 하나를 푸는 작은 도구를 만드세요.",
    );

    // Raw transcript MUST NEVER appear in localStorage, while extracted draft + sourceKind persist
    const storedRaw = localStorage.getItem(storageKey) ?? "";
    expect(storedRaw).not.toContain(rawSecret);
    expect(storedRaw).toContain("Small sharp tools");
    expect(storedRaw).toContain('"sourceKind":"external"');

    // Second extraction while cards exist offers Replace / Append; switching tab mid-flight keeps pending result waiting
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="toggle-extract"]')!.click();
    });
    let resolveSecond!: (value: ApiBroadcastExtractionResult) => void;
    mocks.extractAdminBroadcastCards.mockImplementationOnce(
      () => new Promise<ApiBroadcastExtractionResult>((resolve) => { resolveSecond = resolve; }),
    );
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="extract-run"]')!.click();
    });
    // Switch away to Edit cards before promise settles
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="toggle-details"]')!.click();
    });
    await act(async () => {
      resolveSecond({
        title: "Second talk",
        intro: "Second intro",
        sourceKind: "external",
        items: [{ kind: "text", body: "Third card from follow-up talk.", attribution: "Minho" }],
        meta: { format: "plain", truncated: false, candidateCount: 1, droppedCount: 0 },
      });
    });
    await flush();
    // Existing cards were NOT silently overwritten!
    expect(host.querySelectorAll("[data-draft-item]")).toHaveLength(2);

    // Returning to From a talk reveals Replace / Append bar; Replace + Undo works cleanly
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="toggle-extract"]')!.click();
    });
    expect(host.querySelector("[data-extract-ready]")?.textContent).toContain("1 card ready");
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="extract-replace"]')!.click();
    });
    expect(host.querySelectorAll("[data-draft-item]")).toHaveLength(1);
    expect(host.querySelector("[data-extract-undo]")).not.toBeNull();
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="undo-extract-replace"]')!.click();
    });
    expect(host.querySelectorAll("[data-draft-item]")).toHaveLength(2);
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Title"]')!.value).toBe("Small sharp tools");

    // Append adds cards after existing ones and enforces the 50-card cap
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="toggle-extract"]')!.click();
    });
    mocks.extractAdminBroadcastCards.mockResolvedValueOnce({
      title: "Huge talk",
      intro: null,
      sourceKind: "external",
      items: Array.from({ length: 49 }, (_, idx) => ({
        kind: "text" as const,
        body: `Overflow card ${idx + 1}`,
      })),
      meta: { format: "plain", truncated: false, candidateCount: 49, droppedCount: 0 },
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="extract-run"]')!.click();
    });
    await flush();
    expect(host.querySelector<HTMLButtonElement>('[data-act="extract-append"]')!.disabled).toBe(true);

    // Now extract 1 card with sourceKind: 'tiro' and Append -> tiro wins and title stays 'Small sharp tools'
    mocks.extractAdminBroadcastCards.mockResolvedValueOnce({
      title: "Ignored title",
      intro: "Ignored intro",
      sourceKind: "tiro",
      items: [{ kind: "text", body: "Appended from Tiro." }],
      meta: { format: "tiro_json", truncated: false, candidateCount: 1, droppedCount: 0 },
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="extract-run"]')!.click();
    });
    await flush();
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="extract-append"]')!.click();
    });
    expect(host.querySelectorAll("[data-draft-item]")).toHaveLength(3);
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Title"]')!.value).toBe("Small sharp tools");

    // Publish sends sourceKind: "tiro" and freezes it across an unknown-outcome retry
    await act(async () => {
      host.querySelector<HTMLInputElement>(`[data-send-program="${SAMPLE_COHORTS[0]!.id}"] input[type="checkbox"]`)!.click();
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="send-publish"]')!.click();
    });
    mocks.broadcastToAdminCohorts.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="confirm-send"]')!.click();
    });
    await flush();
    const firstSent = mocks.broadcastToAdminCohorts.mock.calls.at(-1)![0] as {
      requestId: string;
      sourceKind?: string;
    };
    expect(firstSent.sourceKind).toBe("tiro");

    mocks.broadcastToAdminCohorts.mockResolvedValueOnce({
      requestId: firstSent.requestId,
      replayed: true,
      people: 120,
      results: [
        { groupId: SAMPLE_COHORTS[0]!.id, groupName: "SNU January", listId: "l-tiro", status: "published", people: 120 },
      ],
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="retry-send"]')!.click();
    });
    await flush();
    expect(mocks.broadcastToAdminCohorts.mock.calls.at(-1)![0]).toEqual(firstSent);
  });

  it("hides Import from Tiro when Tiro is off, and auto-loads Tiro talks in a distinct source tab when Tiro is on", async () => {
    // 1. Default ({ tiro: false }) hides the Tiro source switcher completely
    await renderAt("/admin/send");
    await flush();
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="toggle-extract"]')!.click();
    });
    expect(host.querySelector('[data-act="extract-source-tiro"]')).toBeNull();
    expect(host.querySelector('[data-act="extract-choose-file"]')).not.toBeNull();

    // 2. When { tiro: true }, From a talk opens on Import from Tiro by default and auto-loads talks
    mocks.fetchAdminBroadcastSources.mockResolvedValue({ tiro: true });
    mocks.fetchTiroWorkspaces.mockResolvedValue([
      { id: "ws_1", name: "SNUTI Main" },
      { id: "ws_2", name: "Captains" },
    ]);
    mocks.fetchTiroRecordings
      .mockResolvedValueOnce({
        workspaceId: "ws_1",
        recordings: [
          { id: "rec_1", title: "Opening Keynote", recordedAt: "2027-01-10T01:00:00Z", seconds: 2400 },
          { id: "rec_2", title: "Lunch Logistics", recordedAt: "2027-01-10T04:00:00Z", seconds: 600 },
        ],
        nextCursor: "page_2",
      })
      .mockResolvedValueOnce({
        workspaceId: "ws_1",
        recordings: [
          { id: "rec_3", title: "Founder Fireside", recordedAt: "2027-01-11T01:00:00Z", seconds: 3000 },
        ],
        nextCursor: null,
      });

    await renderAt("/admin/send");
    await flush();
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="toggle-extract"]')!.click();
    });
    await flush();

    // Source tabs separate Import from Tiro vs Upload file or paste, and Tiro talks auto-loaded immediately
    expect(host.querySelector('[data-act="extract-source-tiro"]')?.getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector('[data-act="extract-choose-file"]')).toBeNull();
    expect(host.querySelector("[data-tiro-workspace-select]")).not.toBeNull();
    expect(host.querySelectorAll("[data-tiro-recording]")).toHaveLength(2);

    // Switching to Upload file or paste shows file upload & hides Tiro list, and switching back restores Tiro list
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="extract-source-file"]')!.click();
    });
    expect(host.querySelector('[data-act="extract-choose-file"]')).not.toBeNull();
    expect(host.querySelector("[data-tiro-picker]")).toBeNull();
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="extract-source-tiro"]')!.click();
    });
    expect(host.querySelector("[data-tiro-picker]")).not.toBeNull();

    // Load more appends page 2
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="tiro-load-more"]')!.click();
    });
    await flush();
    expect(host.querySelectorAll("[data-tiro-recording]")).toHaveLength(3);
    expect(host.querySelector('[data-act="tiro-load-more"]')).toBeNull();

    // Client-side filter narrows list without server call
    const filterInput = host.querySelector<HTMLInputElement>("[data-tiro-filter]")!;
    await act(async () => { setInputValue(filterInput, "fireside"); });
    expect(host.querySelectorAll("[data-tiro-recording]")).toHaveLength(1);
    expect(host.querySelector('[data-tiro-recording="rec_3"]')).not.toBeNull();

    // Selecting a recording runs direct Tiro extraction and auto-loads into Edit cards with sourceKind: 'tiro'
    mocks.extractAdminBroadcastCards.mockResolvedValueOnce({
      title: "Founder Fireside",
      intro: "Highlights from the fireside.",
      sourceKind: "tiro",
      items: [{ kind: "text", body: "Ship early and listen closely.", attribution: "Park" }],
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-tiro-recording="rec_3"]')!.click();
    });
    await flush();

    expect(mocks.extractAdminBroadcastCards).toHaveBeenLastCalledWith(
      { source: { kind: "tiro", id: "rec_3", title: "Founder Fireside" }, language: "source" },
      expect.any(AbortSignal),
    );
    expect(host.querySelector("[data-item-details]")).not.toBeNull();
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Title"]')!.value).toBe("Founder Fireside");
  });
});

describe("cards made from a talk", () => {
  const cohort = SAMPLE_COHORTS[0]!, keynote = cohort.talks[0]!;
  const click = async (sel: string) => { await act(async () => { host.querySelector<HTMLElement>(sel)!.click(); }); await flush(); };
  const made: ApiBroadcastExtractionResult = {
    title: "Small teams", intro: null, sourceKind: "tiro", locked: 2, leftOut: { notInTalk: 1, repeated: 3, unusable: 0 },
    items: [{ kind: "text", body: "Revenue grew 30%.", attribution: "Kim" }, { kind: "text", body: "Ask first.", attribution: "Kim" }],
    checks: [{ quote: "Revenue grew thirty percent that year.", speaker: "Kim", look: ["number"] }, { quote: "You have to ask first.", speaker: null, look: [] }],
  };
  const tiro = (recordings: Array<{ id: string; title: string; recordedAt: string | null; seconds: number | null }>, nextCursor: string | null = null) => {
    mocks.fetchAdminBroadcastSources.mockResolvedValue({ tiro: true });
    mocks.fetchTiroWorkspaces.mockResolvedValue([{ id: "ws_1", name: "Main" }]);
    mocks.fetchTiroRecordings.mockReset().mockResolvedValueOnce({ workspaceId: "ws_1", recordings, nextCursor });
  };

  it("shows the talk's own line under each card, says what to check and what was left out, and keeps the lines out of storage", async () => {
    tiro([{ id: "r1", title: "Voice memo", recordedAt: null, seconds: 60 }]);
    mocks.extractAdminBroadcastCards.mockReset().mockResolvedValueOnce(made);
    await renderAt(`/admin/send?program=${cohort.id}&talk=${keynote.id}`);
    await flush();
    // Come for a talk: the maker is already open, and its speaker is known
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Speaker (optional)"]')!.value).toBe("Kim");
    await click('[data-tiro-recording="r1"]');
    expect(mocks.extractAdminBroadcastCards).toHaveBeenLastCalledWith(expect.objectContaining({ speaker: "Kim" }), expect.any(AbortSignal));

    const origins = host.querySelectorAll("[data-card-origin]");
    expect(origins).toHaveLength(2);
    expect(origins[0]!.textContent).toContain("Revenue grew thirty percent that year.");
    expect(origins[0]!.textContent).toContain("not in the talk as digits");
    expect(origins[1]!.querySelector('[data-act="card-looked"]')).toBeNull();
    // What only repeated another card is nothing to tell
    expect(host.querySelector("[data-extract-left-out]")!.textContent).toBe("1 card left out: the words were not in the talk, or could not be used. 2 parts are locked in Tiro and could not be read.");
    expect(JSON.stringify(localStorage)).not.toContain("thirty percent");

    await click('[data-act="send-publish"]');
    expect(host.querySelector("[data-unlooked]")!.textContent).toBe("1 card still to check.");
    await click('[data-act="cancel-send-confirm"]');
    await click('[data-act="card-looked"]');
    await click('[data-act="send-publish"]');
    expect(host.querySelector("[data-unlooked]")).toBeNull();
    mocks.broadcastToAdminCohorts.mockReset().mockRejectedValueOnce(new Error("offline"));
    await click('[data-act="confirm-send"]');
    expect(Object.keys((mocks.broadcastToAdminCohorts.mock.calls[0]![0] as { items: object[] }).items[0]!).sort())
      .toEqual(["attribution", "body", "kind", "secondaryText", "url"]);
  });

  it("offers the good cards that were not chosen, and puts one at the end of the list when it is asked for", async () => {
    tiro([{ id: "r1", title: "Voice memo", recordedAt: null, seconds: 60 }]);
    const spare = (body: string, look: Array<"name" | "alone"> = []) => ({ item: { kind: "text" as const, body, attribution: "Kim" }, check: { quote: `Kim said: ${body}`, speaker: "Kim", look } });
    mocks.extractAdminBroadcastCards.mockReset().mockResolvedValueOnce({ ...made, spare: [spare("Keep a list.", ["alone", "name"]), spare("Hire late.")] });
    await renderAt(`/admin/send?program=${cohort.id}&talk=${keynote.id}`);
    await flush();
    await click('[data-tiro-recording="r1"]');
    expect(host.querySelectorAll("[data-extract-spare] li")).toHaveLength(2);
    expect(host.querySelectorAll("[data-draft-item]")).toHaveLength(2);

    await click('[data-act="add-spare"]');
    expect(host.querySelectorAll("[data-draft-item]")).toHaveLength(3);
    const last = [...host.querySelectorAll("[data-card-origin]")].at(-1)!;
    expect(last.textContent).toContain("Kim said: Keep a list.");
    expect(last.textContent).toContain("It may not make sense without the talk.");
    expect(last.textContent).toContain("It names something the talk does not.");
    expect(host.querySelector("[data-extract-spare]")!.textContent).not.toContain("Keep a list.");

    await click('[data-act="add-spare"]');
    expect(host.querySelector("[data-extract-spare]")).toBeNull();
    expect(host.querySelectorAll("[data-draft-item]")).toHaveLength(4);
  });

  it("ties a recording to the talk that was on when it was made, and takes that talk's speaker", async () => {
    tiro([
      { id: "lunch", title: "Lunch", recordedAt: "2027-01-23T12:30:00+09:00", seconds: 60 },
      { id: "key", title: "New recording", recordedAt: "2027-01-23T09:50:00+09:00", seconds: 3600 },
    ]);
    mocks.extractAdminBroadcastCards.mockReset().mockRejectedValueOnce(new ApiError({ status: 422, code: "nothing_matched", message: "x" }));
    await renderAt(`/admin/send?program=${cohort.id}`);
    await flush();
    await click('[data-act="toggle-extract"]');
    await click('[data-tiro-recording="key"]');
    expect(host.querySelector<HTMLSelectElement>("[data-send-choose] select")!.value).toBe(keynote.id);
    expect(mocks.extractAdminBroadcastCards).toHaveBeenLastCalledWith(expect.objectContaining({ speaker: "Kim" }), expect.any(AbortSignal));
    expect(host.querySelector("[data-extract-error]")!.textContent).toContain("none could be matched");
    // Its own recording now stands first and says so
    expect([...host.querySelectorAll("[data-tiro-recording]")].map((row) => row.getAttribute("data-tiro-recording"))).toEqual(["key", "lunch"]);
    expect(host.querySelectorAll("[data-this-talk]")).toHaveLength(1);
  });

  it("looks for a title in older recordings by itself", async () => {
    tiro([{ id: "a", title: "Lunch", recordedAt: null, seconds: 60 }], "2");
    mocks.fetchTiroRecordings
      .mockResolvedValueOnce({ workspaceId: "ws_1", recordings: [{ id: "b", title: "Dinner", recordedAt: null, seconds: 60 }], nextCursor: "3" })
      .mockResolvedValueOnce({ workspaceId: "ws_1", recordings: [{ id: "c", title: "Founder Fireside", recordedAt: null, seconds: 60 }], nextCursor: "4" });
    await renderAt("/admin/send");
    await flush();
    await click('[data-act="toggle-extract"]');
    await act(async () => { setInputValue(host.querySelector<HTMLInputElement>("[data-tiro-filter]")!, "fireside"); });
    expect(host.querySelector("[data-tiro-empty]")!.textContent).toContain("Looking through older recordings.");
    await vi.waitFor(async () => { await flush(); expect(host.querySelector('[data-tiro-recording="c"]')).not.toBeNull(); }, 4_000);
    // Found: the fourth page is not asked for
    expect(mocks.fetchTiroRecordings).toHaveBeenCalledTimes(3);
  });

  it("says a PDF cannot be read, before reading it", async () => {
    await renderAt("/admin/send");
    await flush();
    await click('[data-act="toggle-extract"]');
    const input = host.querySelector<HTMLInputElement>("[data-extract-file-input]")!;
    Object.defineProperty(input, "files", { configurable: true, value: [new File(["%PDF"], "talk.pdf", { type: "application/pdf" })] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await flush();
    expect(host.querySelector("[data-extract-error]")!.textContent).toContain("PDF");
  });
});
