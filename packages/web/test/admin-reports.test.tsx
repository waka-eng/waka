// @vitest-environment jsdom
/**
 * What people reported (`/admin/reports`), and its door on `/admin`.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/auth-context` (somebody signed in, in one
 * language) and the HTTP clients the two pages read, `lib/api/people-reports` and
 * `lib/api/admin-analytics`. Who may read a report, and what an
 * act does, is real SQL in `packages/api/src/routes/people-reports.db.test.ts`; here is
 * what the page shows and what it sends.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ApiError } from "../src/lib/api/http";
import type { ApiPeopleReport } from "../src/lib/api/people-reports";

const mocks = vi.hoisted(() => ({ waiting: vi.fn(), list: vi.fn(), deal: vi.fn(), locale: "en-US" }));
vi.mock("../src/lib/auth-context", () => ({ useAuth: () => ({ profile: { id: "p", accountId: "a", type: "human", name: "Reader", preferredLocale: mocks.locale }, account: { id: "a", isAdmin: true } }) }));
vi.mock("../src/lib/api/people-reports", () => ({ fetchReportsWaiting: (...a: unknown[]) => mocks.waiting(...a), fetchPeopleReports: (...a: unknown[]) => mocks.list(...a), dealWithPeopleReport: (...a: unknown[]) => mocks.deal(...a) }));
vi.mock("../src/lib/api/admin-analytics", () => ({
  fetchAdminAnalyticsStatus: async () => ({ asOf: "2027-01-24T03:00:00.000Z", cohorts: true, running: { state: "failed" } }),
  fetchAdminAnalytics: async () => ({
    asOf: "2027-01-24T03:00:00.000Z",
    days: { from: "2027-01-17", to: "2027-01-23" },
    running: { state: "failed" },
    journey: { state: "failed" },
    totals: { state: "failed" },
    sharedLists: { state: "failed" },
    programs: { state: "failed" },
  }),
}));

import AdminHub from "../src/pages/AdminHub";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const GONE = () => new ApiError({ status: 404, message: "Not found" });
const said = (over: Partial<ApiPeopleReport> = {}): ApiPeopleReport => ({ id: "r1", reason: "pushing", at: "2027-01-24T03:00:00.000Z", late: false, words: "they kept asking", talk: "open", person: "can", empty: false,
  copy: { said: [{ by: "reported", body: "send me your address", at: "2027-01-24T02:00:00.000Z" }, { by: "reporter", body: "no thank you", at: "2027-01-24T02:01:00.000Z" }] }, ...over });

let host: HTMLDivElement, root: Root;
const q = (selector: string) => host.querySelector(selector);
const press = async (selector: string) => { const button = q(selector) as HTMLButtonElement; expect(button, selector).toBeTruthy(); await act(async () => button.click()); };
const acts = () => [...host.querySelectorAll("[data-report] [data-act]")].map((one) => one.getAttribute("data-act"));
const open = async (view?: "reports") => {
  await act(async () => root.render(<MemoryRouter><AdminHub view={view} /></MemoryRouter>));
  for (let wait = 0; wait < 1000 && host.querySelector(".waka-companion"); wait++) {
    await act(async () => { await new Promise((done) => setTimeout(done, 10)); });
  }
  await act(async () => {});
};

beforeEach(() => { host = document.body.appendChild(document.createElement("div")); root = createRoot(host); mocks.locale = "en-US"; for (const one of [mocks.waiting, mocks.list, mocks.deal]) one.mockReset(); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it("the door is there only for somebody the server lets in, and says whether one waits, never how many", async () => {
  mocks.waiting.mockRejectedValue(GONE()); await open(); expect(q('[data-door="reports"]')).toBeNull();
  for (const [found, state] of [[{ waiting: false, late: false }, "none"], [{ waiting: true, late: false }, "waiting"], [{ waiting: true, late: true }, "late"], [{ waiting: true, late: true, unreadable: true }, "unreadable"]] as const) {
    await act(async () => root.unmount()); root = createRoot(host); mocks.waiting.mockResolvedValue(found); await open();
    expect(q("[data-reports-state]")?.getAttribute("data-reports-state")).toBe(state); expect(q('[data-door="reports"]')?.textContent).not.toMatch(/\d/); expect(q('[data-door="reports"]')?.getAttribute("href")).toBe("/admin/reports");
  }
});

it("the reason, what each of the two said, in the order the server gave, and which one waited too long", async () => {
  mocks.list.mockResolvedValue({ reports: [said({ id: "old", late: true, reason: "scam" }), said()], more: false }); await open("reports");
  expect([...host.querySelectorAll("[data-report]")].map((one) => one.getAttribute("data-report"))).toEqual(["old", "r1"]);
  expect([...host.querySelectorAll("[data-report-late]")].map((one) => one.getAttribute("data-report-late"))).toEqual(["true", "false"]);
  expect([...q('[data-report="r1"]')!.querySelectorAll("[data-by]")].map((one) => [one.getAttribute("data-by"), one.querySelector("dd")!.textContent])).toEqual([["reported", "send me your address"], ["reporter", "no thank you"]]);
  expect(q('[data-report="r1"]')!.textContent).toContain("they kept asking");
});

it("an act asks once more, sends itself, and takes its report off the list; the way back sends nothing", async () => {
  mocks.list.mockResolvedValue({ reports: [said()], more: false }); mocks.deal.mockResolvedValue({ ok: true }); await open("reports");
  expect(acts()).toEqual(["report-nothing", "report-ended", "report-stopped"]);
  await press('[data-act="report-stopped"]'); expect(q("[data-report-sure]")?.getAttribute("data-report-sure")).toBe("stopped"); expect(mocks.deal).not.toHaveBeenCalled();
  await press("[data-report-sure] button:not([data-act])"); expect(acts()).toHaveLength(3);
  await press('[data-act="report-nothing"]'); await press('[data-act="report-sure"]');
  expect(mocks.deal.mock.calls).toEqual([["r1", "nothing"]]); expect(q("[data-report]")).toBeNull(); expect(q("[data-reports-explain]")?.textContent).toBe("No reports are waiting.");
});

it("only what can be done is offered: an ended talk, somebody stopped already, somebody gone", async () => {
  mocks.list.mockResolvedValue({ reports: [said({ id: "a", talk: "over" }), said({ id: "b", talk: "none", person: "already", copy: { line: "a line" } }), said({ id: "c", person: "gone", copy: {}, words: null })], more: false }); await open("reports");
  const of = (id: string) => [...q(`[data-report="${id}"]`)!.querySelectorAll("[data-act]")].map((one) => one.getAttribute("data-act"));
  expect([of("a"), of("b"), of("c")]).toEqual([["report-nothing", "report-stopped"], ["report-nothing"], ["report-nothing", "report-ended"]]);
  expect(q('[data-report="a"] [data-report-talk]')).toBeTruthy(); expect(q('[data-report="b"] [data-report-talk]')).toBeNull(); expect(q('[data-report="c"] [data-report-person]')?.getAttribute("data-report-person")).toBe("gone");
});

it("one nobody may read is said, and not whose; one whose words are gone says that and offers nothing", async () => {
  mocks.list.mockResolvedValue({ reports: [], more: false, unreadable: true }); await open("reports");
  expect(q("[data-reports-unreadable]")?.textContent).toContain("There is a report that nobody here may read."); expect(q("[data-reports-explain]")).toBeNull(); expect(acts()).toEqual([]);
  await act(async () => root.unmount()); root = createRoot(host); mocks.list.mockResolvedValue({ reports: [said({ empty: true, words: null, copy: {} })], more: false, unreadable: false }); await open("reports");
  expect(q("[data-report-empty]")).toBeTruthy(); expect(acts()).toEqual([]); expect(q("[data-reports-unreadable]")).toBeNull();
});

it("not reached: it stays and says so; dealt with by the other reader: the list is read again", async () => {
  mocks.list.mockResolvedValue({ reports: [said()], more: false }); mocks.deal.mockRejectedValueOnce(new TypeError("offline")); await open("reports");
  await press('[data-act="report-ended"]'); await press('[data-act="report-sure"]'); expect(q("[data-report-sure] [role=alert]")).toBeTruthy(); expect(q("[data-report]")).toBeTruthy();
  mocks.deal.mockRejectedValueOnce(new ApiError({ status: 409, code: "dealt_already", message: "dealt" })); mocks.list.mockResolvedValue({ reports: [], more: false }); await press('[data-act="report-sure"]'); expect(mocks.list).toHaveBeenCalledTimes(2); expect(q("[data-report]")).toBeNull();
});

it("to anybody else there is nothing at this address; when it could not be read, that is another thing", async () => {
  mocks.list.mockRejectedValue(GONE()); await open("reports"); expect(q("[data-admin-reports]")).toBeNull(); expect(host.textContent).toContain("There is nothing at this address."); expect(host.textContent).not.toMatch(/report/i);
  await act(async () => root.unmount()); root = createRoot(host); mocks.list.mockRejectedValueOnce(new TypeError("offline")); mocks.list.mockResolvedValue({ reports: [said()], more: false }); await open("reports");
  expect(host.textContent).toContain("Can’t reach WAKA right now."); await press("[data-admin-reports] button.waka-console-button"); expect(q("[data-report]")).toBeTruthy();
});

it("in Korean every word of it is Korean", async () => {
  mocks.locale = "ko-KR"; mocks.list.mockResolvedValue({ reports: [said({ words: "계속 물어봐요", copy: { line: "바다", topic: "그림", answers: [{ by: "reported", body: "네" }] } })], more: false }); await open("reports");
  await press('[data-act="report-stopped"]'); expect(q("[data-admin-reports]")!.textContent!.replace(/WAKA/g, "")).not.toMatch(/[A-Za-z]/);
});
