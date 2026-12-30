// @vitest-environment jsdom
/**
 * LINES FROM A TALK, on the organizer's page (goal `broadcast-lists`). Pieces
 * of what was said are pressed, neighbours become one line, a name is on it
 * only if it was typed, and nothing is published before the speaker's yes to
 * the sentence shown there. That the server refuses too is proven in
 * `lines-from-a-talk.db.test.ts`.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): only the page's own server, as the
 * `BroadcastAuthorApi` it is given. The editor and the picker are the real ones.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SPEAKER_YES_VERSION as ASKED_BY_SERVER, SPEAKER_YES_WORDINGS, speakerSentence as serversOwn } from "../../api/src/lib/speaker-yes";
import { BroadcastComposer } from "../src/components/BroadcastComposer";
import { ApiError } from "../src/lib/api/http";
import type { ApiAuthoredBroadcastList, BroadcastAuthorApi } from "../src/lib/api/lists";
import en from "../src/lib/i18n/messages/en-US.json";
import ko from "../src/lib/i18n/messages/ko-KR.json";
import { SPEAKER_YES_VERSION, speakerSentence } from "../src/lib/speaker-yes";
import { phrasesAfter, phrasesOf, piecesOf, quotesFrom } from "../src/lib/talk-words";

const SAID = ["작은 배로 시작했어요. 물이 새는 줄도 몰랐어요.", "그래도 노를 저었어요."];
let by: Array<boolean | null> = [];
let host: HTMLDivElement, root: Root, stored: ApiAuthoredBroadcastList[];
const calls = { speakers: vi.fn(), create: vi.fn(), update: vi.fn(), publish: vi.fn() };
const listOf = (more: Partial<ApiAuthoredBroadcastList>) => ({
  id: "l1", audience: "cohort", groupId: "g", groupName: "겨울학교", groupMomentId: "m1", momentTitle: "첫 강연", title: "배 이야기", intro: null, status: "draft", revision: 1,
  publishedAt: null, archivedAt: null, createdAt: "2026-12-30T00:00:00.000Z", updatedAt: "2026-12-30T00:00:00.000Z", counts: { openers: null, savers: null }, items: [], ...more,
} as ApiAuthoredBroadcastList);
const made = (items: Array<Record<string, unknown>>) => items.map((item, position) => ({ id: `i${position}`, position, revision: 1, savers: null, secondaryText: null, attribution: null, url: null, ...item })) as ApiAuthoredBroadcastList["items"];
const api: BroadcastAuthorApi = {
  list: async () => stored,
  create: async (input) => { calls.create(input); return stored[0] = listOf({ title: input.title, items: made(input.items as never), speakerYes: false }); },
  update: async (id, input) => { calls.update(input); return stored[0] = listOf({ ...stored[0], revision: input.expectedRevision + 1, items: made(input.items as never) }); },
  publish: async (...asked) => { await calls.publish(...asked); return stored[0] = listOf({ ...stored[0], status: "published", speakerYes: true }); },
  archive: async () => stored[0]!,
  speakers: async (...asked) => { await calls.speakers(...asked); },
  words: async (momentId) => (momentId === "m1" ? SAID.map((text, at) => ({ position: at, text, bySpeaker: by[at] === undefined ? true : by[at]! })) : null),
};
const $ = <T extends HTMLElement>(selector: string) => host.querySelector<T>(selector)!;
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 5)); });
const press = async (selector: string) => { await act(async () => $(selector).click()); await settle(); };
const type = (selector: string, value: string) => act(async () => {
  const field = $<HTMLInputElement>(selector), of = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(of.prototype, "value")!.set!.call(field, value); field.dispatchEvent(new Event("input", { bubbles: true }));
});
const show = async (talk: string | null = "m1", moments = [{ id: "m1", title: "첫 강연" }, { id: "m2", title: "둘째 강연" }]) => {
  await act(async () => root.render(<MemoryRouter><BroadcastComposer locale="ko-KR" api={api} targetLabel="겨울학교" peopleCount={9} canOpen={false} storageId="cohort:g"
    moments={moments} startWithTalk={talk} copyTargets={[{ id: "g2", name: "봄학교" }]} onCopyToCohort={async () => undefined} /></MemoryRouter>));
  await settle();
};
const piece = (at: number) => `.waka-said-piece:nth-child(${at + 1})`;
const title = 'input[maxlength="160"]';

const asItStands = speakerSentence.settled;
beforeEach(() => {
  speakerSentence.settled = true;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); stored = []; by = []; Object.values(calls).forEach((call) => call.mockReset());
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { speakerSentence.settled = asItStands; await act(async () => root.unmount()); host.remove(); });

it("shows the very sentence, in the very version, that the server keeps", () => {
  expect(SPEAKER_YES_VERSION).toBe(ASKED_BY_SERVER); expect(asItStands).toBe(serversOwn.settled);
  expect({ ko: ko.speakerYesSentence, en: en.speakerYesSentence }).toEqual(SPEAKER_YES_WORDINGS[SPEAKER_YES_VERSION]);
});

it("cuts what was said into sentences, and joins neighbours only", () => {
  const pieces = piecesOf(SAID);
  expect(pieces).toEqual(["작은 배로 시작했어요.", "물이 새는 줄도 몰랐어요.", "그래도 노를 저었어요."]);
  expect(quotesFrom(pieces, new Set([1, 0]))).toEqual([`${pieces[0]} ${pieces[1]}`]);
  expect(quotesFrom(pieces, new Set([2, 0]))).toEqual([pieces[0], pieces[2]]);
  const long = piecesOf(["가나다 ".repeat(200)]);
  expect(Math.max(...long.map((one) => one.length))).toBeLessThanOrEqual(300);
  expect(long.join(" ")).toBe("가나다 ".repeat(200).trim());
  expect(Math.max(...quotesFrom(piecesOf(["가나다 ".repeat(1000)]), new Set(Array.from({ length: 14 }, (_, at) => at))).map((one) => one.length))).toBeLessThanOrEqual(2000);
});

it("goes from the talk to its words, to a line, to the speaker's yes, to the students", async () => {
  await show();
  await press(piece(0)); await press(piece(1));
  expect($(piece(0)).getAttribute("aria-pressed")).toBe("true");
  await press('[data-act="add-words"]');
  /* as students will see it: one line, no name */
  expect([...host.querySelectorAll(".waka-bc-preview-row")].map((row) => row.textContent)).toEqual(["작은 배로 시작했어요. 물이 새는 줄도 몰랐어요."]);
  await press('[data-act="talk-words"]'); expect($(piece(0)).textContent).toContain("넣었어요"); await press('[data-act="talk-words"]');
  await press('[data-act="edit-line"]');
  await type('[data-draft-item="0"] textarea', "물이 새는 줄도 몰랐어요.");
  await type(title, "배 이야기"); await press('[data-act="save-publish"]');
  expect($("[data-speaker-yes] blockquote").textContent).toBe(ko.speakerYesSentence);
  const go = () => $<HTMLButtonElement>('[data-act="confirm-publish"]');
  expect(go().disabled).toBe(true);
  await press('[data-act="speaker-yes-lines"]'); expect(go().disabled).toBe(false);
  await press('[data-act="cancel-confirm-publish"]'); await press('[data-act="save-publish"]');
  expect(go().disabled, "a yes ticked for another try was taken for this one").toBe(true);
  await press('[data-act="speaker-yes-lines"]'); await press('[data-act="confirm-publish"]');
  expect(calls.create.mock.calls[0]![0]).toMatchObject({ groupMomentId: "m1", items: [{ body: "물이 새는 줄도 몰랐어요.", attribution: null, fromTalk: true }] });
  expect(calls.publish).toHaveBeenCalledWith("l1", 1, SPEAKER_YES_VERSION);
  expect(host.querySelector('[data-act="copy-to-program"]'), "a speaker's words were offered to another program").toBeNull();
});

it("asks for the yes again when new words go into a published list, and sends it with them", async () => {
  stored = [listOf({ status: "published", items: made([{ kind: "text", body: "내가 적은 줄" }]), speakerYes: null })];
  await show(null); await press('[data-act="edit-list"]');
  const save = () => $<HTMLButtonElement>('[data-act="save-draft"]');
  expect(save().disabled).toBe(false); expect(host.querySelector("[data-speaker-yes]")).toBeNull();
  await press('[data-act="talk-words"]'); await press(piece(2)); await press('[data-act="add-words"]');
  await press('li:last-child [data-act="edit-line"]'); await type(`[aria-label="${ko.broadcastItemAttribution}"]`, "적은 이름");
  expect(save().disabled).toBe(true);
  await press('[data-act="speaker-yes-lines"]'); await press('[data-act="save-draft"]');
  expect(calls.update.mock.calls[0]![0]).toMatchObject({ speakerYes: SPEAKER_YES_VERSION, items: [{ body: "내가 적은 줄" }, { attribution: "적은 이름", fromTalk: true }] });
});

it("says to ask the speaker when the server refuses for want of a yes", async () => {
  stored = [listOf({ items: made([{ kind: "text", body: "그래도 노를 저었어요.", fromTalk: true, said: "그래도 노를 저었어요.", bySpeaker: true }]), speakerYes: false })];
  calls.publish.mockRejectedValue(new ApiError({ status: 409, message: "no", code: "speaker_yes" }));
  await show(null); await press('[data-act="publish-list"]'); await press('[data-act="speaker-yes-lines"]'); await press('[data-act="confirm-publish"]');
  expect($('[role="alert"]').textContent).toBe(ko.speakerYesAsk);
});

it("offers no words for a talk that has none", async () => {
  await show("m2");
  expect($<HTMLSelectElement>("select").value).toBe("m2"); expect(host.querySelector("[data-talk-words]")).toBeNull();
});

it("while the sentence is open, lines are chosen and saved, and there is nothing to publish them with", async () => {
  speakerSentence.settled = false;
  await show(); await press(piece(2)); await press('[data-act="add-words"]'); await type(title, "배 이야기"); await press('[data-act="save-publish"]');
  expect($("[data-speaker-yes]").textContent).toBe(ko.speakerYesOpen); expect(host.querySelector("[data-speaker-yes] input")).toBeNull();
  expect($<HTMLButtonElement>('[data-act="confirm-publish"]').disabled).toBe(true);
  await press('[data-act="cancel-confirm-publish"]'); await press('[data-act="save-draft"]');
  expect(calls.create).toHaveBeenCalledTimes(1); expect(calls.publish).not.toHaveBeenCalled();
});

it("breaks a line where a clause ends, never leaves a word out, and leaves a short one whole", () => {
  expect(phrasesOf("물이 새는 배는 노를 더 세게 저어도 빨라지지 않아요")).toEqual(["물이 새는 배는 노를 더 세게 저어도 빨라지지 않아요"]);
  expect(phrasesOf("무서우면 작게 시작하고, 작은 배를 끝까지 저어 보세요.")).toEqual(["무서우면 작게 시작하고,", "작은 배를 끝까지 저어 보세요."]);
  expect(phrasesOf("Start with a small boat, and row it all the way across before you build a bigger one.")).toEqual(["Start with a small boat,", "and row it all the way across before you build a bigger one."]);
  expect(phrasesOf("해 보세요.")).toEqual(["해 보세요."]);
  for (const text of ["가고 보고 듣고 쓰고 그리고 나서 다시 가면 조금 달라요", SAID.join(" "), "a, b, c, d, e, f, g, h, i, j, k"]) {
    expect(phrasesOf(text).join(" ")).toBe(text); expect(phrasesOf(text).length).toBeLessThanOrEqual(3);
  }
  /* a word put right keeps the breaks; a rewritten line is broken anew */
  expect(phrasesAfter(["작은 배로", "시작했어요"], "작은 배로 시작했어요.")).toEqual(["작은 배로", "시작했어요."]);
  expect(phrasesAfter(["작은 배로", "시작했어요"], "노를 저었어요")).toEqual(["노를 저었어요"]);
});

const phrases = () => [...host.querySelectorAll(".waka-said-phrase")].map((one) => [...one.children].map((word) => word.textContent).join(" "));
it("shows where a line breaks before anybody sees it, and moves a break by one press on a word", async () => {
  await show(); await press(piece(0)); await press(piece(1)); await press('[data-act="add-words"]'); await press('[data-act="edit-line"]');
  expect(phrases()).toEqual(["작은 배로 시작했어요.", "물이 새는 줄도 몰랐어요."]);
  await press(".waka-said-phrase:nth-child(2) .waka-said-word:nth-child(3)");
  expect(phrases()).toEqual(["작은 배로 시작했어요.", "물이 새는", "줄도 몰랐어요."]);
  await press(".waka-said-phrase:nth-child(2) .waka-said-word:first-child");
  expect(phrases()).toEqual(["작은 배로 시작했어요. 물이 새는", "줄도 몰랐어요."]);
  await type(title, "배 이야기"); await press('[data-act="save-draft"]');
  expect(calls.create.mock.calls[0]![0].items[0].phrases).toEqual(["작은 배로 시작했어요. 물이 새는", "줄도 몰랐어요."]);
  /* as it was left, when the list is opened again; a line left whole stays whole */
  stored = [listOf({ items: made([{ kind: "text", body: "무서우면 작게 시작하고, 끝까지 저어 보세요.", fromTalk: true, phrases: null }]), speakerYes: false })];
  await act(async () => root.unmount()); root = createRoot(host);
  await show(null); await press('[data-act="edit-list"]'); await press('[data-act="edit-line"]');
  expect(phrases()).toEqual(["무서우면 작게 시작하고, 끝까지 저어 보세요."]);
});

it("puts Korean first and the words as they were said beside it", async () => {
  SAID.push("Start with a small boat.");
  try {
    await show(); await press(piece(3)); await press('[data-act="add-words"]'); await press('[data-act="edit-line"]'); await press('[data-act="in-korean"]');
    const korean = $<HTMLTextAreaElement>('[data-draft-item="0"] textarea');
    expect([korean.value, korean.placeholder]).toEqual(["", ko.saidKoreanLine]);
    expect($(".waka-said-original").textContent).toContain("Start with a small boat."); expect(host.querySelector(".waka-said-breaks")).toBeNull();
    await press('[data-act="as-said"]'); expect(korean.value).toBe("Start with a small boat."); await press('[data-act="in-korean"]');
    await type('[data-draft-item="0"] textarea', "작은 배로 시작하세요.");
    await type(title, "배 이야기"); await press('[data-act="save-draft"]');
    expect(calls.create.mock.calls[0]![0].items).toMatchObject([{ body: "작은 배로 시작하세요.", secondaryText: "Start with a small boat.", fromTalk: true }]);
  } finally { SAID.pop(); }
});

it("shows what was said beside a line that says something else, where the yes is asked", async () => {
  await show(); await press(piece(0)); await press('[data-act="add-words"]'); await press('[data-act="edit-line"]');
  await type(title, "배 이야기"); await press('[data-act="save-publish"]');
  expect(host.querySelector("[data-changed-line]"), "a line nobody touched was shown twice").toBeNull();
  await press('[data-act="cancel-confirm-publish"]'); await type('[data-draft-item="0"] textarea', "큰 배로 시작했어요."); await press('[data-act="save-publish"]');
  expect($("[data-changed-line]").textContent).toBe(`${ko.saidNow}큰 배로 시작했어요.${ko.saidOriginal}작은 배로 시작했어요.`);
  await press('[data-act="speaker-yes-lines"]'); await press('[data-act="confirm-publish"]');
  expect(calls.create.mock.calls[0]![0].items[0]).toMatchObject({ body: "큰 배로 시작했어요.", said: "작은 배로 시작했어요." });
});

it("a yes given before does not cover a line rewritten since", async () => {
  stored = [listOf({ status: "published", speakerYes: true, items: made([{ kind: "text", body: "그래도 노를 저었어요.", fromTalk: true, said: "그래도 노를 저었어요.", bySpeaker: true }]) })];
  await show(null); await press('[data-act="edit-list"]'); await press('[data-act="edit-line"]');
  const save = () => $<HTMLButtonElement>('[data-act="save-draft"]');
  expect(save().disabled).toBe(false);
  await type('[data-draft-item="0"] textarea', "노를 버렸어요.");
  expect(save().disabled).toBe(true); expect($("[data-changed-line]").textContent).toContain("그래도 노를 저었어요.");
  await press('[data-act="speaker-yes-lines"]'); expect(save().disabled).toBe(false);
});

it("another name on a published line of the speaker's asks for the yes", async () => {
  stored = [listOf({ status: "published", speakerYes: true, items: made([{ kind: "text", body: "그래도 노를 저었어요.", attribution: "노을강", fromTalk: true, said: "그래도 노를 저었어요.", bySpeaker: true }]) })];
  await show(null); await press('[data-act="edit-list"]'); await press('[data-act="edit-line"]');
  const save = () => $<HTMLButtonElement>('[data-act="save-draft"]');
  expect(save().disabled).toBe(false); await type(`[aria-label="${ko.broadcastItemAttribution}"]`, "다른 이름"); expect(save().disabled).toBe(true);
  await press('[data-act="speaker-yes-lines"]'); expect(save().disabled).toBe(false);
});

it("what somebody else said can be read and not pressed; where nobody is named, the organizer says it was the speaker", async () => {
  by = [false, null]; await show();
  expect([...host.querySelectorAll(".waka-said-another")].map((one) => one.textContent)).toEqual([`${ko.talkWordsAnother}${ko.talkWordsSpeakers}작은 배로 시작했어요.`, "물이 새는 줄도 몰랐어요."]);
  expect(host.querySelectorAll('[data-act="press-words"]')).toHaveLength(1); expect($('[data-voices="unknown"]').textContent).toBe(ko.talkWordsUnknown);
  await press('[data-act="press-words"]'); await press('[data-act="add-words"]'); await type(title, "배 이야기"); await press('[data-act="save-publish"]');
  const go = () => $<HTMLButtonElement>('[data-act="confirm-publish"]');
  expect($(".waka-said-self").textContent).toContain(ko.speakerSelfAsk);
  await press('[data-act="speaker-yes-lines"]'); expect(go().disabled).toBe(true);
  await press('[data-act="speaker-self"]'); expect(go().disabled).toBe(false); await press('[data-act="confirm-publish"]');
  expect(calls.publish).toHaveBeenCalledWith("l1", 1, SPEAKER_YES_VERSION, true);
});

it("arriving from a talk, its words are the page and its title is the list's; a line is pressed to be changed", async () => {
  /* the program's talks come after its words */
  await show("m1", []); await show();
  expect($("[data-choosing] h2").textContent).toBe("첫 강연"); expect(host.querySelector(title)).toBeNull();
  await press(piece(0)); expect($('[data-act="add-words"]').textContent).toBe(ko.talkWordsAdd.replace("{count}", "1")); await press('[data-act="add-words"]');
  expect($<HTMLInputElement>(title).value).toBe("첫 강연"); expect(host.querySelector("textarea")).toBeNull();
  await press('[data-act="edit-line"]'); expect(host.querySelectorAll("textarea")).toHaveLength(1);
  await type("[data-line-open] textarea", ""); expect(host.querySelectorAll("textarea"), "the line left while it was being written").toHaveLength(1);
});

it("a phrase read as a person takes no line away: the organizer says it is the speaker's, once", async () => {
  by = [false, true]; await show();
  expect(host.querySelectorAll('[data-act="the-speaker"]')).toHaveLength(1);
  calls.speakers.mockRejectedValueOnce(new Error("offline")); await press('[data-act="the-speaker"]');
  expect(host.querySelector('[data-act="the-speaker"]'), "said without being kept").not.toBeNull();
  await press('[data-act="the-speaker"]');
  expect(calls.speakers).toHaveBeenLastCalledWith("m1", 0); expect(host.querySelector(".waka-said-another")).toBeNull();
  await press(piece(0)); await press('[data-act="add-words"]'); await press('[data-act="save-draft"]');
  expect(calls.create.mock.calls[0]![0].items[0]).toMatchObject({ body: "작은 배로 시작했어요.", fromTalk: true });
});

it("asks for the yes when the server knows a typed line for the speaker's, and stops when that line goes", async () => {
  stored = [listOf({ status: "published", items: made([{ kind: "text", body: "내가 적은 줄" }]), speakerYes: null })];
  calls.update.mockImplementationOnce(() => { throw new ApiError({ status: 409, message: "no", code: "speaker_yes" }); });
  await show(null); await press('[data-act="edit-list"]'); await type('[data-draft-item="0"] textarea', "그래도 노를 저었어요"); await press('[data-act="save-draft"]');
  expect(host.querySelector("[data-speaker-yes] blockquote")).not.toBeNull(); expect($<HTMLButtonElement>('[data-act="save-draft"]').disabled).toBe(true);
  await type('[data-draft-item="0"] textarea', "내가 적은 줄"); expect(host.querySelector("[data-speaker-yes]")).toBeNull();
});

it.each([["said_in_title", ko.talkWordsInTitle], ["not_said", ko.talkWordsNotSaid], ["another_voice", ko.talkWordsAnotherIn]])("says why a line was refused: %s", async (code, why) => {
  calls.create.mockImplementationOnce(() => { throw new ApiError({ status: 400, message: "no", code }); });
  await show(); await press(piece(0)); await press('[data-act="add-words"]'); await type(title, "배 이야기"); await press('[data-act="save-draft"]');
  expect($('[role="alert"]').textContent).toBe(why);
});
