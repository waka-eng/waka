// @vitest-environment jsdom
/**
 * A PROGRAM'S PEOPLE AND ITS TALKS, BY THE REQUESTS THEY SEND: who is put in and
 * taken out of which program, and what is kept when that does not go through.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, by `helpers/admin-server`,
 * which fails on an address the API does not serve; the clipboard, which jsdom
 * has none of; and `lib/auth-context`, for a signed-in admin. The screens and the
 * requests they send are the real ones.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { adminScreen, adminServer, id, no, program } from "./helpers/admin-server";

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
const USERS = "GET /api/admin/users";
const members = (n: number) => `/api/admin/cohorts/${id(n)}/members`;
const user = (n: number, over: object = {}) => ({ profileId: id(200 + n), name: `Student ${n}`, email: `s${n}@example.test`, verified: true, createdAt: "2027-01-02T00:00:00Z", cohorts: [], ...over });
const member = (n: number, over: object = {}) => ({ profileId: id(200 + n), name: `Student ${n}`, email: `s${n}@example.test`, role: "member", joinedAt: "2027-01-02T00:00:00Z", consented: true, verified: true, ...over });
const added = (people: number, ...who: number[]) => ({ body: { added: who.map((n) => user(n)), alreadyIn: [], notFound: [], invalid: [], people } });
const roster = (n: number, ...who: object[]) => ({ body: { cohort: program(n), members: who } });
const users = (many: number, over: object = {}) => ({ body: { users: Array.from({ length: many }, (_, at) => user(at + 1)), nextCursor: null, totalMatching: many, ...over } });

beforeEach(() => {
  localStorage.clear();
  server = adminServer();
  server.answer("GET /api/admin/people-reports/waiting", no(404));
  server.answer("GET /api/admin/analytics/status", { body: { asOf: "2027-01-20T03:00:00Z", cohorts: true, running: { state: "failed" } } });
  server.answer(COHORTS, { body: { cohorts: [program(1), program(2)] } });
  server.answer(USERS, users(3));
  for (const n of [1, 2]) server.answer(`GET ${members(n)}`, roster(n, member(9)));
  page = adminScreen();
});
afterEach(() => { page.close(); vi.unstubAllGlobals(); vi.useRealTimers(); expect(server.strays()).toEqual([]); });

it("opens on everybody when the admin is in no program, and on a program they are in when there is one", async () => {
  server.answer(COHORTS, { body: { cohorts: [program(1, { seated: false }), program(2, { seated: false })] } });
  await page.open("/admin/people");
  expect(server.to(`GET ${members(1)}`)).toHaveLength(0);
  expect(page.has("[data-seat-required]")).toBe(false);
  expect(page.has(`[data-directory-user="${id(201)}"]`)).toBe(true);
  expect(page.find("[data-roster-empty]").textContent).toBe("Choose a program above to see who is in it.");
  expect(page.find(".waka-adm-chip--active").textContent).toBe("All users");
  expect(page.has('[data-dir-filter="not_in_cohort"]')).toBe(false);
  server.answer(COHORTS, { body: { cohorts: [program(1, { seated: false }), program(2)] } });
  await page.open("/admin/people");
  expect(page.find("h1").textContent).toContain("Program 2");
});

describe("putting people into a program", () => {
  it("asks once more before putting in more than ten, and puts nobody in when it is called off", async () => {
    server.answer(USERS, users(11));
    server.answer(`POST ${members(1)}`, added(16, 1));
    await page.open("/admin/people");
    await page.press("[data-select-all]");
    await page.press('[data-act="add-selected-users"]');
    expect(page.find("[data-large-batch-confirm]").textContent).toContain("11");
    expect(page.find("[data-large-batch-confirm]").textContent).toContain("Program 1");
    await page.say("Cancel");
    expect(page.has("[data-large-batch-confirm]")).toBe(false);
    expect(server.to(`POST ${members(1)}`)).toHaveLength(0);
    await page.press('[data-act="add-selected-users"]');
    await page.press('[data-act="confirm-large-batch"]');
    expect(server.to(`POST ${members(1)}`).map((one) => one.body)).toEqual([{ profileIds: Array.from({ length: 11 }, (_, at) => id(201 + at)) }]);
  });

  it("puts them in the program chosen beside the button, not the one being looked at", async () => {
    server.answer(`POST ${members(2)}`, added(6, 1));
    await page.open("/admin/people");
    await page.press(`[data-directory-user="${id(201)}"]`);
    await page.type("[data-selection-bar] select", id(2));
    await page.press('[data-act="add-selected-users"]');
    expect(server.to(`POST ${members(2)}`)).toHaveLength(1);
    expect(server.to(`POST ${members(1)}`)).toHaveLength(0);
    expect(page.find("[data-admin-toast]").textContent).toContain("Program 2");
  });

  it("keeps the chosen people chosen when it did not go through, and says so", async () => {
    server.answer(`POST ${members(1)}`, "offline");
    await page.open("/admin/people");
    await page.press(`[data-directory-user="${id(201)}"]`);
    await page.press('[data-act="add-selected-users"]');
    expect(page.find("[data-add-error]").textContent).toContain("Couldn't add people right now");
    expect(page.find("[data-selection-bar]").textContent).toContain("1 selected");
    expect(page.has("[data-admin-toast]")).toBe(false);
  });

  it("says they were already in, and offers no undo that would take them out", async () => {
    server.answer(`POST ${members(1)}`, { body: { added: [], alreadyIn: [user(1)], notFound: [], invalid: [], people: 5 } });
    await page.open("/admin/people");
    await page.press(`[data-directory-user="${id(201)}"]`);
    await page.press('[data-act="add-selected-users"]');
    expect(page.find("[data-admin-toast]").textContent).toContain("Already in Program 1");
    expect(page.has('[data-act="undo-placement"]')).toBe(false);
  });
});

describe("finding people", () => {
  it("asks for what was typed, for the filter that is on, and for the next page after the first", async () => {
    server.answer(USERS, users(2, { nextCursor: "next-1", totalMatching: 4 }));
    await page.open("/admin/people");
    const first = server.to(USERS).at(-1)!.query;
    expect([first.get("filter"), first.get("cohortId"), first.get("q")]).toEqual(["not_in_cohort", id(1), null]);
    server.answer(USERS, { body: { users: [user(3), user(4)], nextCursor: null, totalMatching: 4 } });
    await page.press('[data-act="load-more-users"]');
    expect(server.to(USERS).at(-1)!.query.get("cursor")).toBe("next-1");
    expect(page.all("[data-directory-user]")).toHaveLength(4);
    await page.press('[data-dir-filter="unverified"]');
    const other = server.to(USERS).at(-1)!.query;
    expect([other.get("filter"), other.get("cohortId"), other.get("cursor")]).toEqual(["unverified", null, null]);
    await page.type("[data-directory-search]", " kim ");
    await vi.waitFor(() => expect(server.to(USERS).at(-1)!.query.get("q")).toBe("kim"));
  });

  it("says the list could not be read, never that there is nobody, and reads it again", async () => {
    server.answer(USERS, "offline");
    await page.open("/admin/people");
    expect(page.find("[data-directory-list]").textContent).toContain("Can’t reach WAKA right now.");
    server.answer(USERS, users(1));
    await page.say("Try again");
    expect(page.all("[data-directory-user]")).toHaveLength(1);
  });

  it("shows the program that is chosen now, whichever answer comes last", async () => {
    let late!: (answer: { body: unknown }) => void;
    await page.open("/admin/people");
    server.answer(`GET ${members(2)}`, new Promise((done) => { late = done; }));
    await page.press(`[data-cohort-bucket="${id(2)}"]`);
    server.answer(`GET ${members(1)}`, roster(1, member(1)));
    await page.press(`[data-cohort-bucket="${id(1)}"]`);
    late(roster(2, member(2)));
    await page.press(`[data-cohort-bucket="${id(1)}"]`);
    expect(page.all("[data-member-row]").map((one) => one.dataset.memberRow)).toEqual([id(201)]);
  });
});

describe("taking somebody out", () => {
  const remove = `DELETE ${members(1)}/${id(209)}`;
  async function press() {
    await page.open(`/admin/c/${id(1)}/people`);
    await page.press(`[data-member-row="${id(209)}"] [data-act="remove-member"]`);
    expect(server.to(remove)).toHaveLength(0);
    await page.press('[data-act="confirm-remove-member"]');
  }

  it("takes out the one who was pressed, and says who from where", async () => {
    server.answer(remove, () => { server.answer(`GET ${members(1)}`, roster(1)); return { body: { removed: true, people: 4 } }; });
    await press();
    expect(server.to(remove)).toHaveLength(1);
    expect(page.has(`[data-member-row="${id(209)}"]`)).toBe(false);
    expect(page.find("[data-admin-toast]").textContent).toContain("Removed Student 9 from Program 1");
  });

  it.each([["offline" as const, "Couldn't remove this person right now"], [no(409, "owner"), "The program owner can't be removed."]])("leaves them on the list when it was not done, and says why", async (answer, said) => {
    server.answer(remove, answer);
    await press();
    expect(page.has(`[data-member-row="${id(209)}"]`)).toBe(true);
    expect(page.text()).toContain(said);
    expect(page.has("[data-admin-toast]")).toBe(false);
  });
});

describe("one talk", () => {
  const talk = { id: id(50), title: "Keynote", speaker: "Kim", startsAt: "2027-01-24T01:00:00.000Z", endsAt: "2027-01-24T02:00:00.000Z", groupingId: id(60) };
  const other = { id: id(51), title: "Close", speaker: null, startsAt: "2027-01-24T03:00:00.000Z", endsAt: "2027-01-24T04:00:00.000Z", groupingId: null };
  const bus = { id: id(60), kind: "bus", label: "Bus 3", people: null };
  const MOMENTS = `/api/groups/${id(1)}/moments`;
  const saved = () => server.to(`PUT ${MOMENTS}`).map((one) => (one.body as { moments: Array<Record<string, unknown>> }).moments);
  beforeEach(() => {
    server.answer("GET /api/groups", { body: { cohorts: [{ id: id(1), name: "Program 1", timezone: "Asia/Seoul", role: "owner" }] } });
    server.answer(`GET ${MOMENTS}`, { body: { moments: [talk, other] } });
    server.answer(`GET /api/groups/${id(1)}/grouping-totals`, { body: { groupings: [bus], open: true } });
    server.answer(`PUT ${MOMENTS}`, ({ body }) => ({ body }));
  });
  const field = (n: number) => page.all("[data-talk-form] input")[n]!;

  it("saves the one talk and leaves every other talk, and who each is for, as it was", async () => {
    await page.open(`/admin/c/${id(1)}/talks/${id(50)}`);
    await page.type(field(0), "Opening");
    await page.press('[data-act="save-talk"]');
    expect(saved()).toHaveLength(1);
    expect(saved()[0]).toMatchObject([{ id: id(50), title: "Opening", speaker: "Kim", startsAt: talk.startsAt, groupingId: id(60) }, { id: id(51), title: "Close" }]);
    expect(page.find("[data-talk-status]").textContent).toBe("Saved");
  });

  it("changes who a talk is for, back to everyone", async () => {
    await page.open(`/admin/c/${id(1)}/talks/${id(50)}`);
    expect(page.find<HTMLSelectElement>("[data-talk-for]").value).toBe(id(60));
    await page.type("[data-talk-for]", "");
    await page.press('[data-act="save-talk"]');
    expect(saved()[0]![0]!.groupingId).toBeNull();
  });

  it("says nothing of who it is for when the teams could not be read: the API keeps what is not said", async () => {
    server.answer(`GET /api/groups/${id(1)}/grouping-totals`, no(500));
    await page.open(`/admin/c/${id(1)}/talks/${id(50)}`);
    await page.type(field(0), "Opening");
    await page.press('[data-act="save-talk"]');
    expect(saved()[0]![0]).toMatchObject({ id: id(50), title: "Opening" });
    expect(saved()[0]![0]).not.toHaveProperty("groupingId");
  });

  it("keeps the typed words when it did not go through, and saves them on the next press", async () => {
    server.answer(`PUT ${MOMENTS}`, "offline");
    await page.open(`/admin/c/${id(1)}/talks/${id(50)}`);
    await page.type(field(0), "Opening");
    await page.press('[data-act="save-talk"]');
    expect(page.find("[data-talk-status]").textContent).toContain("Press it again");
    expect((field(0) as HTMLInputElement).value).toBe("Opening");
    server.answer(`PUT ${MOMENTS}`, ({ body }) => ({ body }));
    await page.press('[data-act="save-talk"]');
    expect(page.find("[data-talk-status]").textContent).toBe("Saved");
  });

  it("does not take away a talk people keep things under, and says why", async () => {
    server.answer(`PUT ${MOMENTS}`, { status: 409, body: { error: "These moments hold saves and stay", ids: [id(50)] } });
    await page.open(`/admin/c/${id(1)}/talks/${id(50)}`);
    await page.press('[data-act="remove-talk"]');
    await page.press('[data-act="confirm-remove-talk"]');
    expect(saved()[0]!.map((one) => one.id)).toEqual([id(51)]);
    expect(page.find("[data-talk-status]").textContent).toContain("so it stays");
    expect(page.has("[data-talk-form]")).toBe(true);
  });

  it("says a talk removed elsewhere is gone, instead of making it again", async () => {
    await page.open(`/admin/c/${id(1)}/talks/${id(50)}`);
    await page.type(field(0), "Opening");
    server.answer(`GET ${MOMENTS}`, { body: { moments: [other] } });
    await page.press('[data-act="save-talk"]');
    expect(saved()).toEqual([]);
    expect(page.find("[data-talk-status]").textContent).toContain("removed on another device");
  });
});
