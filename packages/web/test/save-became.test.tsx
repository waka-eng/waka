// @vitest-environment jsdom
/**
 * AN OPENED SAVE SHOWS WHAT IT BECAME (journeys audit, item 7, 2026-12-06).
 *
 * The earlier save the creature showed for a save, the other saves near it
 * and the readings the save feeds were gone once the bubble faded: an opened
 * save was only its own words. Here a save is opened from the archive and
 * the earlier save it connects with (as that save, under the one line why;
 * founder, 2026-12-26, the reaction's own line is no longer said), another
 * close save and two readings are read under the words; pressing either
 * save opens it in place; with nothing to show, nothing (no heading over an
 * empty space) is drawn.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `lib/data` is where the archive's rows
 * enter it (see `one-note.test.tsx` for why that and not `lib/api`). In
 * `lib/api` only the three reads this part makes are swapped
 * (`fetchSaveReaction`, `fetchSaveThemes`, `fetchCloseSaves`): they are HTTP,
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
  reaction: vi.fn(), themes: vi.fn(), close: vi.fn(),
}));

vi.mock("../src/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/api")>(),
  fetchSaveReaction: (...args: unknown[]) => reads.reaction(...args),
  fetchSaveThemes: (...args: unknown[]) => reads.themes(...args),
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
  reads.reaction.mockReset(); reads.themes.mockReset(); reads.close.mockReset();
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

async function open(lead: string): Promise<void> {
  await act(async () => root.render(<Archive locale="en-US" title="Saved" onBack={vi.fn()} />));
  await turns();
  const row = [...host.querySelectorAll<HTMLButtonElement>(".waka-list-row")].find(item => item.textContent?.includes(lead))!;
  await act(async () => row.click());
  await turns();
}

it("shows the earlier save under its one line, the other save it is close to and the readings it feeds, lit by state", async () => {
  reads.reaction.mockResolvedValue(linked("A cabin by one pair of hands, a bakery that remembers by name."));
  reads.themes.mockResolvedValue([
    { id: "s1", statement: "Wants a life with fewer, longer projects", state: "active" },
    { id: "s2", statement: "Drawn to work done by hand", state: "emerging" },
  ]);
  await open("A cabin");
  expect(became()?.querySelector("[data-line]")?.textContent).toBe("A cabin by one pair of hands, a bakery that remembers by name.");
  const earlier = became()!.querySelector<HTMLButtonElement>("button[data-linked-save]")!;
  expect(earlier.className, "not drawn as the saves list draws a save").toContain("waka-list-row");
  expect(earlier.querySelector(".waka-list-lead")?.textContent).toBe(rows.bakery.preview);
  expect([...became()!.querySelectorAll("button.waka-became-save")].map(item => item.textContent), "the linked save was listed a second time").toEqual([rows.boat.preview]);
  const themes = [...(became()?.querySelectorAll(".waka-became-theme") ?? [])];
  expect(themes.map(item => [item.textContent, item.className])).toEqual([
    ["Wants a life with fewer, longer projects", "waka-became-theme waka-became-theme--active"],
    ["Drawn to work done by hand", "waka-became-theme waka-became-theme--emerging"],
  ]);
  expect([...became()!.querySelectorAll(".waka-became-part")].map(item => item.textContent).join(" "), "a state is light, never a word or a count").not.toMatch(/\d|active|emerging/i);

  /* The earlier save opens in place. */
  reads.reaction.mockResolvedValue({ phase: "none" });
  reads.themes.mockResolvedValue([]);
  await act(async () => earlier.click());
  await turns();
  expect(host.querySelector<HTMLTextAreaElement>(".waka-note-page")?.value).toBe(rows.bakery.preview);
});

it("draws nothing when a save has no line, no close save and feeds nothing", async () => {
  closeToBakery = false;
  reads.reaction.mockResolvedValue({ phase: "none" });
  reads.themes.mockResolvedValue([]);
  await open("A cabin");
  expect(host.querySelector(".waka-note-page")).not.toBeNull();
  expect(became(), "a heading over an empty space").toBeNull();
});

it("shows the nearest earlier save alone when no line stood, and nothing for a save with nothing like it", async () => {
  closeToBakery = false;
  reads.reaction.mockResolvedValue({ phase: "none", outcome: "link_only", link: { save: BAKERY, why: null } });
  reads.themes.mockResolvedValue([]);
  await open("A cabin");
  expect(became()?.querySelector("[data-line]"), "a line with no line to say").toBeNull();
  expect(became()?.querySelector("[data-linked-save]")?.getAttribute("data-linked-save")).toBe("bakery");
});

it("says nothing under a save that was the first of its kind, long after", async () => {
  closeToBakery = false;
  reads.reaction.mockResolvedValue({ phase: "none", outcome: "first_of_kind", link: null });
  reads.themes.mockResolvedValue([]);
  await open("A cabin");
  expect(became()).toBeNull();
});

it("keeps a close save from leaving unsaved words behind", async () => {
  reads.reaction.mockResolvedValue(linked("Made slowly."));
  reads.themes.mockResolvedValue([]);
  await open("A cabin");
  const page = host.querySelector<HTMLTextAreaElement>(".waka-note-page")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(page, "A cabin built alone, and a note added");
    page.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(became()?.querySelector("button"), "a press that would drop the edit").toBeNull();
  expect(became()?.querySelector("[data-linked-save] .waka-list-lead")?.textContent).toBe(rows.bakery.preview);
  expect(became()?.querySelector(".waka-became-save")?.textContent).toBe(rows.boat.preview);
});
