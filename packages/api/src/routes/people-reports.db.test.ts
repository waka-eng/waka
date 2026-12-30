/** WHERE REPORTS ARE READ, AND WHERE TWO PEOPLE WILL BOTH BE (goal `people-you-share-it-with`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the sign-in and the clock, as in
 * `people.db.test.ts`. The two lists of addresses are the real settings, stubbed for
 * the run. The reports, the acts, the week's schedule and who is in which bus are real
 * SQL; where two readers act at once they are two real connections. */
import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { sql as raw } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import { NOON, peopleOf, say, SEOUL, type Person } from "../../test/helpers/people.js";
import { clearPeople } from "../lib/people-found.js";
import { sweepPeopleScheduled } from "../lib/queue.js";
import { holdEverythingOf } from "../lib/people-base.js";
import { sendTellings, type TellingToSend } from "../lib/people-tellings.js";
import { assembleProfileExport } from "../lib/profile-export.js";
import { createPeopleReportRoutes } from "./admin-people-reports.js";

let t: TestDatabase;
beforeEach(async () => { t ??= await createTestDatabase(); await t.truncateAll();
  vi.stubEnv("WAKA_ADMIN_EMAILS", "founder@example.test,second@example.test,programs@example.test"); vi.stubEnv("WAKA_PEOPLE_REPORT_READERS", "founder@example.test,second@example.test,not-admin@example.test"); vi.stubEnv("WAKA_PEOPLE_WRITE_TO", "write@example.test"); });
afterEach(() => { vi.unstubAllEnvs(); });
afterAll(async () => { await t?.cleanup(); });
const { person, as, look, foundTwo, chatOfTwo, cohort, many } = peopleOf(() => t);

function desk(p: Person, email: string, options: { db?: unknown; verified?: boolean; type?: string; keyScoped?: boolean; guest?: true; off?: boolean; signedOut?: boolean } = {}) {
  const app = new Hono().route("/", createPeopleReportRoutes({ getDatabase: () => (options.db ?? t.db) as never, available: () => !options.off, authMiddleware: async (c, next) => {
    if (options.signedOut) return c.json({ error: "Authentication required" }, 401);
    c.set("session", { sessionId: p.sessionId, account: { id: p.accountId, email, emailVerified: options.verified ?? true }, keyScoped: options.keyScoped ?? false, ...(options.guest ? { guest: true } : {}), profile: { id: p.profileId, accountId: p.accountId, type: options.type ?? "human", name: p.name } } as never);
    return next();
  } }));
  const send = async (method: string, path: string, body?: unknown) => { const res = await app.request(path, { method, headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); const text = await res.text(); let json: any = null; try { json = JSON.parse(text); } catch { /* no such page */ } return { status: res.status, text, json }; };
  return { waiting: () => send("GET", "/waiting"), list: async () => (await send("GET", "/")).json, get: () => send("GET", "/"), deal: (id: string, act: unknown) => send("POST", `/${id}`, { act }) };
}
async function reported() {
  const c = await chatOfTwo({ names: ["Haneul Seo", "Doyun Baek"] }), founder = await person("The Founder"), second = await person("The Second");
  await c.ra.post(`/chats/${c.id}/messages`, say("send me your address")); await c.rb.post(`/chats/${c.id}/messages`, say("no thank you"));
  await c.rb.post(`/chats/${c.id}/report`, { person: (await c.rb.chat(c.id)).people[0].id, reason: "pushing", words: "they kept asking" });
  return { ...c, founder, second, first: desk(founder, "founder@example.test"), other: desk(second, "second@example.test") };
}
async function group(count = 3) {
  const maker = await person("The Maker"), rm = as(maker), made = (await rm.post("/chats", { topic: "Sunday drawing", as: "colour", night: SEOUL })).json, crowd = [];
  for (let i = 0; i < count; i += 1) { const p = await person(), r = as(p); await r.post("/links/join", { token: made.link.token, as: "colour" }); crowd.push({ p, r }); }
  return { maker, rm, id: made.chat.id as string, token: made.link.token as string, crowd };
}

describe("who may enter", () => {
  it("the two who are named; to anybody else there is no such address, reading or acting", async () => {
    const c = await reported(), id = (await c.first.list()).reports[0].id;
    expect((await c.other.list()).reports[0].id).toBe(id);
    const doors: Array<[string, ReturnType<typeof desk>, number]> = [
      ["an admin who is not named", desk(c.founder, "programs@example.test"), 404], ["named, and not an admin", desk(c.founder, "not-admin@example.test"), 404], ["an address nobody proved", desk(c.founder, "founder@example.test", { verified: false }), 404],
      ["the one who reported", desk(c.b, "b@example.test"), 404], ["the one reported", desk(c.a, "a@example.test"), 404], ["a reader's agent", desk(c.founder, "founder@example.test", { type: "agent" }), 404], ["a reader's key", desk(c.founder, "founder@example.test", { keyScoped: true }), 404],
      ["a first visit", desk(c.founder, "founder@example.test", { guest: true }), 404], ["with the flag off", desk(c.founder, "founder@example.test", { off: true }), 404], ["nobody signed in", desk(c.founder, "founder@example.test", { signedOut: true }), 401],
    ];
    for (const [who, door, status] of doors) for (const said of [await door.get(), await door.waiting(), await door.deal(id, "stopped"), await door.deal("not-an-id", "nothing"), await door.deal(id, "anything")]) { expect(said.status, who).toBe(status); expect(said.text, who).toBe(status === 404 ? "404 Not Found" : said.text); }
    expect(await t.sql`SELECT 1 FROM people_reports WHERE dealt_at IS NULL`).toHaveLength(1);
  });

  it("a report a reader is one of the two in waits for the other reader", async () => {
    const c = await reported(), id = (await c.first.list()).reports[0].id;
    for (const p of [c.a, c.b]) { const mine = desk(p, "founder@example.test"); expect(await mine.list()).toMatchObject({ reports: [], more: false }); expect((await mine.deal(id, "nothing")).status).toBe(404); }
    expect((await c.other.deal(id, "nothing")).status).toBe(200);
  });
});

/** An account that is a named reader for real: its address is on the lists and proven. */
const named = async (email: string) => { const p = await person(); await t.sql`UPDATE accounts SET email = ${email}, email_verified_at = now() WHERE id = ${p.accountId}`; return p; };
describe("a reader who was in the talk", () => {
  it("in a group: the reporter, the reported and a third person see nothing of it and cannot act, gone or still there, and long after it ended", async () => {
    const g = await group(3), [reporter, third, left] = g.crowd as [any, any, any], outside = desk(await person(), "second@example.test");
    await g.rm.post(`/chats/${g.id}/messages`, say("bad words")); await left.r.post(`/chats/${g.id}/leave`);
    await reporter.r.post(`/chats/${g.id}/report`, { person: (await reporter.r.chat(g.id)).messages[0].by, reason: "unkind" });
    const id = (await outside.list()).reports[0].id;
    const nothing = async (when: string) => { for (const p of [g.maker, reporter.p, third.p, left.p]) { const inside = desk(p, "founder@example.test"); expect((await inside.list()).reports, when).toEqual([]); expect((await inside.waiting()).json, when).toMatchObject({ waiting: false, late: false });
      for (const act of ["nothing", "ended", "stopped"]) expect((await inside.deal(id, act)).status, when).toBe(404); } };
    await nothing("while it goes on");
    for (const one of [g.rm, reporter.r, third.r]) await one.post(`/chats/${g.id}/leave`); await t.sql`UPDATE people_chats SET ended_at = now() - interval '40 days', created_at = now() - interval '50 days'`;
    await clearPeople(t.db as never); await nothing("after the talk itself would have been cleared"); expect(await t.sql`SELECT 1 FROM people_messages`).toHaveLength(0);
    expect((await outside.deal(id, "nothing")).status).toBe(200); await clearPeople(t.db as never); expect(await t.sql`SELECT 1 FROM people_chats`, "and then it is").toHaveLength(0);
  });
  it("when no named reader may see one, each of them is told there is one, and nothing about it; a third reader opens it", async () => {
    const founder = await named("founder@example.test"), second = await named("second@example.test"), g = await group(1), made = as(founder), join = { token: g.token, as: "colour" };
    await made.post("/links/join", join); const doors = [desk(founder, "founder@example.test"), desk(second, "second@example.test")];
    await g.crowd[0]!.r.post(`/chats/${g.id}/report`, { person: (await g.crowd[0]!.r.chat(g.id)).people[0].id, reason: "scam", words: "words of the reporter" });
    for (const door of doors) expect((await door.waiting()).json.unreadable, "the second one can read it").toBe(false);
    await as(second).post("/links/join", join);
    for (const door of doors) { expect((await door.waiting()).json).toEqual({ waiting: false, late: false, unreadable: true }); expect(await door.list()).toEqual({ reports: [], more: false, unreadable: true }); }
    await t.sql`UPDATE people_reports SET created_at = now() - interval '91 days'`; await clearPeople(t.db as never);
    for (const door of doors) expect((await door.list()), "past ninety days it still says so").toEqual({ reports: [], more: false, unreadable: true });
    expect(await t.sql`SELECT words, copy, dealt_at FROM people_reports`).toEqual([{ words: null, copy: null, dealt_at: null }]);
    vi.stubEnv("WAKA_PEOPLE_REPORT_READERS", "founder@example.test,second@example.test,programs@example.test"); const third = desk(await named("programs@example.test"), "programs@example.test");
    expect((await third.list()).unreadable).toBe(false);
  });
  it("one nobody dealt with stands last, without its words: it says so, nothing can be done on it, and it is not one that waits", async () => {
    const c = await reported(); await t.sql`UPDATE people_reports SET created_at = now() - interval '91 days'`; await clearPeople(t.db as never);
    const f = await foundTwo(["a newer line", null], { names: ["Some Body", "Any Body"] }); await f.rb.post(`/found/${f.fb}/report`, { reason: "other" });
    const { reports } = await c.first.list(); expect(reports.map((one: any) => [one.reason, one.empty, one.words, one.copy])).toEqual([["other", false, null, { line: "a newer line" }], ["pushing", true, null, {}]]);
    for (const act of ["nothing", "stopped"]) expect((await c.first.deal(reports[1].id, act)).json.code).toBe("words_gone");
    await c.first.deal(reports[0].id, "nothing"); expect((await c.first.waiting()).json).toMatchObject({ waiting: false, late: false }); expect((await c.first.list()).reports).toHaveLength(1);
  });
  it("and it goes a year after it was made, with its talk, while a block it led to stands", async () => {
    const c = await reported(); await t.sql`UPDATE people_chats SET created_at = now() - interval '364 days', ended_at = now() - interval '364 days'`;
    const stands = async () => [await t.sql`SELECT 1 FROM people_reports`, await t.sql`SELECT 1 FROM people_chats`, await t.sql`SELECT 1 FROM people_blocks`].map((rows) => rows.length);
    await t.sql`UPDATE people_reports SET created_at = now() - interval '364 days'`; await clearPeople(t.db as never); expect(await stands()).toEqual([1, 1, 1]);
    await t.sql`UPDATE people_reports SET created_at = now() - interval '366 days'`; await clearPeople(t.db as never); expect(await stands()).toEqual([0, 0, 1]);
    expect(c.id).toBeTruthy();
  });
});
describe("what is held goes in its time, whatever the switches say", () => {
  it.each([["the switch off", { WAKA_PEOPLE: "" }], ["an address lost", { WAKA_PEOPLE: "1", WAKA_PEOPLE_WRITE_TO: "" }], ["the readers lost", { WAKA_PEOPLE: "1", WAKA_PEOPLE_REPORT_READERS: "" }]])("with %s", async (_why, env) => {
    const c = await reported(), f = await foundTwo(["a line that falls", null], { names: ["Some Body", "Any Body"] }); await t.sql`UPDATE people_chats SET created_at = now() - interval '9 days', ended_at = now() - interval '8 days'`; await t.sql`UPDATE people_reports SET created_at = now() - interval '91 days'`;
    const [entry] = await t.sql`SELECT id FROM top_of_mind_entries WHERE top_of_mind_id IN (SELECT id FROM top_of_minds WHERE profile_id = ${f.a.profileId})`; await t.sql`UPDATE people_finding SET entry_id = ${entry!.id} WHERE profile_id = ${f.a.profileId}`; await t.sql`UPDATE top_of_mind_entries SET dismissed_at = now() WHERE id = ${entry!.id}`;
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value); expect(await t.sql`SELECT 1 FROM people_messages`).not.toHaveLength(0);
    expect(await sweepPeopleScheduled(t.db as never)).toEqual({ queued: 0, gone: 0, fell: 1 });
    expect(await t.sql`SELECT 1 FROM people_messages`).toHaveLength(0); expect(await t.sql`SELECT 1 FROM people_reports WHERE words IS NOT NULL OR copy IS NOT NULL`).toHaveLength(0); expect(await t.sql`SELECT 1 FROM people_finding WHERE line = 'a line that falls'`).toHaveLength(0);
    expect(c.id).toBeTruthy();
  });
});

describe("the list", () => {
  it("both people's words as copied, the reason, and nobody's name or id", async () => {
    const c = await reported(), { reports, more } = await c.first.list();
    expect(more).toBe(false);
    expect(reports).toEqual([{ id: expect.any(String), reason: "pushing", at: expect.any(String), late: false, words: "they kept asking", talk: "over", person: "can", empty: false,
      copy: { said: [{ by: "reported", body: "send me your address", at: expect.any(String) }, { by: "reporter", body: "no thank you", at: expect.any(String) }], answers: [] } }]);
    for (const secret of [c.a.profileId, c.b.profileId, c.a.accountId, "Haneul", "Doyun", c.id]) expect(JSON.stringify(reports)).not.toContain(secret);
  });
  it("oldest first, and what waited a day says so; a line reported has no talk", async () => {
    const f = await foundTwo(["a line to report", null]), reader = desk(await person(), "founder@example.test");
    await f.rb.post(`/found/${f.fb}/report`, { reason: "unkind" });
    await t.sql`UPDATE people_reports SET created_at = now() - interval '25 hours'`;
    const g = await group(1); await g.crowd[0]!.r.post(`/chats/${g.id}/report`, { person: (await g.crowd[0]!.r.chat(g.id)).people[0].id, reason: "scam" });
    expect((await reader.waiting()).json).toMatchObject({ waiting: true, late: true });
    expect((await reader.list()).reports.map((one: any) => [one.reason, one.late, one.talk, one.copy.line ?? null, one.copy.topic ?? null])).toEqual([["unkind", true, "none", "a line to report", null], ["scam", false, "open", null, "Sunday drawing"]]);
  });
});

describe("the three acts", () => {
  it("nothing wrong: the copy goes, who and when stay, and neither of the two is told", async () => {
    const c = await reported(), id = (await c.first.list()).reports[0].id, before = [(await c.ra.get("/")).text, (await c.rb.get("/")).text];
    expect((await c.first.deal(id, "nothing")).json).toEqual({ ok: true });
    expect(await t.sql`SELECT words, copy, act, dealt_by, dealt_at IS NOT NULL AS dealt FROM people_reports`).toEqual([{ words: null, copy: null, act: "nothing", dealt_by: c.founder.profileId, dealt: true }]);
    expect([(await c.ra.get("/")).text, (await c.rb.get("/")).text]).toEqual(before); expect((await c.first.list()).reports).toEqual([]);
    expect(await c.other.deal(id, "stopped").then((said) => [said.status, said.json.code])).toEqual([409, "dealt_already"]); expect(await t.sql`SELECT 1 FROM people_stopped`).toHaveLength(0);
  });
  it("end this talk: a group is over for everybody in it, its words and link gone, and they are not brought together again", async () => {
    const g = await group(2), reader = desk(await person(), "founder@example.test"), [one, two] = g.crowd as [any, any];
    await g.rm.post(`/chats/${g.id}/messages`, say("to all of you"));
    await one.r.post(`/chats/${g.id}/report`, { person: (await one.r.chat(g.id)).messages[0].by, reason: "other" });
    expect((await two.r.chat(g.id)).over).toBe(false);
    const id = (await reader.list()).reports[0].id; expect((await reader.deal(id, "ended")).status).toBe(200);
    for (const r of [g.rm, one.r, two.r]) { const chat = await r.chat(g.id); expect(chat).toMatchObject({ over: true, messages: [], people: [] }); expect((await r.post(`/chats/${g.id}/messages`, say("still?"))).json.code).toBe("over"); }
    expect((await as(await person()).post("/links/join", { token: g.token, as: "colour" })).json.code).toBe("link_closed");
  });
  it("a talk of two ended when it was reported: that act is refused, and the report waits on", async () => {
    const c = await reported(), id = (await c.first.list()).reports[0].id;
    expect(await c.first.deal(id, "ended").then((said) => [said.status, said.json.code])).toEqual([409, "nothing_to_end"]); expect((await c.first.list()).reports).toHaveLength(1);
  });
  it("stopped: out of everything between people, told only that and where to write, and no way back", async () => {
    const g = await group(2), c = await reported(), bad = c.ra; await bad.post("/links/join", { token: g.token, as: "colour" });
    await bad.put("/device", { installation: randomUUID(), platform: "ios", token: "device-token", night: SEOUL });
    const alone = await t.sql`SELECT (SELECT count(*) FROM inspirations WHERE profile_id = ${c.a.profileId})::int AS saves, (SELECT count(*) FROM signals WHERE profile_id = ${c.a.profileId})::int AS signals`;
    const reporter = (await c.rb.get("/")).text; expect((await c.first.deal((await c.first.list()).reports[0].id, "stopped")).status).toBe(200);
    const page = await bad.get("/"); expect(page.json).toEqual({ stopped: { text: expect.stringContaining("혼자 쓰는 WAKA는 그대로예요"), writeTo: "write@example.test" }, lines: [] }); expect(page.text).not.toMatch(/신고|report|pushing|Doyun/i);
    for (const [method, path, body] of [["put", "/finding", { on: true, revision: 0 }], ["post", "/chats", { topic: "again", as: "name" }], ["post", `/chats/${g.id}/messages`, say("hello")], ["post", "/links/open", { token: g.token }], ["post", "/links/join", { token: g.token, as: "name" }], ["put", "/device", { installation: randomUUID(), platform: "ios", token: "device-token" }], ["post", `/chats/${g.id}/leave`, {}]] as const)
      expect(await bad[method](path, body).then((said) => [said.status, said.json.code, said.json.writeTo]), path).toEqual([403, "stopped", "write@example.test"]);
    expect((await bad.get(`/chats/${g.id}`)).json).toEqual({ stopped: expect.anything() });
    for (const table of ["people_finding", "people_devices"]) expect(await t.sql.unsafe(`SELECT 1 FROM ${table} WHERE profile_id = '${c.a.profileId}'`), table).toHaveLength(0);
    await expect(t.sql`INSERT INTO people_finding(profile_id, enabled) VALUES (${c.a.profileId}, true)`).rejects.toThrow(/may not use/); await expect(t.sql`UPDATE people_chat_members SET left_at = NULL WHERE profile_id = ${c.a.profileId}`).rejects.toThrow();
    expect((await g.rm.chat(g.id)).people.filter((one: any) => one.here), "the group goes on without them").toHaveLength(2); expect((await c.rb.get("/")).text, "the reporter is not told").toBe(reporter);
    expect(await look(c.a)).toBe("not_on");
    expect(await t.sql`SELECT (SELECT count(*) FROM inspirations WHERE profile_id = ${c.a.profileId})::int AS saves, (SELECT count(*) FROM signals WHERE profile_id = ${c.a.profileId})::int AS signals`).toEqual(alone);
    expect((await assembleProfileExport(t.db as never, c.a.profileId)).peopleStopped).toEqual([{ stoppedAt: expect.anything() }]);
    const theirs = JSON.stringify(await assembleProfileExport(t.db as never, c.b.profileId)); for (const secret of ["stopped\"", c.founder.profileId]) expect(theirs).not.toContain(secret);
  });
  it("somebody who erased themselves cannot be stopped; what they said can still be dealt with", async () => {
    const c = await reported(); await t.sql`DELETE FROM top_of_mind_entry_signals`; await t.sql`DELETE FROM profiles WHERE id = ${c.a.profileId}`;
    const [one] = (await c.first.list()).reports; expect(one.person).toBe("gone"); expect((await c.first.deal(one.id, "stopped")).json.code).toBe("person_gone"); expect((await c.first.deal(one.id, "nothing")).status).toBe(200);
  });
  it("somebody erasing their account in the very moment they are stopped: told they erased it, never an error", async () => {
    const c = await reported(), id = (await c.first.list()).reports[0].id, pool = many();
    try {
      let go = () => {}; const erased = new Promise<void>((done) => { go = done; });
      const erasing = pool.db.transaction(async (tx) => { await holdEverythingOf(tx as never, [c.a.profileId]); await tx.execute(raw`DELETE FROM top_of_mind_entry_signals`); await tx.execute(raw`DELETE FROM profiles WHERE id = ${c.a.profileId}::uuid`); go(); await new Promise((done) => setTimeout(done, 150)); });
      await erased; const said = await desk(c.founder, "founder@example.test", { db: pool.db }).deal(id, "stopped"); await erasing;
      expect([said.status, said.json.code]).toEqual([409, "person_gone"]); expect((await c.first.deal(id, "nothing")).status).toBe(200);
    } finally { await pool.end(); }
  });
  it("somebody stopped while they were coming in by a link is told that, never an error", async () => {
    const g = await group(1), late = await person("Too Late"), again = await reported();
    await t.sql.unsafe(`CREATE OR REPLACE FUNCTION stop_now() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO people_stopped(profile_id) VALUES ('${late.profileId}') ON CONFLICT DO NOTHING; RETURN NEW; END $$; CREATE TRIGGER aaa_stop_now AFTER INSERT ON people_link_tries FOR EACH ROW EXECUTE FUNCTION stop_now()`);
    try { const said = await as(late).post("/links/join", { token: g.token, as: "colour" }); expect([said.status, said.json.code, said.json.writeTo]).toEqual([403, "stopped", "write@example.test"]); }
    finally { await t.sql.unsafe("DROP TRIGGER aaa_stop_now ON people_link_tries; DROP FUNCTION stop_now()"); }
    expect(again.id).toBeTruthy();
  });
  it("somebody stopped still reads and may take away the lines that are theirs alone, and nobody else's", async () => {
    const c = await reported(); const [mine] = await t.sql`INSERT INTO people_own_lines(profile_id,ask_id,body) VALUES (${c.a.profileId},gen_random_uuid(),'what I want to remember') RETURNING id`; const [theirs] = await t.sql`INSERT INTO people_own_lines(profile_id,ask_id,body) VALUES (${c.b.profileId},gen_random_uuid(),'theirs') RETURNING id`;
    await c.first.deal((await c.first.list()).reports[0].id, "stopped");
    expect((await c.ra.get("/")).json).toEqual({ stopped: expect.anything(), lines: [{ id: mine!.id, text: "what I want to remember", at: expect.any(String) }] });
    expect((await c.ra.del(`/lines/${theirs!.id}`)).status).toBe(404); expect((await c.ra.del(`/lines/${mine!.id}`)).status).toBe(200); expect((await c.ra.get("/")).json.lines).toEqual([]);
  });
  it("a reading leaves who and which day, and no words; what was dealt with goes after a year, that line with it", async () => {
    const c = await reported(); await c.first.waiting(); expect(await t.sql`SELECT 1 FROM people_report_reads`, "asking whether one waits is not reading it").toHaveLength(0);
    const [one] = (await c.first.list()).reports; await c.first.list(); await c.other.list();
    expect((await t.sql`SELECT report_id, reader_id FROM people_report_reads ORDER BY read_at`).map((row) => [row.report_id, row.reader_id])).toEqual([[one.id, c.founder.profileId], [one.id, c.second.profileId]]);
    await c.first.deal(one.id, "nothing"); await t.sql`UPDATE people_reports SET dealt_at = now() - interval '364 days'`; await clearPeople(t.db as never); expect(await t.sql`SELECT 1 FROM people_reports`).toHaveLength(1);
    await t.sql`UPDATE people_reports SET dealt_at = now() - interval '366 days'`; await clearPeople(t.db as never); expect(await t.sql`SELECT 1 FROM people_reports`).toHaveLength(0); expect(await t.sql`SELECT 1 FROM people_report_reads`).toHaveLength(0);
  });
  it("the reporter's own file says what they reported, and not when it was dealt with", async () => {
    const c = await reported(); const before = (await assembleProfileExport(t.db as never, c.b.profileId)).peopleReports; expect(before).toEqual([{ reason: "pushing", words: "they kept asking", reportedAt: expect.anything() }]);
    await c.first.deal((await c.first.list()).reports[0].id, "nothing"); expect((await assembleProfileExport(t.db as never, c.b.profileId)).peopleReports).toEqual([{ ...(before as any)[0], words: null }]);
  });
  it("two readers at once: one act is done, and the other's is not", async () => {
    const c = await reported(), id = (await c.first.list()).reports[0].id, pool = many();
    try {
      const said = await Promise.all([desk(c.founder, "founder@example.test", { db: pool.db }).deal(id, "stopped"), desk(c.second, "second@example.test", { db: pool.db }).deal(id, "nothing")]);
      expect(said.map((one) => one.status).sort()).toEqual([200, 409]);
      const [row] = await t.sql`SELECT act, (SELECT count(*)::int FROM people_stopped) AS stopped FROM people_reports`; expect(row!.stopped).toBe(row!.act === "stopped" ? 1 : 0);
    } finally { await pool.end(); }
  });
});

describe("a place only where both are going to be", () => {
  const hours = (n: number) => new Date(NOON.getTime() + n * 3_600_000).toISOString();
  async function week() {
    const c = await chatOfTwo({ program: true }), sql = t.sql, g = c.program!;
    const grouping = async (kind: string, label: string, people: Person[]) => { const id = (await sql`INSERT INTO cohort_groupings(group_id,kind,label) VALUES (${g},${kind},${label}) RETURNING id`)[0]!.id as string; for (const p of people) await sql`INSERT INTO cohort_grouping_members(group_id,profile_id,grouping_id,kind) VALUES (${g},${p.profileId},${id},${kind})`; return id; };
    const moment = async (title: string, at: number, of: string | null = null) => (await sql`INSERT INTO group_moments(group_id,title,starts_at,ends_at,grouping_id) VALUES (${g},${title},${hours(at)},${hours(at + 1)},${of}) RETURNING id`)[0]!.id as string;
    const nudge = async () => { await c.ra.post(`/chats/${c.id}/messages`, say("hi")); return (await c.rb.chat(c.id)).asks.find((one: any) => one.kind === "meet") ?? null; };
    return { ...c, grouping, moment, nudge };
  }
  it("the bus both are on, before the hall everybody is in, with its own name and nothing of why", async () => {
    const w = await week(), bus = await w.grouping("bus", "2호차", [w.a, w.b]); await w.moment("Opening", 3); await w.moment("The ride", 20, bus);
    const ask = await w.nudge();
    expect(ask.meet).toEqual({ at: hours(20), place: { key: "bus", text: "버스에서 옆자리에" }, label: "2호차" });
    for (const secret of ["a line of mine", "another line", "Pattern", w.a.profileId]) expect(JSON.stringify(ask)).not.toContain(secret);
  });
  it.each([
    ["only one of them is on it", async (w: any) => { await w.moment("The ride", 20, await w.grouping("bus", "2호차", [w.a])); }],
    ["they are on two different ones", async (w: any) => { await w.moment("One", 20, await w.grouping("bus", "1호차", [w.a])); await w.moment("Two", 20, await w.grouping("bus", "2호차", [w.b])); }],
    ["it is off the schedule", async (w: any) => { const id = await w.moment("Gone", 20); await t.sql`UPDATE group_moments SET removed_at = now() WHERE id = ${id}`; }],
    ["it is too far ahead", async (w: any) => { await w.moment("Later", 40); }], ["it has begun", async (w: any) => { await w.moment("Now", -0.5); }],
    ["the week is empty", async () => {}],
  ])("none when %s", async (_why, set) => { const w = await week(); await set(w); expect(await w.nudge()).toBeNull(); });
  it("everybody's moment is one too; and no place at all between people of no one program", async () => {
    const w = await week(); await w.moment("Dinner for all", 8); expect((await w.nudge()).meet).toMatchObject({ place: { key: "everyone" }, label: "Dinner for all" });
    const c = await chatOfTwo({ names: ["Someone", "Else"] }); await cohort([c.a]); await c.ra.post(`/chats/${c.id}/messages`, say("hi")); expect((await c.rb.chat(c.id)).asks.some((one: any) => one.kind === "meet")).toBe(false);
  });
  it("moved, it says the new time; off the schedule or off the bus, it is gone, and so is the notice of the day", async () => {
    const w = await week(), bus = await w.grouping("bus", "2호차", [w.a, w.b]), ride = await w.moment("The ride", 20, bus), ask = await w.nudge();
    await t.sql`UPDATE group_moments SET starts_at = ${hours(22)}, ends_at = ${hours(23)} WHERE id = ${ride}`;
    expect((await w.ra.chat(w.id)).asks.at(-1).meet.at).toBe(hours(22));
    await t.sql`UPDATE cohort_groupings SET label = '3호차' WHERE id = ${bus}`; expect((await w.ra.chat(w.id)).asks.at(-1).meet.label, "the name it has now").toBe("3호차");
    for (const r of [w.ra, w.rb]) expect((await r.post(`/chats/${w.id}/answers`, { ask: ask.id, value: { yes: true } })).status).toBe(200);
    expect((await w.rb.chat(w.id)).plan).toMatchObject({ state: "set", at: hours(22), day: "2027-03-04", label: "3호차" });
    await w.ra.put("/device", { installation: randomUUID(), platform: "ios", token: "a-token-here", night: SEOUL });
    const told = async () => { const out: TellingToSend[] = []; await sendTellings(t.db as never, { send: async (one) => { out.push(one); return "sent"; } }, new Date("2027-03-04T01:00:00Z")); return out.filter((one) => one.text.includes("만나는")).length; };
    await t.sql`UPDATE people_tellings SET sent_at = NULL, taken_at = NULL`; expect(await told()).toBe(1);
    await t.sql`UPDATE people_tellings SET sent_at = NULL, taken_at = NULL`; await t.sql`DELETE FROM cohort_grouping_members WHERE profile_id = ${w.b.profileId}`;
    expect((await w.ra.chat(w.id)).plan).toBeNull(); expect(await told()).toBe(0);
  });
});
