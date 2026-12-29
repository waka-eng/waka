/** NOTHING HELD IS EVER SAVED, SEEN OR TOLD, at every door where people write to people.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the sign-in, as `people.db.test.ts` does. The
 * routes, the lists, the table and what waits for a phone are real; people are invented. */
import { afterAll, beforeEach, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import { peopleOf, say } from "../../test/helpers/people.js";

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
  const theirs = await c.rb.get(`/chats/${c.id}`); expect(theirs.json.chat.messages.at(-1).body).toBe("요즘 죽고 싶어"); for (const one of [theirs, await c.ra.get(`/chats/${c.id}`), await c.rb.get("/")]) expect(one.text).not.toMatch(/"help"|109/);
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
