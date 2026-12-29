/** WHAT IS TOLD OUTSIDE THE APP, WHAT A PERSON TAKES WITH THEM, AND WHAT NEVER LEAVES A
 * TALK (goal `people-you-share-it-with`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the sign-in and the clock, as in
 * `people.db.test.ts`, and THE SENDER: a list that records what it was given. There is
 * no provider in the app yet, so nothing real is left out. The outbox, devices, erasure,
 * sign-out, export and the counts of every other table are real SQL. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import { NOON, peopleOf, say, SEOUL } from "../../test/helpers/people.js";
import { applyReproof } from "../lib/account-reproof.js";
import { sweepPeople } from "../lib/people-found.js";
import { sendTellings, type TellingToSend } from "../lib/people-tellings.js";
import { assembleProfileExport } from "../lib/profile-export.js";

let t: TestDatabase;
beforeEach(async () => { t ??= await createTestDatabase(); await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });
const { person, as, foundTwo, chatOfTwo } = peopleOf(() => t);

/** The clock of these is the database's own day at a Seoul hour, since what was written lately is read from it. */
const today = async (hour: number) => { const [row] = await t.sql`SELECT now() AS now`; const day = new Date(row!.now as string); day.setUTCHours(hour - 9, 0, 0, 0); return day; };
const phone = async (r: ReturnType<typeof as>, token = `token-${randomUUID()}`) => { const installation = randomUUID(); expect((await r.put("/device", { installation, platform: "ios", token, night: SEOUL })).status).toBe(200); return { installation, token }; };
async function send(now: Date, outcome: "sent" | "dead" | "failed" = "sent") { const out: TellingToSend[] = []; const result = await sendTellings(t.db as never, { send: async (one) => { out.push(one); return outcome; } }, now); return { out, result }; }
const quiet = async () => { await t.sql`DELETE FROM people_tellings`; };

describe("the outbox", () => {
  it("ten messages are one notice, in one fixed sentence, by day; a read one is none", async () => {
    const c = await chatOfTwo(); await phone(c.rb); await quiet();
    for (let i = 0; i < 10; i += 1) await c.ra.post(`/chats/${c.id}/messages`, say(`secret ${i}`));
    expect(await t.sql`SELECT 1 FROM people_tellings`).toHaveLength(1);
    const { out } = await send(await today(12));
    expect(out).toEqual([{ platform: "ios", token: expect.any(String), text: "새 메시지가 왔어요.", chatId: c.id }]);
    expect((await send(await today(12))).out, "once").toEqual([]);
    /* Twelve a minute is the most one person may write; these ten were an hour ago. */
    await t.sql`UPDATE people_messages SET created_at = created_at - interval '1 hour'`;
    /* The noon given to the sender is not the database's own hour: say it was sent now. */
    await t.sql`UPDATE people_tellings SET sent_at = now()`;
    await c.ra.post(`/chats/${c.id}/messages`, say("while the first is unread")); expect((await send(await today(12))).out, "and quiet until it is read").toEqual([]);
    await t.sql`UPDATE people_tellings SET sent_at = now() - interval '7 hours'`;
    await c.ra.post(`/chats/${c.id}/messages`, say("hours later, still unread")); expect((await send(await today(12))).out).toHaveLength(1);
    await c.rb.post(`/chats/${c.id}/read`, {}); await c.ra.post(`/chats/${c.id}/messages`, say("new")); expect((await send(await today(12))).out).toHaveLength(1);
    await c.rb.post(`/chats/${c.id}/read`, {}); await c.ra.post(`/chats/${c.id}/messages`, say("read first")); await c.rb.post(`/chats/${c.id}/read`, {});
    expect((await send(await today(12))).out).toEqual([]);
  });

  it("a one-sided yes, answer, name or time writes nothing at all", async () => {
    const f = await foundTwo(undefined, { program: true }); await f.ra.post(`/found/${f.fa}/answer`, { answer: "yes" });
    expect(await t.sql`SELECT 1 FROM people_tellings`).toHaveLength(0);
    const chat = (await f.rb.post(`/found/${f.fb}/answer`, { answer: "yes" })).json.chat; await phone(f.ra);
    expect((await send(await today(12))).out.map((one) => one.text)).toEqual(["둘 다 좋대요. 첫 질문이 기다려요."]);
    await quiet();
    await f.ra.post(`/chats/${chat.id}/answers`, { ask: chat.asks[0].id, value: { text: "mine" } }); expect(await t.sql`SELECT 1 FROM people_tellings`).toHaveLength(0);
    await f.rb.post(`/chats/${chat.id}/answers`, { ask: chat.asks[0].id, value: { text: "theirs" } });
    expect(await t.sql`SELECT profile_id, kind FROM people_tellings`).toEqual([{ profile_id: f.a.profileId, kind: "answered" }]);
  });

  it("is held at night, but for a message to somebody who wrote in the last hour", async () => {
    const c = await chatOfTwo(); await phone(c.ra); await phone(c.rb); await quiet();
    await c.ra.post(`/chats/${c.id}/messages`, say("good night"));
    expect((await send(await today(23))).result).toMatchObject({ sent: 0, held: 1 }); expect((await send(await today(8))).out).toEqual([]);
    const night = await today(23);
    await c.rb.post(`/chats/${c.id}/messages`, say("still here")); await c.ra.post(`/chats/${c.id}/messages`, say("me too"));
    await t.sql`UPDATE people_messages SET created_at = ${new Date(night.getTime() - 30 * 60_000).toISOString()}`;
    await t.sql`UPDATE people_tellings SET taken_at = NULL`;
    expect((await send(night)).out).toHaveLength(1);
    await t.sql`UPDATE people_tellings SET sent_at = NULL, taken_at = NULL`; await t.sql`UPDATE people_messages SET created_at = ${new Date(night.getTime() - 61 * 60_000).toISOString()}`;
    expect((await send(night)).out).toEqual([]);
  });

  it("nobody who muted it, left, was blocked or erased is told", async () => {
    const maker = await person(), rm = as(maker), made = (await rm.post("/chats", { topic: "a group", as: "colour" })).json, crowd = [];
    for (let i = 0; i < 4; i += 1) { const p = await person(), r = as(p); await r.post("/links/join", { token: made.link.token, as: "colour" }); await phone(r); crowd.push({ p, r, me: (await r.chat(made.chat.id)).me.id }); }
    await quiet(); const [muted, left, blocked, stays] = crowd as [any, any, any, any], id = made.chat.id;
    await rm.post(`/chats/${id}/messages`, say("to all")); expect(await t.sql`SELECT 1 FROM people_tellings`).toHaveLength(4);
    await muted.r.post(`/chats/${id}/muted`, { muted: true }); await left.r.post(`/chats/${id}/leave`); await rm.post(`/chats/${id}/block`, { person: blocked.me });
    const { out } = await send(await today(12)); expect(out).toHaveLength(1);
    expect((await t.sql`SELECT profile_id FROM people_devices WHERE token = ${out[0]!.token}`)[0]!.profile_id).toBe(stays.p.profileId);
    await quiet(); await rm.post(`/chats/${id}/messages`, say("again")); expect((await t.sql`SELECT profile_id FROM people_tellings`).map((row) => row.profile_id)).toEqual([stays.p.profileId]);
  });

  it("the day itself, that morning and not before", async () => {
    const c = await chatOfTwo(); await phone(c.ra); await quiet(); const day = (await today(12)).toISOString().slice(0, 10);
    await t.sql`INSERT INTO people_asks(chat_id,kind,met_at,outcome) VALUES (${c.id},'times',now(),${JSON.stringify({ slot: "online", place: "online", day })}::text::jsonb)`;
    await t.sql`INSERT INTO people_tellings(profile_id,chat_id,lane,kind,day) VALUES (${c.a.profileId},${c.id},'day','today',${day})`;
    const noon = await today(12), before = new Date(noon.getTime() - 86_400_000);
    expect((await send(before)).out).toEqual([]); expect((await send(await today(8))).out).toEqual([]);
    expect((await send(noon)).out.map((one) => one.text)).toEqual(["오늘 만나는 날이에요."]);
    await t.sql`UPDATE people_tellings SET sent_at = NULL, taken_at = NULL`; expect((await send(new Date(noon.getTime() + 86_400_000))).result.dropped).toBe(1);
  });

  it("one that failed is tried again later, and two passes at once send it once", async () => {
    const c = await chatOfTwo(); await phone(c.ra); const noon = await today(12);
    expect((await send(noon, "failed")).result.held).toBe(1); expect((await send(noon)).out, "taken a moment ago").toEqual([]);
    const later = new Date(noon.getTime() + 11 * 60_000), both = await Promise.all([send(later), send(later)]);
    expect(both.flatMap((one) => one.out)).toHaveLength(1);
  });
});

describe("devices", () => {
  it("one row an installation, for whoever is signed in there; gone on sign-out, when the provider says so, and with the account", async () => {
    const a = await person(), b = await person(), ra = as(a), one = await phone(ra), rows = () => t.sql`SELECT profile_id, token FROM people_devices`;
    await ra.put("/device", { installation: one.installation, platform: "ios", token: "a newer token", night: SEOUL }); expect(await rows()).toEqual([{ profile_id: a.profileId, token: "a newer token" }]);
    await as(b).put("/device", { installation: one.installation, platform: "ios", token: "a newer token", night: SEOUL }); expect(await rows()).toMatchObject([{ profile_id: b.profileId }]);
    await ra.del("/device", { installation: one.installation }); expect(await rows(), "not theirs to remove").toHaveLength(1);
    await t.sql`DELETE FROM sessions WHERE id = ${b.sessionId}`; expect(await rows(), "signed out").toHaveLength(0);
    const c = await chatOfTwo(); await phone(c.ra); expect((await send(await today(12), "dead")).out).toHaveLength(1); expect(await rows()).toHaveLength(0);
    await phone(c.ra); await t.sql`DELETE FROM profiles WHERE id = ${c.a.profileId}`.catch(async () => { await t.sql`DELETE FROM top_of_mind_entry_signals`; await t.sql`DELETE FROM profiles WHERE id = ${c.a.profileId}`; }); expect(await rows()).toHaveLength(0);
  });
});

describe("what is theirs, and what stays", () => {
  /** How many rows, and what they hold, in every table that is not this feature's own. */
  const elsewhere = async () => { const names = (await t.sql`SELECT table_name AS n FROM information_schema.tables WHERE table_schema = ${t.schemaName} AND table_name NOT LIKE 'people\\_%' ORDER BY 1`).map((row) => row.n as string), out: Record<string, string> = {};
    for (const name of names) out[name] = (await t.sql.unsafe(`SELECT count(*) || ':' || coalesce(md5(string_agg(x::text, '|' ORDER BY x::text)), '') AS v FROM "${name}" x`))[0]!.v as string; return out; };

  it("a whole talk, from the first yes to meeting again, leaves every other table byte for byte as it was", async () => {
    const f = await foundTwo(undefined, { program: true }), before = await elsewhere();
    expect(Object.keys(before)).toEqual(expect.arrayContaining(["signals", "signal_evidence", "inspirations", "top_of_mind_entries", "principles", "background_jobs", "conversations", "conversation_messages", "generation_revisions"]));
    await f.ra.post(`/found/${f.fa}/answer`, { answer: "yes" }); const id = (await f.rb.post(`/found/${f.fb}/answer`, { answer: "yes" })).json.chat.id;
    for (const r of [f.ra, f.rb, f.ra, f.rb]) await r.post(`/chats/${id}/messages`, say("I want to open a small bakery by the river"));
    const answer = async (kind: string, value: unknown) => { for (const r of [f.ra, f.rb]) { const ask = (await r.chat(id)).asks.find((one: any) => one.kind === kind); expect(ask, kind).toBeDefined(); expect((await r.post(`/chats/${id}/answers`, { ask: ask.id, value })).status).toBe(200); } };
    await answer("first", { text: "a bakery" }); await answer("times", { slots: ["online"] });
    await f.ra.post(`/chats/${id}/plan`, { plan: (await f.ra.chat(id)).plan.id, did: "met" }); await answer("after", { text: "stayed with me" }); await answer("again", { yes: true });
    await f.rb.post(`/chats/${id}/read`, {}); await f.rb.post(`/chats/${id}/report`, { person: (await f.rb.chat(id)).people[0].id, reason: "other" });
    expect(await elsewhere()).toEqual(before);
  });

  it("the export holds their own words and choices, and nothing of anybody else", async () => {
    const c = await chatOfTwo({ names: ["Haneul Seo", "Doyun Baek"] }), chat = await c.ra.chat(c.id); await phone(c.ra, "a-device-token");
    await c.ra.post(`/chats/${c.id}/messages`, say("written by me")); await c.rb.post(`/chats/${c.id}/messages`, say("written by the other"));
    await c.ra.post(`/chats/${c.id}/answers`, { ask: chat.asks[0].id, value: { text: "my answer" } }); await c.rb.post(`/chats/${c.id}/answers`, { ask: chat.asks[0].id, value: { text: "their answer" } });
    await c.ra.post("/chats", { topic: "my own topic", as: "colour" });
    await c.rb.post(`/chats/${c.id}/answers`, { ask: chat.asks[1].id, value: { yes: true } });
    const file = await assembleProfileExport(t.db as never, c.a.profileId), text = JSON.stringify(file);
    expect(file.peopleFinding).toMatchObject([{ enabled: true, line: "a line of mine" }]); expect(file.peopleFound).toMatchObject([{ answer: "yes" }]); expect(file.peopleMessages).toMatchObject([{ body: "written by me" }]);
    expect(file.peopleAnswers).toMatchObject([{ asked: "first", value: { text: "my answer" } }]); expect(file.peopleChats.map((one) => one.topicIWrote)).toEqual([null, "my own topic"]); expect(file.peopleDevices).toMatchObject([{ platform: "ios" }]);
    for (const secret of ["written by the other", "their answer", "another line", "Doyun Baek", c.b.profileId, "a-device-token", chat.people[0].id]) expect(text, secret).not.toContain(secret);
    await c.ra.post(`/chats/${c.id}/report`, { person: chat.people[0].id, reason: "unkind", words: "my words about it" });
    const after = await assembleProfileExport(t.db as never, c.a.profileId); expect(after.peopleReports).toMatchObject([{ reason: "unkind", words: "my words about it" }]); expect(after.peopleBlocks).toHaveLength(1); expect(JSON.stringify(after)).not.toContain("written by the other");
  });

  it("an address proven by somebody else: finding is off, and every talk is left as leaving leaves it", async () => {
    const c = await chatOfTwo(); await phone(c.rb);
    await t.db.transaction(async (tx) => { await applyReproof(tx as never, c.b.accountId, { passwordHash: "never proven", emailVerifiedAt: null }); });
    expect((await c.ra.chat(c.id)).over).toBe(true); expect(await t.sql`SELECT 1 FROM people_finding WHERE profile_id = ${c.b.profileId}`).toHaveLength(0); expect(await t.sql`SELECT 1 FROM people_devices`).toHaveLength(0);
  });

  it("the daily run lets go of what has passed and asks for a look for whoever is due", async () => {
    const f = await foundTwo(), due: string[] = []; const run = () => sweepPeople(t.db as never, async (id) => { due.push(id); });
    await t.sql`UPDATE people_finding SET last_pass_at = NULL`;
    expect(await run()).toEqual({ queued: 0, gone: 0 });
    await t.sql`UPDATE people_found SET closes_at = now() - interval '1 minute'`; await t.sql`UPDATE people_found_sides SET created_at = now() - interval '8 days'`;
    expect(await run()).toEqual({ queued: 2, gone: 1 }); expect(due.sort()).toEqual([f.a.profileId, f.b.profileId].sort());
    expect(NOON.getTime()).toBeGreaterThan(0);
  });
});
