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
import { piecesOf, quotesFrom } from "../src/lib/talk-words";

const SAID = ["작은 배로 시작했어요. 물이 새는 줄도 몰랐어요.", "그래도 노를 저었어요."];
let host: HTMLDivElement, root: Root, stored: ApiAuthoredBroadcastList[];
const calls = { create: vi.fn(), update: vi.fn(), publish: vi.fn() };
const listOf = (more: Partial<ApiAuthoredBroadcastList>) => ({
  id: "l1", audience: "cohort", groupId: "g", groupName: "겨울학교", groupMomentId: "m1", momentTitle: "첫 강연", title: "배 이야기", intro: null, status: "draft", revision: 1,
  publishedAt: null, archivedAt: null, createdAt: "2026-12-30T00:00:00.000Z", updatedAt: "2026-12-30T00:00:00.000Z", counts: { openers: null, savers: null }, items: [], ...more,
} as ApiAuthoredBroadcastList);
const made = (items: Array<Record<string, unknown>>) => items.map((item, position) => ({ id: `i${position}`, position, revision: 1, savers: null, secondaryText: null, attribution: null, url: null, ...item })) as ApiAuthoredBroadcastList["items"];
const api: BroadcastAuthorApi = {
  list: async () => stored,
  create: async (input) => { calls.create(input); return stored[0] = listOf({ title: input.title, items: made(input.items as never), speakerYes: false }); },
  update: async (id, input) => { calls.update(input); return stored[0] = listOf({ ...stored[0], revision: input.expectedRevision + 1, items: made(input.items as never) }); },
  publish: async (id, revision, yes) => { await calls.publish(id, revision, yes); return stored[0] = listOf({ ...stored[0], status: "published", speakerYes: true }); },
  archive: async () => stored[0]!,
  words: async (momentId) => (momentId === "m1" ? SAID : null),
};
const $ = <T extends HTMLElement>(selector: string) => host.querySelector<T>(selector)!;
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 5)); });
const press = async (selector: string) => { await act(async () => $(selector).click()); await settle(); };
const type = (selector: string, value: string) => act(async () => {
  const field = $<HTMLInputElement>(selector), of = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(of.prototype, "value")!.set!.call(field, value); field.dispatchEvent(new Event("input", { bubbles: true }));
});
const show = async (talk: string | null = "m1") => {
  await act(async () => root.render(<MemoryRouter><BroadcastComposer locale="ko-KR" api={api} targetLabel="겨울학교" peopleCount={9} canOpen={false} storageId="cohort:g"
    moments={[{ id: "m1", title: "첫 강연" }, { id: "m2", title: "둘째 강연" }]} startWithTalk={talk} copyTargets={[{ id: "g2", name: "봄학교" }]} onCopyToCohort={async () => undefined} /></MemoryRouter>));
  await settle();
};
const piece = (at: number) => `.waka-said-piece:nth-child(${at + 1})`;
const title = 'input[maxlength="160"]';

const asItStands = speakerSentence.settled;
beforeEach(() => {
  speakerSentence.settled = true;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); stored = []; Object.values(calls).forEach((call) => call.mockReset());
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
  expect($<HTMLSelectElement>('select').value).toBe("m1");
  await press(piece(0)); await press(piece(1));
  expect($(piece(0)).getAttribute("aria-pressed")).toBe("true");
  await press('[data-act="add-words"]');
  /* as students will see it: one line, no name */
  expect([...host.querySelectorAll(".waka-bc-preview-row")].map((row) => row.textContent)).toEqual(["작은 배로 시작했어요. 물이 새는 줄도 몰랐어요."]);
  expect($(piece(0)).textContent).toContain("넣었어요");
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
  await press('[data-act="talk-words"]'); await press(piece(2)); await type(".waka-said-foot input", "적은 이름"); await press('[data-act="add-words"]');
  expect(save().disabled).toBe(true);
  await press('[data-act="speaker-yes-lines"]'); await press('[data-act="save-draft"]');
  expect(calls.update.mock.calls[0]![0]).toMatchObject({ speakerYes: SPEAKER_YES_VERSION, items: [{ body: "내가 적은 줄" }, { attribution: "적은 이름", fromTalk: true }] });
});

it("says to ask the speaker when the server refuses for want of a yes", async () => {
  stored = [listOf({ items: made([{ kind: "text", body: "그래도 노를 저었어요.", fromTalk: true }]), speakerYes: false })];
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
