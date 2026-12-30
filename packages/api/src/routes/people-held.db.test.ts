/** NOTHING HELD IS EVER SAVED, SEEN OR TOLD, at every door where people write to people.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the sign-in, as `people.db.test.ts` does. The
 * routes, the lists, the table and what waits for a phone are real; people are invented. */
import { afterAll, beforeEach, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import { NOON, peopleOf, say } from "../../test/helpers/people.js";
import { takeDueTurns } from "../lib/people-answers.js";

let t: TestDatabase;
beforeEach(async () => { t ??= await createTestDatabase(); await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });
const { person, as, chatOfTwo } = peopleOf(() => t);
const HELD = { code: "words_held", say: "이 말은 보낼 수 없어요. 바꿔서 다시 보내 주세요." }, LINK = { code: "link_held", say: "링크는 답장을 받은 다음부터 보낼 수 있어요." };

it("a held message is not saved, the other's page and phone are as they were, and the changed one goes", async () => {
  const c = await chatOfTwo(), before = [(await c.rb.get(`/chats/${c.id}`)).text, (await c.rb.get("/")).text]; await t.sql`DELETE FROM people_tellings`;
  const message = say("나가 죽어"), said = await c.ra.post(`/chats/${c.id}/messages`, message);
  expect(said.status).toBe(400); expect(said.json).toMatchObject(HELD); expect(said.text).not.toContain("죽어");
  expect([(await c.rb.get(`/chats/${c.id}`)).text, (await c.rb.get("/")).text]).toEqual(before); expect(await t.sql`SELECT 1 FROM people_messages`).toHaveLength(0); expect(await t.sql`SELECT 1 FROM people_tellings`).toHaveLength(0);
  /* The same press, with other words. */
  expect((await c.ra.post(`/chats/${c.id}/messages`, { ...message, body: "나 가죽 어때?" })).status).toBe(201);
});
it("pain is sent as any other, and only the writer is shown where help is, there and then", async () => {
  const c = await chatOfTwo(), message = say("요즘 죽고 싶어"), said = await c.ra.post(`/chats/${c.id}/messages`, message);
  expect(said.status).toBe(201); expect(said.json.help).toMatch(/109.*119/); expect((await c.ra.post(`/chats/${c.id}/messages`, message)).json, "asked again after a lost answer").toEqual(said.json);
  const theirs = await c.rb.get(`/chats/${c.id}`); expect(theirs.json.chat.messages.at(-1).body).toBe("요즘 죽고 싶어"); for (const one of [theirs, await c.ra.get(`/chats/${c.id}`), await c.rb.get("/")]) expect(one.text).not.toMatch(/"help"|109에/);
  expect((await c.ra.post(`/chats/${c.id}/messages`, say("hello"))).json.help).toBeUndefined();
});
it("hate beside pain is not sent, and the refusal carries where help is; so does any other refusal of somebody in pain", async () => {
  const c = await chatOfTwo(), both = "나가 죽어. 나도 죽고 싶다", ask = (await c.ra.chat(c.id)).asks.find((one: any) => one.kind === "first").id;
  for (const said of [await c.ra.post(`/chats/${c.id}/messages`, say(both)), await c.ra.post(`/chats/${c.id}/answers`, { ask, value: { text: both } }), await c.ra.post("/chats", { topic: both, as: "colour" }), await c.ra.on(both)]) { expect(said.status).toBe(400); expect(said.json).toMatchObject({ ...HELD, help: expect.stringMatching(/109.*119/) }); }
  for (const table of ["people_messages", "people_answers"]) expect(await t.sql.unsafe(`SELECT 1 FROM ${table}`), table).toHaveLength(0);
  for (const r of [c.ra, c.rb]) for (const one of [await r.get(`/chats/${c.id}`), await r.get("/")]) expect(one.text).not.toMatch(/"help"|109에/);
  await c.rb.post(`/chats/${c.id}/leave`); expect((await c.ra.post(`/chats/${c.id}/messages`, say("죽고 싶어"))).json).toMatchObject({ code: "over", help: expect.stringContaining("109") });
  expect((await c.ra.post(`/chats/${c.id}/messages`, say("hello"))).json.help).toBeUndefined();
});
it("a link waits until the other has written", async () => {
  const c = await chatOfTwo(), link = "여기 봐 https://example.test"; expect((await c.ra.post(`/chats/${c.id}/messages`, say(link))).json).toMatchObject(LINK);
  await c.ra.post(`/chats/${c.id}/messages`, say("hello")); expect((await c.ra.post(`/chats/${c.id}/messages`, say(link))).json).toMatchObject(LINK);
  await c.rb.post(`/chats/${c.id}/messages`, say("hi")); expect((await c.ra.post(`/chats/${c.id}/messages`, say(link))).status).toBe(201);
});
it("answers, the line others see and what a group is about are read too; a line of one's own is not held", async () => {
  const c = await chatOfTwo(), ask = (await c.ra.chat(c.id)).asks.find((one: any) => one.kind === "first").id;
  for (const [text, held] of [["kill yourself", HELD], ["www.example.test", LINK]] as const) expect((await c.ra.post(`/chats/${c.id}/answers`, { ask, value: { text } })).json).toMatchObject(held);
  expect(await t.sql`SELECT 1 FROM people_answers`).toHaveLength(0);
  const pain = await c.ra.post(`/chats/${c.id}/answers`, { ask, value: { text: "I want to die" } }); expect(pain.status).toBe(200); expect(pain.json.help).toContain("109"); expect((await c.rb.get(`/chats/${c.id}`)).text).not.toContain("help");
  const [after] = await t.sql`INSERT INTO people_asks (chat_id, kind) VALUES (${c.id}, 'after') RETURNING id`; expect((await c.ra.post(`/chats/${c.id}/answers`, { ask: after!.id, value: { text: "he wrote kill yourself, www.example.test" } })).status).toBe(200);
  const p = await person(), r = as(p); for (const [line, held] of [["맘충 사절", HELD], ["example.com 으로 와", LINK]] as const) expect((await r.on(line)).json).toMatchObject(held);
  expect((await r.state()).finding).toMatchObject({ on: false, line: null }); expect((await r.on("내 맘 충분히 알 사람")).json.finding.line).toBe("내 맘 충분히 알 사람");
  for (const [topic, held] of [["go die", HELD], ["example.com", LINK]] as const) expect((await r.post("/chats", { topic, as: "colour" })).json).toMatchObject(held);
  expect(await t.sql`SELECT 1 FROM people_chats WHERE maker_id = ${p.profileId}`).toHaveLength(0); expect((await r.post("/chats", { topic: "go die hard fans", as: "colour" })).status).toBe(201);
});
it("a name with a held word in it is a colour to everybody, on the link too; and a stranger learns nothing by trying words", async () => {
  const maker = await person("맘충"), rm = as(maker), made = (await rm.post("/chats", { topic: "a walk", as: "name" })).json, other = as(await person());
  expect((await other.post("/links/open", { token: made.link.token })).json.link.by).toMatchObject({ name: null, colour: { key: expect.any(String) } }); await other.post("/links/join", { token: made.link.token, as: "colour" });
  expect((await other.chat(made.chat.id)).people.map((one: any) => one.name)).toEqual([null]); expect((await rm.chat(made.chat.id)).me.name, "they see what others see").toBeNull();
  expect((await as(await person()).post(`/chats/${made.chat.id}/messages`, say("kill yourself"))).json).toEqual({ error: "Not found", code: "not_found" });
});
it("what is reported may be quoted", async () => {
  const c = await chatOfTwo(), them = (await c.ra.chat(c.id)).people[0].id; expect((await c.ra.post(`/chats/${c.id}/report`, { person: them, reason: "other", words: "they wrote kill yourself" })).status).toBe(200);
});
it("after somebody writes of dying WAKA suggests nothing for a day, and the other's page is that of a talk where it had nothing to say", async () => {
  const chance = { chanceFor: async () => ({ kind: "bus" as const, at: new Date(NOON.getTime() + 20 * 3_600_000), momentId: null, label: "2호차" }) };
  /* Where the pain is: a message; an answer nobody else may read yet; a line only its writer ever sees. */
  for (const where of ["message", "answer", "after"] as const) {
    await t.truncateAll();
    const c = await chatOfTwo({ program: true }), ra = as(c.a, chance), rb = as(c.b, chance), first = (await ra.chat(c.id)).asks[0].id;
    const wrote = "요즘 죽고 싶어", kinds = async (r: typeof ra) => (await r.chat(c.id)).asks.map((one: any) => one.kind);
    if (where === "message") expect((await ra.post(`/chats/${c.id}/messages`, say(wrote))).json.help).toContain("109");
    if (where === "answer") await ra.post(`/chats/${c.id}/answers`, { ask: first, value: { text: wrote } });
    if (where === "after") { const [after] = await t.sql`INSERT INTO people_asks (chat_id, kind) VALUES (${c.id}, 'after') RETURNING id`; await ra.post(`/chats/${c.id}/answers`, { ask: after!.id, value: { text: wrote } }); }
    for (let n = 0; n < 2; n += 1) { await rb.post(`/chats/${c.id}/messages`, say(`hello ${n}`)); await ra.post(`/chats/${c.id}/messages`, say(`and you ${n}`)); }
    await rb.post(`/chats/${c.id}/read`, {});
    expect(await kinds(rb), where).toEqual(await kinds(ra)); expect(await kinds(rb), where).not.toContain("meet"); expect(await kinds(rb), where).not.toContain("times");
    /* Nothing marks it: no row says WAKA held back, and the other's page has no trace. */
    expect((await t.sql`SELECT last_waka_at IS NOT NULL AND last_waka_at >= last_person_at AS used FROM people_chats WHERE id = ${c.id}`)[0]!.used).toBe(false);
    const page = (await rb.get(`/chats/${c.id}`)).text; expect(page).not.toMatch(/"help"|109에|pain|aside/); if (where !== "message") expect(page).not.toContain("죽고");
    /* A talk with no pain in it where WAKA simply had no turn: the same page, but for who they are. */
    const shape = (view: any) => JSON.stringify({ keys: Object.keys(view).sort(), asks: view.asks.map((one: any) => Object.keys(one).sort()), plan: view.plan, unread: view.unread });
    const seen = shape((await rb.chat(c.id))), at = where;
    /* The day after, it is an ordinary talk again. */
    await t.sql`UPDATE people_messages SET created_at = created_at - interval '25 hours'`; await t.sql`UPDATE people_answers SET answered_at = answered_at - interval '25 hours'`;
    await t.sql`UPDATE people_own_lines SET created_at = created_at - interval '25 hours'`; await takeDueTurns(t.db as never, { now: NOON, ...chance }); expect(await kinds(rb), `${at}, a day later`).toContain("meet");
    await t.truncateAll(); const quiet = await chatOfTwo({ program: true }), qa = as(quiet.a), qb = as(quiet.b);
    if (at === "answer") await qa.post(`/chats/${quiet.id}/answers`, { ask: (await qa.chat(quiet.id)).asks[0].id, value: { text: "an ordinary line" } });
    if (at === "after") await t.sql`INSERT INTO people_asks (chat_id, kind) VALUES (${quiet.id}, 'after')`;
    await qa.post(`/chats/${quiet.id}/messages`, say("hello")); await qb.post(`/chats/${quiet.id}/read`, {}); expect(shape(await qb.chat(quiet.id)), at).toBe(seen);
  }
});
it("an ordinary talk in the same place is suggested a meeting at once", async () => {
  const c = await chatOfTwo({ program: true }), chance = { chanceFor: async () => ({ kind: "bus" as const, at: new Date(NOON.getTime() + 20 * 3_600_000), momentId: null }) };
  await as(c.a, chance).post(`/chats/${c.id}/messages`, say("배고파 죽겠다")); expect((await c.rb.chat(c.id)).asks.at(-1).kind).toBe("meet");
});
