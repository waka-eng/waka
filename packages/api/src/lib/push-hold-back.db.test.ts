/** WHO A PROGRAM'S NOTICE IS NOT SENT TO, AND WHAT THE ADMIN SEES OF THAT (`push-notifications.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the sign-in, the clock, and THE PROVIDERS: a `PushSender` that records
 * what it was given and answers what it is told to (`push-sender.test.ts` holds how each is
 * asked). Who has a phone, whose night it is, who is let alone, what is counted, written and
 * deleted are real SQL. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import { peopleOf, SEOUL } from "../../test/helpers/people.js";
import { createPushDeviceRoutes } from "../routes/push-devices.js";
import { previewAdminPushAudience, readAdminPushOverview, sendAdminPush, sendAdminSelfTestPush } from "./push-notifications.js";
import type { PushDeliveryOutcome, PushMessage, PushSender } from "./push-sender.js";

let t: TestDatabase;
beforeEach(async () => { t ??= await createTestDatabase(); await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });
const { person } = peopleOf(() => t);
type Somebody = Awaited<ReturnType<typeof person>>;

/** The database's own day at a Seoul hour: what they wrote lately is read by its clock. */
const seoul = async (hour: number) => { const [row] = await t.sql`SELECT now() AS now`; const day = new Date(row!.now as string); day.setUTCHours(hour - 9, 0, 0, 0); return day; };
const phone = async (p: Somebody, more: { night?: number | null; platform?: string } = {}) => {
  const token = `token-${randomUUID()}`;
  await t.sql`INSERT INTO push_devices (installation_id, profile_id, session_id, platform, token, night_from) VALUES (${randomUUID()}, ${p.profileId}, ${p.sessionId}, ${more.platform ?? "ios"}, ${token}, ${more.night === undefined ? SEOUL : more.night})`;
  return token;
};
const people = async (many: number, more: Parameters<typeof phone>[1] = {}) => { const out: Array<Somebody & { token: string }> = []; for (let i = 0; i < many; i += 1) { const p = await person(); out.push({ ...p, token: await phone(p, more) }); } return out; };
const program = async (of: Somebody[]) => {
  const [group] = await t.sql`INSERT INTO groups (name, join_code, created_by_profile_id, kind, timezone) VALUES ('Invented', ${randomUUID().slice(0, 12)}, ${of[0]!.profileId}, 'cohort', 'Asia/Seoul') RETURNING id`;
  for (const p of of) await t.sql`INSERT INTO group_members (group_id, profile_id) VALUES (${group!.id}, ${p.profileId})`;
  return group!.id as string;
};
const wrote = (p: Somebody, text: string, tender: boolean | null = null, ago = 0) => t.sql`INSERT INTO inspirations (profile_id, text, source, tender, created_at) VALUES (${p.profileId}, ${text}, 'app', ${tender}, now() - ${ago} * interval '1 minute')`;

function provider(answer: (one: PushMessage) => PushDeliveryOutcome | Promise<PushDeliveryOutcome> = () => "sent") {
  const out: PushMessage[] = [];
  const sender: PushSender = {
    status: () => ({ ios: { configured: true, sandbox: false, bundleId: "im.waka.app" }, android: { configured: false } }),
    sendBatch: async (messages) => { out.push(...messages); return Promise.all(messages.map(async (one) => ({ token: one.token, platform: one.platform, outcome: await answer(one) }))); },
  };
  return { out, sender };
}
const WORDS = { title: "An invented visit", body: "It starts at two." };
const send = (groupIds: string[], now: Date, sender: PushSender, requestId: string = randomUUID()) =>
  sendAdminPush(t.db as never, { requestId, audience: "cohorts", groupIds, title: `${WORDS.title} ${requestId.slice(0, 8)}`, body: WORDS.body, sentByProfileId: null as never }, { cohortsOn: true, sender, now, atLeastMs: 0 });
const preview = (groupIds: string[], now: Date) => previewAdminPushAudience(t.db as never, { audience: "cohorts", groupIds }, { cohortsOn: true, now });
const overview = async (p: Somebody) => readAdminPushOverview(t.db as never, p.profileId, { cohortsOn: true, sender: provider().sender });

it("somebody in danger, or on a calm day, is let alone, and the admin is not told that anybody is", async () => {
  const all = await people(7), group = await program(all), noon = await seoul(12);
  const before = await preview([group], noon);
  /* of danger, and then something ordinary: only home's own two days hold this one back */
  await wrote(all[0]!, "나 진짜 죽고 싶어", null, 30); await wrote(all[0]!, "rain on the roof", false);
  await wrote(all[1]!, "an invented loss", true);
  await wrote(all[2]!, "rain on the roof", false);
  expect(await preview([group], noon), "the two changed what an admin sees").toEqual(before);
  expect(before).toMatchObject({ targetedProfiles: 7, targetedDevices: 7, notSentNow: null });
  const { out, sender } = provider(), { send: record } = await send([group], noon, sender);
  expect(out.map((one) => one.token).sort()).toEqual(all.slice(2).map((one) => one.token).sort());
  expect(record).toMatchObject({ state: "sent", targetedProfiles: 7, targetedDevices: 7, notSentNow: null });
  /* and none of it is kept: a count this small is not written down */
  expect((await t.sql`SELECT skipped_quiet FROM admin_push_sends`)[0]!.skipped_quiet).toBe(0);
});

it("the night and an hour nobody knows are counted, from five people on; a hard day that comes between two looks changes nothing", async () => {
  const awake = await people(6), asleep = await people(4, { night: 6 * 60 }), unknown = await people(1, { night: null });
  const group = await program([...awake, ...asleep, ...unknown]), at = await seoul(16), before = await preview([group], at), first = await send([group], at, provider().sender);
  expect(before).toMatchObject({ targetedProfiles: 11, notSentNow: 5 });
  await wrote(awake[0]!, "an invented loss", true);
  expect(await preview([group], at), "six were not told where five had been").toEqual(before);
  const { out, sender } = provider(), { send: record } = await send([group], at, sender), of = ({ id: _id, requestId: _r, title: _t, createdAt: _c, ...said }: typeof record) => said;
  expect(out.map((one) => one.token).sort()).toEqual(awake.slice(1).map((one) => one.token).sort());
  expect(of(record)).toEqual(of(first.send)); expect(JSON.stringify(record)).not.toMatch(/delivered|failed/u);
  const [one, two] = await t.sql`SELECT targeted_devices, delivered_devices, failed_devices, skipped_quiet FROM admin_push_sends`; expect(two, "kept where an admin may read it").toEqual(one);
  expect((await overview(awake[0]!)).recent[0]).toEqual(record);
});
it("five of whom one can be awake: that this one was let alone is not said", async () => {
  const [one] = await people(1), group = await program([one!, ...await people(4, { night: null })]), noon = await seoul(12), told = await send([group], noon, provider().sender);
  await wrote(one!, "나 진짜 죽고 싶어"); const quiet = provider(), let_alone = await send([group], noon, quiet.sender);
  expect(quiet.out).toEqual([]); expect(let_alone.send.state).toBe(told.send.state);
});
it("one person whose phone alone can be reached is let alone, and nothing of the answer changes, nor how long it takes", async () => {
  const [one] = await people(1, { platform: "android" }), group = await program([one!, ...await people(8)]), noon = await seoul(12), ready = provider((it) => (it.platform === "ios" ? "unconfigured" : "sent"));
  const sender: PushSender = { ...ready.sender, status: () => ({ ios: { configured: false, sandbox: false, bundleId: "im.waka.app" }, android: { configured: true } }) };
  const press = async () => { const at = Date.now(), { send: { id: _i, requestId: _r, title: _t, createdAt: _c, ...said } } = await sendAdminPush(t.db as never, { requestId: randomUUID(), audience: "cohorts", groupIds: [group], title: randomUUID(), body: "Two.", sentByProfileId: null as never }, { cohortsOn: true, sender, now: noon, atLeastMs: 900 }); return { said, took: Date.now() - at }; };
  const told = await press(); await wrote(one!, "an invented loss", true); const before = ready.out.length, quiet = await press();
  expect(ready.out.slice(before).some((it) => it.platform === "android")).toBe(false); expect(quiet.said).toEqual(told.said); expect(quiet.took).toBeGreaterThanOrEqual(890);
});
it("night for everybody is said", async () => {
  const group = await program(await people(5)); expect((await send([group], await seoul(23), provider().sender)).send.state).toBe("none");
});
it("whether nobody or one person has a phone here is the same refusal", async () => {
  const alone = await program([await person()]), one = await program(await people(1)), noon = await seoul(12), why = (id: string) => send([id], noon, provider().sender).catch((error: Error) => error.message);
  expect(await why(alone)).toBe(await why(one));
});
it("the same words from two admins at once, or after the page was loaded again, are one notice", async () => {
  const group = await program(await people(5)), noon = await seoul(12), { out, sender } = provider();
  const press = () => sendAdminPush(t.db as never, { requestId: randomUUID(), audience: "cohorts", groupIds: [group], ...WORDS, sentByProfileId: null as never }, { cohortsOn: true, sender, now: noon, atLeastMs: 0 });
  const both = await Promise.all([press(), press()]); expect(both.map((one) => one.duplicate).sort()).toEqual([false, true]); expect(out).toHaveLength(5);
  expect((await press()).duplicate).toBe(true); expect(out).toHaveLength(5);
  await t.sql`UPDATE admin_push_sends SET created_at = now() - interval '11 minutes'`; expect((await press()).duplicate).toBe(false); expect(out).toHaveLength(10);
});

it("nobody is told between 22:00 and 09:00, and no notice outlives the evening it was sent in", async () => {
  const all = await people(5), group = await program(all);
  for (const [hour, many] of [[21, 5], [22, 0], [3, 0], [8, 0], [9, 5]] as const) {
    const at = await seoul(hour), { out, sender } = provider(); await send([group], at, sender);
    expect(out.length, `${hour}:00`).toBe(many);
    for (const one of out) expect(one.until.getTime() - at.getTime()).toBe((22 - hour) * 3_600_000);
  }
});

it("nothing goes to fewer than five people, and no number under five is given", async () => {
  const few = await people(4), group = await program(few), noon = await seoul(12), { out, sender } = provider();
  await phone(few[0]!); await phone(few[1]!);
  expect(await preview([group], noon)).toEqual({ tooFew: true, targetedProfiles: null, targetedDevices: null, iosDevices: null, androidDevices: null, notSentNow: null, nobodyNow: false });
  await expect(send([group], noon, sender)).rejects.toMatchObject({ code: "too_few_people" });
  expect(out).toEqual([]); expect(await t.sql`SELECT 1 FROM admin_push_sends`).toHaveLength(0);
  const small = await overview(few[0]!);
  expect(small.totals).toEqual({ totalDevices: null, iosDevices: null, androidDevices: null, reachablePeople: null });
  expect(small.cohorts[0]).toMatchObject({ people: null, reachablePeople: null, iosDevices: null, androidDevices: null });
  /* the split of a large one, where one side is one person */
  const large = await program([...few, ...await people(4), ...await people(1, { platform: "android" })]);
  expect((await overview(few[0]!)).cohorts.find((one) => one.id === large)).toMatchObject({ people: 9, reachablePeople: 9, iosDevices: null, androidDevices: null });
  expect(await preview([large], noon)).toMatchObject({ targetedProfiles: 9, targetedDevices: 11, iosDevices: null, androidDevices: null });
});

it("one program beside another does not give away the few it adds: A, and then A with B", async () => {
  const asleep = await people(6, { night: 6 * 60 }), one = await program([...asleep, ...await people(5)]), few = await program(await people(3)), empty = await program([await person()]), noon = await seoul(16), { out, sender } = provider();
  const alone = await preview([one], noon), beside = await preview([one, few], noon), NOTHING = { tooFew: false, targetedProfiles: null, targetedDevices: null, iosDevices: null, androidDevices: null, notSentNow: null, nobodyNow: false };
  expect(alone).toMatchObject({ targetedProfiles: 11, targetedDevices: 11, notSentNow: 6 });
  expect(beside, "14 and 11 are three people").toEqual(NOTHING);
  expect(await preview([one, empty], noon), "that nobody is there is as little said").toEqual(NOTHING);
  /* the send, its answer, what the log says later, and the row it says it from */
  const { send: record } = await send([one, few], noon, sender);
  expect(out).toHaveLength(8); expect(record).toMatchObject({ state: "sent", targetedProfiles: null, targetedDevices: null, notSentNow: null });
  const page = await overview(asleep[0]!); expect(page.recent[0]).toEqual(record);
  expect((await t.sql`SELECT targeted_profiles, targeted_devices, delivered_devices, skipped_quiet FROM admin_push_sends`)[0]).toEqual({ targeted_profiles: 0, targeted_devices: 1, delivered_devices: 1, skipped_quiet: 0 });
  /* and everybody, less the large one, is the small one again */
  expect(page.totals).toEqual({ totalDevices: null, iosDevices: null, androidDevices: null, reachablePeople: null });
  const everybody = () => previewAdminPushAudience(t.db as never, { audience: "all" }, { cohortsOn: true, now: noon });
  expect(await everybody()).toEqual(NOTHING);
  await people(5); expect(await everybody(), "eight are in no large program").toMatchObject({ targetedProfiles: 19, notSentNow: null });
  expect((await overview(asleep[0]!)).totals).toMatchObject({ reachablePeople: 19, totalDevices: 19, iosDevices: null });
});

it("two large programs have a total, but not where what they share, or what one adds, is under five", async () => {
  const some = await people(12), noon = await seoul(12), one = await program(some.slice(0, 6)), other = await program(some.slice(6)), shares = await program(some.slice(4, 10)), adds = await program([...some.slice(0, 5), ...await people(2)]);
  expect(await preview([one, other], noon)).toMatchObject({ targetedProfiles: 12, targetedDevices: 12, iosDevices: null });
  expect(await preview([one, shares], noon), "they share two").toMatchObject({ targetedProfiles: null, targetedDevices: null });
  expect(await preview([one, adds], noon), "it adds two").toMatchObject({ targetedProfiles: null, targetedDevices: null });
});

it("night for all of them is said, also where the total is not", async () => {
  const one = await program(await people(5)), few = await program(await people(2)), night = await seoul(23);
  expect(await preview([one, few], night)).toMatchObject({ targetedProfiles: null, notSentNow: null, nobodyNow: true });
  const { send: record } = await send([one, few], night, provider().sender); expect(record).toMatchObject({ state: "none", targetedProfiles: null });
});

it("the same request twice is sent once, at the same moment and after a crash", async () => {
  const all = await people(5), group = await program(all), noon = await seoul(12), requestId = randomUUID();
  let written = -1; const { out, sender } = provider(async () => { written = (await t.sql`SELECT 1 FROM admin_push_sends`).length; return "sent" as const; });
  const both = await Promise.all([send([group], noon, sender, requestId), send([group], noon, sender, requestId)]);
  expect(both.map((one) => one.duplicate).sort()).toEqual([false, true]); expect(out).toHaveLength(5); expect(written, "written before it was sent").toBe(1);
  expect(await send([group], noon, sender, requestId)).toMatchObject({ duplicate: true, send: { state: "sent" } }); expect(out).toHaveLength(5);

  const broken = randomUUID(), falls = provider(() => { throw new Error("the function was stopped"); });
  await expect(send([group], noon, falls.sender, broken)).rejects.toThrow();
  const again = await send([group], noon, sender, broken);
  expect(again, "nobody knows how far it went").toMatchObject({ duplicate: true, send: { state: "unfinished", targetedProfiles: 5, targetedDevices: null } }); expect(out).toHaveLength(5);
});

it("a phone that is no longer there is forgotten, one that failed is not, and that none took it is not said", async () => {
  const all = await people(6), group = await program(all), noon = await seoul(12);
  await send([group], noon, provider((one) => (one.token === all[0]!.token ? "dead" : "failed")).sender);
  expect((await t.sql`SELECT token FROM push_devices`).map((row) => row.token).sort()).toEqual(all.slice(1).map((one) => one.token).sort());
  expect((await overview(all[1]!)).recent[0]).toMatchObject({ state: "sent" });
});

it("an admin's try on their own phone reaches it, and nobody else's", async () => {
  const [me] = await people(2), { out, sender } = provider(), now = await seoul(23); await wrote(me!, "an invented loss", true);
  expect(await sendAdminSelfTestPush(t.db as never, { profileId: me!.profileId, locale: "ko-KR" }, { sender, now })).toMatchObject({ targetedDevices: 1, deliveredDevices: 1 });
  expect(out.map((one) => [one.token, one.until.getTime() - now.getTime()])).toEqual([[me!.token, 10 * 60_000]]);
});

it("an app may ask only where its own kind of phone can be reached", async () => {
  const p = await person(), app = createPushDeviceRoutes({ getDatabase: () => t.db as never, sender: provider().sender, cohortsOn: () => true, peopleOn: () => false,
    authMiddleware: async (c, next) => { c.set("session", { sessionId: p.sessionId, account: { id: p.accountId }, profile: { id: p.profileId, type: "human" } } as never); await next(); } });
  await program([p]);
  for (const [query, available] of [["?platform=ios", true], ["?platform=android", false], ["?platform=web", false], ["", false]] as const)
    expect(await (await app.request(`/push${query}`)).json(), query).toMatchObject({ available, offer: true });
});
