// @vitest-environment jsdom
/**
 * SHARING A LIST: CARDS OUT OF A TALK, AND WHAT IS SENT WHEN THE ANSWER IS BAD.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, by `helpers/admin-server`,
 * which fails on an address the API does not serve; and `lib/auth-context`, for
 * a signed-in admin. The screens and the requests they send are the real ones.
 */
import { act } from "react";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { adminScreen, adminServer, flush, id, no, program } from "./helpers/admin-server";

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
const EXTRACT = "POST /api/admin/cohorts/broadcast/extract";
const SEND = "POST /api/admin/cohorts/broadcast";
const RECORDINGS = "GET /api/admin/cohorts/broadcast/tiro/recordings";
const WORKSPACES = "GET /api/admin/cohorts/broadcast/tiro/workspaces";
const cards = (...bodies: string[]) => ({ title: "Asking first", intro: null, sourceKind: "external", items: bodies.map((body) => ({ kind: "text", body })), spare: [], meta: { format: "plain", truncated: false, candidateCount: bodies.length, droppedCount: 0 } });
const recording = (n: number, title = `Recording ${n}`) => ({ id: `rec-${n}`, title, recordedAt: "2027-01-20T01:00:00Z", seconds: 1800 });
const alertWords = () => page.find("[data-extract-error]").textContent;

beforeEach(() => {
  localStorage.clear();
  server = adminServer();
  server.answer("GET /api/admin/people-reports/waiting", no(404));
  server.answer("GET /api/admin/analytics/status", { body: { asOf: "2027-01-20T03:00:00Z", cohorts: true, running: { state: "failed" } } });
  server.answer("GET /api/admin/cohorts/broadcast/sources", { body: { tiro: false } });
  server.answer(COHORTS, { body: { cohorts: [program(1), program(2)] } });
  for (const n of [1, 2]) server.answer(`GET /api/groups/${id(n)}/moments`, { body: { moments: [] } });
  page = adminScreen();
});
afterEach(() => { page.close(); vi.unstubAllGlobals(); expect(server.strays()).toEqual([]); });

async function pick(name: string, content: BlobPart, type = "text/plain") {
  const file = new File([content], name, { type });
  if (!file.arrayBuffer) file.arrayBuffer = () => new Response(content as BodyInit).arrayBuffer();
  const input = page.find<HTMLInputElement>("[data-extract-file-input]");
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  Object.defineProperty(input, "value", { configurable: true, writable: true, value: "" });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await flush();
}
async function openTalk(words = "What was said in the talk, all of it.") {
  await page.open("/admin/send");
  await page.press('[data-act="toggle-extract"]');
  if (words) await page.type("[data-talk-extract] textarea", words);
}
async function openTiro(first: object, workspaces = [{ id: "w-1", name: "Main" }, { id: "w-2", name: "Second" }]) {
  server.answer("GET /api/admin/cohorts/broadcast/sources", { body: { tiro: true } });
  server.answer(WORKSPACES, { body: { workspaces } });
  server.answer(RECORDINGS, { body: first });
  await openTalk("");
}

describe("making cards from a talk", () => {
  it("sends the words, the file's name, the speaker and the language, and nothing else", async () => {
    server.answer(EXTRACT, { body: cards("Ask before you build.") });
    await openTalk("");
    await pick("day-one.txt", "Ask before you build.");
    expect(page.find("[data-extract-filename]").textContent).toContain("day-one.txt");
    await page.press('[data-extract-lang="en_ko"]');
    await page.press('[data-act="extract-run"]');
    expect(server.to(EXTRACT).map((one) => one.body)).toEqual([{ source: { kind: "text", text: "Ask before you build.", fileName: "day-one.txt" }, language: "en_ko" }]);
    expect(page.all("[data-draft-item]")).toHaveLength(1);
  });

  /* Each refusal in its own words: an admin told "try again" about a talk that is too long tries again. */
  const words: Array<[number, string, string]> = [
    [422, "source_too_short", "Add a bit more text"], [413, "source_too_long", "This is too long"], [422, "source_unreadable", "Couldn't read this file"],
    [422, "nothing_found", "No standalone cards stood out"], [422, "nothing_matched", "none could be matched to the talk"], [429, "extract_busy", "Another extraction is already running"],
    [429, "extract_rate_limited", "Too many runs"], [429, "monthly_limit", "reached its monthly model limit"], [504, "extract_timed_out", "took too long"], [502, "model_unavailable", "Couldn't make cards right now"],
  ];
  it.each(words)("%i %s says what happened, keeps the talk, and can be pressed again", async (status, code, said) => {
    server.answer(EXTRACT, no(status, code));
    await openTalk("Words worth keeping.");
    await page.press('[data-act="extract-run"]');
    expect(alertWords()).toContain(said);
    expect(page.find<HTMLTextAreaElement>("[data-talk-extract] textarea").value).toBe("Words worth keeping.");
    server.answer(EXTRACT, { body: cards("Ask before you build.") });
    await page.press('[data-act="extract-run"]');
    expect(page.all("[data-draft-item]")).toHaveLength(1);
  });

  it("has words of its own for every code the API's card route can answer with", () => {
    const api = join(dirname(fileURLToPath(import.meta.url)), "../../api/src");
    const said = ["routes/admin-broadcast-extract.ts", "lib/broadcast-extraction.ts", "lib/tiro-client.ts"].flatMap((file) =>
      [...readFileSync(join(api, file), "utf8").matchAll(/['"]((?:source|nothing|extract|tiro|monthly)_[a-z_]+)['"]/g)].map((one) => one[1]!));
    const known = readFileSync(join(api, "../../web/src/components/admin/TalkToCards.tsx"), "utf8");
    const codes = [...new Set(said)].filter((code) => !["tiro_json", "tiro_api"].includes(code)).sort();
    expect(codes.length).toBeGreaterThan(9);
    expect(codes.filter((code) => !known.includes(`case "${code}"`))).toEqual([]);
  });

  it("takes no file it cannot read, says which kinds it can, and keeps what was there", async () => {
    await openTalk("Already typed.");
    await pick("talk.txt", "\0\0binary");
    expect(alertWords()).toContain("Couldn't read this file");
    await pick("slides.docx", "not really a Word file");
    expect(alertWords()).toContain("Couldn't read this file");
    await pick("long.txt", "a".repeat(3 * 1024 * 1024 + 1));
    expect(alertWords()).toContain("This is too long");
    expect(page.find<HTMLTextAreaElement>("[data-talk-extract] textarea").value).toBe("Already typed.");
    expect(page.has("[data-extract-filename]")).toBe(false);
  });

  it("closes the page to somebody whose admin was taken away meanwhile", async () => {
    server.answer(EXTRACT, no(403));
    await openTalk();
    await page.press('[data-act="extract-run"]');
    expect(page.has('[data-act="go-home"]')).toBe(true);
    expect(page.has("[data-talk-extract]")).toBe(false);
  });
});

describe("picking a recording from Tiro", () => {
  it("loads the next page after the first, once each, and asks the chosen workspace", async () => {
    await openTiro({ workspaceId: "w-1", recordings: [recording(1), recording(2)], nextCursor: "next-1" });
    expect(page.all("[data-tiro-recording]")).toHaveLength(2);
    server.answer(RECORDINGS, { body: { workspaceId: "w-1", recordings: [recording(2), recording(3)], nextCursor: null } });
    await page.press('[data-act="tiro-load-more"]');
    expect(page.all("[data-tiro-recording]").map((one) => one.dataset.tiroRecording)).toEqual(["rec-1", "rec-2", "rec-3"]);
    expect(server.to(RECORDINGS).at(-1)!.query.get("cursor")).toBe("next-1");
    expect(page.has('[data-act="tiro-load-more"]')).toBe(false);
    server.answer(RECORDINGS, { body: { workspaceId: "w-2", recordings: [recording(9)], nextCursor: null } });
    await page.type("[data-tiro-workspace-select]", "w-2");
    expect(server.to(RECORDINGS).at(-1)!.query.get("workspace")).toBe("w-2");
    expect(page.all("[data-tiro-recording]").map((one) => one.dataset.tiroRecording)).toEqual(["rec-9"]);
  });

  it("keeps the recordings it has when the next page does not come", async () => {
    await openTiro({ workspaceId: "w-1", recordings: [recording(1)], nextCursor: "next-1" });
    server.answer(RECORDINGS, no(502, "tiro_unavailable"));
    await page.press('[data-act="tiro-load-more"]');
    expect(page.find("[data-tiro-error]").textContent).toContain("Couldn't reach Tiro");
    expect(page.has('[data-tiro-recording="rec-1"]')).toBe(true);
    // Asked again, it goes on from where it stopped
    server.answer(RECORDINGS, { body: { workspaceId: "w-1", recordings: [recording(2)], nextCursor: null } });
    await page.press('[data-act="tiro-retry"]');
    expect(server.to(RECORDINGS).at(-1)!.query.get("cursor")).toBe("next-1");
    expect(page.all("[data-tiro-recording]").map((one) => one.dataset.tiroRecording)).toEqual(["rec-1", "rec-2"]);
  });

  it("shows no recordings of one workspace under another's name when the other does not load", async () => {
    await openTiro({ workspaceId: "w-1", recordings: [recording(1)], nextCursor: null });
    server.answer(RECORDINGS, "offline");
    await page.type("[data-tiro-workspace-select]", "w-2");
    expect(page.find("[data-tiro-error]").textContent).toContain("Can’t reach WAKA right now.");
    expect(page.has("[data-tiro-recording]")).toBe(false);
  });

  it.each([["tiro_key_refused", 502, "rejected the API key"], ["tiro_unavailable", 502, "Couldn't reach Tiro"]])("%s: says so, and reads them when it is asked again", async (code, status, said) => {
    await openTiro({ workspaceId: "w-1", recordings: [], nextCursor: null });
    server.answer(RECORDINGS, no(status, code));
    server.answer(WORKSPACES, no(status, code));
    await page.press('[data-act="tiro-refresh"]');
    expect(page.find("[data-tiro-error]").textContent).toContain(said);
    server.answer(WORKSPACES, { body: { workspaces: [{ id: "w-1", name: "Main" }] } });
    server.answer(RECORDINGS, { body: { workspaceId: "w-1", recordings: [recording(4)], nextCursor: null } });
    await page.press('[data-act="tiro-retry"]');
    expect(page.has('[data-tiro-recording="rec-4"]')).toBe(true);
    expect(page.has("[data-tiro-error]")).toBe(false);
  });

  it.each([["tiro_not_found", 404, "couldn't be found"], ["source_locked", 422, "locked in Tiro"], ["source_too_short", 422, "This recording is too short"]])("a recording refused as %s says so and leaves the page open", async (code, status, said) => {
    await openTiro({ workspaceId: "w-1", recordings: [recording(1)], nextCursor: null });
    server.answer(EXTRACT, no(status, code));
    await page.press('[data-tiro-recording="rec-1"]');
    expect(server.to(EXTRACT)[0]!.body).toMatchObject({ source: { kind: "tiro", id: "rec-1" } });
    expect(alertWords()).toContain(said);
    expect(page.has("[data-talk-extract]")).toBe(true);
  });
});

describe("sending a list", () => {
  async function ready(...programs: number[]) {
    await page.open("/admin/send");
    await write(...programs);
  }
  async function write(...programs: number[]) {
    await page.press('[data-act="toggle-bulk"]');
    await page.type('textarea[aria-label="Paste quotes or links"]', "Ask first.\n\nThen build.");
    await page.type('input[aria-label="Title"]', "Day one");
    for (const n of programs) await page.press(`[data-send-program="${id(n)}"] input[type="checkbox"]`);
  }
  const send = async (how: "publish" | "draft" = "publish") => { await page.press(`[data-act="send-${how}"]`); await page.press('[data-act="confirm-send"]'); };
  const done = { requestId: id(70), replayed: false, people: 10, results: [1, 2].map((n) => ({ groupId: id(n), groupName: `Program ${n}`, listId: id(79 + n), status: "published", people: 5 })) };

  it("cannot be sent until it has a program, a title and something in it", async () => {
    const can = () => !page.find<HTMLButtonElement>('[data-act="send-publish"]').disabled;
    await ready();
    expect(can()).toBe(false);
    await page.press(`[data-send-program="${id(1)}"] input[type="checkbox"]`);
    expect(can()).toBe(true);
    await page.type('input[aria-label="Title"]', "  ");
    expect(can()).toBe(false);
    await page.type('input[aria-label="Title"]', "Day one");
    await page.type('textarea[aria-label="Paste quotes or links"]', " ");
    expect(can()).toBe(false);
  });

  it.each([["publish", true], ["draft", false]] as const)("%s: sends each pasted line once to every chosen program", async (how, publish) => {
    server.answer(SEND, { status: 201, body: done });
    await ready(1, 2);
    await send(how);
    const sent = server.to(SEND);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toMatchObject({ groupIds: [id(1), id(2)], title: "Day one", publish, items: [{ kind: "text", body: "Ask first." }, { kind: "text", body: "Then build." }] });
    expect(page.has("[data-send-result]")).toBe(true);
  });

  it("holds the same list when nobody answered, and sends exactly that one again", async () => {
    server.answer(SEND, "offline");
    await ready(1);
    await send();
    expect(page.has("[data-send-unknown]")).toBe(true);
    server.answer(SEND, { body: { ...done, replayed: true } });
    await page.press('[data-act="retry-send"]');
    const [first, second] = server.to(SEND);
    expect(second!.body).toEqual(first!.body);
    expect(page.has("[data-send-result]")).toBe(true);
  });

  it("lets go of a list nobody answered for only after a second press, and starts a new one", async () => {
    server.answer(SEND, no(503));
    await ready(1);
    await send();
    await page.press('[data-act="discard-pending"]');
    await page.press('[data-act="cancel-discard-pending"]');
    expect(page.has("[data-send-unknown]")).toBe(true);
    await page.press('[data-act="discard-pending"]');
    await page.press('[data-act="confirm-discard-pending"]');
    expect(page.has("[data-send-unknown]")).toBe(false);
    server.answer(SEND, { status: 201, body: done });
    // On the same page, as an admin would: the new list is not the old one under its old number
    await write(1);
    await send();
    const [first, second] = server.to(SEND).map((one) => (one.body as { requestId: string }).requestId);
    expect(second).not.toBe(first);
  });

  it("says a chosen program is gone, keeps the list, and reads the programs again", async () => {
    server.answer(SEND, no(404, "missing_cohorts"));
    await ready(1, 2);
    await send();
    expect(page.find("[data-send-error]").textContent).toContain("One of the chosen programs wasn't found");
    server.answer(COHORTS, { body: { cohorts: [program(1)] } });
    await page.press('[data-act="refresh-programs"]');
    expect(page.has(`[data-send-program="${id(2)}"]`)).toBe(false);
    expect(page.find<HTMLInputElement>('input[aria-label="Title"]').value).toBe("Day one");
    server.answer(SEND, { status: 201, body: done });
    await send();
    expect((server.to(SEND).at(-1)!.body as { groupIds: string[] }).groupIds).toEqual([id(1)]);
  });

  it("closes the page to somebody whose admin was taken away meanwhile", async () => {
    server.answer(SEND, no(403));
    await ready(1);
    await send();
    expect(page.has('[data-act="go-home"]')).toBe(true);
  });
});
