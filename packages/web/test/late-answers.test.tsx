// @vitest-environment jsdom
/**
 * ═══ AN ANSWER THAT COMES LATE TOUCHES ONLY THE NOTE IT IS ABOUT (2026-12-29) ═══
 *
 * A note can be left while its save is still going. The answer then acted on
 * whichever note was open: it closed that one, stopped its letters being kept
 * on the device, or put its words into the first one's draft and lost that
 * one's edit. And the second note could not be written in at all until the
 * first had its answer.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` (the list and each note's
 * whole text) and `lib/api`, spread through with only the writes swapped;
 * every one is held until a case answers it, so "meanwhile" is a place to
 * stand in. `helpers/archive` plays `Home`'s part. The real `SavesOverlay`,
 * the real drafts and the real storage run.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Archive } from "./helpers/archive";

interface Held { id: string; ok: (value?: unknown) => void; no: (error: unknown) => void }
const S = vi.hoisted(() => ({ text: {} as Record<string, string>, writes: [] as Array<Held & { text: string; was?: string }>, reads: [] as Held[], holdReads: false }));
const hold = <T extends object>(into: Array<Held & T>, id: string, extra: T): Promise<unknown> => new Promise((ok, no) => { into.push({ id, ok, no, ...extra } as Held & T); });

vi.mock("../src/lib/api", async (original) => ({ ...(await original<typeof import("../src/lib/api")>()),
  fetchAttachmentUrl: async (id: string) => `https://bucket.test/${id}`,
  updateInspiration: async (id: string, patch: { text: string; was?: string }) => { await hold(S.writes, id, patch); S.text[id] = patch.text; return { id }; },
  deleteInspiration: async () => undefined,
}));
vi.mock("../src/lib/data", async (original) => ({ ...(await original<typeof import("../src/lib/data")>()),
  loadInspirations: async () => ({ inspirations: Object.keys(S.text).map(row), total: Object.keys(S.text).length, short: false }),
  loadInspiration: async (id: string) => { if (S.holdReads) await hold(S.reads, id, {}); return { ...row(id), text: S.text[id], reflections: [] }; },
}));
const row = (id: string) => ({ id, preview: S.text[id]!, capturedMs: Date.UTC(2026, 9, 8), category: null, attachments: [] });

import { ApiError } from "../src/lib/api/http";
import { editToLookAt, noteEditsWaiting, readNoteEdit } from "../src/lib/note-edit-drafts";
import { weekOutboxWaiting } from "../src/lib/week-outbox";

const scope = { accountId: "acc", profileId: "p" };
let host: HTMLDivElement, root: Root, close: (() => void) | null = null;
const settle = async () => { for (let i = 0; i < 12; i += 1) await act(async () => { await Promise.resolve(); }); };
const page = () => host.querySelector<HTMLTextAreaElement>("textarea.waka-note-page");
const type = (text: string) => act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(page(), text); page()!.dispatchEvent(new Event("input", { bubbles: true })); });
const save = () => act(async () => host.querySelector<HTMLButtonElement>(".waka-dock-tool--keep")!.click());
const back = async () => { await act(async () => close!()); await settle(); };
const pick = async (words: string) => { await act(async () => [...host.querySelectorAll<HTMLButtonElement>(".waka-list-row")].find((one) => one.textContent!.includes(words))!.click()); await settle(); };
const answer = async (at: number, error?: unknown) => { await act(async () => { if (error) S.writes[at]!.no(error); else S.writes[at]!.ok(); }); await settle(); };
const elsewhere = () => new ApiError({ status: 409, code: "changed_elsewhere", message: "x" });

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); S.text = { a: "First one", b: "Second one" }; S.writes.length = 0; S.reads.length = 0; S.holdReads = false;
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<Archive locale="en-US" title="Saved" onBack={() => undefined} profileId="p" scope={scope} onNoteOpen={(way) => { close = way; }} />));
  await settle();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

/** The first is edited, saved and left before its answer; the second is open. */
const leftForTheSecond = async (typed = "Second one, going on") => {
  await pick("First one"); await type("First one, edited"); await save(); await back();
  expect(page()).toBeNull();
  await pick("Second one"); if (typed) await type(typed);
};

it("the second is open to be written in while the first is still being sent", async () => {
  await leftForTheSecond("");
  expect(page()?.readOnly).toBe(false);
  expect(host.textContent).not.toContain("Saving…");
});
it("saved: the second stays open with its words, and its next letters are kept too", async () => {
  await leftForTheSecond(); await answer(0);
  expect(page()?.value).toBe("Second one, going on");
  await type("Second one, going on and on");
  expect(readNoteEdit(scope, "b")?.text).toBe("Second one, going on and on");
  expect(readNoteEdit(scope, "a")).toBeNull();
});
it("left by going back twice, which saves on the way out: the same", async () => {
  await pick("First one"); await type("First one, edited"); await back(); await back();
  expect(page()).toBeNull();
  await pick("Second one"); await type("Second one, going on"); await answer(0);
  expect(page()?.value).toBe("Second one, going on");
});
it("changed on another device: each keeps its own words, and the first is kept for a look", async () => {
  await leftForTheSecond(); S.text.a = "First one, from the other phone"; await answer(0, elsewhere());
  expect(page()?.value).toBe("Second one, going on");
  expect(readNoteEdit(scope, "a")?.text).toBe("First one, edited");
  expect(editToLookAt("acc")).toEqual({ profileId: "p", id: "a" });
  await save(); expect(S.writes[1]).toMatchObject({ id: "b", text: "Second one, going on", was: "Second one" }); await answer(1);
  /* and opened again, both versions are there, and it still needs that look until it is saved */
  await back(); await pick("First one");
  expect(page()?.value).toBe("First one, edited\n\nFirst one, from the other phone");
  await type(`${page()!.value}!`); expect(editToLookAt("acc")?.id).toBe("a");
  await save(); await answer(2); expect(editToLookAt("acc")).toBeNull(); expect(readNoteEdit(scope, "a")).toBeNull();
});
it("not taken at all: the second is not told so, and the first is found again", async () => {
  await leftForTheSecond(); await answer(0, new ApiError({ status: 400, message: "x" }));
  expect(host.textContent).not.toContain("save"); expect(editToLookAt("acc")?.id).toBe("a");
});
it("no network: it goes by itself, and the second is not told it is waiting", async () => {
  await leftForTheSecond(); await answer(0, new ApiError({ status: 0, message: "x" }));
  expect(noteEditsWaiting("acc")).toBe(1); expect(host.textContent).not.toContain("It will send itself"); expect(page()?.value).toBe("Second one, going on");
});
it("deleted on another device: its words become a new one, and the second is not closed", async () => {
  await leftForTheSecond(); await answer(0, new ApiError({ status: 404, message: "x" }));
  expect(weekOutboxWaiting(scope)).toBe(1); expect(page()?.value).toBe("Second one, going on");
});
it("left for good before the answer: what was not taken is still kept", async () => {
  await pick("First one"); await type("First one, edited"); await save();
  await act(async () => root.unmount()); await answer(0, elsewhere());
  expect(editToLookAt("acc")?.id).toBe("a");
  root = createRoot(host);
});
it("opened again before the answer: it shows what was saved, and can be written in", async () => {
  await pick("First one"); await type("First one, edited"); await save(); await back(); await pick("First one");
  await answer(0); expect(page()?.value).toBe("First one, edited");
  await type("First one, edited again"); expect(readNoteEdit(scope, "a")?.text).toBe("First one, edited again");
});
it("not reached while it is being sent: Delete waits for the answer, so an edit never outlives what was deleted", async () => {
  await pick("First one"); await type("First one, edited"); await save();
  expect(host.querySelector<HTMLButtonElement>('.waka-note-bar--saved [aria-label="Delete"]')?.disabled).toBe(true);
});
