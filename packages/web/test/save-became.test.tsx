// @vitest-environment jsdom
/**
 * AN OPENED SAVE SHOWS WHAT IT BECAME (journeys audit, item 7, 2026-12-06).
 *
 * The earlier save the creature showed for a save, the other saves near it
 * and the readings the save feeds were gone once the bubble faded: an opened
 * save was only its own words. Here a save is opened from the archive and
 * the earlier save it connects with stands under a light, by its day, and WAKA
 * says why from its own bubble (founder, 2026-12-30: it was a cream sentence
 * nobody was saying over a card); the other close ones are one press at WAKA's
 * hand, the same row the list draws; pressing one opens it in place; with
 * nothing to show, nothing (no heading over an empty space) is drawn.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `lib/data` is where the archive's rows
 * enter it (see `one-note.test.tsx` for why that and not `lib/api`). In
 * `lib/api` only the two reads this part makes are swapped
 * (`fetchSaveReaction`, `fetchCloseSaves`): they are HTTP,
 * and what is under test is what the note draws from their answers. The rest
 * of `lib/api` is spread through. `helpers/archive` plays `Home`'s part,
 * mounting the archive inside the real recorder provider as `Home` does.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { Archive } from "./helpers/archive";

const rows = vi.hoisted(() => {
  const at = Date.UTC(2026, 10, 2, 19, 30);
  const row = (id: string, preview: string, days: number) => ({ id, preview, capturedMs: at - days * 86_400_000, category: null, attachments: [] });
  return { cabin: row("cabin", "A cabin built alone over three summers", 0), bakery: row("bakery", "The bakery that remembers every regular", 60), boat: row("boat", "A boat planked by one man", 90) };
});
const reads = vi.hoisted(() => ({
  reaction: vi.fn(), close: vi.fn(),
}));

vi.mock("../src/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/api")>(),
  fetchSaveReaction: (...args: unknown[]) => reads.reaction(...args),
  fetchCloseSaves: (...args: unknown[]) => reads.close(...args),
}));
vi.mock("../src/lib/data", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/data")>(),
  loadInspirations: async () => ({ inspirations: [rows.cabin, rows.bakery], total: 2, short: false }),
  loadInspiration: async (id: string) => {
    const row = id === "bakery" ? rows.bakery : id === "boat" ? rows.boat : rows.cabin;
    return { ...row, text: row.preview, reflections: [] };
  },
}));

let host: HTMLDivElement, root: Root, closeToBakery = true;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  reads.reaction.mockReset(); reads.close.mockReset();
  /* The cabin is close to the bakery; the bakery to nothing. */
  reads.close.mockImplementation(async (id: string) => (id === "cabin" && closeToBakery ? [BAKERY, { id: "boat", words: rows.boat.preview, photoId: null, savedAt: "2026-08-04T19:30:00Z" }] : []));
  closeToBakery = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

const BAKERY = { id: "bakery", words: rows.bakery.preview, photoId: null, savedAt: "2026-09-03T19:30:00Z" };
const linked = (why: string) => ({ phase: "ready", outcome: "link_with_why", link: { save: BAKERY, why }, ask: null });
const turns = async (n = 12) => { for (let i = 0; i < n; i += 1) await act(async () => { await Promise.resolve(); }); };
const became = () => host.querySelector(".waka-became");

const similar = () => [...host.querySelectorAll<HTMLButtonElement>(".waka-became button")].find(button => button.title === "Similar" || button.textContent === "Similar");
const unfold = async () => { await act(async () => similar()!.click()); };

async function open(lead: string, address: Partial<Parameters<typeof Archive>[0]> = {}): Promise<void> {
  await act(async () => root.render(<Archive locale="en-US" title="Saved" onBack={vi.fn()} {...address} />));
  await turns();
  const row = [...host.querySelectorAll<HTMLButtonElement>(".waka-list-row")].find(item => item.textContent?.includes(lead))!;
  await act(async () => row.click());
  await turns();
}

/* 2026-12-31: opened beside a photo with words, the page went to the list by itself and their words went over its top. */
it("opens the close ones under WAKA without moving the page, and the talk waits after them", async () => {
  const went = vi.fn(); Element.prototype.scrollIntoView = went;
  reads.reaction.mockResolvedValue({ phase: "ready", outcome: "none", link: null, thought: "One pair of hands, start to finish.", asks: [], ask: null });
  await open("A cabin", { onWaka: { ask: vi.fn(), notQuite: vi.fn() } });
  const order = () => [...became()!.querySelectorAll(".waka-became-waka, .jar-char-bubble-acts, .waka-became-part")].map(part => part.classList[0]);
  expect(order()).toEqual(["waka-became-waka", "jar-char-bubble-acts"]);
  await unfold(); await act(async () => { await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))); });
  expect(order(), "the talk stood where the list begins").toEqual(["waka-became-waka", "waka-became-part", "jar-char-bubble-acts"]);
  expect(went, "the page went by itself").not.toHaveBeenCalled();
  await unfold(); expect(order()).toEqual(["waka-became-waka", "jar-char-bubble-acts"]);
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

it("shows the earlier save under a light with its day, WAKA saying why, and the other close one behind one press", async () => {
  reads.reaction.mockResolvedValue(linked("A cabin by one pair of hands, a bakery that remembers by name."));
  await open("A cabin");
  expect(became()?.querySelector("[data-line]")?.textContent).toBe("A cabin by one pair of hands, a bakery that remembers by name.");
  expect(became()!.querySelector(".waka-became-says .jar-char-bubble-of")?.textContent, "nobody can tell who is talking").toBe("Two that connect");
  expect(became()!.querySelector(".waka-became-two .waka-line-light"), "nothing ties the two").not.toBeNull();
  expect(became()!.querySelector(".waka-became-two .waka-list-meta")?.textContent, "whose it is, and when").toBe("Yours, Sep 3");
  expect(became()!.querySelectorAll("[data-linked-save]"), "a list nobody asked for").toHaveLength(1);
  expect(similar()!.getAttribute("aria-expanded")).toBe("false");
  await unfold();
  expect(similar()!.getAttribute("aria-expanded")).toBe("true");
  const cards = [...became()!.querySelectorAll<HTMLButtonElement>("button[data-linked-save]")];
  expect(cards.map(card => card.querySelector(".waka-list-lead")?.textContent), "a save was left out, or listed twice").toEqual([rows.bakery.preview, rows.boat.preview]);
  for (const card of cards) expect(card.className, "not drawn as the saves list draws a save").toContain("waka-list-row");
  expect(became()!.querySelector(".waka-became-part")?.contains(cards[0]!), "the one with its line stands by itself").toBe(false);
  expect(became()!.querySelector(".waka-became-part")?.getAttribute("aria-label")).toBe("Similar");
  await unfold();
  expect(became()!.querySelector(".waka-became-part"), "the press that opened them closes them").toBeNull();

  /* The earlier save opens in place. */
  reads.reaction.mockResolvedValue({ phase: "none" });
  await act(async () => cards[0]!.click());
  await turns();
  expect(host.querySelector<HTMLTextAreaElement>(".waka-note-page")?.value).toBe(rows.bakery.preview);
});

/* Seen in a browser, 2026-12-28: the second save flashed and the list came
   back. The first one, losing its place, asked for its own close while the
   address still named it, and that stepped back over the press. */
it("opening the save it connects with asks for that address alone, never for a close of the first", async () => {
  reads.reaction.mockResolvedValue(linked("Made slowly."));
  const told = vi.fn();
  await open("A cabin", { noteAddress: "cabin", onNoteAddress: told });
  told.mockClear();
  await act(async () => became()!.querySelector<HTMLButtonElement>("button[data-linked-save]")!.click());
  await turns();
  expect(told.mock.calls).toEqual([["open", "bakery"]]);
  expect(host.querySelector<HTMLTextAreaElement>(".waka-note-page")?.value).toBe(rows.bakery.preview);
});

it("draws nothing when a save has no line, no close save and feeds nothing", async () => {
  closeToBakery = false;
  reads.reaction.mockResolvedValue({ phase: "none" });
  await open("A cabin");
  expect(host.querySelector(".waka-note-page")).not.toBeNull();
  expect(became(), "a heading over an empty space").toBeNull();
});

it("shows an earlier save with no line among the close ones, under the word that says what they are, and nothing for a save with nothing like it", async () => {
  closeToBakery = false;
  reads.reaction.mockResolvedValue({ phase: "none", outcome: "link_only", link: { save: BAKERY, why: null } });
  await open("A cabin");
  expect(became()?.querySelector("[data-line]"), "a line with no line to say").toBeNull();
  expect(became()?.querySelector(".waka-line-light, [data-linked-save]"), "an older one with nothing to say why it is there").toBeNull();
  await unfold();
  expect(became()?.querySelector("[data-linked-save]")?.getAttribute("data-linked-save")).toBe("bakery");
  expect(became()?.querySelector(".waka-became-part [data-linked-save]"), "a card with nothing to say why it is there").not.toBeNull();
});

it("says nothing under a save that was the first of its kind, long after", async () => {
  closeToBakery = false;
  reads.reaction.mockResolvedValue({ phase: "none", outcome: "first_of_kind", link: null });
  await open("A cabin");
  expect(became()).toBeNull();
});

it("keeps a close save from leaving unsaved words behind", async () => {
  reads.reaction.mockResolvedValue(linked("Made slowly."));
  await open("A cabin");
  const page = host.querySelector<HTMLTextAreaElement>(".waka-note-page")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(page, "A cabin built alone, and a note added");
    page.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await unfold();
  expect(became()?.querySelector("button[data-linked-save]"), "a press that would drop the edit").toBeNull();
  expect([...became()!.querySelectorAll("[data-linked-save] .waka-list-lead")].map(item => item.textContent)).toEqual([rows.bakery.preview, rows.boat.preview]);
});

/* FIRST-WEEK AUDIT, 2026-12-28: they said what is closer. */
it("shows their words where the line was, the line crossed out over them, and asks nothing of it again", async () => {
  const notQuite = vi.fn();
  reads.reaction.mockResolvedValue({ ...linked("They remember who comes."), old: "Both are built by hand." });
  await open("A cabin", { onWaka: { ask: vi.fn(), notQuite } });
  expect(became()?.querySelector("del")?.textContent).toBe("Both are built by hand.");
  expect(became()?.querySelector("[data-line]")?.textContent).toBe("They remember who comes.");
  expect(became()?.querySelector('[data-invites="chat"]'), "their own words are not asked about again").toBeNull();
  await act(async () => host.querySelector<HTMLButtonElement>(".jar-note-actions-trigger")!.click());
  expect([...host.querySelectorAll('[role="menuitem"]')].map(row => row.textContent)).not.toContain("Not quite");
});

/* 2026-12-30: "one press in, one back, place kept". */
it("comes back from a close one with the list still open", async () => {
  reads.reaction.mockImplementation(async (id: string) => id === "cabin" ? linked("Made slowly.") : { phase: "none" });
  const told = vi.fn();
  await open("A cabin", { noteAddress: "cabin", onNoteAddress: told });
  await unfold();
  await act(async () => became()!.querySelector<HTMLButtonElement>('.waka-became-part button[data-linked-save="boat"]')!.click());
  await turns();
  expect(host.querySelector<HTMLTextAreaElement>(".waka-note-page")?.value).toBe(rows.boat.preview);
  await act(async () => root.unmount());
  root = createRoot(host);
  await open("A cabin");
  expect(became()?.querySelector(".waka-became-part"), "they had to find their place again").not.toBeNull();
});
