// @vitest-environment jsdom
/**
 * AN OPENED SAVE SHOWS WHAT IT BECAME (journeys audit, item 7, 2026-12-06).
 *
 * The line the creature said to a save, the earlier saves it noticed and the
 * readings the save feeds were gone once the bubble faded: an opened save was
 * only its own words. Here a save is opened from the archive and its line, a
 * close save and two readings are read under the words; pressing the close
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
  return { cabin: row("cabin", "A cabin built alone over three summers", 0), bakery: row("bakery", "The bakery that remembers every regular", 60) };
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
    const row = id === "bakery" ? rows.bakery : rows.cabin;
    return { ...row, text: row.preview, reflections: [] };
  },
}));

let host: HTMLDivElement, root: Root, closeToBakery = true;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  reads.reaction.mockReset(); reads.themes.mockReset(); reads.close.mockReset();
  /* The cabin is close to the bakery; the bakery to nothing. */
  reads.close.mockImplementation(async (id: string) => (id === "cabin" && closeToBakery ? [{ id: "bakery", words: rows.bakery.preview, photoId: null, savedAt: "2026-09-03T19:30:00Z" }] : []));
  closeToBakery = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

const turns = async (n = 12) => { for (let i = 0; i < n; i += 1) await act(async () => { await Promise.resolve(); }); };
const became = () => host.querySelector(".waka-became");

async function open(lead: string): Promise<void> {
  await act(async () => root.render(<Archive locale="en-US" title="Saved" onBack={vi.fn()} />));
  await turns();
  const row = [...host.querySelectorAll<HTMLButtonElement>(".waka-list-row")].find(item => item.textContent?.includes(lead))!;
  await act(async () => row.click());
  await turns();
}

it("shows the line, the save it is close to and the readings it feeds, lit by state", async () => {
  reads.reaction.mockResolvedValue({ phase: "ready", line: "Another thing made slowly, by one pair of hands.", connectsTo: ["bakery"] });
  reads.themes.mockResolvedValue([
    { id: "s1", statement: "Wants a life with fewer, longer projects", state: "active" },
    { id: "s2", statement: "Drawn to work done by hand", state: "emerging" },
  ]);
  await open("A cabin");
  expect(became()?.querySelector(".waka-became-line")?.textContent).toBe("Another thing made slowly, by one pair of hands.");
  expect(became()?.querySelector("button.waka-became-save")?.textContent).toBe(rows.bakery.preview);
  const themes = [...(became()?.querySelectorAll(".waka-became-theme") ?? [])];
  expect(themes.map(item => [item.textContent, item.className])).toEqual([
    ["Wants a life with fewer, longer projects", "waka-became-theme waka-became-theme--active"],
    ["Drawn to work done by hand", "waka-became-theme waka-became-theme--emerging"],
  ]);
  expect(became()?.textContent, "a state is light, never a word or a count").not.toMatch(/\d|active|emerging/i);

  /* The close save opens in place. */
  reads.reaction.mockResolvedValue({ phase: "none" });
  reads.themes.mockResolvedValue([]);
  await act(async () => host.querySelector<HTMLButtonElement>("button.waka-became-save")!.click());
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

it("keeps a close save from leaving unsaved words behind", async () => {
  reads.reaction.mockResolvedValue({ phase: "ready", line: "Made slowly.", connectsTo: ["bakery"] });
  reads.themes.mockResolvedValue([]);
  await open("A cabin");
  const page = host.querySelector<HTMLTextAreaElement>(".waka-note-page")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(page, "A cabin built alone, and a note added");
    page.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(became()?.querySelector("button.waka-became-save"), "a press that would drop the edit").toBeNull();
  expect(became()?.querySelector(".waka-became-save")?.textContent).toBe(rows.bakery.preview);
});
