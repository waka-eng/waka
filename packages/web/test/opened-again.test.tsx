// @vitest-environment jsdom
/**
 * AN OPENED INSPIRATION IS LOOKED AT FIRST (founder, 2026-12-30: "못생겼고 헷갈림").
 *
 * Its foot is "<" and ⋯; what adds to it is in the ⋯, in words; the first press
 * into the words, or an edit not saved yet, brings the tools; saving sends them
 * away again. And the talk begins on what WAKA said, with what they might ask.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `lib/data` is where the archive's rows
 * enter it, as in `save-became.test.tsx`. In `lib/api` the two reads of what a
 * save became and the write of its words (`fetchSaveReaction`,
 * `fetchCloseSaves`, `updateInspiration`) are HTTP; the rest is spread through. `helpers/archive`
 * plays `Home`'s part, with the real recorder provider.
 */
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";

import { Archive } from "./helpers/archive";
import { dateWords, noteStamp } from "../src/lib/words";

const at = vi.hoisted(() => Date.UTC(2026, 10, 2, 19, 30));
const reads = vi.hoisted(() => ({ reaction: vi.fn(), close: vi.fn(), update: vi.fn(), whole: vi.fn() }));
vi.mock("../src/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/api")>(),
  fetchSaveReaction: (...args: unknown[]) => reads.reaction(...args),
  fetchCloseSaves: (...args: unknown[]) => reads.close(...args),
  updateInspiration: (...args: unknown[]) => reads.update(...args),
}));
vi.mock("../src/lib/data", async (importOriginal) => {
  const rows = [
    { id: "words", preview: "A chair left by the window", capturedMs: at, category: null, attachments: [] },
    { id: "link", preview: "How a small shop lasts", capturedMs: at, category: null, attachments: [{ id: "l1", type: "link", url: "https://example.com/shop", label: "How a small shop lasts" }] },
    { id: "bare", preview: "Photo", capturedMs: at, category: null, attachments: [{ id: "p2", type: "image", url: "https://example.com/bare.jpg", label: "bare" }] },
    { id: "seen", preview: "A blue gate", capturedMs: at, category: null, attachments: [{ id: "p1", type: "image", url: "https://example.com/gate.jpg", label: "gate" }] },
  ];
  return {
    ...await importOriginal<typeof import("../src/lib/data")>(),
    loadInspirations: async () => ({ inspirations: rows, total: rows.length, short: false }),
    loadInspiration: async (id: string) => { await reads.whole(id); const row = rows.find(one => one.id === id)!; return { ...row, text: id === "link" || id === "bare" ? "" : row.preview, reflections: [] }; },
  };
});

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  reads.reaction.mockReset(); reads.reaction.mockResolvedValue({ phase: "none" });
  reads.close.mockReset(); reads.close.mockResolvedValue([]);
  reads.whole.mockReset(); reads.whole.mockResolvedValue(undefined);
  reads.update.mockReset(); reads.update.mockResolvedValue({});
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const turns = async (n = 14) => { for (let i = 0; i < n; i += 1) await act(async () => { await Promise.resolve(); }); };
async function open(id: string, more: Partial<Parameters<typeof Archive>[0]> = {}): Promise<void> {
  await act(async () => root.render(<Archive locale="en-US" title="Saved" onBack={vi.fn()} {...more} />));
  await turns();
  const row = [...host.querySelectorAll<HTMLButtonElement>(".waka-list-row")].find(item => item.textContent?.includes(({ link: "small shop", seen: "blue gate", bare: "Photo" } as Record<string, string>)[id] ?? "A chair"));
  if (row) { await act(async () => row.click()); await turns(); }
}
const foot = () => [...host.querySelectorAll<HTMLButtonElement>(".waka-note-row button")].map(button => button.getAttribute("aria-label") ?? button.textContent);
const words = () => host.querySelector<HTMLTextAreaElement>(".waka-note-page");
const menu = async () => { await act(async () => host.querySelector<HTMLButtonElement>(".jar-note-actions-trigger")!.click()); return [...host.querySelectorAll<HTMLElement>('[role="menuitem"]')]; };
const type = async (text: string) => act(async () => { const page = words()!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(page, text); page.dispatchEvent(new Event("input", { bubbles: true })); });

it("holds only the way back and the ⋯ while it is looked at, and what adds is in the ⋯ in words", async () => {
  await open("words");
  expect(foot()).toHaveLength(2);
  const rows = (await menu()).map(row => row.textContent);
  expect(rows.slice(0, 2)).toEqual(["Edit", "Add photo"]);
  expect(rows).toContain("Add file");
});

it("brings the tools with the first press into the words, and sends them away when it is saved", async () => {
  await open("words");
  await act(async () => { words()!.focus(); });
  expect(foot().length, "nothing to add with while writing").toBeGreaterThan(2);
  await type("A chair left by the window, and a lamp");
  await act(async () => [...host.querySelectorAll<HTMLButtonElement>(".waka-note-row button")].find(button => button.textContent === "Save")!.click());
  await turns();
  expect(reads.update).toHaveBeenCalledOnce();
  expect(foot(), "the tools stayed after it was saved").toHaveLength(2);
});

it("draws no empty field under a link with no words, and the ⋯ puts the caret in one", async () => {
  await open("link");
  expect(words(), "a field nobody is writing in").toBeNull();
  const add = (await menu())[0]!;
  expect(add.textContent).toBe("Add a word");
  await act(async () => add.click());
  expect(document.activeElement).toBe(words());
});

it("begins the talk on what WAKA said, with what they might ask, and has no such way without a connection", async () => {
  const said = "You keep the seat that is empty.", ask = "Why do I like empty seats?", talk = vi.fn();
  reads.reaction.mockResolvedValue({ phase: "ready", thought: said, asks: [ask] });
  await open("words", { onWaka: { ask: talk, notQuite: vi.fn() } });
  expect(host.querySelector(".waka-became-says .jar-char-bubble-of")?.textContent).toBe("From what you saved");
  expect(host.querySelector(".waka-became-says button.jar-char-bubble-door"), "a label that opens nothing").toBeNull();
  await act(async () => host.querySelector<HTMLButtonElement>(".waka-became-says .jar-char-bubble-act")!.click());
  expect(talk).toHaveBeenCalledWith({ id: "words", text: "A chair left by the window", sentence: said, asks: [ask] });
  await open("words", { onWaka: { notQuite: vi.fn() } });
  expect(host.querySelector(".waka-became-says button:not(.waka-companion-press)"), "a press that does nothing").toBeNull();
});

it("has the answer to a sentence that asks in sight, as home has it", async () => {
  const said = "Who do you keep the empty seat for?", talk = vi.fn();
  reads.reaction.mockResolvedValue({ phase: "ready", thought: said, asks: [] });
  await open("words", { onWaka: { ask: talk, notQuite: vi.fn() } });
  expect(host.querySelector(".waka-became-says .jar-char-bubble-act")?.textContent).toBe("Answer");
  await act(async () => host.querySelector<HTMLButtonElement>(".waka-became-says .jar-char-bubble-act")!.click());
  expect(talk).toHaveBeenCalledWith(expect.objectContaining({ sentence: said }));
});

/* jsdom has no layout, so what a browser does is played: with the list out while it is measured, a page that
   short is pulled to its top. */
it("keeps the place on the page while the picture's height is measured", async () => {
  const measured = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (this.closest("[data-measuring]")) this.closest(".waka-over--note")!.scrollTop = 0;
    return new DOMRect(0, 0, 200, 300);
  });
  await open("seen");
  const page = host.querySelector<HTMLElement>(".waka-over--note")!;
  page.scrollTop = 335; measured.mockClear();
  const wide = window.innerWidth;
  await act(async () => { window.innerWidth = wide + 100; window.dispatchEvent(new Event("resize")); });
  window.innerWidth = wide;
  expect(page.querySelector<HTMLElement>("[data-note]")!.style.getPropertyValue("--held"), "nothing was measured").toBe("300px");
  expect(measured).toHaveBeenCalled();
  expect(page.scrollTop, "the page went to its top").toBe(335);
  measured.mockRestore();
});

const page = () => host.querySelector<HTMLElement>("[data-note]");
const save = async () => { await act(async () => [...host.querySelectorAll<HTMLButtonElement>(".waka-note-row button")].find(button => button.textContent === "Save")!.click()); await turns(); };

/* Hidden until `data-has` says how much room it has (`opened.css`). Review, 2026-12-30: it never came. */
it("shows a picture whose words could not be read, with nothing written under it that they did not write", async () => {
  reads.whole.mockRejectedValue(new Error("500"));
  await open("seen");
  expect(page()?.hasAttribute("data-has"), "the picture went with the words").toBe(true);
  expect(words()?.value).toBe("A blue gate");
  await act(async () => root.unmount()); root = createRoot(host);
  await open("bare");
  expect(page()?.hasAttribute("data-has")).toBe(true);
  expect(words(), "a word nobody wrote").toBeNull();
});

it("makes a picture as small as it goes when there is no room left for it", async () => {
  /* jsdom lays nothing out: every height is 0, which is a phone with no room. */
  await open("seen");
  expect(page()?.style.getPropertyValue("--held"), "as large as with nothing under it").toBe("0px");
});

/* Seen in a browser at 390x664, 320x568, 844x390 and 1000x575; held here by the rule that did it. */
it("never shows half of what is pressed under WAKA: it waits, whole, in the foot, and only while the page is read", () => {
  const sheet = readFileSync("src/styles/opened.css", "utf8");
  expect(sheet).toMatch(/:has\(> \.waka-note-row > \.waka-note-bar--looking\) \.waka-became-says:not\(\.waka-became-helps\) > \.jar-char-bubble-acts \{ position: sticky; z-index: 4;/);
  /* At 320x568 with the text at 200% what held it began under the window, and it stood half out of it (2026-12-30). */
  expect(sheet, "what holds it is no taller than WAKA's words").toMatch(/\.waka-became-says:not\(\.waka-became-helps\) \{ display: contents; \}/);
});

it("shows a picture a moment after the press, however slow its words are, and never takes it away again", async () => {
  let arrive!: () => void;
  reads.whole.mockReturnValue(new Promise<void>(resolve => { arrive = resolve; }));
  await act(async () => root.render(<Archive locale="en-US" title="Saved" onBack={vi.fn()} />)); await turns();
  vi.useFakeTimers();
  try {
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>(".waka-list-row")].find(row => row.textContent?.includes("blue gate"))!.click());
    await act(async () => { vi.advanceTimersByTime(600); });
    expect(page()?.hasAttribute("data-has"), "shown before its room was known").toBe(false);
    await act(async () => { vi.advanceTimersByTime(200); });
    expect(page()?.getAttribute("data-has"), "it waits for the words").toBe("late");
  } finally { vi.useRealTimers(); }
  await act(async () => arrive()); await turns();
  expect(page()?.getAttribute("data-has"), "its height changed under them").toBe("late");
});

it("takes away what WAKA said of the old words when new ones are saved, and asks again", async () => {
  const older = { id: "older", words: "An old bench by the river", photoId: null, savedAt: new Date(at).toISOString(), kind: "note" };
  reads.reaction.mockResolvedValue({ phase: "ready", outcome: "link_with_why", link: { save: older, why: "You keep the seat that is empty." }, asks: [] });
  await open("words", { onWaka: { ask: vi.fn(), notQuite: vi.fn() } });
  expect(host.querySelector("[data-line]")?.textContent).toBe("You keep the seat that is empty.");
  const asked = reads.reaction.mock.calls.length;
  /* What the server answers for words WAKA leaves alone. */
  reads.reaction.mockResolvedValue({ phase: "none", still: true });
  await act(async () => words()!.focus()); await type("I cannot do this any more"); await save();
  expect(reads.reaction.mock.calls.length, "never asked again").toBe(asked + 1);
  expect(host.querySelector(".waka-became, [data-line], .waka-line-light, [data-linked-save]"), "said over other words").toBeNull();
  expect(foot(), "more than any inspiration WAKA leaves alone has").toHaveLength(2);
});

/* HELP NEVER WAITS (2026-12-30): on home after a save, and here after one. */
const helped = () => [...host.querySelectorAll<HTMLElement>(".waka-became :is(.jar-char-bubble-reading, .jar-char-bubble-act)")].map(one => one.textContent);
const saveNew = async (text: string) => { await act(async () => words()!.focus()); await type(text); await save(); };

it.each([["en-US", "Saved", "See who you can call"], ["ko-KR", "저장했어요", "사람이 받는 전화 보기"]] as const)("in %s, shows the way to somebody beside WAKA once such words are saved, and nothing else", async (locale, saved, row) => {
  const somebody = vi.fn(), goesTo = vi.fn(function (this: Element) { return this.className; });
  /* Under a picture it was behind the bar (seen at 390x664 and 320x568). jsdom has no such method. */
  Element.prototype.scrollIntoView = goesTo; onTestFinished(() => { delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView; });
  reads.close.mockResolvedValue([{ id: "older", words: "An old bench", photoId: null, savedAt: new Date(at).toISOString(), kind: "note" }]);
  await open("words", { locale, onWaka: { ask: vi.fn(), notQuite: vi.fn(), somebody } });
  reads.reaction.mockResolvedValue({ phase: "none", still: true, help: "now" });
  await act(async () => words()!.focus()); await type("I do not want to wake up");
  await act(async () => [...host.querySelectorAll<HTMLButtonElement>(".waka-note-row button")].find(button => ["Save", "저장"].includes(button.textContent ?? ""))!.click()); await turns();
  expect(helped()).toEqual([saved, row]);
  expect(host.querySelector(".waka-became .waka-companion"), "nobody says it").not.toBeNull();
  expect(goesTo.mock.results.map(one => one.value), "it may stand behind the bar").toContain("waka-became-says waka-became-helps");
  expect(host.querySelector(".waka-became :is([data-invites], [data-linked-save], .waka-became-near, .jar-char-bubble-of)"), "a talk, or another of theirs, beside it").toBeNull();
  await act(async () => host.querySelector<HTMLButtonElement>(".waka-became .jar-char-bubble-act")!.click());
  expect(somebody).toHaveBeenCalledWith(true);
  const again = async () => { await act(async () => root.unmount()); root = createRoot(host); await open("words", { locale, onWaka: { notQuite: vi.fn(), somebody } }); };
  await again();
  expect(helped(), "gone when they came back from the numbers").toEqual([saved, row]);
  await again();
  expect(helped(), "it stands there for good").toEqual([]);
});

/* 2026-12-31: with no network nothing answers, and "<" saves the words and takes the page away. */
it("with no network the row stands by itself, and never says that it is saved", async () => {
  await open("words", { profileId: "p1", scope: { accountId: "a1", profileId: "p1" }, onWaka: { notQuite: vi.fn(), somebody: vi.fn() } });
  reads.reaction.mockRejectedValue(new TypeError("Failed to fetch")); reads.update.mockRejectedValue(new TypeError("Failed to fetch"));
  await saveNew("I do not want to wake up");
  expect(helped()).toEqual(["See who you can call"]);
  /* The page could not be read again from here, so it is not left. */
  await act(async () => host.querySelector<HTMLButtonElement>(".waka-became .jar-char-bubble-act")!.click());
  expect(document.querySelectorAll(".waka-there li")).toHaveLength(2);
  await act(async () => { document.querySelector<HTMLButtonElement>(".waka-page:has(.waka-there) .chat-back-now")!.click(); await new Promise(done => setTimeout(done, 50)); });
  expect(document.querySelector(".waka-there")).toBeNull(); expect(words()?.value).toBe("I do not want to wake up"); expect(helped()).toEqual(["See who you can call"]);
});
it("words changed and left by \"<\" have it on the list they come back to, and other words do not", async () => {
  let leave: (() => void) | null = null;
  const there = () => host.querySelector("[data-help-here]")?.textContent ?? null;
  await open("words", { onNoteOpen: (close: (() => void) | null) => { leave = close; }, onWaka: { notQuite: vi.fn(), somebody: vi.fn() } });
  await act(async () => words()!.focus()); await type("In the film the husband hits his wife"); await act(async () => leave!()); await turns();
  expect(there()).toBeNull();
  await act(async () => [...host.querySelectorAll<HTMLButtonElement>(".waka-list-row")].find(row => row.textContent?.includes("In the film"))!.click()); await turns();
  await act(async () => words()!.focus()); await type("I do not want to wake up"); await act(async () => leave!()); await turns();
  expect(there()).toBe("See who you can call");
});

it("does not show it each time the inspiration is opened, nor under another one that is opened after", async () => {
  let leave: (() => void) | null = null;
  const more = { onNoteOpen: (close: (() => void) | null) => { leave = close; }, onWaka: { notQuite: vi.fn(), somebody: vi.fn() } };
  reads.reaction.mockResolvedValue({ phase: "none", still: true, help: "any" });
  await open("words", more);
  expect(helped()).toEqual([]);
  await saveNew("I do not want to wake up");
  expect(helped()).toHaveLength(2);
  await act(async () => leave!()); await turns();
  await open("seen", more);
  expect(words()?.value).toBe("A blue gate");
  expect(helped(), "carried to another one").toEqual([]);
  await act(async () => leave!()); await turns();
  await act(async () => [...host.querySelectorAll<HTMLButtonElement>(".waka-list-row")].find(row => row.textContent?.includes("wake up"))!.click()); await turns();
  expect(words()).not.toBeNull();
  expect(helped(), "it comes back by itself").toEqual([]);
});

it("opened again, the last of theirs that says so has the row by itself: no \"Saved\", and nothing beside it", async () => {
  const somebody = vi.fn();
  reads.close.mockResolvedValue([{ id: "older", words: "An old bench", photoId: null, savedAt: new Date(at).toISOString(), kind: "note" }]);
  reads.reaction.mockResolvedValue({ phase: "none", still: true, help: "any", last: true });
  await open("words", { onWaka: { notQuite: vi.fn(), somebody } });
  expect(helped()).toEqual(["See who you can call"]);
  expect(host.querySelector(".waka-became :is(.waka-companion, [data-linked-save], .waka-became-near)")).toBeNull();
  await act(async () => host.querySelector<HTMLButtonElement>(".waka-became .jar-char-bubble-act")!.click());
  expect(somebody).toHaveBeenCalledWith(false);
});

it("shows it when the answer is slow, and when the first two asks do not arrive; after three it is quiet, as home is", async () => {
  await open("words", { onWaka: { notQuite: vi.fn(), somebody: vi.fn() } });
  let arrive!: (answer: unknown) => void;
  reads.reaction.mockReturnValueOnce(new Promise(resolve => { arrive = resolve; }));
  /* REPLACES "nothing until the server answers" (2026-12-31): the page reads the words itself. */
  await saveNew("I do not want to wake up");
  expect(helped(), "it waited for an answer").toEqual(["Saved", "See who you can call"]);
  await act(async () => arrive({ phase: "none", still: true, help: "any" })); await turns();
  expect(helped()).toEqual(["Saved", "See who you can call"]);
  vi.useFakeTimers();
  try {
    const wait = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(2_000); }); await turns(); };
    reads.reaction.mockRejectedValueOnce(new Error("offline")).mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ phase: "none", still: true, help: "any" });
    await saveNew("I do not want to wake up tomorrow"); await wait();
    expect(helped(), "one bad moment on a train took it away").toEqual(["Saved", "See who you can call"]);
    reads.reaction.mockReset(); reads.reaction.mockRejectedValue(new Error("offline"));
    await saveNew("I do not want to wake up at all"); await wait(); await wait();
    expect(reads.reaction).toHaveBeenCalledTimes(3);
    expect(helped()).toEqual([]);
  } finally { vi.useRealTimers(); }
});

/* jsdom draws no lines: seen at 390, 320 and 667 wide. */
it("evens the lines of a few words while they are read, not while they are written, and never a long text", async () => {
  await open("words");
  expect(page()!.dataset.brief).toBe("even");
  await act(async () => words()!.focus());
  expect(page()!.dataset.brief, "a press moved the lines").toBe("even");
  await type("A chair left by the window, and a lamp");
  expect(page()!.dataset.brief, "each letter moves every line").toBe("");
  await type("A chair left by the window. ".repeat(8)); await save();
  expect(page()!.dataset.brief).toBeUndefined();
  expect(readFileSync("src/styles/opened.css", "utf8")).toMatch(/\[data-brief="even"\] \.waka-note-page \{ text-wrap: balance; \}/);
});

it("puts the caret after their words, not before them", async () => {
  await open("words");
  const edit = (await menu())[0]!;
  expect(edit.textContent).toBe("Edit");
  await act(async () => edit.click());
  expect(document.activeElement).toBe(words());
  expect(words()!.selectionStart).toBe("A chair left by the window".length);
});

it("lets go of the field when it is saved, so the next letter is not lost", async () => {
  await open("words");
  await act(async () => words()!.focus()); await type("A chair left by the window, and a lamp");
  expect(document.activeElement).toBe(words());
  await save();
  expect(document.activeElement, "a caret in words that are only being read").not.toBe(words());
});

/* jsdom has no layout: seen in a browser at 667x375 and 844x390, held here by the rules that did it. */
it("keeps the \u22ef menu inside a window on its side, and the page from going sideways", () => {
  const sheet = readFileSync("src/styles/opened.css", "utf8");
  expect(sheet).toMatch(/\.waka-add-menu\.jar-draft-menu \{ max-height: calc\(100dvh[^}]*overflow-y: auto/);
  expect(sheet).toMatch(/\.waka-over\.waka-over--note \{ overflow-x: clip; \}/);
  expect(sheet, "wider than the window").not.toMatch(/inset-inline: -\d+vw/);
  /* Its mark stands in its corner wherever a picture is drawn, home's too. */
  expect(readFileSync("src/styles/claims.css", "utf8")).toMatch(/\n\.waka-note-picture \{ position: relative;/);
});

/* One inspiration read 18 September in a list and 17 September opened: a made-up fixture, held here all the same. */
it("says the same day in a list and on its own page, on either side of midnight", () => {
  for (const ms of [new Date(2026, 8, 18, 0, 5).getTime(), new Date(2026, 8, 17, 23, 55).getTime()])
    for (const locale of ["ko-KR", "en-US"] as const) expect(noteStamp(ms, at, locale).startsWith(dateWords(ms, at, locale))).toBe(true);
});
