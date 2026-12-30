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
import { afterEach, beforeEach, expect, it, vi } from "vitest";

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

it("shows a picture a moment after the press, however slow its words are, and never takes it away again", async () => {
  let arrive!: () => void;
  reads.whole.mockReturnValue(new Promise<void>(resolve => { arrive = resolve; }));
  await act(async () => root.render(<Archive locale="en-US" title="Saved" onBack={vi.fn()} />)); await turns();
  vi.useFakeTimers();
  try {
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>(".waka-list-row")].find(row => row.textContent?.includes("blue gate"))!.click());
    await act(async () => { vi.advanceTimersByTime(1100); });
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
  reads.reaction.mockResolvedValue({ phase: "none", still: true, help: "any" });
  await act(async () => words()!.focus()); await type("I cannot do this any more"); await save();
  expect(reads.reaction.mock.calls.length, "never asked again").toBe(asked + 1);
  expect(host.querySelector(".waka-became, [data-line], .waka-line-light, [data-linked-save]"), "said over other words").toBeNull();
  expect(foot(), "more than any inspiration WAKA leaves alone has").toHaveLength(2);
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
