/** PEOPLE WHO FIND EACH OTHER: what the server really answers (goal
 * `people-you-share-it-with`, its gate).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the sign-in (a fixture session, so an agent,
 * a key and somebody with no account can each be stood up), the flag, the clock
 * (night has to be tested by day) and the queue's look, which is recorded. Finding,
 * lines, both answers, talks, links, blocks, reports, erasure and every database
 * rule run on real disposable SQL; where two things happen at once, they do so on
 * separate connections. Vectors are fixtures: no model is asked anything. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import { NOON, peopleOf, say, SEOUL } from "../../test/helpers/people.js";
import { eraseAccount } from "../lib/account-erasure.js";
import { takeDueTurns } from "../lib/people-answers.js";
import { drawColour, WINDOW_DAYS } from "../lib/people-base.js";
import { sweepPeople } from "../lib/people-found.js";
import { assembleProfileExport } from "../lib/profile-export.js";
import { createIntroductionRoutes } from "./introductions.js";
import { dropFallenLines } from "../lib/people-lines.js";
import { dealWithReport } from "../lib/people-reports.js";

let t: TestDatabase;
beforeEach(async () => { t ??= await createTestDatabase(); await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });
const { person, mind, as, look, foundTwo, chatOfTwo, cohort, many } = peopleOf(() => t);
const erase = async (id: string) => { const [p] = await t.sql`SELECT account_id FROM profiles WHERE id = ${id}`; expect(await eraseAccount(p!.account_id, { db: t.db as never, deleteAttachmentObjects: async () => {} })).toBe(true); };
const NOWHERE = randomUUID();
/** Every route on one talk, with a body it would take. */
const onChat = (id: string, who: string, ask: string): Array<[string, string, unknown?]> => [["get", `/chats/${id}`], ["post", `/chats/${id}/messages`, say("hi")], ["post", `/chats/${id}/read`, {}], ["post", `/chats/${id}/muted`, { muted: true }], ["post", `/chats/${id}/name`, { shown: true }],
  ["post", `/chats/${id}/answers`, { ask, value: { hello: true } }], ["post", `/chats/${id}/plan`, { plan: ask, did: "met" }], ["post", `/chats/${id}/block`, { person: who }], ["post", `/chats/${id}/report`, { person: who, reason: "scam" }],
  ["post", `/chats/${id}/link`], ["del", `/chats/${id}/link`], ["post", `/chats/${id}/leave`]];

describe("turning it on, and the one line", () => {
  it("off: every address answers as if nobody made it, and nothing looks", async () => {
    const p = await person(); await mind(p);
    const off = as(p, { available: false }), out = as(p, { available: false, signedOut: true });
    for (const [method, path, body] of [["get", "/"], ["put", "/finding", { on: true, revision: 0 }], ["post", "/chats", { topic: "x", as: "colour" }], ["post", "/links/join", { token: "x", as: "colour" }], ["post", "/links/open", { token: "x" }], ["post", `/found/${NOWHERE}/answer`, { answer: "yes" }], ["post", `/found/${NOWHERE}/report`, { reason: "other" }], ["del", `/lines/${NOWHERE}`], ["put", "/device", { installation: NOWHERE, platform: "ios", token: "x" }], ["del", "/device", { installation: NOWHERE }], ...onChat(NOWHERE, NOWHERE, NOWHERE)] as Array<[string, string, unknown?]>) {
      const said = await (off as any)[method](path, body);
      expect([said.status, said.text], path).toEqual([404, "404 Not Found"]);
    }
    expect((await out.post("/links/open", { token: "x" })).text).toBe("404 Not Found");
    expect((await t.sql`SELECT 1 FROM people_finding`).length).toBe(0);
    expect(Object.keys(await assembleProfileExport(t.db as never, p.profileId)).filter((key) => key.startsWith("people")), "and their file says nothing of it").toEqual([]);
  });

  it("is offered once, to somebody who could be found, and shows the thoughts a line can begin from", async () => {
    const p = await person(), m = await mind(p, "a small bookshop by the sea"), r = as(p);
    expect(await r.state()).toMatchObject({ offer: true, finding: { on: false, line: null, revision: 0 }, thoughts: [{ id: m.entry, line: "a small bookshop by the sea" }], found: [], chats: [] });
    expect((await as(await person()).state()).offer, "nothing to match on yet").toBe(false);
    await r.put("/finding", { on: false, revision: 0 });
    expect((await r.state()).offer).toBe(false);
    expect(r.looks).toEqual([]);
    await r.on("a small bookshop by the sea");
    expect(r.looks).toEqual([p.profileId]);
  });

  it("shows how they will look: colours, and the name only to somebody who is in a program", async () => {
    const p = await person("Haneul Seo", { locale: "en-US" }), r = as(p), first = (await r.state()).seenAs;
    expect(first.name).toBeNull(); expect(first.colours[0]).toEqual({ key: "lilac", name: "Lilac", hue: 270, shade: null }); expect(new Set(first.colours.map((one: any) => one.hue)).size).toBe(6);
    await cohort([p]); expect((await r.put("/finding", { on: false, revision: 0 })).json.seenAs.name).toBe("Haneul Seo");
  });
  it("home is told of the offer in the place of the older one, once, never to somebody stopped, and not a word while it is off", async () => {
    const p = await person(), stopped = await person(); await mind(p); await mind(stopped); await t.sql`INSERT INTO people_stopped(profile_id) VALUES (${stopped.profileId})`;
    const home = async (who: { profileId: string; accountId: string }, people: boolean) => (await createIntroductionRoutes({ getDatabase: () => t.db as never, available: () => true, people: () => people, authMiddleware: (async (c: any, next: any) => { c.set("session", { profile: { id: who.profileId, type: "human" }, account: { id: who.accountId } }); await next(); }) as never }).request("/")).json() as Promise<any>;
    expect(await home(p, false)).toMatchObject({ offerConsent: true }); expect(await home(p, false)).not.toHaveProperty("people");
    expect(await home(p, true)).toMatchObject({ offerConsent: false, people: { offer: true, found: null } }); expect((await home(stopped, true)).people).toEqual({ offer: false, found: null });
    await as(p).put("/finding", { on: false, revision: 0 }); expect((await home(p, true)).people).toEqual({ offer: false, found: null });
    /* Somebody at the door: a colour and nothing they wrote; not after an answer, whatever it was; not to somebody stopped. */
    const f = await foundTwo(["theirs to read", "mine to read"]), mine = (await f.ra.state()).found[0], theirs = (await f.rb.state()).found[0];
    expect(mine.me).toEqual(theirs.person.colour); expect(theirs.me).toEqual(mine.person.colour);
    const told = await home(f.a, true); expect(told.people).toEqual({ offer: false, found: { id: f.fa, kind: "two", colour: mine.person.colour, topic: null } }); expect(JSON.stringify(told)).not.toContain("to read");
    await f.ra.post(`/found/${f.fa}/answer`, { answer: "yes" }); expect((await home(f.a, true)).people.found).toBeNull();
    await t.sql`INSERT INTO people_stopped(profile_id) VALUES (${f.b.profileId})`; expect((await home(f.b, true)).people.found).toBeNull();
  });
  it("holds exactly what they approved, by revision, and one phone does not write over another", async () => {
    const p = await person(), r = as(p); await mind(p);
    expect((await r.on("the line I read")).json.finding).toMatchObject({ on: true, line: "the line I read", revision: 1 });
    const old = await r.put("/finding", { on: true, line: "from the other phone", revision: 0 });
    expect([old.status, old.json.code]).toEqual([409, "line_changed_elsewhere"]);
    expect((await r.put("/finding", { on: true, line: null, revision: 1 })).json.finding).toMatchObject({ on: true, line: null, revision: 2, lineGone: false });
    expect((await r.put("/finding", { on: true, line: "x".repeat(121), revision: 2 })).status).toBe(400);
    expect((await r.put("/finding", { on: true, line: "ok\u202Egnp.exe\u0000", revision: 2 })).json.finding.line, "plain text only").toBe("okgnp.exe");
  });

  it("a thought is held out as my line only when all under it is judged and none of it tender; what I type or approved is mine", async () => {
    const p = await person(), m = await mind(p), r = as(p), offered = async () => (await r.state()).thoughts.map((one: any) => one.id);
    expect(await offered()).toEqual([m.entry]); await r.on("my own words", { from: m.entry });
    const judge = (tender: boolean | null) => t.sql`UPDATE inspirations SET tender = ${tender}, tender_revision = CASE WHEN ${tender}::boolean IS NULL THEN NULL ELSE (SELECT personal_revision FROM inspiration_revisions r WHERE r.inspiration_id = inspirations.id) END WHERE id = ${m.saves[0]}`;
    await judge(null); expect(await offered(), "not judged yet").toEqual([]); expect((await r.state()).finding).toMatchObject({ line: "my own words", thoughtChanged: false });
    await judge(true); expect(await offered(), "judged tender").toEqual([]); expect((await r.on("typed by hand")).json.finding.line).toBe("typed by hand");
  });
  it("a line cannot be begun from somebody else's thought", async () => {
    const a = await person(), b = await person(); await mind(a); const mb = await mind(b, "the other one's thought");
    expect((await as(a).on("mine", { from: mb.entry })).json.code).toBe("thought_not_found");
  });

  it.each([
    ["they said no to the thought", async (p: any, m: any) => { await t.sql`INSERT INTO feedback(profile_id,target_type,target_id,value) VALUES (${p.profileId},'top_of_mind_entry',${m.entry},'not_true')`; }],
    ["they put the thought away", async (_p: any, m: any) => { await t.sql`UPDATE top_of_mind_entries SET dismissed_at = now() WHERE id = ${m.entry}`; }],
    ["they said no to a pattern under it", async (p: any, m: any) => { await t.sql`INSERT INTO feedback(profile_id,target_type,target_id,value) VALUES (${p.profileId},'signal',${m.signals[0]},'not_true')`; }],
    ["an inspiration under it was deleted", async (_p: any, m: any) => { await t.sql`DELETE FROM inspirations WHERE id = ${m.saves[0]}`; }],
    ["an inspiration under it left memory", async (_p: any, m: any) => { await t.sql`UPDATE inspirations SET memory_excluded_at = now() WHERE id = ${m.saves[3]}`; }],
    ["an inspiration under it is judged one WAKA leaves alone", async (_p: any, m: any) => { await t.sql`UPDATE inspirations SET tender = true, tender_revision = (SELECT personal_revision FROM inspiration_revisions r WHERE r.inspiration_id = inspirations.id) WHERE id = ${m.saves[3]}`; }],
    ["the thought does not say what it was written from, and one save under a pattern is judged one WAKA leaves alone", async (_p: any, m: any) => { await t.sql`UPDATE top_of_mind_entries SET ground_save_ids = '[]'::jsonb WHERE id = ${m.entry}`;
      await t.sql`UPDATE inspirations SET tender = true, tender_revision = (SELECT personal_revision FROM inspiration_revisions r WHERE r.inspiration_id = inspirations.id) WHERE id = ${m.saves[1]}`; }],
    ["the thought is gone", async (_p: any, m: any) => { await t.sql`DELETE FROM top_of_minds WHERE id = ${m.tom}`; }],
  ])("the line goes at once when %s, for everybody else too", async (_why, act) => {
    const a = await person(), b = await person(); await mind(a); const mb = await mind(b, "a thought about the river");
    const ra = as(a), rb = as(b); await ra.on(null); await rb.on("my own words on the river", { from: mb.entry });
    expect(await look(a)).toBe("two");
    expect((await ra.state()).found[0].person.line).toBe("my own words on the river");
    await act(b, mb);
    expect((await ra.state()).found[0].person.line).toBeNull();
    expect((await rb.state()).finding).toMatchObject({ on: true, line: null, lineGone: true });
    expect(await dropFallenLines(t.db as never)).toBe(1);
    expect((await t.sql`SELECT line FROM people_finding WHERE profile_id = ${b.profileId}`)[0]!.line).toBeNull();
    expect((await rb.state()).finding).toMatchObject({ line: null, lineGone: true });
  });

  it("says when what is on their mind moved on, and leaves the line to them", async () => {
    const p = await person(), m = await mind(p, "learning to bake"), r = as(p); await r.on("learning to bake");
    expect((await r.state()).finding.thoughtChanged).toBe(false);
    await t.sql`UPDATE top_of_minds SET status = 'superseded' WHERE id = ${m.tom}`;
    const next = (await t.sql`INSERT INTO top_of_minds(profile_id,version) VALUES (${p.profileId},2) RETURNING id`)[0]!.id;
    await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body) VALUES (${next},'pattern','moving to another city')`;
    expect((await r.state()).finding).toMatchObject({ line: "learning to bake", thoughtChanged: true });
  });
});

describe("being found", () => {
  it("finds only people who turned it on, near in meaning, and never the same two again", async () => {
    const f = await foundTwo(["bread", "sea"]);
    expect((await f.ra.state()).found).toEqual([{ id: f.fa, kind: "two", state: "asked", me: expect.objectContaining({ key: expect.any(String) }), person: { colour: expect.objectContaining({ key: expect.any(String), name: expect.stringMatching(/빛$/) }), name: null, line: "sea" }, topic: null, others: 1 }]);
    for (const secret of [f.b.profileId, f.b.name, "Private words", "Pattern"]) expect((await f.ra.get("/")).text).not.toContain(secret);
    const off = await person(); await mind(off);
    const far = await person(); await mind(far, "elsewhere", [40, 41, 42]); await as(far).on("far away");
    expect(await look(far)).toBe("none");
    await f.ra.post(`/found/${f.fa}/answer`, { answer: "no" });
    await t.sql`UPDATE people_found SET created_at = now() - interval '9 days'`; await t.sql`UPDATE people_found_sides SET created_at = now() - interval '9 days'`;
    expect(await look(f.a), "once a pair").toBe("none");
  });

  it("one at a time, one a day, two a week", async () => {
    const f = await foundTwo(); const more = [await person(), await person(), await person(), await person()];
    for (const p of more) { await mind(p); await as(p).on("near too"); }
    expect(await look(f.a)).toBe("busy");
    await f.ra.post(`/found/${f.fa}/answer`, { answer: "no" });
    expect(await look(f.a), "one a day").toBe("busy");
    await t.sql`UPDATE people_found_sides SET created_at = now() - interval '2 days'`;
    expect(await look(f.a)).toBe("two");
    await t.sql`UPDATE people_found_sides SET created_at = now() - interval '2 days', answer = 'no'`;
    expect(await look(f.a), "two a week").toBe("busy");
  });

  /* THE ONE THAT MATTERS: whatever the other does, my page is the same bytes. */
  it.each([
    ["a no", async (f: any) => { await f.rb.post(`/found/${f.fb}/answer`, { answer: "no" }); }],
    ["a yes", async (f: any) => { await f.rb.post(`/found/${f.fb}/answer`, { answer: "yes" }); }],
    ["a report, which blocks", async (f: any) => { await f.rb.post(`/found/${f.fb}/report`, { reason: "unkind" }); }],
  ])("%s looks like silence to the other, before I answer and after", async (_what, act) => {
    const f = await foundTwo(), before = await f.ra.get("/");
    await act(f);
    const after = await f.ra.get("/");
    expect([after.status, after.text]).toEqual([before.status, before.text]);
    if (_what === "a yes") return;
    const mine = await f.ra.post(`/found/${f.fa}/answer`, { answer: "yes" });
    expect(mine.json).toEqual({ found: { ...before.json.found[0], state: "waiting" }, chat: null });
    expect((await t.sql`SELECT 1 FROM people_chats`).length).toBe(0);
    expect((await t.sql`SELECT 1 FROM people_tellings`).length, "and nothing is told").toBe(0);
    /* it goes on the same day whatever happened */
    await t.sql`UPDATE people_found SET closes_at = now() - interval '1 minute'`;
    expect((await f.ra.state()).found).toEqual([]);
  });

  it("turning off takes my line off a page that is open, looks like a line taken away, and is no way round a report", async () => {
    const f = await foundTwo(["mine", "a line to hide"]), kept = await foundTwo(["mine", "a line to hide"]); expect((await f.ra.get("/")).text).toContain("a line to hide");
    await f.rb.post(`/found/${f.fb}/answer`, { answer: "no" }); await f.rb.put("/finding", { on: false, revision: 1 }); const off = await f.ra.state(); expect(off.found[0].person).toMatchObject({ name: null, line: null });
    await kept.rb.put("/finding", { on: true, line: null, revision: 1 }); expect(Object.keys(off.found[0].person)).toEqual(Object.keys((await kept.ra.state()).found[0].person));
    const copy = async () => JSON.stringify((await t.sql`SELECT copy FROM people_reports`)[0]?.copy ?? null);
    await f.ra.post(`/found/${f.fa}/report`, { reason: "unkind" }); expect(await copy()).toContain("a line to hide");
    await t.sql`DELETE FROM people_reports`; const g = await foundTwo(["mine", "seen"]); await g.rb.put("/finding", { on: false, revision: 1 }); await g.rb.put("/finding", { on: true, line: "written since", revision: 1 });
    expect((await g.ra.get("/")).text).not.toContain("written since"); await g.ra.post(`/found/${g.fa}/report`, { reason: "unkind" }); expect(await copy()).not.toContain("written since");
  });

  it("a report holds though the talk opened in that moment, and the talk is over", async () => {
    const f = await foundTwo(["mine", "a cruel line"]); await f.ra.post(`/found/${f.fa}/answer`, { answer: "yes" }); const chat = (await f.rb.post(`/found/${f.fb}/answer`, { answer: "yes" })).json.chat;
    expect((await f.ra.post(`/found/${f.fa}/report`, { reason: "unkind" })).status).toBe(200); expect(JSON.stringify((await t.sql`SELECT copy FROM people_reports`)[0]!.copy)).toContain("a cruel line");
    expect((await f.ra.state()).chats).toEqual([]); expect((await f.rb.chat(chat.id)).over).toBe(true);
  });

  it("an erased account looks like silence; its line is erased with it, as a line taken away is", async () => {
    const quiet = await foundTwo(["mine", null]), before = await quiet.ra.get("/");
    await erase(quiet.b.profileId);
    expect((await quiet.ra.get("/")).text).toBe(before.text);
    await t.truncateAll();
    const f = await foundTwo(["mine", "a line that must go"]);
    await f.rb.put("/finding", { on: true, line: null, revision: 1 });
    const without = (await f.ra.get("/")).text;
    await erase(f.b.profileId);
    expect((await f.ra.get("/")).text).toBe(without);
    expect((await f.ra.post(`/found/${f.fa}/answer`, { answer: "yes" })).json.found.state).toBe("waiting");
  });

  it("in a program: erased and a line taken away are one page, and who left the program is not named", async () => {
    const f = await foundTwo(undefined, { program: true, names: ["Haneul Seo", "Doyun Baek"] }), card = async () => (await f.rb.state()).found[0].person;
    expect((await card()).name).toBe("Haneul Seo");
    await t.sql`DELETE FROM group_members WHERE profile_id = ${f.a.profileId}`; expect(await card()).toMatchObject({ name: null, line: "a line of mine" });
    await t.sql`INSERT INTO group_members(group_id,profile_id) VALUES (${f.program!},${f.a.profileId})`; expect((await card()).name).toBe("Haneul Seo");
    await f.ra.on(null); const away = await f.rb.get("/"); await erase(f.a.profileId); expect((await f.rb.get("/")).text).toBe(away.text);
  });
  it("a yes each after one left the program opens a talk with no name in it", async () => {
    const f = await foundTwo(undefined, { program: true }); await t.sql`DELETE FROM group_members WHERE profile_id = ${f.a.profileId}`;
    await f.ra.post(`/found/${f.fa}/answer`, { answer: "yes" }); const chat = (await f.rb.post(`/found/${f.fb}/answer`, { answer: "yes" })).json.chat;
    expect(chat.people[0].name).toBeNull(); expect(chat.asks.map((ask: any) => ask.kind)).toEqual(["first", "names"]);
  });

  it("a yes taken back by turning off is not a yes when the other says it", async () => {
    const f = await foundTwo();
    await f.rb.post(`/found/${f.fb}/answer`, { answer: "yes" }); await f.rb.put("/finding", { on: false, revision: 1 });
    expect((await f.ra.post(`/found/${f.fa}/answer`, { answer: "yes" })).json.chat).toBeNull();
  });

  it("both yes opens one talk, on a question, and tells the one who is not here", async () => {
    const f = await foundTwo();
    expect((await f.ra.post(`/found/${f.fa}/answer`, { answer: "yes" })).json).toMatchObject({ found: { state: "waiting" }, chat: null });
    const opened = await f.rb.post(`/found/${f.fb}/answer`, { answer: "yes" });
    expect(opened.json).toMatchObject({ found: null, chat: { kind: "two", over: false, mine: false, link: null, messages: [], me: { name: null }, people: [{ name: null, here: true }], asks: [{ kind: "first", mine: null }, { kind: "names", mine: null }] } });
    expect(await t.sql`SELECT profile_id, kind FROM people_tellings`).toMatchObject([{ profile_id: f.a.profileId, kind: "both" }]);
    /* the colour I was shown is the colour they have */
    const mine = await f.ra.state();
    expect(mine.found).toEqual([]); expect(mine.chats).toHaveLength(1);
    expect((await f.ra.post(`/found/${f.fa}/answer`, { answer: "yes" })).json.chat.id, "pressed again").toBe(opened.json.chat.id);
  });

  it("both at once open one talk", async () => {
    for (let round = 0; round < 5; round += 1) {
      const f = await foundTwo(), pool = many();
      const said = await Promise.all([as(f.a, { db: pool.db }).post(`/found/${f.fa}/answer`, { answer: "yes" }), as(f.b, { db: pool.db }).post(`/found/${f.fb}/answer`, { answer: "yes" })]);
      await pool.end();
      expect(said.map((one) => one.status)).toEqual([200, 200]);
      expect(said.filter((one) => one.json.chat).length).toBe(1);
      expect((await t.sql`SELECT count(*)::int AS n FROM people_chat_members`)[0]!.n).toBe(2);
      await t.truncateAll();
    }
  });

  it("in a shared program the name is there from the start, and in the talk", async () => {
    const f = await foundTwo(undefined, { program: true, names: ["Haneul Seo", "Doyun Baek"] });
    expect((await f.ra.state()).found[0].person.name).toBe("Doyun Baek");
    await f.ra.post(`/found/${f.fa}/answer`, { answer: "yes" });
    const chat = (await f.rb.post(`/found/${f.fb}/answer`, { answer: "yes" })).json.chat;
    expect(chat.people[0].name).toBe("Haneul Seo");
    expect(chat.asks.map((ask: any) => ask.kind)).toEqual(["first"]);
  });
});

describe("a gathering", () => {
  async function five() {
    const people = []; for (let i = 0; i < 5; i += 1) { const p = await person(); await mind(p); await as(p).on(`line ${i}`); people.push(p); }
    /* nobody is free for a talk of two: the pass gathers instead */
    const ids = people.map((p) => p.profileId).sort();
    for (let i = 0; i < 5; i += 1) for (let j = i + 1; j < 5; j += 1) await t.sql`INSERT INTO people_pairs(first_id,second_id,kind) VALUES (${ids[i]!},${ids[j]!},'two')`;
    await t.sql`ALTER TABLE people_pairs DISABLE TRIGGER USER`;
    return people;
  }
  it("asks up to five, opens at three yeses, lets a late yes in, and says nothing to the silent", async () => {
    const people = await five();
    await t.sql`DELETE FROM people_pairs`;
    /* everybody has a two waiting, so only a group is free */
    for (const p of people) { const other = await person(); const [f] = await t.sql`INSERT INTO people_found(kind,asked,closes_at) VALUES ('two',2,now()+interval '9 days') RETURNING id`; for (const id of [p.profileId, other.profileId]) await t.sql`INSERT INTO people_found_sides(found_id,profile_id,colour,facing,created_at) VALUES (${f!.id},${id},'sky','rose',now()-interval '3 days')`; }
    expect(await look(people[0]!)).toBe("group");
    const doors = people.map((p) => as(p)), ids = await Promise.all(doors.map(async (r) => (await r.state()).found.find((one: any) => one.kind === "group")));
    expect(ids.every((one) => one.others === 4 && one.person === null && one.state === "asked")).toBe(true);
    const silent = await doors[4]!.get("/");
    expect((await doors[0]!.post(`/found/${ids[0].id}/answer`, { answer: "yes" })).json.chat).toBeNull();
    expect((await doors[1]!.post(`/found/${ids[1].id}/answer`, { answer: "yes" })).json.found).toMatchObject({ state: "waiting", others: 4 });
    const waiting = (await doors[0]!.get("/")).text;
    await doors[3]!.post(`/found/${ids[3].id}/answer`, { answer: "no" });
    expect((await doors[0]!.get("/")).text).toBe(waiting);
    const chat = (await doors[2]!.post(`/found/${ids[2].id}/answer`, { answer: "yes" })).json.chat;
    expect(chat).toMatchObject({ kind: "group", mine: false, link: null });
    expect(chat.people).toHaveLength(2);
    expect((await doors[4]!.get("/")).text, "the silent one is not told it opened").toBe(silent.text);
    await doors[0]!.post(`/chats/${chat.id}/messages`, say("before the late one came"));
    const late = (await doors[4]!.post(`/found/${ids[4].id}/answer`, { answer: "yes" })).json.chat;
    expect(late.id).toBe(chat.id); expect(late.people).toHaveLength(3);
    expect(late.messages, "reads from when they came").toEqual([]);
    /* a no to the group, and no two of it is brought up again */
    const [parted] = await t.sql`SELECT count(*)::int AS n FROM people_pairs WHERE kind = 'group' AND parted_at IS NOT NULL`;
    expect(parted!.n).toBe(4);
  });
  it("a matched group stays anonymous in a shared program, including a late yes; revealing a name is individual", async () => {
    const people = await five();
    const program = await cohort(people);
    await t.sql`DELETE FROM people_pairs`;
    for (const p of people) {
      const other = await person();
      const [f] = await t.sql`INSERT INTO people_found(kind,asked,closes_at) VALUES ('two',2,now()+interval '9 days') RETURNING id`;
      for (const id of [p.profileId, other.profileId]) await t.sql`INSERT INTO people_found_sides(found_id,profile_id,colour,facing,created_at) VALUES (${f!.id},${id},'sky','rose',now()-interval '3 days')`;
    }
    expect(await look(people[0]!)).toBe("group");
    const doors = people.map(p => as(p));
    const ids = await Promise.all(doors.map(async r => (await r.state()).found.find((one: any) => one.kind === "group")));
    expect((await t.sql`SELECT program_id FROM people_found WHERE kind = 'group'`)[0]!.program_id).toBe(program);
    for (const i of [0,1]) await doors[i]!.post(`/found/${ids[i].id}/answer`, {answer:"yes"});
    const opened = (await doors[2]!.post(`/found/${ids[2].id}/answer`, {answer:"yes"})).json.chat;
    expect(opened.me.name).toBeNull();
    expect(opened.people.every((one: any) => one.name === null)).toBe(true);
    const late = (await doors[3]!.post(`/found/${ids[3].id}/answer`, {answer:"yes"})).json.chat;
    expect(late.me.name).toBeNull();
    expect(late.people.every((one: any) => one.name === null)).toBe(true);
    await doors[0]!.post(`/chats/${opened.id}/name`, {shown:true});
    const after = await doors[3]!.chat(opened.id);
    expect(after.people.filter((one: any) => one.name !== null)).toHaveLength(1);
    expect(after.me.name).toBeNull();
  });

  it("turning matching off withdraws unaccepted invitations to a group that has opened, without leaving an existing chat", async () => {
    const people = await five();
    await t.sql`DELETE FROM people_pairs`;
    for (const p of people) {
      const other = await person();
      const [f] = await t.sql`INSERT INTO people_found(kind,asked,closes_at) VALUES ('two',2,now()+interval '9 days') RETURNING id`;
      for (const id of [p.profileId, other.profileId]) await t.sql`INSERT INTO people_found_sides(found_id,profile_id,colour,facing,created_at) VALUES (${f!.id},${id},'sky','rose',now()-interval '3 days')`;
    }
    expect(await look(people[0]!)).toBe("group");
    const doors = people.map(p => as(p));
    const invites = await Promise.all(doors.map(async r => (await r.state()).found.find((one: any) => one.kind === "group")));
    for (const i of [0, 1]) await doors[i]!.post(`/found/${invites[i].id}/answer`, {answer:"yes"});
    const opened = (await doors[2]!.post(`/found/${invites[2].id}/answer`, {answer:"yes"})).json.chat;
    const off = async (i: number) => doors[i]!.put("/finding", {on:false, revision:(await doors[i]!.state()).finding.revision});
    expect((await off(0)).status).toBe(200);
    expect((await doors[0]!.chat(opened.id)).id).toBe(opened.id);
    expect((await off(3)).status).toBe(200);
    expect((await doors[3]!.state()).found).toEqual([]);
    expect((await doors[3]!.post(`/found/${invites[3].id}/answer`, {answer:"yes"})).status).toBe(404);
    await doors[3]!.put("/finding", {on:true, revision:(await doors[3]!.state()).finding.revision});
    expect((await doors[3]!.post(`/found/${invites[3].id}/answer`, {answer:"yes"})).status).toBe(404);
    expect(await t.sql`SELECT id FROM people_chat_members WHERE chat_id = ${opened.id} AND profile_id = ${people[3]!.profileId}`).toHaveLength(0);
    // Old rows left pending by earlier code cannot bypass the current preference.
    await t.sql`UPDATE people_finding SET enabled = false WHERE profile_id = ${people[4]!.profileId}`;
    expect((await doors[4]!.state()).found).toEqual([]);
    expect((await doors[4]!.post(`/found/${invites[4].id}/answer`, {answer:"yes"})).status).toBe(404);
    await doors[4]!.put("/finding", {on:true, revision:(await doors[4]!.state()).finding.revision});
    expect((await doors[4]!.post(`/found/${invites[4].id}/answer`, {answer:"yes"})).status).toBe(404);
    expect(await t.sql`SELECT id FROM people_chat_members WHERE chat_id = ${opened.id} AND profile_id = ${people[4]!.profileId}`).toHaveLength(0);
  });
  it("somebody who blocked one of them is never brought into the same talk", async () => {
    const [a, b, c] = [await person(), await person(), await person()]; for (const p of [a, b, c]) { await mind(p); await as(p).on(null); }
    await t.sql`INSERT INTO people_blocks(blocker_id,blocked_id) VALUES (${b.profileId},${a.profileId})`;
    expect(await look(a)).toBe("two");
    expect(await t.sql`SELECT profile_id FROM people_found_sides WHERE profile_id = ${b.profileId}`).toHaveLength(0);
  });
});

describe("an answer is shown when both have given one", () => {
  const first = (chat: any) => chat.asks.find((ask: any) => ask.kind === "first");
  it("the first question: mine alone says nothing of the other; then both", async () => {
    const c = await chatOfTwo(), ask = first(await c.ra.chat(c.id));
    const untouched = (await c.rb.get(`/chats/${c.id}`)).text;
    expect((await c.ra.post(`/chats/${c.id}/answers`, { ask: ask.id, value: { text: "a bakery that opens at noon" } })).json.chat.asks[0]).toEqual({ ...ask, mine: { text: "a bakery that opens at noon" } });
    expect((await c.rb.get(`/chats/${c.id}`)).text, "a one-sided answer moves nothing").toBe(untouched);
    expect((await c.rb.get("/")).text).not.toContain("bakery");
    const both = (await c.rb.post(`/chats/${c.id}/answers`, { ask: ask.id, value: { hello: true } })).json.chat;
    expect(first(both).answers).toEqual([{ by: both.people[0].id, value: { text: "a bakery that opens at noon" } }]);
    expect(first(await c.ra.chat(c.id)).answers).toEqual([{ by: expect.any(String), value: { hello: true } }]);
    /* once met it stands */
    await c.ra.post(`/chats/${c.id}/answers`, { ask: ask.id, value: { text: "changed" } });
    expect(first(await c.rb.chat(c.id)).answers[0].value.text).toBe("a bakery that opens at noon");
  });
  it("one never met goes quietly", async () => {
    const c = await chatOfTwo(), ask = first(await c.ra.chat(c.id));
    await c.ra.post(`/chats/${c.id}/answers`, { ask: ask.id, value: { hello: true } });
    const later = as(c.a, { now: () => new Date(NOON.getTime() + 8 * 86_400_000) });
    expect((await later.chat(c.id)).asks.map((one: any) => one.kind)).toEqual(["names"]);
  });
  it("names: one yes moves nothing; both and both names are there", async () => {
    const c = await chatOfTwo({ names: ["Haneul Seo", "Doyun Baek"] }), names = (await c.ra.chat(c.id)).asks[1];
    const untouched = (await c.rb.get(`/chats/${c.id}`)).text;
    await c.ra.post(`/chats/${c.id}/answers`, { ask: names.id, value: { yes: true } });
    expect((await c.rb.get(`/chats/${c.id}`)).text).toBe(untouched);
    await c.rb.post(`/chats/${c.id}/answers`, { ask: names.id, value: { yes: false } });
    expect((await c.ra.chat(c.id)).people[0].name).toBeNull();
    expect((await c.ra.post(`/chats/${c.id}/name`, { shown: true })).json.code, "between two it is never one alone").toBe("both_choose");
    const both = (await c.rb.post(`/chats/${c.id}/answers`, { ask: names.id, value: { yes: true } })).json.chat;
    expect(both.people[0].name).toBe("Haneul Seo"); expect((await c.ra.chat(c.id)).people[0].name).toBe("Doyun Baek");
  });
});

describe("WAKA's turn", () => {
  const talk = async (c: any, ra = c.ra, rb = c.rb) => { for (const r of [ra, rb, ra, rb]) await r.post(`/chats/${c.id}/messages`, say("hello there")); };
  it("suggests times only where they share a program, by day, once, and shows only what both picked", async () => {
    const outside = await chatOfTwo(); await talk(outside);
    expect((await outside.ra.chat(outside.id)).asks.map((ask: any) => ask.kind)).toEqual(["first", "names"]);
    await t.truncateAll();
    const c = await chatOfTwo({ program: true });
    const night = () => new Date("2027-03-03T14:00:00Z");
    await talk(c, as(c.a, { now: night }), as(c.b, { now: night }));
    expect((await c.ra.chat(c.id)).asks.map((ask: any) => ask.kind), "23:00 where they are").toEqual(["first"]);
    /* the morning after: opening it does nothing the other could see; the daily run asks */
    const page = [(await c.rb.get("/")).text, (await c.rb.get(`/chats/${c.id}`)).text];
    await c.ra.post(`/chats/${c.id}/read`, {}); await c.ra.chat(c.id);
    expect([(await c.rb.get("/")).text, (await c.rb.get(`/chats/${c.id}`)).text], "that I looked").toEqual(page);
    expect(await takeDueTurns(t.db as never, { now: night() })).toBe(0); expect(await takeDueTurns(t.db as never, { now: NOON })).toBe(1); expect(await takeDueTurns(t.db as never, { now: NOON })).toBe(0);
    const ask = (await c.ra.chat(c.id)).asks.at(-1);
    expect(ask).toMatchObject({ kind: "times", mine: null }); expect(ask.slots.map((slot: any) => slot.key)).toContain("saturday_day");
    await talk(c); expect((await c.ra.chat(c.id)).asks.filter((one: any) => one.kind === "times")).toHaveLength(1);
    await c.ra.post(`/chats/${c.id}/answers`, { ask: ask.id, value: { slots: ["saturday_day", "online"] } });
    const untouched = (await c.ra.get(`/chats/${c.id}`)).text;
    await c.rb.post(`/chats/${c.id}/answers`, { ask: ask.id, value: { slots: ["sunday_day"] } });
    expect((await c.ra.get(`/chats/${c.id}`)).text, "times that do not meet are not said").toBe(untouched);
    await c.rb.post(`/chats/${c.id}/answers`, { ask: ask.id, value: { later: true } });
    expect((await c.ra.get(`/chats/${c.id}`)).text).toBe(untouched);
    const both = (await c.rb.post(`/chats/${c.id}/answers`, { ask: ask.id, value: { slots: ["saturday_day", "sunday_day"] } })).json.chat;
    expect(both.plan).toEqual({ id: ask.id, state: "set", day: "2027-03-06", at: null, slot: { key: "saturday_day", text: "토요일 낮" }, place: { key: "public", text: "사람들이 오가는 곳에서" }, label: null });
    expect(JSON.stringify(both), "nothing of the rest").not.toContain("online\",\"sunday");
    expect((await t.sql`SELECT day::text FROM people_tellings WHERE lane = 'day'`).map((row) => row.day)).toEqual(["2027-03-06", "2027-03-06"]);
    /* the day itself, by either */
    const again = (await c.ra.post(`/chats/${c.id}/plan`, { plan: ask.id, did: "cannot" })).json.chat;
    expect(again.plan).toBeNull(); expect(again.asks.at(-1)).toMatchObject({ kind: "times", text: "그날은 어렵대요. 다른 때를 골라 볼까요?" });
    expect(await t.sql`SELECT 1 FROM people_tellings WHERE lane = 'day'`).toHaveLength(0);
  });
  it("a read changes nothing about when WAKA speaks: a phone that says its night there is not listened to", async () => {
    const c = await chatOfTwo({ program: true }); await t.sql`UPDATE people_chat_members SET night_from = NULL WHERE profile_id = ${c.b.profileId}`; await t.sql`UPDATE profiles SET preferred_locale = 'en-US' WHERE id = ${c.b.profileId}`;
    await talk(c); const kinds = async () => (await c.ra.chat(c.id)).asks.map((ask: any) => ask.kind), before = await kinds();
    expect((await c.rb.post(`/chats/${c.id}/read`, { night: SEOUL })).status).toBe(400); expect((await c.rb.post(`/chats/${c.id}/read`, {})).status).toBe(200);
    await c.ra.post(`/chats/${c.id}/messages`, say("still there?")); expect(await kinds()).toEqual(before); expect(await takeDueTurns(t.db as never, { now: NOON })).toBe(0);
    expect((await t.sql`SELECT night_from FROM people_chat_members WHERE profile_id = ${c.b.profileId}`)[0]!.night_from).toBeNull();
  });
  it("after a meeting: a line only they see, and again only if both", async () => {
    const c = await chatOfTwo({ program: true }); await talk(c);
    const ask = (await c.ra.chat(c.id)).asks.at(-1);
    for (const r of [c.ra, c.rb]) await r.post(`/chats/${c.id}/answers`, { ask: ask.id, value: { slots: ["online"] } });
    const met = (await c.ra.post(`/chats/${c.id}/plan`, { plan: ask.id, did: "met" })).json.chat;
    expect(met.plan.state).toBe("met");
    const [again, after] = met.asks.slice(-2);
    expect([again.kind, after.kind]).toEqual(["again", "after"]);
    const untouched = (await c.rb.get(`/chats/${c.id}`)).text;
    await c.ra.post(`/chats/${c.id}/answers`, { ask: after.id, value: { text: "she knew every bridge" } });
    await c.ra.post(`/chats/${c.id}/answers`, { ask: again.id, value: { yes: true } });
    expect((await c.rb.get(`/chats/${c.id}`)).text).toBe(untouched);
    const both = (await c.rb.post(`/chats/${c.id}/answers`, { ask: again.id, value: { yes: true } })).json.chat;
    expect(both.asks.find((one: any) => one.kind === "again").both).toBe(true); expect(JSON.stringify(both)).not.toContain("bridge");
    /* it is theirs: written again it is changed, the talk's end leaves it, and it goes when they say or with their account */
    await c.ra.post(`/chats/${c.id}/answers`, { ask: after.id, value: { text: "she knew every bridge here" } });
    expect((await c.ra.chat(c.id)).asks.find((one: any) => one.kind === "after").mine).toEqual({ text: "she knew every bridge here" });
    await c.rb.post(`/chats/${c.id}/leave`); await pass(40); await sweep();
    expect(await t.sql`SELECT 1 FROM people_chats`).toHaveLength(0);
    const [line] = (await c.ra.state()).lines; expect(line).toEqual({ id: expect.any(String), text: "she knew every bridge here", at: expect.any(String) });
    expect((await assembleProfileExport(t.db as never, c.a.profileId)).peopleOwnLines).toMatchObject([{ body: "she knew every bridge here" }]);
    expect((await c.rb.get("/")).text).not.toContain("bridge"); expect((await c.rb.del(`/lines/${line.id}`)).status).toBe(404);
    expect((await c.ra.del(`/lines/${line.id}`)).status).toBe(200); expect((await c.ra.state()).lines).toEqual([]);
  });
  it("a chance to be in one place is suggested once, and never says why these two", async () => {
    const c = await chatOfTwo({ program: true });
    const soon = { chanceFor: async () => ({ kind: "bus" as const, at: new Date(NOON.getTime() + 20 * 3_600_000), momentId: null, label: "2호차" }) };
    const ra = as(c.a, soon), rb = as(c.b, soon);
    await ra.post(`/chats/${c.id}/messages`, say("hi"));
    const ask = (await c.rb.chat(c.id)).asks.at(-1);
    expect(ask).toMatchObject({ kind: "meet", mine: null, meet: { label: "2호차", place: { key: "bus" } } });
    expect(Object.keys(ask.meet).sort()).toEqual(["at", "label", "place"]);
    for (const line of ["another line", "a line of mine"]) expect(JSON.stringify(await c.rb.chat(c.id))).not.toContain(line);
    await ra.post(`/chats/${c.id}/answers`, { ask: ask.id, value: { yes: true } });
    expect((await c.rb.chat(c.id)).plan).toBeNull();
    expect((await rb.post(`/chats/${c.id}/answers`, { ask: ask.id, value: { yes: true } })).json.chat.plan).toMatchObject({ state: "set", label: "2호차", place: { key: "bus" } });
  });
  it("never twice in a row: the database refuses it", async () => {
    const c = await chatOfTwo();
    await expect(t.sql`INSERT INTO people_asks(chat_id,kind,by_waka) VALUES (${c.id},'times',true)`).rejects.toThrow(/twice in a row/);
  });
});

describe("talking", () => {
  it("one sent twice is there once; how far I read is mine alone; the newest talk is first", async () => {
    const c = await chatOfTwo(), press = say("  first\r\nline \u202E "), ra = c.ra, rb = c.rb;
    await ra.post(`/chats/${c.id}/read`, {}); await rb.post(`/chats/${c.id}/read`, {});
    const sent = (await ra.post(`/chats/${c.id}/messages`, press)).json.message;
    expect((await ra.post(`/chats/${c.id}/messages`, press)).json.message).toEqual(sent);
    expect(sent.body).toBe("first\nline");
    const row = (await rb.state()).chats[0];
    expect(row).toMatchObject({ unread: true, last: { text: "first\nline" } }); expect(row.last.by).toBe(row.people[0].id);
    const mine = (await ra.get(`/chats/${c.id}`)).text;
    await rb.post(`/chats/${c.id}/read`, { upTo: sent.id });
    expect((await rb.state()).chats[0].unread).toBe(false);
    expect((await ra.get(`/chats/${c.id}`)).text, "that they read it is said to nobody").toBe(mine);
    await rb.post(`/chats/${c.id}/muted`, { muted: true });
    expect((await ra.get(`/chats/${c.id}`)).text).toBe(mine);
    for (let i = 0; i < 11; i += 1) expect((await ra.post(`/chats/${c.id}/messages`, say(`m${i}`))).status).toBe(201);
    expect((await ra.post(`/chats/${c.id}/messages`, say("too fast"))).status).toBe(429);
    expect((await rb.post(`/chats/${c.id}/messages`, say("x".repeat(501)))).status).toBe(400);
  });
  it("older words come by the page, and only ones that are mine to read", async () => {
    const c = await chatOfTwo(), [m] = await t.sql`SELECT id FROM people_chat_members WHERE profile_id = ${c.a.profileId}`;
    await t.sql`INSERT INTO people_messages(chat_id,member_id,request_id,body) SELECT ${c.id}, ${m!.id}, gen_random_uuid(), 'n' || n FROM generate_series(1, 70) n`;
    const page = await c.rb.chat(c.id);
    expect([page.messages.length, page.messages[0].body, page.older]).toEqual([50, "n21", true]);
    const older = (await c.rb.get(`/chats/${c.id}?before=${page.messages[0].id}`)).json.chat;
    expect([older.messages.length, older.messages[0].body, older.older]).toEqual([20, "n1", false]);
    expect((await c.rb.get(`/chats/${c.id}?before=${NOWHERE}`)).status).toBe(404);
  });

  it.each([
    ["leaving", async (c: any) => { await c.rb.post(`/chats/${c.id}/leave`); }],
    ["blocking", async (c: any) => { await c.rb.post(`/chats/${c.id}/block`, { person: (await c.rb.chat(c.id)).people[0].id }); }],
    ["reporting", async (c: any) => { await c.rb.post(`/chats/${c.id}/report`, { person: (await c.rb.chat(c.id)).people[0].id, reason: "pushing" }); }],
    ["erasing the account", async (c: any) => { await erase(c.b.profileId); }],
  ])("%s ends a talk of two for both, and the other reads the same whichever it was", async (_what, act) => {
    const c = await chatOfTwo(); await c.ra.post(`/chats/${c.id}/messages`, say("words that must go"));
    await act(c);
    const other = (await c.ra.chat(c.id)), colour = other.people[0]?.colour;
    expect(other).toEqual({ id: c.id, kind: "two", topic: null, me: expect.objectContaining({ me: true }), people: [{ id: c.id, me: false, colour, name: null, here: false }], unread: false, muted: false, over: true, mine: false, link: null, messages: [], older: false, asks: [], plan: null, back: [], canTell: true });
    expect((await c.ra.state()).chats).toHaveLength(1);
    expect((await c.rb.state()).chats ?? []).toEqual([]);
    for (const r of [c.ra, c.rb]) for (const path of ["/", `/chats/${c.id}`]) expect((await r.get(path)).text, "the words are on neither page").not.toContain("words that must go");
    expect((await c.ra.post(`/chats/${c.id}/messages`, say("anybody?"))).json.code).toBe("over");
    /* held a week where only a report can copy them, then gone */
    await sweep(); expect(await held()).toBe(1);
    await pass(8); await sweep(); expect(await held()).toBe(0); expect((await c.ra.state()).chats).toHaveLength(1);
    await c.ra.post(`/chats/${c.id}/leave`);
    expect((await c.ra.state()).chats).toEqual([]);
    await sweep(); if (_what.includes("report")) { expect(await t.sql`SELECT 1 FROM people_chats`, "a report about it waits: it stands, empty, so that nobody who was in it reads the report").toHaveLength(1); await t.sql`UPDATE people_reports SET dealt_at = now(), act = 'nothing'`; await sweep(); }
    expect(await t.sql`SELECT 1 FROM people_chats`, "nobody is left in it").toHaveLength(0);
  });

  it("a report keeps what the two said until it is dealt with, and the other never learns", async () => {
    const c = await chatOfTwo(); await c.ra.post(`/chats/${c.id}/messages`, say("send me your address")); await c.rb.post(`/chats/${c.id}/messages`, say("no"));
    await c.rb.post(`/chats/${c.id}/report`, { person: (await c.rb.chat(c.id)).people[0].id, reason: "pushing", words: "they kept asking" });
    const [report] = await t.sql`SELECT * FROM people_reports`;
    expect(report).toMatchObject({ reporter_id: c.b.profileId, reported_id: c.a.profileId, reason: "pushing", words: "they kept asking" });
    expect(report!.copy.said.map((one: any) => [one.by, one.body])).toEqual([["reported", "send me your address"], ["reporter", "no"]]);
    for (const secret of ["report", "block"]) expect((await c.ra.get("/")).text + (await c.ra.get(`/chats/${c.id}`)).text).not.toContain(secret);
    const reader = await person("The Reader");
    expect(await dealWithReport(t.db as never, reader, report!.id as string, "nothing")).toEqual({ ok: true });
    expect((await t.sql`SELECT copy, words, dealt_at FROM people_reports`)[0]).toMatchObject({ copy: null, words: null, dealt_at: expect.anything() });
    await t.sql`UPDATE people_found_sides SET created_at = now() - interval '9 days'`;
    expect(await look(c.a)).toBe("none");
  });
});

describe("nobody gets out of reach by leaving", () => {
  const heldReports = () => t.sql`SELECT reporter_id, reported_id, copy FROM people_reports`;
  it.each([["report"], ["block"]])("write abuse, leave: a %s still works on the talk that ended, by the id seen before or the one shown now", async (what) => {
    for (const now of [false, true]) {
      const c = await chatOfTwo(); await c.ra.post(`/chats/${c.id}/messages`, say("something bad"));
      const before = (await c.rb.chat(c.id)).people[0].id; await c.ra.post(`/chats/${c.id}/leave`);
      const person = now ? (await c.rb.chat(c.id)).people[0].id : before;
      expect((await c.rb.post(`/chats/${c.id}/${what}`, { person, ...(what === "report" ? { reason: "unkind" } : {}) })).status).toBe(200);
      expect(await t.sql`SELECT blocker_id, blocked_id FROM people_blocks`).toEqual([{ blocker_id: c.b.profileId, blocked_id: c.a.profileId }]);
      if (what === "report") expect((await heldReports())[0]).toMatchObject({ reported_id: c.a.profileId, copy: { said: [{ by: "reported", body: "something bad" }] } });
      await t.truncateAll();
    }
  });
  it("a block first, or going first, and a report after it: the words are in it; after a week nothing is", async () => {
    const c = await chatOfTwo(); await c.ra.post(`/chats/${c.id}/messages`, say("something bad"));
    const person = (await c.rb.chat(c.id)).people[0].id; await c.rb.post(`/chats/${c.id}/block`, { person });
    await c.ra.post(`/chats/${c.id}/leave`); await sweep();
    expect((await c.rb.post(`/chats/${c.id}/report`, { person, reason: "unkind" })).status).toBe(200); expect((await heldReports())[0]!.copy.said).toHaveLength(1);
    await pass(8); expect((await c.rb.post(`/chats/${c.id}/report`, { person, reason: "unkind" })).json.code).toBe("not_found");
    await t.truncateAll();
    const g = await group(), b = await person_("Loud One"), rb = as(b); await rb.post("/links/join", { token: g.token, as: "colour" }); await rb.post(`/chats/${g.id}/messages`, say("something bad"));
    const them = (await g.r.chat(g.id)).people[0].id; await g.r.post(`/chats/${g.id}/block`, { person: them }); await rb.post(`/chats/${g.id}/messages`, say("and worse, after"));
    expect((await g.r.post(`/chats/${g.id}/report`, { person: them, reason: "unkind" })).status).toBe(200);
    expect((await heldReports())[0]!.copy.said.map((one: any) => one.body)).toEqual(["something bad", "and worse, after"]);
    await g.r.post(`/chats/${g.id}/leave`); await rb.post(`/chats/${g.id}/messages`, say("said to nobody"));
    await g.r.post(`/chats/${g.id}/report`, { person: them, reason: "unkind" });
    expect((await t.sql`SELECT copy FROM people_reports ORDER BY created_at DESC LIMIT 1`)[0]!.copy.said, "nothing from after I went").toHaveLength(2);
  });
  it.each([["report"], ["block"]])("they left or they erased their account: a %s answers the same, and everything after it does too", async (what) => {
    const seen: unknown[] = [];
    for (const how of ["left", "erased"]) for (const by of ["before", "now"]) {
      const c = await chatOfTwo(), before = (await c.rb.chat(c.id)).people[0].id; if (how === "left") await c.ra.post(`/chats/${c.id}/leave`); else await erase(c.a.profileId);
      const press = { person: by === "now" ? (await c.rb.chat(c.id)).people[0].id : before, ...(what === "report" ? { reason: "unkind" } : {}) }, out: unknown[] = [];
      for (const path of [what, what, "leave", "read"]) { const said = await c.rb.post(`/chats/${c.id}/${path}`, path === what ? press : {}); out.push([path, said.status, said.json, (await c.rb.state()).chats, (await c.rb.get(`/chats/${c.id}`)).status]); }
      seen.push(out); await t.truncateAll();
    }
    expect(seen[0]).toEqual([[what, 200, { ok: true }, [], 404], [what, 200, { ok: true }, [], 404], ["leave", 404, expect.anything(), [], 404], ["read", 404, expect.anything(), [], 404]]);
    for (const one of seen) expect(one).toEqual(seen[0]);
  });
  it("in a group too: somebody who erased is reported and blocked as somebody who left is", async () => {
    const seen: unknown[] = [];
    for (const how of ["left", "erased"]) {
      const g = await group(), b = await person_("Somebody"), rb = as(b); await rb.post("/links/join", { token: g.token, as: "colour" }); await rb.post(`/chats/${g.id}/messages`, say("bad"));
      const them = (await g.r.chat(g.id)).people[0].id; if (how === "left") await rb.post(`/chats/${g.id}/leave`); else await erase(b.profileId);
      const out: unknown[] = []; for (const [path, body] of [["report", { person: them, reason: "unkind" }], ["block", { person: them }]] as const) { const said = await g.r.post(`/chats/${g.id}/${path}`, body); out.push([said.status, said.json]); }
      seen.push([...out, (await g.r.state()).chats.length, (await g.r.chat(g.id)).people]); await t.truncateAll();
    }
    expect(seen[1]).toEqual(seen[0]); expect((seen[0] as unknown[])[0]).toEqual([200, { ok: true }]);
  });
  it("a report too many is refused, and the block holds", async () => {
    const c = await chatOfTwo(), f = await foundTwo(undefined, { names: ["Another One", "And Another"] });
    await t.sql`INSERT INTO people_reports(reporter_id,reason) SELECT id, 'other' FROM (VALUES (${c.b.profileId}::uuid), (${f.a.profileId}::uuid)) who(id), generate_series(1, 20)`;
    expect((await c.rb.post(`/chats/${c.id}/report`, { person: (await c.rb.chat(c.id)).people[0].id, reason: "scam" })).json.code).toBe("too_many_today");
    expect((await f.ra.post(`/found/${f.fa}/report`, { reason: "scam" })).json.code).toBe("too_many_today");
    expect(await t.sql`SELECT 1 FROM people_blocks`).toHaveLength(2); expect((await c.ra.chat(c.id)).over).toBe(true); expect((await f.ra.state()).found).toEqual([]);
  });
  it("a report's words go after ninety days at the longest, and it stands empty; until then it holds what somebody erased had said", async () => {
    const c = await chatOfTwo(); await c.ra.post(`/chats/${c.id}/messages`, say("words of the erased"));
    await c.rb.post(`/chats/${c.id}/report`, { person: (await c.rb.chat(c.id)).people[0].id, reason: "unkind" });
    await erase(c.a.profileId); await erase(c.b.profileId); await sweep();
    expect(await heldReports()).toMatchObject([{ reporter_id: null, reported_id: null, copy: { said: [{ body: "words of the erased" }] } }]);
    await t.sql`UPDATE people_reports SET created_at = now() - interval '89 days'`; await sweep(); expect(await heldReports()).toHaveLength(1);
    await t.sql`UPDATE people_reports SET created_at = now() - interval '91 days'`; await sweep(); expect(await heldReports()).toMatchObject([{ copy: null }]); expect(await t.sql`SELECT 1 FROM people_reports WHERE words IS NOT NULL OR copy IS NOT NULL OR dealt_at IS NOT NULL`).toHaveLength(0);
  });
  it.each([["report", async (f: any) => f.ra.post(`/found/${f.fa}/report`, { reason: "scam" })], ["block in a group", async (f: any) => {
    const made = (await f.ra.post("/chats", { topic: "a group", as: "name" })).json; await f.rb.post("/links/join", { token: made.link.token, as: "name" }); await f.ra.post(`/chats/${made.chat.id}/block`, { person: (await f.ra.chat(made.chat.id)).people[0].id }); }]] as const)("after a %s they read the line as it was, never a later one, and not one taken away", async (_what, act) => {
    const f = await foundTwo(["as it was", "theirs"]), card = async () => (await f.rb.state()).found[0].person; const before = await card();
    await act(f); expect(await card()).toEqual(before);
    await f.ra.on("written after"); expect(await card()).toEqual({ ...before, line: null });
    await f.ra.on("as it was"); expect((await card()).line).toBeNull();
  });
});
describe("what I said, taken back", () => {
  it("a message goes from both pages and leaves no mark; only its writer can, and a report still finds it for a week", async () => {
    const c = await chatOfTwo(), at = `/chats/${c.id}`, said = (await c.ra.post(`${at}/messages`, say("words I regret"))).json.message; await c.rb.post(`${at}/messages`, say("hello"));
    expect((await c.rb.post(`${at}/messages/back`, { message: said.id })).status).toBe(404); expect((await c.rb.chat(c.id)).messages).toHaveLength(2);
    for (let i = 0; i < 2; i += 1) { const now = (await c.ra.post(`${at}/messages/back`, { message: said.id })).json.chat; expect(now.messages.map((one: any) => one.body)).toEqual(["hello"]); }
    expect(JSON.stringify([await c.rb.chat(c.id), await c.rb.state()])).not.toContain("regret");
    for (const r of [c.ra, c.rb]) expect((await r.chat(c.id)).back, "a page that holds older words is told which one to let go").toEqual([said.id]);
    const person = (await c.rb.chat(c.id)).people[0].id; await c.rb.post(`${at}/report`, { person, reason: "unkind" });
    expect(JSON.stringify((await t.sql`SELECT copy FROM people_reports`)[0]!.copy)).toContain("words I regret");
  });
  it("what was taken back is gone after a week, and the talk goes on", async () => {
    const c = await chatOfTwo(), said = (await c.ra.post(`/chats/${c.id}/messages`, say("a slip"))).json.message; await c.rb.post(`/chats/${c.id}/messages`, say("stays"));
    await c.ra.post(`/chats/${c.id}/messages/back`, { message: said.id }); await sweep(); expect(await held()).toBe(2);
    await t.sql`UPDATE people_messages SET taken_back_at = now() - interval '8 days' WHERE taken_back_at IS NOT NULL`; await sweep(); expect(await held()).toBe(1);
  });
  it("an answer comes back while nobody has met it, and not after; a day unmet, the question steps aside and says nothing of whose answer never came", async () => {
    const c = await chatOfTwo(), at = `/chats/${c.id}`, first = async (r: any) => (await r.chat(c.id)).asks.find((ask: any) => ask.kind === "first"), ask = (await first(c.ra)).id;
    await c.ra.post(`${at}/answers`, { ask, value: { text: "mine alone" } }); expect((await c.ra.post(`${at}/answers/back`, { ask })).json.chat.asks[0].mine).toBeNull(); expect((await t.sql`SELECT 1 FROM people_answers`).length).toBe(0);
    await c.ra.post(`${at}/answers`, { ask, value: { text: "again" } }); const later = as(c.b, { now: () => new Date(NOON.getTime() + 25 * 3_600_000) });
    const day = await later.chat(c.id); expect(day.asks.some((one: any) => one.kind === "first")).toBe(false); expect(JSON.stringify(day)).not.toContain("again");
    await c.rb.post(`${at}/answers`, { ask, value: { text: "theirs" } }); expect((await c.ra.post(`${at}/answers/back`, { ask })).status).toBe(404); expect((await first(c.ra)).answers).toHaveLength(1);
    expect((await later.chat(c.id)).asks.some((one: any) => one.kind === "first"), "met, it stands").toBe(true);
  });
  it("the other said something cruel and left: for a week it can still be told, and not after", async () => {
    const c = await chatOfTwo(); await c.rb.post(`/chats/${c.id}/messages`, say("something cruel")); await c.rb.post(`/chats/${c.id}/leave`, {});
    const over = await c.ra.chat(c.id); expect(over).toMatchObject({ over: true, canTell: true, messages: [], people: [{ here: false }] }); expect(JSON.stringify(over)).not.toContain("cruel");
    await pass(8); expect((await c.ra.chat(c.id)).canTell).toBe(false); await t.sql`UPDATE people_chats SET ended_at = now()`; await t.sql`UPDATE people_chat_members SET left_at = now() WHERE left_at IS NOT NULL`;
    expect((await c.ra.post(`/chats/${c.id}/report`, { person: over.people[0].id, reason: "unkind", message: null })).status).toBe(200); expect(JSON.stringify((await t.sql`SELECT copy FROM people_reports`)[0]!.copy)).toContain("something cruel");
  });
  it("a report about one message holds it, however much was said since", async () => {
    const c = await chatOfTwo(); const [seat] = await t.sql`SELECT id FROM people_chat_members WHERE profile_id = ${c.b.profileId}`, [mine] = await t.sql`SELECT id FROM people_chat_members WHERE profile_id = ${c.a.profileId}`;
    const [bad] = await t.sql`INSERT INTO people_messages(chat_id,member_id,request_id,body) VALUES (${c.id},${seat!.id},gen_random_uuid(),'the one it is about') RETURNING id`;
    await t.sql`INSERT INTO people_messages(chat_id,member_id,request_id,body) SELECT ${c.id},${mine!.id},gen_random_uuid(),'later ' || n FROM generate_series(1,130) n`;
    await c.ra.post(`/chats/${c.id}/report`, { person: seat!.id, reason: "unkind", message: bad!.id });
    const copy = (await t.sql`SELECT copy FROM people_reports`)[0]!.copy as any; expect(copy.said[0].body).toBe("the one it is about"); expect(copy.said.length).toBeLessThanOrEqual(100);
  });
});
const pass = async (days: number) => { await t.sql.unsafe(`UPDATE people_chats SET ended_at = ended_at - interval '${days} days'; UPDATE people_chat_members SET joined_at = joined_at - interval '${days} days'`); await t.sql.unsafe(`ALTER TABLE people_chat_members DISABLE TRIGGER USER; UPDATE people_chat_members SET left_at = left_at - interval '${days} days'; ALTER TABLE people_chat_members ENABLE TRIGGER USER`); };
const sweep = () => sweepPeople(t.db as never, async () => {});
const held = async () => (await t.sql`SELECT 1 FROM people_messages`).length;
const person_ = person;
const group = async (name = "The Maker") => { const m = await person(name), r = as(m), made = (await r.post("/chats", { topic: "Sunday drawing", as: "name" })).json; return { m, r, id: made.chat.id as string, token: made.link.token as string }; };

describe("a group, and its link", () => {
  async function group(as_: "name" | "colour" = "colour", name = "Jiwon Han") {
    const maker = await person(name), rm = as(maker);
    const made = await rm.post("/chats", { topic: "Sunday drawing", as: as_, night: SEOUL });
    return { maker, rm, id: made.json.chat.id as string, token: made.json.link.token as string, made: made.json };
  }
  const CLOSED = { error: "This link is not open", code: "link_closed" };

  it("says only what it is about, who asks as they chose, and that WAKA reads it", async () => {
    const g = await group("name"); await g.rm.post(`/chats/${g.id}/messages`, say("already talking"));
    const out = await as(g.maker, { signedOut: true }).post("/links/open", { token: g.token });
    expect(out.json).toEqual({ link: { topic: "Sunday drawing", by: { name: "Jiwon Han", colour: expect.any(Object) }, as: null, wakaReads: true } });
    const p = await person("Never turned it on"), r = as(p), seen = (await r.post("/links/open", { token: g.token })).json.link;
    const chat = (await r.post("/links/join", { token: g.token, as: "colour" })).json.chat;
    expect(chat.me.colour, "the colour it said").toEqual(seen.as); expect(chat.me.name).toBeNull(); expect(chat.messages).toEqual([]);
    expect(chat.people).toHaveLength(1); expect(chat.asks.map((ask: any) => ask.kind)).toEqual(["first"]);
    expect((await r.post("/links/open", { token: g.token })).json.link.chatId).toBe(g.id);
    const hidden = await group("colour", "Hidden Maker");
    expect((await r.post("/links/open", { token: hidden.token })).text).not.toContain("Hidden Maker");
    expect((await t.sql`SELECT token_hash FROM people_links`).some((row) => row.token_hash === g.token)).toBe(false);
    expect(await t.sql`SELECT profile_id, kind FROM people_tellings WHERE kind = 'joined'`).toMatchObject([{ profile_id: g.maker.profileId }]);
  });

  it("asks what its maker asks; an answer brings them in, and those who answered see each other's", async () => {
    const g = await group(), ask = g.made.chat.asks[0]; expect(ask).toMatchObject({ kind: "first", text: "Sunday drawing", mine: null });
    await g.rm.post(`/chats/${g.id}/answers`, { ask: ask.id, value: { text: "a bridge" } }); await t.sql`UPDATE people_asks SET created_at = now() - interval '6 days'`;
    const rb = as(await person()), join = (r: typeof rb, answer?: string) => r.post("/links/join", { token: g.token, as: "colour", ...(answer === undefined ? {} : { answer }) });
    const held = await join(rb, "go die"); expect(held.json.code).toBe("words_held"); expect(held.json).not.toHaveProperty("chat"); expect(await t.sql`SELECT 1 FROM people_chat_members`, "refused words let nobody in").toHaveLength(1);
    const inside = (await join(rb, "  my cat  ")).json.chat.asks[0]; expect(inside).toMatchObject({ mine: { text: "my cat" }, answers: [{ value: { text: "a bridge" } }] });
    const quiet = (await join(as(await person()))).json.chat.asks[0]; expect(quiet.mine).toBeNull(); expect(quiet, "nobody's words before one's own").not.toHaveProperty("answers");
    expect((await g.rm.chat(g.id)).asks[0].answers).toMatchObject([{ value: { text: "my cat" } }]);
  });

  it("wrong, old, turned off, renewed, full, its maker gone, and blocked are one answer", async () => {
    const p = await person(), r = as(p), closed = async (token: string, why: string) => { for (const path of ["/links/open", "/links/join"]) { const said = await r.post(path, { token, ...(path.endsWith("join") ? { as: "colour" } : {}) }); expect([said.status, said.json], `${why} ${path}`).toEqual([404, CLOSED]); } };
    await closed("x", "not one"); await closed("A".repeat(43), "wrong");
    const old = await group(); await t.sql`UPDATE people_links SET expires_at = ${NOON.toISOString()} WHERE chat_id = ${old.id}`; await closed(old.token, "old");
    const off = await group(); await off.rm.del(`/chats/${off.id}/link`); await closed(off.token, "off");
    const again = await group(), fresh = (await again.rm.post(`/chats/${again.id}/link`)).json.link.token; await closed(again.token, "renewed"); expect((await r.post("/links/open", { token: fresh })).status).toBe(200);
    const left = await group(); await as(await person()).post("/links/join", { token: left.token, as: "colour" }); await left.rm.post(`/chats/${left.id}/leave`); await closed(left.token, "its maker left");
    const mad = await group(); await t.sql`INSERT INTO people_blocks(blocker_id,blocked_id) VALUES (${mad.maker.profileId},${p.profileId})`; await closed(mad.token, "blocked");
    const full = await group(); for (let i = 0; i < 11; i += 1) expect((await as(await person()).post("/links/join", { token: full.token, as: "colour" })).status).toBe(200);
    await closed(full.token, "full"); expect((await full.rm.chat(full.id)).people).toHaveLength(11);
  });

  it("a block between a member and the maker: the link answers as if the maker had left, to the one inside too", async () => {
    const said = [];
    for (const how of ["block", "leave"]) {
      const g = await group("name"), rb = as(await person()); await rb.post("/links/join", { token: g.token, as: "colour" });
      if (how === "block") await g.rm.post(`/chats/${g.id}/block`, { person: (await g.rm.chat(g.id)).people[0].id }); else await g.rm.post(`/chats/${g.id}/leave`);
      const opened = await rb.post("/links/open", { token: g.token }), joined = await rb.post("/links/join", { token: g.token, as: "colour" }); said.push([opened.status, opened.json, joined.status, joined.json, (await rb.chat(g.id)).people]);
    }
    expect(said[0]).toEqual(said[1]); expect(said[0]![0]).toBe(404);
  });

  it("a colour cannot be worked out from ids, and the page before joining still says the one it will be", async () => {
    const g = await group(), p = await person(), r = as(p), seen = (await r.post("/links/open", { token: g.token })).json.link.as; expect((await r.post("/links/open", { token: g.token })).json.link.as).toEqual(seen);
    const key = process.env.JWT_SECRET, of = { chatId: g.id, profileId: p.profileId }; let moved = 0;
    try { for (let i = 0; i < 12; i += 1) { process.env.JWT_SECRET = `another-secret-${i}-0123456789abcdef`; if (drawColour(new Set(), of) !== seen.key) moved += 1; } } finally { process.env.JWT_SECRET = key; }
    expect(moved, "the key decides it").toBeGreaterThan(6);
    expect((await r.post("/links/join", { token: g.token, as: "colour" })).json.chat.me.colour).toEqual(seen);
  });

  it("all the colours were given and people left: somebody new still comes in, in a paler one, and nobody's is given twice", async () => {
    const g = await group();
    for (let i = 0; i < 25; i += 1) { const r = as(await person()); expect((await r.post("/links/join", { token: g.token, as: "colour" })).status, `${i}`).toBe(200); if (i < 24) await r.post(`/chats/${g.id}/leave`); }
    const given = (await t.sql`SELECT colour FROM people_chat_members`).map((row) => row.colour as string);
    expect(new Set(given).size).toBe(26); expect(given.filter((key) => key.endsWith("-pale"))).toHaveLength(2);
    expect((await g.rm.chat(g.id)).people[0].colour).toMatchObject({ shade: "pale", name: expect.stringMatching(/^옅은 .+빛$/) });
  });

  it("tries are limited, right or wrong", async () => {
    const g = await group(), r = as(await person());
    for (let i = 0; i < 30; i += 1) await r.post("/links/open", { token: "B".repeat(43) });
    expect((await r.post("/links/open", { token: g.token })).status).toBe(429); expect((await r.post("/links/join", { token: g.token, as: "colour" })).status).toBe(429);
  });

  it("two at the last place: one comes in", async () => {
    const g = await group(); for (let i = 0; i < 10; i += 1) await as(await person()).post("/links/join", { token: g.token, as: "colour" });
    const pool = many(), last = await Promise.all([await person(), await person(), await person()].map((p) => as(p, { db: pool.db }).post("/links/join", { token: g.token, as: "colour" })));
    await pool.end();
    expect(last.map((one) => one.status).sort()).toEqual([200, 404, 404]);
    expect((await t.sql`SELECT count(*)::int AS n FROM people_chat_members WHERE left_at IS NULL`)[0]!.n).toBe(12);
    await expect(t.sql`INSERT INTO people_chat_members(chat_id,profile_id,colour) VALUES (${g.id},${(await person()).profileId},'none')`).rejects.toThrow(/full/);
  });

  it("a talk of two has no link and never a third, whoever asks and however", async () => {
    const c = await chatOfTwo();
    expect((await c.ra.post(`/chats/${c.id}/link`)).status).toBe(404);
    await expect(t.sql`INSERT INTO people_links(chat_id,token_hash,expires_at) VALUES (${c.id},'x',now())`).rejects.toThrow(/people_links_group_fk/);
    await expect(t.sql`INSERT INTO people_chat_members(chat_id,profile_id,colour) VALUES (${c.id},${(await person()).profileId},'none')`).rejects.toThrow(/stays two/);
    /* a talk alone with WAKA is not one of these, so nobody can be put in it */
    const [alone] = await t.sql`INSERT INTO conversations(id,profile_id) VALUES (gen_random_uuid(),${c.a.profileId}) RETURNING id`;
    await expect(t.sql`INSERT INTO people_chat_members(chat_id,profile_id,colour) VALUES (${alone!.id},${c.b.profileId},'none')`).rejects.toThrow();
  });

  it("the first question's answers, once I gave mine; whoever left has only a colour", async () => {
    const g = await group("name"), rb = as(await person("Second One")), rc = as(await person("Third One"));
    await rb.post("/links/join", { token: g.token, as: "name" });
    const ask = (await g.rm.chat(g.id)).asks[0].id, still = as(await person("Has Not Answered"));
    await still.post("/links/join", { token: g.token, as: "colour" }); await still.post(`/chats/${g.id}/read`, {}); const before = [await still.chat(g.id), (await still.get("/")).json];
    await g.rm.post(`/chats/${g.id}/answers`, { ask, value: { text: "inkwell" } }); await rb.post(`/chats/${g.id}/answers`, { ask, value: { text: "charcoal" } });
    expect([await still.chat(g.id), (await still.get("/")).json], "two others answered: the page of who has not is as it was").toEqual(before); expect(before[0].unread).toBe(false);
    await still.post(`/chats/${g.id}/leave`);
    await rb.post(`/chats/${g.id}/messages`, say("said by the second"));
    const came = (await rc.post("/links/join", { token: g.token, as: "colour" })).json.chat;
    expect(came.asks[0].answers).toBeUndefined(); expect(JSON.stringify(came)).not.toContain("inkwell");
    const gave = (await rc.post(`/chats/${g.id}/answers`, { ask, value: { text: "pencil" } })).json.chat;
    expect(gave.asks[0].answers.map((one: any) => one.value.text).sort()).toEqual(["charcoal", "inkwell"]);
    expect((await g.rm.chat(g.id)).people.map((one: any) => one.name).sort()).toEqual([null, "Second One"].sort());
    await rb.post(`/chats/${g.id}/leave`);
    const after = await g.rm.chat(g.id);
    expect(after.messages.map((one: any) => one.body)).toEqual(["said by the second"]);
    expect(after.people.find((one: any) => one.id === after.messages[0].by)).toMatchObject({ here: false, name: null });
  });

  it("two apart in one group do not see each other; to the one blocked it reads as leaving", async () => {
    const g = await group("name"), b = await person("Blocked One"), c = await person("Third One"), rb = as(b), rc = as(c);
    await rb.post("/links/join", { token: g.token, as: "name" }); await rc.post("/links/join", { token: g.token, as: "name" });
    await g.rm.post(`/chats/${g.id}/messages`, say("from the maker, before")); await rb.post(`/chats/${g.id}/messages`, say("from the blocked, before"));
    const them = (await g.rm.chat(g.id)).people.find((one: any) => one.name === "Blocked One").id;
    await g.rm.post(`/chats/${g.id}/block`, { person: them });
    await g.rm.post(`/chats/${g.id}/messages`, say("from the maker, after")); await rb.post(`/chats/${g.id}/messages`, say("from the blocked, after"));
    const maker = await g.rm.chat(g.id), blocked = await rb.chat(g.id), third = await rc.chat(g.id);
    expect(maker.messages.map((one: any) => one.body)).toEqual(["from the maker, before", "from the maker, after"]); expect(maker.people.map((one: any) => one.name)).toEqual(["Third One"]);
    expect(blocked.messages.map((one: any) => one.body)).toEqual(["from the maker, before", "from the blocked, before", "from the blocked, after"]);
    expect(blocked.people.find((one: any) => !one.here)).toMatchObject({ name: null, here: false });
    expect(third.messages).toHaveLength(4); expect(third.people).toHaveLength(2);
    expect((await t.sql`SELECT profile_id FROM people_tellings WHERE kind = 'message' ORDER BY profile_id`).map((row) => row.profile_id)).not.toContain(undefined);
  });

  it("erasing takes a person's words out of a group, and the topic and link of one they made", async () => {
    const g = await group("name", "Erased Maker"), rb = as(await person()); await rb.post("/links/join", { token: g.token, as: "colour" });
    await g.rm.post(`/chats/${g.id}/messages`, say("the maker's own words")); await rb.post(`/chats/${g.id}/messages`, say("the other's words"));
    await erase(g.maker.profileId);
    const chat = await rb.chat(g.id);
    expect(chat).toMatchObject({ topic: null, over: false, people: [] }); expect(chat.messages.map((one: any) => one.body)).toEqual(["the other's words"]);
    expect((await rb.post("/links/open", { token: g.token })).json.code).toBe("link_closed");
  });

  it("at most three groups a day, and only the maker has the link", async () => {
    const g = await group(), rb = as(await person()); await rb.post("/links/join", { token: g.token, as: "colour" });
    expect((await rb.chat(g.id)).link).toBeNull(); expect((await rb.post(`/chats/${g.id}/link`)).status).toBe(404); expect((await rb.del(`/chats/${g.id}/link`)).status).toBe(404);
    expect((await g.rm.chat(g.id)).link.until).toBe(new Date(NOON.getTime() + 7 * 86_400_000).toISOString());
    for (const status of [201, 201, 429, 429]) { const made = await g.rm.post("/chats", { topic: "another", as: "colour" }); expect(made.status).toBe(status); if (status === 201) await g.rm.post(`/chats/${made.json.chat.id}/leave`); }
  });
});

describe("who gets nothing", () => {
  it("a stranger, somebody who left, and somebody who never turned it on: one 404, on every route of a talk", async () => {
    const c = await chatOfTwo(), chat = await c.ra.chat(c.id), stranger = as(await person());
    const maker = as(await person()), made = (await maker.post("/chats", { topic: "a group", as: "colour" })).json, was = as(await person());
    await was.post("/links/join", { token: made.link.token, as: "colour" }); await was.post(`/chats/${made.chat.id}/leave`);
    for (const [who, r, id, them, ask] of [["stranger", stranger, c.id, chat.people[0].id, chat.asks[0].id], ["left", was, made.chat.id, made.chat.me.id, made.chat.asks[0].id], ["nowhere", c.ra, NOWHERE, NOWHERE, NOWHERE]] as const)
      for (const [method, path, body] of onChat(id, them, ask).filter(([, path]) => who !== "left" || !/\/(block|report)$/.test(path))) { const said = await (r as any)[method](path, body); expect([said.status, said.json], `${who} ${method} ${path}`).toEqual([404, { error: "Not found", code: "not_found" }]); }
    for (const path of [`/found/${NOWHERE}/answer`, `/found/${c.fa}/answer`]) expect((await stranger.post(path, { answer: "yes" })).json.code).toBe("not_found");
    expect((await stranger.post(`/found/${c.fa}/report`, { reason: "other" })).json.code).toBe("not_found");
    expect((await stranger.state()).chats).toEqual([]);
    /* nothing they tried changed anything */
    expect((await c.ra.get(`/chats/${c.id}`)).json.chat).toEqual(chat);
  });
  it("an agent and a key are refused everywhere, and an agent can hold neither row", async () => {
    const c = await chatOfTwo(), chat = await c.ra.chat(c.id);
    for (const r of [as(c.a, { type: "agent" }), as(c.a, { keyScoped: true })]) for (const [method, path, body] of [["get", "/"], ["put", "/finding", { on: true, revision: 1 }], ["post", "/chats", { topic: "x", as: "name" }], ["post", "/links/join", { token: "x", as: "name" }], ["put", "/device", {}], ...onChat(c.id, chat.people[0].id, chat.asks[0].id)] as Array<[string, string, unknown?]>)
      expect((await (r as any)[method](path, body)).status, path).toBe(403);
    const agent = await person("Agent", { type: "agent" });
    await expect(t.sql`INSERT INTO people_finding(profile_id) VALUES (${agent.profileId})`).rejects.toThrow(/only a person/);
    await expect(t.sql`INSERT INTO people_chat_members(chat_id,profile_id,colour) VALUES (${(await as(c.a).post("/chats", { topic: "g", as: "colour" })).json.chat.id},${agent.profileId},'x')`).rejects.toThrow(/only a person/);
  });
  it("no answer to anybody holds a profile id, an account, an email or a private word", async () => {
    const c = await chatOfTwo(); await c.rb.post(`/chats/${c.id}/messages`, say("hi"));
    const all = (await c.ra.get("/")).text + (await c.ra.get(`/chats/${c.id}`)).text;
    for (const secret of [c.a.profileId, c.b.profileId, c.a.accountId, c.b.accountId, c.b.name, "@example.test", "Private words", "Pattern", "read_to", "readTo"]) expect(all).not.toContain(secret);
  });
});

describe("at the same moment", () => {
  it("leaving while a message is sent, and blocking while an answer is given: before it or not there", async () => {
    for (let round = 0; round < 6; round += 1) {
      const c = await chatOfTwo(), pool = many(), a = as(c.a, { db: pool.db }), b = as(c.b, { db: pool.db }), chat = await c.ra.chat(c.id);
      const [sent, gone] = await Promise.all(round % 2 ? [a.post(`/chats/${c.id}/messages`, say("are you there")), b.post(`/chats/${c.id}/leave`)] : [a.post(`/chats/${c.id}/answers`, { ask: chat.asks[0].id, value: { text: "mine" } }), b.post(`/chats/${c.id}/block`, { person: chat.me.id })]);
      await pool.end();
      expect(gone!.status).toBe(200); expect([200, 201, 404, 409]).toContain(sent!.status);
      expect((await c.ra.chat(c.id)).over).toBe(true);
      await t.truncateAll();
    }
  }, 120_000);
  it("erasing an account while the other writes and answers: each is done or not there, and nothing fails", async () => {
    const pool = many(), bad: string[] = [];
    try {
      for (let round = 0; round < 12; round += 1) {
        const c = await chatOfTwo(), a = as(c.a, { db: pool.db }), ask = (await c.ra.chat(c.id)).asks[0].id;
        const said = await Promise.allSettled([eraseAccount(c.b.accountId, { db: pool.db as never, deleteAttachmentObjects: async () => {} }), ...[0, 1, 2].map(() => a.post(`/chats/${c.id}/messages`, say("hi"))), a.post(`/chats/${c.id}/answers`, { ask, value: { text: "mine" } })]);
        for (const [at, one] of said.entries()) if (one.status === "rejected") bad.push(`${at}: ${one.reason}`); else if (at && (one.value as Awaited<ReturnType<typeof a.post>>).status >= 500) bad.push(`${at}: 500`);
        expect((await c.ra.chat(c.id)).over).toBe(true); expect(await t.sql`SELECT 1 FROM profiles WHERE id = ${c.b.profileId}`).toHaveLength(0);
        await t.truncateAll();
      }
    } finally { await pool.end(); }
    expect(bad).toEqual([]);
  }, 120_000);
  it("blocking while the last yes is given: no talk is left between them", async () => {
    for (let round = 0; round < 6; round += 1) {
      const f = await foundTwo(), pool = many(); await f.ra.post(`/found/${f.fa}/answer`, { answer: "yes" });
      const [yes, report] = await Promise.all([as(f.b, { db: pool.db }).post(`/found/${f.fb}/answer`, { answer: "yes" }), as(f.a, { db: pool.db }).post(`/found/${f.fa}/report`, { reason: "other" })]);
      await pool.end();
      expect(yes!.status).toBe(200); expect([200, 404]).toContain(report!.status);
      if (report!.status === 200) expect(await t.sql`SELECT 1 FROM people_chats WHERE ended_at IS NULL`).toHaveLength(0);
      await t.truncateAll();
    }
  }, 120_000);
});

it("half a character is not kept, in a message or an answer", async () => {
  const c = await chatOfTwo(), ask = (await c.ra.chat(c.id)).asks[0].id;
  expect((await c.ra.post(`/chats/${c.id}/messages`, say("a\ud800b🌙"))).json.message.body).toBe("ab🌙");
  expect((await c.ra.post(`/chats/${c.id}/answers`, { ask, value: { text: "a\udc00b" } })).json.chat.asks[0].mine).toEqual({ text: "ab" });
  expect((await c.ra.post(`/chats/${c.id}/messages`, say("\ud83c"))).status).toBe(400);
});

it("the window is one length for everybody", async () => {
  await foundTwo();
  expect((await t.sql`SELECT round(extract(epoch FROM closes_at - created_at) / 86400)::int AS days FROM people_found`)[0]!.days).toBe(WINDOW_DAYS);
  expect(await cohort([await person()])).toBeTruthy();
});
