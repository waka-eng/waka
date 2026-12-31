// @vitest-environment jsdom
/**
 * THE CONSOLE'S OVERVIEW: what it says of the counts it is given, what the two
 * choices change, and what opens behind each chart.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, by `helpers/admin-server`,
 * which fails on an address the API does not serve; and `lib/auth-context`, for a
 * signed-in admin. The counts are built by `helpers/admin-journey`. The page, its sums and its panels are the real ones. jsdom has
 * no layout, so where a chart draws is not looked at here.
 */
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { answered, group, journey, stop, totals, week } from "./helpers/admin-journey";
import { adminScreen, adminServer, no, quietNumbers } from "./helpers/admin-server";

const mocks = vi.hoisted(() => ({ locale: "en-US" }));
vi.mock("../src/lib/auth-context", () => ({
  useAuth: () => ({
    profile: { id: "admin-p", accountId: "admin-a", type: "human", name: "Admin", preferredLocale: mocks.locale },
    account: { id: "admin-a", email: "admin@example.test", emailVerified: true, isAdmin: true },
  }),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let server: ReturnType<typeof adminServer>;
let page: ReturnType<typeof adminScreen>;

const inProgram = group({
  weeks: {
    0: week({ took: 8, stayed: 5, fresh: 2, back: 1, quiet: 2, days: [4, 2, 1, 1, 0, 0, 0], ways: { words: 6, share: 3 }, answers: answered({ save: { me: 6, no: 2 }, guess: { no: 4, me: 1 }, home: { think: 1 } }) }),
    1: week({ took: 7, days: [7, 0, 0, 0, 0, 0, 0], ways: { words: 2 } }),
    6: week({ answers: answered({ save: { moved: 5 } }) }),
  },
  joiners: {
    2: { joined: 12, kept: [11, 7], stops: [stop(2, 0), stop(3, 1, { saves: 3 }), stop(1, 1, { saves: 2 }), stop(6, 5, { saves: 18, did: { answered: 6, photo: 2 }, back: { answered: 5, photo: 2 } })] },
    7: { joined: 10, kept: [10, 1, 0, 0, 0, 0, 0], stops: [stop(9, 0), stop(), stop(), stop(1, 1, { did: { answered: 1 }, back: { answered: 1 } })] },
  },
});
const outside = group({ weeks: { 0: week({ took: 1, quiet: 3 }) }, joiners: { 2: { joined: 1, kept: [1, 0], stops: [stop(1, 0), stop(), stop(), stop()] } } });
const numbers = (over: object = {}) => ({
  ...quietNumbers(),
  journey: { state: "ok", ...journey(inProgram, outside), countedAt: "2027-01-20T03:00:00.000Z", queries: [{ id: "journeyWeeks", sql: "SELECT 'weeks'" }, { id: "journeyFirstWeek", sql: "SELECT 'first week'" }] },
  totals: { state: "ok", ...totals(), countedAt: "2027-01-20T03:00:00.000Z", queries: [{ id: "accounts", sql: "SELECT 'accounts'" }, { id: "workDays", sql: "SELECT 'work'" }] },
  ...over,
});
const panel = () => document.querySelector<HTMLElement>("[data-admin-details]");
const chart = (id: string) => page.find(`[data-chart="${id}"]`).textContent ?? "";
const pulse = (id: string) => page.find(`[data-pulse="${id}"]`).textContent ?? "";
const metric = (id: string) => page.find(`[data-metric="${id}"]`).textContent ?? "";
const details = (id: string) => page.press(`[data-details="${id}"]`);
const rows = (at = 0) => [...panel()!.querySelectorAll("table")[at]!.querySelectorAll("tbody tr")].map((row) => [...row.children].map((cell) => cell.textContent));
const inPanel = (selector: string) => page.press(panel()!.querySelector<HTMLElement>(selector)!);
const escape = () => act(async () => { panel()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });

beforeEach(() => {
  mocks.locale = "en-US";
  server = adminServer();
  server.answer("GET /api/admin/analytics", { body: numbers() });
  server.answer("GET /api/admin/people-reports/waiting", no(404));
  server.answer("GET /api/admin/cohorts", { body: { cohorts: [] } });
  page = adminScreen();
});
afterEach(() => { page.close(); vi.unstubAllGlobals(); expect(server.strays()).toEqual([]); });

it("opens on six numbers, each held against an earlier one, and falling quiet is the bad way", async () => {
  await page.open("/admin");
  expect(metric("part")).toBe("Took part9▲ 2 from last week");
  expect(page.find('[data-metric="part"] em').dataset.tone).toBe("good");
  expect(metric("quiet")).toBe("Went quiet5▲ 5 from last week");
  expect(page.find('[data-metric="quiet"] em').dataset.tone).toBe("bad");
  /* 7 of 13 who joined two to five weeks back; four weeks ago it was 1 of 10 */
  expect(metric("back")).toBe("Back in week two54%▲ 44 pts in 4 weeks");
  /* 7 of 14: a Hmm is no yes */
  expect(metric("good")).toBe("Positive answers50%Nothing earlier to compare");
});

it("the number that is pressed is the one the big chart draws", async () => {
  await page.open("/admin");
  expect(page.find('[data-chart="main"] h3').textContent).toBe("Took part");
  await page.press('[data-metric="back"]');
  expect(page.find('[data-chart="main"] h3').textContent).toBe("Back in week two");
  expect(page.find('[data-metric="back"]').getAttribute("aria-pressed")).toBe("true");
  await details("main");
  expect(panel()!.getAttribute("aria-label")).toBe("Back in week two");
  expect(rows(1)[0]).toEqual(["Jan 13", "54%", "7 of 13"]);
});

it("each chart says its one thing in words", async () => {
  await page.open("/admin");
  expect(chart("flow")).toContain("Biggest loss: 12 joined but did not save");
  expect(chart("stay")).toContain("35% took part again in week two");
  expect(chart("grow")).toContain("9 took part this week, up from 7. 5 went quiet.");
  expect(chart("habit")).toContain("Too few people to compare yet");
  expect(chart("land")).toContain("Fewest positive answers: Guess about you");
  expect(chart("ways")).toContain("Most used this week: Words, then Phone share");
  expect(chart("days")).toContain("1 of 9 took part on four days or more");
  expect(chart("busy")).toContain("Nothing yet");
});

it("who and how far back change every chart, and not the numbers of all of WAKA", async () => {
  await page.open("/admin");
  await page.press('[data-choice="program"]');
  expect(metric("part")).toContain("Took part8");
  expect(chart("flow")).toContain("Biggest loss: 11 joined but did not save");
  await page.press('[data-choice="4"]');
  /* whoever joined seven weeks back is outside four weeks */
  expect(chart("flow")).toContain("Biggest loss: 3 saved but did not see a line");
  await details("flow");
  expect(panel()!.querySelector("[data-details-scope]")!.textContent).toBe("In a program · 4 weeks");
  expect(rows()).toEqual([["Joined", "12", "", ""], ["Saved", "10", "83%", "2"], ["Saw a line", "7", "70%", "3"], ["Answered", "6", "86%", "1"]]);
  await escape();
  expect(pulse("users")).toContain("Total users");
});

it("a group in the flow opens beside everyone, says it is small, and goes back", async () => {
  await page.open("/admin");
  await details("flow");
  await inPanel('[data-open-stop="2"]');
  expect(panel()!.getAttribute("aria-label")).toBe("Did not answer");
  expect(panel()!.textContent).toContain("Fewer than five people, so don’t read much into this.");
  expect(rows().at(-1)).toEqual(["Came back", "100%", "35%"]);
  await inPanel("#waka-back, .waka-back");
  expect(panel()!.getAttribute("aria-label")).toBe("User flow");
  await escape();
  expect(panel()).toBeNull();
});

it("every chart, and every tile, opens a panel that says how it was counted", async () => {
  await page.open("/admin");
  for (const button of page.all("[data-details], [data-work]")) {
    const what = button.dataset.details ?? button.dataset.work!;
    await page.press(button);
    expect(panel(), what).not.toBeNull();
    expect(panel()!.querySelector("table, dl"), what).not.toBeNull();
    expect(panel()!.querySelector("[data-card-query]"), what).not.toBeNull();
    expect(panel()!.textContent, what).not.toMatch(/undefined|NaN|\{\w+\}/);
    await escape();
  }
  await details("grow");
  await inPanel("[data-card-query]");
  const said = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!;
  expect(said.textContent).toContain("Only opening WAKA is not counted.");
  expect(said.textContent).toContain("SELECT 'weeks'");
});

it("a part of a chart opens that part", async () => {
  await page.open("/admin");
  await page.press('[data-open="land:guess"]');
  expect(panel()!.getAttribute("aria-label")).toBe("Guess about you");
  expect(rows()[0]).toEqual(["That’s me", "1", "20%"]);
  await escape();
  await page.press('[data-open="grow:1"]');
  expect(panel()!.querySelector("[data-chosen] td")!.textContent).toBe("Jan 6");
});

it("says what is not known: openings before they were recorded, a day with no line, and guests while there are none", async () => {
  server.answer("GET /api/admin/analytics", { body: numbers({ totals: { state: "ok", ...totals({ opened: { yesterday: 4, week: null, month: null }, openedSince: "2027-01-18" }) } }) });
  await page.open("/admin");
  expect(pulse("active")).toContain("Active users");
  expect(page.find('[data-pulse="active"] .waka-adm-kpi-num').textContent).toBe("–");
  expect(page.find("[data-active-since]").textContent).toBe("Openings have been recorded since 2027-01-18. Earlier days are not known.");
  expect(page.has('[data-pulse="guests"]')).toBe(false);
  await page.press('[data-work="line"]');
  expect(rows()).toContainEqual(["Jan 15", "–"]);
  await escape();
  await page.press('[data-work="none"]');
  expect(rows()).toContainEqual(["Jan 16", "2", "10"]);
});

it("one section that could not be read leaves the other, and with programs off nobody is asked which group", async () => {
  server.answer("GET /api/admin/analytics", { body: { ...numbers({ journey: { state: "failed" } }), programs: { state: "off" }, sharedLists: { state: "off" } } });
  await page.open("/admin");
  expect(page.has('[data-group-failed="journey"]')).toBe(true);
  expect(pulse("users")).toContain("Total users");
  server.answer("GET /api/admin/analytics", { body: { ...numbers(), programs: { state: "off" }, sharedLists: { state: "off" } } });
  await page.open("/admin");
  expect(page.has('[data-choice="program"]')).toBe(false);
  expect(page.has('[data-choice="4"]')).toBe(true);
  await details("stay");
  expect(panel()!.textContent).not.toContain("In a program");
});

it("with nobody yet, it says so and makes up no share", async () => {
  server.answer("GET /api/admin/analytics", { body: numbers({ journey: { state: "ok", ...journey() } }) });
  await page.open("/admin");
  expect(metric("back")).toBe("Back in week two–Nobody to count yet");
  expect(chart("flow")).toContain("Nobody has had two full weeks yet");
  expect(chart("land")).toContain("No answers yet");
  for (const id of ["main", "stay", "ret", "flow", "grow", "habit", "land", "ways", "days", "busy"]) {
    await details(id);
    expect(panel()!.textContent, id).not.toMatch(/undefined|NaN|Infinity/);
    await escape();
  }
});

it("in Korean every word of it is Korean", async () => {
  mocks.locale = "ko-KR";
  await page.open("/admin");
  const english = (text: string) => (text.replace(/WAKA|AI|SQL|MCP/g, "").match(/[A-Za-z]{2,}/g) ?? []).filter((word) => word !== "pts");
  expect(english(page.find("[data-admin-overview]").textContent!)).toEqual([]);
  expect(metric("part")).toBe("참여한 사람9지난주보다 ▲ 2");
  for (const button of page.all("[data-details], [data-work]")) {
    await page.press(button);
    expect(english(panel()!.textContent!), button.dataset.details ?? button.dataset.work).toEqual([]);
    await escape();
  }
});

it("shows WAKA's pulse first: the four cards, activity day by day or week by week, and how deep it goes", async () => {
  await page.open("/admin");
  expect(page.find("h1").textContent).toBe("Analytics");
  expect(page.all(".waka-adm-section-title").map((title) => title.textContent)).toEqual(["Core pulse", "People and what they do", "Activation & memory quality", "Programs & shared lists", "System health"]);
  expect(page.all("[data-pulse] .waka-adm-kpi-num").map((number) => number.textContent)).toEqual(["48", String(totals().opened.week), "420", String(totals().chats.messagesWeek)]);
  expect(pulse("saved")).toContain("This week: Own 71 · Lists 15");
  expect(pulse("chats")).toContain(`Per person, in the middle${totals().chats.medianPerPerson}`);
  expect(pulse("layers")).toContain("On your mind18 (38%)");

  const said = () => page.find("[data-trend-summary]").textContent;
  expect(said()).toBe("Peak day 14 · Yesterday 14");
  await page.press('[data-trend-series="saved"]');
  expect(said()).toBe("Week total 91 · Peak day 16");
  await page.press('[data-trend-span="weeks"]');
  expect(said()).toBe("546 in 12 weeks · Peak week 51");
  await page.press('[data-trend-series="opened"]');
  /* five weeks from before openings were written down are a gap, not nobody */
  expect(page.find("[data-activity-chart] [role=img]").getAttribute("aria-label")!.match(/ –/g)).toHaveLength(5);
  expect(page.has("[data-trend-since]")).toBe(true);
});

it("holds what people say of WAKA's words against its targets, with a no counted and a later on neither side", async () => {
  await page.open("/admin");
  const all = answered({ save: { me: 5, moved: 1, try: 1, think: 4, no: 3 }, week: { partly: 2 } });
  server.answer("GET /api/admin/analytics", { body: numbers({ journey: { state: "ok", ...journey(group({ weeks: { 0: week({ answers: all }) } }), group({})) } }) });
  await page.open("/admin/analytics");
  expect(pulse("truth")).toContain("True or partly 56%");
  expect(pulse("truth")).toContain("Not true 19%");
  expect(pulse("truth")).toContain("Answered true: 7 (44%)");
  expect(pulse("truth")).toContain("Hmm, or later: 4 (25%)");
  server.answer("GET /api/admin/analytics", { body: numbers({ journey: { state: "failed" } }) });
  await page.open("/admin");
  expect(pulse("truth")).toContain("Couldn't load these numbers right now.");
  expect(pulse("truth")).not.toContain("True or partly");
  expect(pulse("first-day")).toContain("Saved their own on day one5 (71%)");
});

it("shows people trying WAKA without an account only while there can be any", async () => {
  server.answer("GET /api/admin/analytics", { body: numbers({ totals: { state: "ok", ...totals({ guests: { live: 8, withSaves: 2, saves: 5, startedYesterday: 1 } }) } }) });
  await page.open("/admin");
  expect(pulse("guests")).toContain("2 · 25%");
  expect(pulse("users")).toContain("Active guest trials8");
});
