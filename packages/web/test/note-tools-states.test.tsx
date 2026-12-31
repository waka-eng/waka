// @vitest-environment jsdom
/**
 * ═══ THE BAR KEEPS A FAILURE LINE THROUGH A LOADING STATE ═══════════════════
 *
 * Review, 2026-10-17: while a saved note's full text was loading (or had
 * failed to load) the bar showed only that state and Delete — and an
 * earlier save, upload or recording failure line vanished with the tools,
 * news nobody had read yet. Both lines are kept now.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `helpers/note-actions` opens the real header menu.. Nothing in the product: `NoteTools` is
 * rendered directly with plain props into the dock slot it portals into, and
 * the recorder prop is a plain idle object, because the claim is about what
 * the bar renders for a combination of states, not about how they arose.
 */
import { openNoteActions } from './helpers/note-actions';
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { NoteTools } from "../src/components/NoteTools";

let host: HTMLDivElement, root: Root, slot: HTMLSpanElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  /* The note bar renders in place (nav system); its parts are found in the page. */
  slot = document.body as HTMLElement as HTMLSpanElement;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

const idle = { phase: "idle", seconds: 0, error: "", notice: "", start: vi.fn(), stop: vi.fn(), cancel: vi.fn() };

async function bar(extra: Partial<Parameters<typeof NoteTools>[0]>): Promise<string[]> {
  await act(async () => root.render(
    <NoteTools attaching={false} saving={false} recording={idle as never} failed="" uploading="Uploading…"
      recordLabel="Your voice" stopLabel="Stop" addLabel="Add" photoLabel="Add photo" fileLabel="Add file"
      keepLabel="Save" canKeep={false} onKeep={vi.fn()} eraseLabel="Delete" onErase={vi.fn()} onFile={vi.fn()}
      retryLabel="Try again" onRetry={vi.fn()} {...extra} />,
  ));
  await act(async () => { await Promise.resolve(); });
  return [...slot.querySelectorAll(".waka-dock-state")].map((node) => node.textContent ?? "");
}

it("keeps an earlier save failure beside the loading line", async () => {
  expect(await bar({ reading: "Loading…", failed: "That didn’t save." })).toEqual(["Loading…", "That didn’t save."]);
});

it("keeps Stop in the bar while another note is still loading", async () => {
  await bar({ reading: "Loading…", recording: { ...idle, phase: "recording", seconds: 12 } as never, stopLabel: "Done" });
  /* Since the merge with claude/fix-usability, Stop keeps the microphone's 44px seat and the
     clock rides in the state line beside it (audit f2afcbe2: the wide clock-button re-laid the bar). */
  const stop = slot.querySelector('.waka-dock-tool--live');
  expect(stop, "a recording running into the next note's loading can still be stopped").not.toBeNull();
  expect(stop!.nextElementSibling?.textContent).toContain("0:12");
});

it("keeps Stop in the bar while a delete is armed during a recording", async () => {
  await bar({
    recording: { ...idle, phase: "recording", seconds: 7 } as never,
    erasePending: true, eraseQuestion: "Delete this for good?", eraseConfirmLabel: "Delete",
    cancelEraseLabel: "Not now", onCancelErase: vi.fn(), stopLabel: "Done",
  });
  const stop = slot.querySelector('.waka-dock-tool--live');
  expect(stop, "the way to stop the microphone stayed").not.toBeNull();
  expect(stop!.nextElementSibling?.textContent).toContain("0:07");
  expect(slot.querySelector('.waka-dock-tool--erase')?.textContent).toBe('Delete');
});

it("keeps a recorder failure beside a failed read, and Try again and Delete stay", async () => {
  /* the recorder's error reaches the bar already said, inside `failed` (dev, #443) */
  const lines = await bar({ readFailed: "Couldn’t open this inspiration.", failed: "The microphone stopped." });
  expect(lines).toEqual(["Couldn’t open this inspiration.", "The microphone stopped."]);
  expect(slot.querySelector(".waka-dock-retry")?.textContent).toBe("Try again");
  await openNoteActions();
  expect(document.querySelector('[aria-label="Delete"]')).not.toBeNull();
});

it('keeps Escape available when the only note action is temporarily disabled', async () => {
  await bar({ readFailed: 'Couldn’t open this inspiration.', eraseDisabled: true });
  await openNoteActions();
  const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
  expect(document.activeElement).toBe(menu);
  await act(async () => menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(document.querySelector('[role="menu"]')).toBeNull();
});
