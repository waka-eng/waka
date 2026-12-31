/**
 * THE CORE JOURNEYS OF THE APP, FROM THE WEB APP'S OWN REQUESTS TO THE ROWS.
 *
 * Each test is one thing people come to WAKA to do, start to end. They are
 * asked through `packages/web/src/lib/api` and answered by the whole server, so
 * a change on one side that the other does not know about fails here, on every
 * pull request. How a screen looks and what its buttons press is
 * `tools/e2e/journeys.ts`, in a real browser, started by hand.
 *
 *   1  arrive, leave, and come back
 *   2  save something, and find it again
 *   3  change it, on two devices
 *   4  delete it, and change your mind
 *   5  save a picture
 *   6  read what WAKA sees, and answer it
 *   7  talk it over, and keep something from the talk
 *   8  join a program, and share a moment
 *   9  open what a program shared, and keep one
 *  10  settings: a new name, a new password, another device
 *  11  take everything away, and close the account
 *  12  and nobody else can do any of it to what is yours
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, as the wire between the two
 * sides, and the model provider, by the repo's fake. Both are described in
 * `helpers/person-at-the-app.ts`. Nothing here is a live model or real storage.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import { fetchCurrentViewer, changePassword, deleteAccount, login, logout, signup, updateAuthPreferences, updateAuthProfile } from "../../web/src/lib/api/auth.js";
import { fetchAttachmentUrl, finalizeAttachment, presignAttachment, uploadToPresignedUrl } from "../../web/src/lib/api/attachments.js";
import { getCohortJoinPreview, joinCohort, leaveCohort, listCohortMoments, listCohortPeople, listMyCohorts, placeInCohort, readCohortField, readPlacement, replaceCohortMoments, takeOutOfCohort } from "../../web/src/lib/api/cohorts.js";
import { createConversation, deleteConversation, fetchConversation, fetchConversationReply, listConversations, saveConversationMessage } from "../../web/src/lib/api/conversations.js";
import { createFeedback } from "../../web/src/lib/api/feedback.js";
import { ApiError } from "../../web/src/lib/api/http.js";
import { listKeptDays } from "../../web/src/lib/api/inspiration-days.js";
import { addInspirationReflection, createInspiration, deleteInspiration, fetchInspiration, fetchInspirationPage, fetchSaveReaction, forgetDeletedInspiration, listDeletedInspirations, restoreInspiration, updateInspiration } from "../../web/src/lib/api/inspirations.js";
import { broadcastToAdminCohorts, createAdminCohort, dismissBroadcastItem, fetchBroadcastFeed, fetchProgramLines, fetchReadableLists, markListOpened, setAdminJoinLink } from "../../web/src/lib/api/lists.js";
import { fetchSessions, revokeSession } from "../../web/src/lib/api/sessions.js";
import { fetchTopOfMind } from "../../web/src/lib/api/top-of-mind.js";
import { buildListItemSavePayload, listSaveRequestId } from "../../web/src/lib/broadcast-lists.js";
import { readWholeExport } from "../../web/src/lib/whole-export.js";
import { Browser, openTheApp, PASSWORD, type Person, type RunningApp } from "./helpers/person-at-the-app.js";

let app: RunningApp;
beforeAll(async () => { app = await openTheApp(); });
beforeEach(async () => { await app.t.truncateAll(); app.asked.length = 0; });
afterAll(async () => { await app?.end(); });

/** What the person was refused with. Fails when they were not refused. */
async function refusal(act: Promise<unknown>): Promise<ApiError> {
  try { await act; } catch (error) { if (error instanceof ApiError) return error; throw error; }
  throw new Error("this was allowed, and it should have been refused");
}
const words = async (who: Person, q?: string) => (await who.at(() => fetchInspirationPage(q ? { q } : {}))).inspirations.map((row) => row.textPreview);
const save = (who: Person, text: string) => who.at(() => createInspiration({ text, kind: "note" }, { requestId: randomUUID(), profile: who.profileId }));
const daysAgo = (id: string, days: number) => app.t.sql`UPDATE inspirations SET created_at = now() - make_interval(days => ${days}), updated_at = now() - make_interval(days => ${days}) WHERE id = ${id}`;

it("1. arrives, leaves, and comes back as the same person", async () => {
  const visitor = new Browser();
  expect(await visitor.at(fetchCurrentViewer), "somebody who never signed up is signed in").toBeNull();

  const mara = await app.arrives("Mara");
  expect(await mara.at(fetchCurrentViewer)).toMatchObject({ account: { email: mara.email, onboardingCompletedAt: null, isAdmin: false }, profile: { id: mara.profileId, name: "Mara", type: "human" } });
  const done = await mara.at(() => updateAuthProfile({ name: "Mara", preferredLocale: "ko-KR", completeOnboarding: true }));
  expect(done.account.onboardingCompletedAt, "onboarding would be asked again").not.toBeNull();

  const copied = mara.browser.copy();
  expect(await copied.at(fetchCurrentViewer)).not.toBeNull();
  expect(await mara.at(logout)).toBe("ended");
  expect(await mara.at(fetchCurrentViewer), "signed out, and still signed in").toBeNull();
  expect(await copied.at(fetchCurrentViewer), "only the cookie went: the session is still good").toBeNull();
  expect((await refusal(mara.at(() => fetchInspirationPage()))).status).toBe(401);

  /* The wrong password, and an address nobody has, are told the same thing. */
  const wrong = await refusal(mara.at(() => login({ email: mara.email, password: "not-the-password" })));
  const nobody = await refusal(mara.at(() => login({ email: "nobody@example.test", password: PASSWORD })));
  expect([wrong.status, nobody.status]).toEqual([401, 401]);
  expect(wrong.message).toBe(nobody.message);

  const phone = new Browser();
  await phone.at(() => login({ email: mara.email.toUpperCase(), password: PASSWORD }));
  expect(await phone.at(fetchCurrentViewer)).toMatchObject({ profile: { id: mara.profileId, preferredLocale: "ko-KR" }, account: { onboardingCompletedAt: done.account.onboardingCompletedAt } });
  expect((await refusal(new Browser().at(() => signup({ email: mara.email, password: PASSWORD, name: "Mara again" })))).status, "one address made two accounts").toBe(409);
});

it("2. saves something, and finds it again", async () => {
  const mara = await app.arrives("Mara");
  expect(await words(mara)).toEqual([]);
  const requestId = randomUUID(), text = "The ferry leaves on time even in fog.";
  const first = await mara.at(() => createInspiration({ text, kind: "note" }, { requestId, profile: mara.profileId }));
  expect(first).toMatchObject({ text, visibility: "private", profileId: mara.profileId, saveRequest: { requestId, replayed: false } });
  /* The answer was lost on the way and the phone sent it again: one inspiration. */
  const again = await mara.at(() => createInspiration({ text, kind: "note" }, { requestId, profile: mara.profileId }));
  expect(again).toMatchObject({ id: first.id, saveRequest: { replayed: true } });
  await save(mara, "저녁 산책은 생각을 정리해 준다.");
  await save(mara, "A good question is shorter than its answer.");

  const page = await mara.at(() => fetchInspirationPage({ limit: 2 }));
  expect(page.total).toBe(3);
  const rest = await mara.at(() => fetchInspirationPage({ limit: 2, cursor: page.nextCursor }));
  expect([...page.inspirations, ...rest.inspirations].map((row) => row.textPreview)).toEqual(["A good question is shorter than its answer.", "저녁 산책은 생각을 정리해 준다.", text]);
  expect(rest.nextCursor).toBeUndefined();

  expect(await words(mara, "ferry")).toEqual([text]);
  expect(await words(mara, "산책")).toEqual(["저녁 산책은 생각을 정리해 준다."]);
  expect((await mara.at(() => fetchInspiration(first.id))).text).toBe(text);
  const today = await mara.at(() => listKeptDays({ tz: "Asia/Seoul" }));
  expect(today.zone).toBe("Asia/Seoul");
  expect(today.days.reduce((sum, day) => sum + day.kept, 0)).toBe(3);

  /* What WAKA says back arrives by itself, once the queue has run. */
  expect((await mara.at(() => fetchSaveReaction(first.id))).phase).toBe("pending");
  await app.settle();
  expect((await mara.at(() => fetchSaveReaction(first.id))).phase).not.toBe("pending");
});

it("3. changes it, and two devices do not write over each other", async () => {
  const mara = await app.arrives("Mara"), phone = new Browser();
  await phone.at(() => login({ email: mara.email, password: PASSWORD }));
  const { id } = await save(mara, "Buy the blue notebook");
  await mara.at(() => updateInspiration(id, { text: "Buy the green notebook", was: "Buy the blue notebook" }));
  expect((await phone.at(() => fetchInspiration(id))).text).toBe("Buy the green notebook");

  const late = await refusal(phone.at(() => updateInspiration(id, { text: "Buy the red notebook", was: "Buy the blue notebook" })));
  expect(late.code).toBe("changed_elsewhere");
  expect((await mara.at(() => fetchInspiration(id))).text, "the older page wrote over the newer words").toBe("Buy the green notebook");
  expect(await words(mara, "blue"), "found by words it no longer says").toEqual([]);

  await mara.at(() => addInspirationReflection(id, { question: "Why that one?", answer: "It opens flat." }, { requestId: randomUUID(), profile: mara.profileId }));
  expect((await phone.at(() => fetchInspiration(id))).reflections).toMatchObject([{ question: "Why that one?", answer: "It opens flat." }]);
});

it("4. deletes it, and changes their mind", async () => {
  const mara = await app.arrives("Mara");
  const keep = await save(mara, "Bread first, then the letters."), gone = await save(mara, "Throw out the old maps.");
  const savedAt = (await mara.at(() => fetchInspiration(keep.id))).createdAt;
  for (const { id } of [keep, gone]) await mara.at(() => deleteInspiration(id));
  expect(await words(mara)).toEqual([]);
  expect(await words(mara, "letters")).toEqual([]);
  expect((await refusal(mara.at(() => fetchInspiration(keep.id)))).status).toBe(404);
  expect((await mara.at(() => listDeletedInspirations())).map((row) => row.text).sort()).toEqual(["Bread first, then the letters.", "Throw out the old maps."]);

  await mara.at(() => restoreInspiration(keep.id));
  expect(await words(mara)).toEqual(["Bread first, then the letters."]);
  expect((await mara.at(() => fetchInspiration(keep.id))).createdAt, "it came back as something new").toBe(savedAt);
  await mara.at(() => forgetDeletedInspiration(gone.id));
  expect(await mara.at(() => listDeletedInspirations())).toHaveLength(0);
  expect((await refusal(mara.at(() => restoreInspiration(gone.id)))).status, "gone for good came back").toBe(404);
});

it("5. saves a picture, and sees it again", async () => {
  const mara = await app.arrives("Mara");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const picture = new Blob([png], { type: "image/png" });
  const upload = async () => {
    const ticket = await presignAttachment({ filename: "harbour.png", contentType: "image/png", size: png.length }, undefined, { profile: mara.profileId });
    await uploadToPresignedUrl(ticket.uploadUrl, picture, ticket.headers);
    return { type: "image" as const, key: ticket.key, contentType: "image/png", size: png.length, name: "harbour.png" };
  };
  const made = await mara.at(async () => createInspiration({ text: "", kind: "image", attachments: [await upload()] }, { requestId: randomUUID(), profile: mara.profileId }));
  const [attached] = (await mara.at(() => fetchInspiration(made.id))).attachments;
  expect(attached).toMatchObject({ type: "image", name: "harbour.png" });
  const url = await mara.at(() => fetchAttachmentUrl(attached!.id));
  expect(Buffer.from(await (await fetch(url)).arrayBuffer()).equals(png), "the picture that came back is not the one sent").toBe(true);

  /* One more, put on a note that was already there. */
  const note = await save(mara, "The harbour from the hill");
  await mara.at(async () => { const { name, ...file } = await upload(); return finalizeAttachment({ ...file, inspirationId: note.id }); });
  expect((await mara.at(() => fetchInspiration(note.id))).attachments).toHaveLength(1);
  /* Asking for a picture that never arrived in storage saves nothing. */
  const never = await mara.at(() => presignAttachment({ filename: "lost.png", contentType: "image/png", size: 50 }, undefined, { profile: mara.profileId }));
  await refusal(mara.at(() => createInspiration({ text: "", kind: "image", attachments: [{ type: "image", key: never.key, contentType: "image/png", size: 50 }] }, { requestId: randomUUID(), profile: mara.profileId })));
  expect((await mara.at(() => fetchInspirationPage())).total).toBe(2);
});

it("6. reads what WAKA sees in their own words, and answers it", async () => {
  const mara = await app.arrives("Mara");
  const said = ["The lighthouse keeper logs every ship by hand.", "Took the ferry past the breakwater at dusk.", "A tidepool under the breakwater, full of periwinkles.", "Waterlogged driftwood piled against the breakwater."];
  for (const [index, text] of said.entries()) { await daysAgo((await save(mara, text)).id, 30 - index * 7); await app.settle(); }
  const line = async () => (await mara.at(() => fetchTopOfMind()))?.entries.find((entry) => !entry.dismissed);
  const first = await line();
  expect(first, "four inspirations over a month, and WAKA has nothing to say").toBeDefined();
  expect(first!.groundSaves!.length).toBeGreaterThan(0);
  for (const ground of first!.groundSaves!) expect(said, "it rests on something they never saved").toContain(ground.preview);

  await mara.at(() => createFeedback({ targetType: "top_of_mind_entry", targetId: first!.id, value: "true" }));
  await app.settle();
  expect((await line())!.id, "a line they agreed with was taken away").toBe(first!.id);

  /* Deleting what it rests on: the line may not go on saying it. */
  const under = first!.groundSaves!.map((ground) => ground.inspirationId);
  for (const id of under) await mara.at(() => deleteInspiration(id));
  const held = await mara.at(() => fetchTopOfMind());
  expect(held?.entries.flatMap((entry) => entry.groundSaves ?? []).filter((ground) => under.includes(ground.inspirationId))).toEqual([]);
  await app.settle();
  expect((await mara.at(() => fetchTopOfMind()))?.entries.map((entry) => entry.id) ?? []).not.toContain(first!.id);
});

it("7. talks it over, and keeps something from the talk", async () => {
  const mara = await app.arrives("Mara");
  const source = await save(mara, "The lighthouse keeper logs every ship by hand.");
  await app.settle();
  const id = randomUUID(), asked = { id: randomUUID(), content: "What did I say about the lighthouse?", requestReply: true };
  const chat = await mara.at(() => createConversation(mara.profileId, id, undefined, undefined, asked));
  expect(chat.messages.map((row) => [row.role, row.content])).toEqual([["user", asked.content]]);
  expect(["pending", "running"]).toContain((await mara.at(() => fetchConversationReply(mara.profileId, id))).phase);
  await app.settle();
  const reply = await mara.at(() => fetchConversationReply(mara.profileId, id, undefined, { revision: chat.revision }));
  expect(reply.phase).toBe("ready");
  const answer = reply.conversation!.messages.at(-1)!;
  expect(answer).toMatchObject({ role: "assistant", content: expect.stringContaining("lighthouse") });
  expect(answer.citations, "the reply does not say which inspiration it read").toMatchObject([{ kind: "inspiration", id: source.id, available: true }]);

  const next = await mara.at(() => saveConversationMessage(mara.profileId, id, { id: randomUUID(), content: "I want to write one line by hand each night.", revision: reply.conversation!.revision, requestReply: true }));
  const mine = next.messages.at(-1)!;
  await app.settle();
  const kept = await mara.at(() => createInspiration({ text: mine.content, kind: "note", arrivedVia: "chat", fromConversation: { conversationId: id, messageId: mine.id, selectedText: mine.content, adopted: false } }, { requestId: randomUUID(), profile: mara.profileId }));
  expect((await mara.at(() => fetchInspiration(kept.id))).conversationOrigin).toMatchObject({ conversationId: id, messageId: mine.id, authorship: "user" });
  expect((await mara.at(() => fetchConversation(mara.profileId, id))).messages.find((row) => row.id === mine.id)!.savedInspirationIds).toEqual([kept.id]);

  expect((await mara.at(() => listConversations(mara.profileId, undefined, "each night"))).conversations.map((row) => row.id)).toEqual([id]);
  await mara.at(() => deleteConversation(mara.profileId, id));
  expect((await mara.at(() => listConversations(mara.profileId))).conversations).toEqual([]);
  expect((await mara.at(() => fetchInspiration(kept.id))).text, "deleting the talk took what was kept from it").toBe(mine.content);
});

/** A program with one talk on now, its link, and whoever joins it through that link. */
async function program(...people: Person[]) {
  const operator = await app.operator();
  const made = await operator.at(() => createAdminCohort("Seoul 2027", "Asia/Seoul"));
  const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
  const [talk] = await operator.at(() => replaceCohortMoments(made.id, [{ title: "On keeping notes", speaker: "Dana", startsAt: at(-10), endsAt: at(40) }]));
  for (const one of people) await joins(one, made.joinCode);
  return { operator, id: made.id, code: made.joinCode, talk: talk! };
}
async function joins(who: Person, code: string) {
  const door = await who.at(() => getCohortJoinPreview(code, "en-US"));
  expect(door.notice.paragraphs.length, "they are asked to agree to nothing").toBeGreaterThan(0);
  return who.at(() => joinCohort(code, door.notice.version, "en-US"));
}

it("8. joins a program by its link, and shares a moment only when they say so", async () => {
  const [mara, theo, stranger] = [await app.arrives("Mara"), await app.arrives("Theo"), await app.arrives("Stranger")];
  const { operator, id, code, talk } = await program(theo);
  const door = await mara.at(() => getCohortJoinPreview(code, "ko-KR"));
  expect(door).toMatchObject({ name: "Seoul 2027", notice: { locale: "ko-KR" } });
  expect(await mara.at(() => listMyCohorts()), "opening the link was taken as a yes").toEqual([]);
  expect((await joins(mara, code)).alreadyMember).toBe(false);
  expect((await joins(mara, code)).alreadyMember).toBe(true);
  expect((await mara.at(() => listMyCohorts())).map((row) => row.name)).toEqual(["Seoul 2027"]);
  expect((await mara.at(() => listCohortMoments(id))).map((row) => [row.title, row.speaker])).toEqual([["On keeping notes", "Dana"]]);
  expect((await mara.at(() => listCohortPeople(id))).map((row) => row.name)).toEqual(expect.arrayContaining(["Mara", "Theo"]));

  const seen = async (who: Person) => { const field = await who.at(() => readCohortField(id, talk.id)); return 'saves' in field ? field.saves.map((row) => row.text) : ['the same as before']; };
  const note = await save(mara, "Write it down before you judge it.");
  await save(mara, "Something only for me.");
  expect(await seen(theo), "it was shared before they said so").toEqual([]);
  await mara.at(() => placeInCohort(note.id, id, talk.id));
  expect(await mara.at(() => readPlacement(note.id, id))).toBe(true);
  expect(await seen(theo)).toEqual(["Write it down before you judge it."]);
  expect((await refusal(stranger.at(() => readCohortField(id, talk.id)))).status).toBe(404);
  await mara.at(() => takeOutOfCohort(note.id, id));
  expect(await seen(theo)).toEqual([]);
  expect((await mara.at(() => fetchInspiration(note.id))).text, "taking it back deleted it").toBe("Write it down before you judge it.");

  await operator.at(() => setAdminJoinLink(id, false));
  await refusal(stranger.at(() => getCohortJoinPreview(code, "en-US")));
  expect(await seen(mara), "closing the link put people out").toEqual([]);
  await mara.at(() => placeInCohort(note.id, id, talk.id));
  await mara.at(() => leaveCohort(id));
  expect(await mara.at(() => listMyCohorts())).toEqual([]);
  expect(await seen(theo), "they left, and their words stayed").toEqual([]);
  expect((await mara.at(() => fetchInspirationPage())).total, "leaving took their own inspirations").toBe(2);
  await operator.at(() => setAdminJoinLink(id, true));
  await joins(mara, code);
  expect(await seen(theo), "they came back, and what they had taken with them was shared again").toEqual([]);
});

it("9. opens what a program shared, and keeps one", async () => {
  const [mara, stranger] = [await app.arrives("Mara"), await app.arrives("Stranger")];
  const { operator, id } = await program(mara);
  const share = (publish: boolean) => operator.at(() => broadcastToAdminCohorts({ requestId: randomUUID(), groupIds: [id], title: "From the talk", publish,
    items: [{ kind: "text", body: "Say the hard part first." }, { kind: "text", body: "Leave one thing out." }] }));
  await share(false);
  expect(await mara.at(() => fetchReadableLists()), "a draft was shown").toEqual([]);
  const [sent] = (await share(true)).results;
  const [shown] = await mara.at(() => fetchReadableLists());
  expect(shown).toMatchObject({ id: sent!.listId, title: "From the talk", groupName: "Seoul 2027", itemCount: 2, isNew: true });
  await mara.at(() => markListOpened(shown!.id));
  expect(await mara.at(() => fetchReadableLists())).toMatchObject([{ isNew: false }]);

  /* A list has no page of its own any more: its lines stand in the program's one place (`ProgramPage`, 2026-12-30). */
  const [first, second] = (await mara.at(() => fetchProgramLines())).lines;
  expect([first, second]).toMatchObject([{ listId: shown!.id, body: "Say the hard part first.", inspirationId: null }, { listId: shown!.id, body: "Leave one thing out.", inspirationId: null }]);
  const press = async () => createInspiration(buildListItemSavePayload(first!, first!.saveTimes + 1), { requestId: await listSaveRequestId(first!.id, first!.revision, first!.saveTimes + 1), profile: mara.profileId });
  const kept = await mara.at(press);
  expect((await mara.at(press)).id, "pressed twice, kept twice").toBe(kept.id);
  expect(await words(mara)).toEqual(["Say the hard part first."]);
  expect((await mara.at(() => fetchProgramLines())).lines.map((line) => line.inspirationId)).toEqual([kept.id, null]);
  await mara.at(() => dismissBroadcastItem(second!.id));
  const feed = await mara.at(() => fetchBroadcastFeed());
  expect(feed.shared.map((item) => item.body)).not.toContain("Leave one thing out.");
  expect(feed.archived.map((item) => item.body)).toContain("Leave one thing out.");
  expect(await stranger.at(() => fetchReadableLists())).toEqual([]);
  expect(await stranger.at(() => fetchProgramLines()), "somebody outside the program read its lines").toEqual({ lines: [], emptied: [] });
});

it("10. changes their name, their language and their password, and puts out another device", async () => {
  const mara = await app.arrives("Mara"), phone = new Browser(), lost = new Browser();
  for (const device of [phone, lost]) await device.at(() => login({ email: mara.email, password: PASSWORD }));
  await mara.at(() => updateAuthProfile({ name: "Mara Lind", preferredLocale: "en-US" }));
  await mara.at(() => updateAuthPreferences({ preferredLocale: "ko-KR" }));
  expect(await phone.at(fetchCurrentViewer)).toMatchObject({ profile: { name: "Mara Lind", preferredLocale: "ko-KR" } });

  const devices = await lost.at(fetchSessions);
  expect(devices).toHaveLength(3);
  await mara.at(() => revokeSession(devices.find((row) => row.current)!.id));
  expect(await lost.at(fetchCurrentViewer), "the lost phone is still signed in").toBeNull();
  expect(await phone.at(fetchCurrentViewer)).not.toBeNull();

  expect((await refusal(mara.at(() => changePassword({ currentPassword: "not-the-password", newPassword: "another-invented-2" })))).status).toBeGreaterThanOrEqual(400);
  await mara.at(() => changePassword({ currentPassword: PASSWORD, newPassword: "another-invented-2" }));
  expect(await mara.at(fetchCurrentViewer), "changing it signed them out here").not.toBeNull();
  expect((await refusal(new Browser().at(() => login({ email: mara.email, password: PASSWORD })))).status).toBe(401);
  expect((await new Browser().at(() => login({ email: mara.email, password: "another-invented-2" }))).profile.id).toBe(mara.profileId);
});

it("11. takes everything away, and closes the account", async () => {
  const [mara, theo] = [await app.arrives("Mara"), await app.arrives("Theo")];
  await save(theo, "Theo's own words.");
  for (let index = 0; index < 3; index += 1) await save(mara, `Mara's thought number ${index}.`);
  await app.settle();
  const everything = JSON.stringify(await mara.at(() => readWholeExport(new AbortController().signal)));
  for (let index = 0; index < 3; index += 1) expect(everything).toContain(`Mara's thought number ${index}.`);
  expect(everything, "somebody else's words were in it").not.toContain("Theo's own words.");

  await refusal(mara.at(() => deleteAccount("not-the-password")));
  expect((await mara.at(() => fetchInspirationPage())).total, "a wrong password took something").toBe(3);
  await mara.at(() => deleteAccount(PASSWORD));
  await app.settle();
  expect(await mara.at(fetchCurrentViewer)).toBeNull();
  expect((await refusal(new Browser().at(() => login({ email: mara.email, password: PASSWORD })))).status).toBe(401);
  expect(await app.t.sql`SELECT profile_id FROM inspirations`).toEqual([{ profile_id: theo.profileId }]);
  expect(await words(theo)).toEqual(["Theo's own words."]);
});

it("12. nobody else reads, changes or deletes what is theirs", async () => {
  const [mara, stranger] = [await app.arrives("Mara"), await app.arrives("Stranger")];
  const { id } = await save(mara, "Only mine.");
  const chat = randomUUID();
  await mara.at(() => createConversation(mara.profileId, chat, undefined, undefined, { id: randomUUID(), content: "Only between us." }));
  const tries: Record<string, () => Promise<unknown>> = {
    "opens it": () => fetchInspiration(id),
    "reads their list": () => fetchInspirationPage({ profile: mara.profileId }),
    "changes it": () => updateInspiration(id, { text: "Not yours." }),
    "opens it to others": () => updateInspiration(id, { visibility: "public" }),
    "adds to it": () => addInspirationReflection(id, { question: "Why?", answer: "Because." }, { requestId: randomUUID() }),
    "deletes it": () => deleteInspiration(id),
    "saves as them": () => createInspiration({ text: "In your name." }, { requestId: randomUUID(), profile: mara.profileId }),
    "reads their talk": () => fetchConversation(mara.profileId, chat),
    "writes in their talk": () => saveConversationMessage(mara.profileId, chat, { id: randomUUID(), content: "Hello", revision: 1 }),
    "reads their talk as their own": () => fetchConversation(stranger.profileId, chat),
    "deletes their talk": () => deleteConversation(mara.profileId, chat),
    "reads what WAKA says to them": () => fetchTopOfMind({ profile: mara.profileId }),
  };
  for (const [what, attempt] of Object.entries(tries)) {
    expect([403, 404], `a stranger ${what}`).toContain((await refusal(stranger.at(attempt))).status);
    expect((await refusal(new Browser().at(attempt))).status, `somebody signed out ${what}`).toBe(401);
  }
  expect(await words(mara)).toEqual(["Only mine."]);
  expect(await mara.at(() => fetchInspiration(id))).toMatchObject({ text: "Only mine.", visibility: "private", reflections: [] });
  expect((await mara.at(() => fetchConversation(mara.profileId, chat))).messages).toHaveLength(1);
});
