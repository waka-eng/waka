/**
 * A MENU HIDES WHAT IT COVERS (design audit, 2026-12-06).
 *
 * On a phone, ⋯ on an opened save rose as a sheet over the bar, and the
 * bar's ‹, photo, mic and Save read through it under "Delete": it wore the
 * raised pebble, whose ground is 86% so a pill floating over the world lets
 * the world's glow through. A sheet or menu that opens over controls or text
 * stands on the solid ground (`--mat-raised-solid`) instead. jsdom paints
 * nothing, so this reads the sheets.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; it reads three stylesheets.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const STYLES = resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles");
const sheet = (file: string) => readFileSync(resolve(STYLES, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const all = ["material.css", "chat.css", "claims.css"].map(sheet).join("\n");

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Every `background:` the sheets give the element itself: a block whose
    selector list holds this selector as a whole entry, not its children. */
const backgrounds = (selector: string) =>
  [...all.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, head]) => new RegExp(`(?:^|,)\\s*${escape(selector)}(?::is\\([^)]*\\))?\\s*(?:,|$)`).test(head!.trim()))
    .flatMap(([, , body]) => [...body!.matchAll(/(?:^|;)\s*background:\s*([^;]+)/g)].map(hit => hit[1]!.trim()));

it("names a solid ground beside the see-through pebble", () => {
  expect(sheet("material.css")).toMatch(/--mat-raised-solid:\s*var\(--mat-raised-light\),\s*var\(--mat-night\);/);
});

it.each([
  [".jar-note-actions > .waka-add-menu.jar-draft-menu", "⋯ on an opened save, risen over the bar"],
  [".waka-action-sheet-cancel", "the reading's action sheet, at the foot"],
  [".chat-more-menu", "the chat bar's ⋯, over the conversation"],
])("%s does not let what it covers read through (%s)", (selector) => {
  const grounds = backgrounds(selector);
  expect(grounds.length).toBeGreaterThan(0);
  expect(grounds.filter(ground => ground.includes("--mat-raised)") || ground === "var(--mat-raised)")).toEqual([]);
  expect(grounds.at(-1)).toMatch(/--mat-raised-solid|--waka-raised/);
});
