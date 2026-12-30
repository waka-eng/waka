// @vitest-environment jsdom
/**
 * MAKING A PROGRAM, ONE PROGRAM'S PAGE, AND EVERY ADMIN PAGE WHEN IT IS REFUSED.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, by `helpers/admin-server`,
 * which fails on an address the API does not serve; and `lib/auth-context`, for
 * a signed-in admin. The screens and the requests they send are the real ones.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { adminScreen, adminServer, id, no, program, quietNumbers, served, SERVED } from "./helpers/admin-server";

vi.mock("../src/lib/auth-context", () => ({
  useAuth: () => ({
    profile: { id: "admin-p", accountId: "admin-a", type: "human", name: "Admin", preferredLocale: "en-US" },
    account: { id: "admin-a", email: "admin@example.test", emailVerified: true, isAdmin: true },
  }),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let server: ReturnType<typeof adminServer>;
let page: ReturnType<typeof adminScreen>;
const COHORTS = "GET /api/admin/cohorts";
const listsOf = (n: number) => `/api/admin/cohorts/${id(n)}/lists`;
const quote = { id: id(90), status: "published", revision: 3, title: "Day one", intro: "From the talks", groupMomentId: null, sourceKind: "manual", createdAt: "2027-01-20T00:00:00Z", updatedAt: "2027-01-20T00:00:00Z", publishedAt: "2027-01-20T00:00:00Z",
  counts: { opened: 0, saved: 0 }, items: [{ id: id(91), position: 0, kind: "text", body: "Ask first.", secondaryText: "먼저 물어봐요.", attribution: "Kim", url: null, savers: 0 }, { id: id(92), position: 1, kind: "link", body: "Read this", secondaryText: null, attribution: null, url: "https://example.test/a", savers: 0 }] };

beforeEach(() => {
  localStorage.clear();
  server = adminServer();
  server.answer("GET /api/admin/people-reports/waiting", no(404));
  server.answer("GET /api/admin/analytics/status", { body: { asOf: "2027-01-20T03:00:00Z", cohorts: true, running: { state: "failed" } } });
  server.answer("GET /api/admin/cohorts/broadcast/sources", { body: { tiro: false } });
  server.answer(COHORTS, { body: { cohorts: [program(1), program(2, { runs: false })] } });
  for (const n of [1, 2, 7]) for (const [read, body] of [["moments", { moments: [] }], ["grouping-totals", { groupings: [], open: true }], ["meeting-totals", { suggested: 0, bothYes: 0, talked: 0 }]] as const) server.answer(`GET /api/groups/${id(n)}/${read}`, { body });
  page = adminScreen();
});
afterEach(() => { page.close(); vi.unstubAllGlobals(); expect(server.strays()).toEqual([]); });

it("reads the API's own addresses, so a wrong one is noticed", () => {
  expect(SERVED.length).toBeGreaterThan(40);
  expect(served("GET", "/api/admin/cohorts")).toBe(true);
  expect(served("PUT", `/api/admin/cohorts/${id(1)}/join-link`)).toBe(true);
  expect(served("DELETE", "/api/admin/cohorts")).toBe(false);
  expect(served("GET", "/api/admin/cohort")).toBe(false);
});

describe("making a program", () => {
  const fields = () => page.all("[data-admin-new-program] input") as HTMLInputElement[];
  const create = "POST /api/admin/cohorts";

  it("sends the name and the timezone once, and opens the new program", async () => {
    server.answer(create, ({ body }) => ({ status: 201, body: { cohort: program(7, body as object) } }));
    server.answer(`GET ${listsOf(7)}`, { body: { cohort: program(7), lists: [] } });
    await page.open("/admin/programs");
    await page.press('[data-act="new-program"]');
    expect((page.find('[data-act="make-program"]') as HTMLButtonElement).disabled).toBe(true);
    await page.type(fields()[0]!, "  Winter  ");
    await page.press('[data-act="make-program"]');
    expect(server.to(create).map((one) => one.body)).toEqual([{ name: "Winter", timezone: "Asia/Seoul" }]);
    expect(page.where()).toBe(`/admin/c/${id(7)}`);
  });

  it("keeps what was typed when it did not go through, and says to press again", async () => {
    server.answer(create, "offline");
    await page.open("/admin/programs");
    await page.press('[data-act="new-program"]');
    await page.type(fields()[0]!, "Winter");
    await page.press('[data-act="make-program"]');
    expect(page.find('[role="alert"]').textContent).toContain("Press it again");
    expect(fields().map((one) => one.value)).toEqual(["Winter", "Asia/Seoul"]);
  });

  it.each(["/admin/programs", "/cohort-console"])("%s says a time zone it does not know is not one, and sends nothing", async (path) => {
    server.answer("GET /api/groups", { body: { cohorts: [] } });
    server.answer("GET /api/groups/console", { body: { proven: true, admin: true, organizer: true } });
    await page.open(path);
    if (path === "/admin/programs") await page.press('[data-act="new-program"]');
    const [name, zone] = page.all("[data-admin-new-program] input, [data-make-program] input");
    await page.type(name!, "Winter");
    await page.type(zone!, "Seoul");
    await page.press('[data-act="make-program"], [data-act="make"]');
    expect(page.text()).toContain("Write it like Asia/Seoul");
    expect(page.text()).not.toContain("Press it again");
    expect(server.sent.filter((one) => one.method === "POST")).toEqual([]);
  });

  it("does not say to press again when the server refuses the program for good", async () => {
    server.answer(create, no(400));
    await page.open("/admin/programs");
    await page.press('[data-act="new-program"]');
    await page.type(fields()[0]!, "Winter");
    await page.press('[data-act="make-program"]');
    expect(page.find('[role="alert"]').textContent).toContain("Write it like Asia/Seoul");
  });

  it("lists each program with its people, its days, its code, and whether the link is closed", async () => {
    server.answer(COHORTS, { body: { cohorts: [
      program(1, { people: 1, talks: [{ id: id(50), title: "Keynote", speaker: null, startsAt: "2027-01-23T01:00:00Z", endsAt: "2027-01-23T02:00:00Z" }, { id: id(51), title: "Close", speaker: null, startsAt: "2027-01-25T01:00:00Z", endsAt: "2027-01-25T02:00:00Z" }] }),
      program(2, { joinOpen: false, seated: false, runs: false })] } });
    await page.open("/admin/programs");
    const [first, second] = page.all("[data-admin-program]");
    expect(first!.textContent).toContain("1 person");
    expect(first!.textContent).toMatch(/Jan 23.* to .*Jan 25/);
    expect(first!.textContent).toContain("JOINCOD1");
    expect(second!.querySelector("[data-link-closed]")).not.toBeNull();
    expect(second!.textContent).not.toContain("JOINCOD2");
    // The people of a program are for whoever has a seat in it
    expect([first!, second!].map((one) => one.querySelector('a[href$="/people"]') !== null)).toEqual([true, false]);
  });

  it("says there are none when there are none", async () => {
    server.answer(COHORTS, { body: { cohorts: [] } });
    await page.open("/admin/programs");
    expect(page.text()).toContain("No programs yet.");
  });
});

describe("one program's page", () => {
  it("copies a list to another program without its talk, and goes there to say so", async () => {
    server.answer(`GET ${listsOf(1)}`, { body: { cohort: program(1), lists: [{ ...quote, groupMomentId: id(50) }] } });
    server.answer(`GET ${listsOf(2)}`, { body: { cohort: program(2), lists: [] } });
    server.answer(`POST ${listsOf(2)}`, { status: 201, body: { list: { ...quote, status: "draft" } } });
    await page.open(`/admin/c/${id(1)}`);
    await page.press('[data-act="copy-to-program"]');
    await page.press(`[data-copy-target="${id(2)}"]`);
    expect(server.to(`POST ${listsOf(2)}`).map((one) => one.body)).toEqual([{ title: "Day one", intro: "From the talks", groupMomentId: null, items: [
      { kind: "text", body: "Ask first.", secondaryText: "먼저 물어봐요.", attribution: "Kim", url: null },
      { kind: "link", body: "Read this", secondaryText: null, attribution: null, url: "https://example.test/a" }] }]);
    expect(page.where()).toBe(`/admin/c/${id(2)}`);
    expect(page.find("[data-copied-to-program]").textContent).toContain("Program 2");
  });

  it("stays on the list and says so when the copy did not go", async () => {
    server.answer(`GET ${listsOf(1)}`, { body: { cohort: program(1), lists: [quote] } });
    server.answer(`POST ${listsOf(2)}`, no(500));
    await page.open(`/admin/c/${id(1)}`);
    await page.press('[data-act="copy-to-program"]');
    await page.press(`[data-copy-target="${id(2)}"]`);
    expect(page.where()).toBe(`/admin/c/${id(1)}`);
    expect(page.text()).toContain("Couldn’t save right now");
    expect(page.has(`[data-authored-list="${quote.id}"]`)).toBe(true);
  });

  it("shares a draft by its own revision, after a second press", async () => {
    const draft = { ...quote, status: "draft", publishedAt: null };
    server.answer(`GET ${listsOf(1)}`, { body: { cohort: program(1), lists: [draft] } });
    server.answer(`POST ${listsOf(1)}/${quote.id}/publish`, () => {
      server.answer(`GET ${listsOf(1)}`, { body: { cohort: program(1), lists: [quote] } });
      return { body: { list: quote } };
    });
    await page.open(`/admin/c/${id(1)}`);
    await page.press('[data-act="publish-list"]');
    expect(server.to(`POST ${listsOf(1)}/${quote.id}/publish`)).toHaveLength(0);
    await page.press('[data-act="confirm-publish"]');
    expect(server.to(`POST ${listsOf(1)}/${quote.id}/publish`).map((one) => one.body)).toEqual([{ expectedRevision: 3 }]);
    expect(page.find(`[data-authored-list="${quote.id}"]`).dataset.status).toBe("published");
  });

  it("saves changed words over the revision that was opened, not over somebody else's", async () => {
    const draft = { ...quote, status: "draft", publishedAt: null };
    server.answer(`GET ${listsOf(1)}`, { body: { cohort: program(1), lists: [draft] } });
    server.answer(`PUT ${listsOf(1)}/${quote.id}`, no(409, "conflict"));
    await page.open(`/admin/c/${id(1)}`);
    await page.press('[data-act="edit-list"]');
    await page.type('input[aria-label="Title"]', "Day one, again");
    await page.press('[data-act="save-draft"]');
    expect(server.to(`PUT ${listsOf(1)}/${quote.id}`)[0]!.body).toMatchObject({ expectedRevision: 3, title: "Day one, again", items: [{ body: "Ask first." }, { body: "Read this", url: "https://example.test/a" }] });
    expect(page.has('[data-act="conflict-load"]')).toBe(true);
    expect(page.find<HTMLInputElement>('input[aria-label="Title"]').value).toBe("Day one, again");
  });

  it("takes a list down by its own revision, after a second press", async () => {
    server.answer(`GET ${listsOf(1)}`, { body: { cohort: program(1), lists: [quote] } });
    server.answer(`POST ${listsOf(1)}/${quote.id}/archive`, () => {
      const down = { ...quote, status: "archived", revision: 4 };
      server.answer(`GET ${listsOf(1)}`, { body: { cohort: program(1), lists: [down] } });
      return { body: { list: down } };
    });
    await page.open(`/admin/c/${id(1)}`);
    await page.press('[data-act="take-down-list"]');
    expect(server.to(`POST ${listsOf(1)}/${quote.id}/archive`)).toHaveLength(0);
    await page.press('[data-act="confirm-take-down"]');
    expect(server.to(`POST ${listsOf(1)}/${quote.id}/archive`).map((one) => one.body)).toEqual([{ expectedRevision: 3 }]);
    expect(page.find(`[data-authored-list="${quote.id}"]`).dataset.status).toBe("archived");
  });

  it("says a program that is not there is not there, not that there are none, and asks for none of its lists", async () => {
    await page.open(`/admin/c/${id(9)}`);
    expect(page.text()).toContain("This program isn't available right now.");
    expect(page.text()).not.toContain("No programs yet.");
    expect(server.to(`GET ${listsOf(9)}`)).toHaveLength(0);
  });
});

it("says what each program has spent, and marks the one on its way past its limit", async () => {
  const spend = [{ groupId: id(1), name: "Program 1", usd: 30, paceUsd: 62.5, ceilingUsd: 50 }, { groupId: id(2), name: "Program 2", usd: 4.5, paceUsd: 9, ceilingUsd: 50 }];
  server.answer("GET /api/admin/analytics", { body: { ...quietNumbers(), running: { state: "ok", needsLook: ["spend"], waiting: { overdue: 0, oldestMs: 0, stuck: 0 }, failed: [],
    answerTime: { line: { medianMs: null, p90Ms: null }, reply: { medianMs: null, p90Ms: null } }, atHourlyLimit: 0, signups: { mode: "unlimited", busiestHour: 0, limit: null }, spend } } });
  await page.open("/admin/analytics");
  const [over, under] = page.all(".waka-adm-spend-item");
  expect(over!.textContent).toContain("US$30 of US$50 · pace US$62.50");
  expect(over!.querySelector(".waka-adm-val--rose")?.textContent).toBe("125%");
  expect(under!.textContent).toContain("US$4.50 of US$50 · pace US$9");
  expect(under!.querySelector(".waka-adm-val--rose")).toBeNull();
});

describe("a page that is refused", () => {
  const people = `GET /api/admin/cohorts/${id(1)}/members`;
  const pages = [["/admin/programs", COHORTS], ["/admin/send", COHORTS], [`/admin/c/${id(1)}`, COHORTS], ["/admin/people", COHORTS],
    ["/admin", "GET /api/admin/analytics"], ["/admin/analytics", "GET /api/admin/analytics"]] as const;
  beforeEach(() => {
    server.answer("GET /api/admin/analytics", { body: quietNumbers() });
    server.answer("GET /api/admin/users", { body: { users: [], nextCursor: null, totalMatching: 0 } });
    server.answer(people, { body: { cohort: program(1), members: [] } });
    server.answer(`GET ${listsOf(1)}`, { body: { cohort: program(1), lists: [] } });
  });

  it.each(pages)("%s shows somebody who is not an admin the closed door, and nothing behind it", async (path, read) => {
    server.answer(read, no(403));
    await page.open(path);
    expect(page.has('[data-act="go-home"]')).toBe(true);
    expect(page.has(".waka-adm-topbar")).toBe(false);
    expect(page.text()).not.toContain("Program 1");
  });

  it.each(pages)("%s can be tried again after the network was gone, and then opens", async (path, read) => {
    server.answer(read, "offline");
    await page.open(path);
    expect(page.text()).toContain("Can’t reach WAKA right now.");
    server.answer(read, read === COHORTS ? { body: { cohorts: [program(1)] } } : { body: quietNumbers() });
    await page.say("Try again");
    expect(page.text()).not.toContain("Can’t reach WAKA right now.");
    expect(page.has(".waka-adm-topbar")).toBe(true);
  });

  it.each(pages.filter(([, read]) => read === COHORTS))("%s says programs are off when they are, and leads back to the admin home", async (path) => {
    server.answer(COHORTS, no(404));
    await page.open(path);
    expect(page.has("[data-programs-off]")).toBe(true);
    expect(page.has('a.waka-adm-btn[href="/admin"]')).toBe(true);
    expect(page.has('[data-act="go-home"]')).toBe(false);
  });
});
