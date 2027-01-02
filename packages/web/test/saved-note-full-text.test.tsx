// @vitest-environment jsdom
/**
 * ═══ AN OPENED SAVE IS EDITED FROM ITS WHOLE TEXT, NEVER FROM ITS PREVIEW ════
 *
 * P0, 2026-10-17: editing a long save from All inspirations destroyed the rest
 * of it. The archive's rows come from the LIST read, whose `textPreview` the
 * server cuts at 220 characters and ends with "…" (and which, for a save with
 * no words, is an attachment label such as "Photo"). `SavesOverlay` seeded its
 * editor with that preview and PATCHed it back — so one typed word turned a
 * 1,000-character save into 220 characters and the word.
 *
 * These cases pin the fix: the editor waits for the detail read, is read-only
 * until it lands, never writes when it fails, and writes the WHOLE text plus
 * the edit when it succeeds — through the explicit Save and through the
 * autosave on the way out.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `helpers/note-actions` opens the real header menu.. `lib/data` (where rows enter — the list row and the detail read are
 * fixtures here, with the detail read held open so the loading frame is
 * observable); `lib/api`, spread through with only `updateInspiration` (the
 * write under test) swapped to record what would be sent; and `URL`, a piece
 * of browser jsdom lacks the blob half of. The real `SavesOverlay`,
 * `NoteTools` and `keep-ready.ts` run.
 *
 * `helpers/archive` plays `Home`'s part: the archive's recorder lives in
 * `Home` now (L12), so the archive is mounted with the real
 * `useArchiveRecorder` handed to it, as `Home` mounts it.
 */
import { openNoteActions, write } from './helpers/note-actions';
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { Archive } from "./helpers/archive";

const LONG = Array.from({ length: 40 }, (_, i) => `line ${String(i).padStart(2, "0")} of a long thought.`).join(" ").slice(0, 1000);
const state = vi.hoisted(() => ({
  row: null as null | Record<string, unknown>,
  text: "",
  detailAttachments: null as null | Array<Record<string, unknown>>,
  written: [] as Array<{ id: string; text: string }>,
  reads: [] as Array<{ resolve: () => void; reject: () => void }>,
  /* whose profile each read, write and delete named */
  profiles: [] as Array<{ act: string; profile?: string }>,
  saved: [] as Array<{ id: string; text: string }>,
  failUpload: false,
  finalizes: 0,
  holdUpload: false,
  /* rows listed after the one under test */
  more: [] as Array<Record<string, unknown>>,
}));

vi.mock("../src/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/api")>()),
  fetchAttachmentUrl: async (id: string) => `https://bucket.test/${id}`,
  updateInspiration: async (id: string, patch: { text?: string }, options: { profile?: string } = {}) => {
    state.written.push({ id, text: patch.text ?? "" });
    state.profiles.push({ act: "write", profile: options.profile });
    /* the server's row, as the PATCH answers it */
    return { id, text: patch.text ?? "", attachments: [], reflections: [] } as never;
  },
  deleteInspiration: async (_id: string, options: { profile?: string } = {}) => {
    state.profiles.push({ act: "delete", profile: options.profile });
  },
  /* an attachment's three network steps, and the row read after it */
  presignAttachment: async (input: { filename: string; contentType: string }) =>
    ({ uploadUrl: "https://bucket.test/put", key: `k/${input.filename}`, headers: {}, profileId: "p", expiresAt: "" }) as never,
  uploadToPresignedUrl: async () => undefined,
  finalizeAttachment: async (input: { inspirationId: string; type: string; name: string }) => {
    if (state.holdUpload) await new Promise(() => {});
    if (state.failUpload) throw new Error("upload refused");
    state.finalizes += 1;
    return { id: "file-4", inspirationId: input.inspirationId, type: input.type, name: input.name, url: "https://bucket.test/file-4", enrichment: {} } as never;
  },
  fetchInspiration: async (id: string) =>
    ({ id, text: state.text, attachments: [{ id: "att-1", type: "file", name: "notes.pdf", url: "" }], reflections: [] }) as never,
}));
vi.mock("../src/lib/data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/data")>()),
  loadInspirations: async () => ({ inspirations: [...state.more, state.row], total: 1 + state.more.length, short: false }),
  /* HELD OPEN until the test answers it, so "before the text arrives" is a
     state the test can stand in rather than a race it hopes to lose. */
  loadInspiration: (_id: string, profile?: string) => new Promise((done, fail) => {
    state.profiles.push({ act: "read", profile });
    state.reads.push({
      resolve: () => done({ ...state.row, text: state.text, reflections: [], ...(state.detailAttachments ? { attachments: state.detailAttachments } : {}) }),
      reject: () => fail(new Error("offline")),
    });
  }),
}));

let host: HTMLDivElement, root: Root, slot: HTMLSpanElement;
let closer: (() => void) | null = null;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  state.written.length = 0;
  state.reads.length = 0;
  state.profiles.length = 0;
  state.saved.length = 0;
  state.failUpload = false;
  state.finalizes = 0;
  state.holdUpload = false;
  state.more = [];
  state.detailAttachments = null;
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL(): string { return "blob:x"; }
    static revokeObjectURL(): void {}
  });
  /* The note bar renders in place (nav system); its parts are found in the page. */
  slot = document.body as HTMLElement as HTMLSpanElement;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
 
  vi.unstubAllGlobals();
});

type World = { profileId?: string };
/** The archive as Home renders it: every callback a NEW inline function on
    every render, exactly as Home passes them. */
async function renderArchive(whose: World = {}): Promise<void> {
  await act(async () => root.render(
    <Archive locale="en-US" title="Saved" onBack={vi.fn()}
      profileId={whose.profileId}
      onNoteOpen={(close) => { closer = close; }} />,
  ));
}
async function openSave(row: Record<string, unknown>, text: string, whose: World = {}): Promise<void> {
  state.row = row;
  state.text = text;
  await renderArchive(whose);
  for (let turn = 0; turn < 12 && !host.querySelector(".waka-list-row"); turn += 1) {
    await act(async () => { await Promise.resolve(); });
  }
  await act(async () => host.querySelector<HTMLButtonElement>(".waka-list-row")!.click());
}
const page = (): HTMLTextAreaElement => host.querySelector<HTMLTextAreaElement>(".waka-note-page")!;
const save = (): HTMLButtonElement => slot.querySelector<HTMLButtonElement>(".waka-dock-tool--keep")!; // null while unread
const bar = (): string => slot.querySelector(".waka-dock-state")?.textContent ?? "";
async function answer(ok: boolean): Promise<void> {
  await act(async () => { const read = state.reads.at(-1)!; if (ok) read.resolve(); else read.reject(); });
}
async function type(text: string): Promise<void> {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(page(), text);
    page().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const longRow = {
  id: "long-1",
  /* exactly what `buildTextPreview` sends for a long save: 219 characters and an ellipsis */
  preview: `${LONG.slice(0, 219).trimEnd()}…`,
  capturedMs: Date.UTC(2026, 9, 8),
  category: null,
  attachments: [],
};

it("keeps all 1,000 characters through open → edit → Save", async () => {
  expect(LONG).toHaveLength(1000);
  await openSave(longRow, LONG);
  /* Before the text arrives: "Loading", never a preview that reshapes when
     the words land (founder, 2026-11-27); nothing can be typed or saved. */
  expect(page(), "a preview stood in for the words").toBeNull();
  expect(host.querySelector(".waka-note-loading")?.textContent).toBe("Loading…");
  expect(save()).toBeNull(); // no making tool is offered until there is a note to act on
  expect(bar()).toBe("Loading…");
  await openNoteActions();
  expect(document.querySelector('[aria-label="Delete"]'), "Delete needs only the id").not.toBeNull();

  await answer(true);
  expect(page().readOnly).toBe(false);
  expect(page().value).toBe(LONG);
  /* A saved note's bar is quiet: the idle "Saved" went on 2026-11-12
     (founder: "strip all unnecessary descriptive text across the
     experience"). */
  expect(bar()).toBe("");

  await type(`${LONG} And one more sentence.`);
  expect(save().disabled).toBe(false);
  await act(async () => save().click());
  expect(state.written).toEqual([{ id: "long-1", text: `${LONG} And one more sentence.` }]);
  expect(state.written[0].text).not.toContain("…");
  /* Saved: the button goes, against what is now stored, not the old preview. */
  expect(save()).toBeNull();
});

it("keeps all 1,000 characters through the autosave on the way out", async () => {
  await openSave(longRow, LONG);
  await answer(true);
  await type(`Preface. ${LONG}`);
  await act(async () => closer!());
  expect(state.written).toEqual([{ id: "long-1", text: `Preface. ${LONG}` }]);
});

it("writes nothing while the full text is still on its way, even on the way out", async () => {
  await openSave(longRow, LONG);
  expect(page(), "there was a field to type into before the words came").toBeNull();
  await act(async () => closer!());
  expect(state.written).toEqual([]);
});

it("stays read-only and never saves when the read fails, and Try again recovers", async () => {
  await openSave(longRow, LONG);
  await answer(false);
  expect(page().readOnly).toBe(true);
  expect(save()).toBeNull();
  expect(bar()).toBe("Couldn’t open this inspiration.");
  /* The alert holds the sentence only; Try again is its own control beside
     it, and Delete is still offered — it needs nothing but the id. */
  const alert = slot.querySelector('[role="alert"]')!;
  expect(alert.querySelector("button")).toBeNull();
  const again = [...slot.querySelectorAll("button")].find((item) => item.textContent === "Try again");
  expect(again?.className).toContain("waka-dock-item");
  await openNoteActions();
  expect(document.querySelector('[aria-label="Delete"]')).not.toBeNull();
  await act(async () => closer!());
  expect(state.written).toEqual([]);

  await openSave(longRow, LONG);
  await answer(false);
  const retry = [...slot.querySelectorAll("button")].find((item) => item.textContent === "Try again")!;
  await act(async () => retry.click());
  expect(bar()).toBe("Loading…");
  await answer(true);
  expect(page().value).toBe(LONG);
  expect(page().readOnly).toBe(false);
});

it("does not pick the attachment's label up into a photo-only save's text", async () => {
  await openSave({
    id: "photo-1",
    preview: "Photo",
    capturedMs: Date.UTC(2026, 9, 8),
    category: null,
    attachments: [{ id: "a1", type: "image", label: "IMG_0001.jpg" }],
  }, "");
  await answer(true);
  expect(page(), "an empty field under a picture somebody came to look at").toBeNull();
  await write();
  expect(page().value).toBe("");
  await type("the light on the wall");
  await act(async () => save().click());
  expect(state.written).toEqual([{ id: "photo-1", text: "the light on the wall" }]);
});

it("keeps a photo-only note's cleared words as a real edit", async () => {
  await openSave({
    id: "photo-2",
    preview: "words beside a photo",
    capturedMs: Date.UTC(2026, 9, 8),
    category: null,
    attachments: [{ id: "a2", type: "image", label: "IMG_0002.jpg" }],
  }, "words beside a photo");
  await answer(true);
  await type("");
  expect(save().disabled).toBe(false);
  await act(async () => save().click());
  expect(state.written).toEqual([{ id: "photo-2", text: "" }]);
});

it("will not empty a note that has nothing else on it, and says why on the page", async () => {
  await openSave(longRow, LONG);
  await answer(true);
  await type("   ");
  expect(save()).toBeNull();
  expect(page().placeholder).toBe("Write, or add a photo…");
  await act(async () => closer!());
  expect(state.written).toEqual([]);
});

it("on an agent's archive, writes and deletes name the same profile the read did", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    state.more = [{ ...longRow, id: "older-1", preview: "an older note stays" }];
    await openSave(longRow, LONG, { profileId: "agent-7" });
    await answer(true);
    await type(`${LONG} By the agent.`);
    await act(async () => save().click());
    expect(state.profiles.filter((item) => item.act !== "delete")).toEqual([
      { act: "read", profile: "agent-7" },
      { act: "write", profile: "agent-7" },
    ]);
  await openNoteActions();
    const del = () => document.querySelector<HTMLButtonElement>("[aria-label='Delete']")!;
    await act(async () => del().click());
    await act(async () => { vi.advanceTimersByTime(10_000); });
    expect(state.profiles.filter((item) => item.act === "delete")).toEqual([{ act: "delete", profile: "agent-7" }]);
  } finally {
    vi.useRealTimers();
  }
});

/* THE ⋯ MENU (narrow phones fold Share and Delete into it). Rendered at
   every width — the stylesheet chooses which shape shows — so its keyboard
   and pointer rules are testable here; they are `lib/use-dock-menu.ts`'s,
   shared with the ＋. */
it("folds Share and Delete into a More menu with the bar's menu keys", async () => {
  await openSave(longRow, LONG);
  await answer(true);
  await type(`${LONG} so there is something to share`);
  const more = document.querySelector<HTMLButtonElement>('.jar-note-actions-trigger')!;
  expect(more.getAttribute("aria-haspopup")).toBe("menu");
  await act(async () => more.click());
  const rows = () => [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  expect(rows().map((row) => row.textContent)).toEqual(["Share this inspiration", "Delete"]);
  expect(document.activeElement, "focus moves into the menu").toBe(rows()[0]);
  const key = async (name: string) => act(async () => {
    (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true }));
  });
  await key("ArrowDown"); expect(document.activeElement).toBe(rows()[1]);
  await key("ArrowDown"); expect(document.activeElement, "the arrows wrap").toBe(rows()[0]);
  await key("End"); expect(document.activeElement).toBe(rows()[1]);
  await key("Home"); expect(document.activeElement).toBe(rows()[0]);
  await key("ArrowUp"); expect(document.activeElement).toBe(rows()[1]);
  await key("Escape");
  expect(rows(), "Escape closes it").toEqual([]);
  expect(document.activeElement, "and gives focus back to the button").toBe(more);

  await act(async () => more.click());
  await act(async () => { document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); });
  expect(rows(), "a press outside closes it").toEqual([]);

  await act(async () => more.click());
  await act(async () => rows()[1]!.click());
  expect(host.querySelector(".waka-note-page"), "its Delete row deletes the note").toBeNull();
  expect(document.activeElement, "focus fell to the page body").not.toBe(document.body);
});

it("keeps one note's upload failure on that note: not on the next, still on its own", async () => {
  state.more = [{ ...longRow, id: "older-1", preview: "an older note" }];
  await openSave(longRow, LONG);
  await answer(true);
  state.failUpload = true;
  const input = [...slot.querySelectorAll<HTMLInputElement>('input[type="file"]')].find((node) => node.accept.includes("application/pdf"))!;
  Object.defineProperty(input, "files", { configurable: true, value: [new File(["%PDF-1.7"], "notes.pdf", { type: "application/pdf" })] });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  for (let turn = 0; turn < 10 && !bar(); turn += 1) await act(async () => { await Promise.resolve(); });
  expect(bar(), "the failure is said on the note it happened to").toContain("upload");
  await act(async () => closer!());
  const other = [...host.querySelectorAll<HTMLButtonElement>(".waka-list-row")].find((b) => (b.textContent ?? "").includes("an older note"))!;
  await act(async () => other.click());
  await answer(true);
  expect(bar(), "not on the next note opened").toBe("");
  await act(async () => closer!());
  const own = [...host.querySelectorAll<HTMLButtonElement>(".waka-list-row")].find((b) => !(b.textContent ?? "").includes("an older note"))!;
  await act(async () => own.click());
  await answer(true);
  expect(bar(), "and still on its own note, opened again").toContain("upload");
});

/* HOME RE-RENDERS BEHIND THE ARCHIVE ALL THE TIME, and its callbacks are new
   functions each time. They once rebuilt the delete's flush, whose cleanup
   ran on every one. There is no Undo now (2026-11-26), but the delete must
   still go out exactly once, however often the world behind moves. */
it("sends a delete exactly once while the world behind re-renders", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    await openSave(longRow, LONG);
    await answer(true);
  await openNoteActions();
    await act(async () => document.querySelector<HTMLButtonElement>("[aria-label='Delete']")!.click());
    for (let turn = 0; turn < 3; turn += 1) await renderArchive();
    await act(async () => { vi.advanceTimersByTime(10_000); });
    for (let turn = 0; turn < 3; turn += 1) await renderArchive();
    expect(state.profiles.filter((item) => item.act === "delete"), "the delete went out other than once").toHaveLength(1);
  } finally {
    vi.useRealTimers();
  }
});

/* AN UPLOAD IS ITS NOTE'S (review, 2026-10-17). A clip can finish uploading
   to the note it was made on after that note is left; the next note opened
   must not say "Uploading…" or have its tools held by it. */
it("keeps one note's upload off another note's bar", async () => {
  state.more = [{ ...longRow, id: "older-1", preview: "an older note" }];
  await openSave(longRow, LONG);
  await answer(true);
  state.holdUpload = true;
  const input = [...slot.querySelectorAll<HTMLInputElement>('input[type="file"]')].find((node) => node.accept.includes("application/pdf"))!;
  Object.defineProperty(input, "files", { configurable: true, value: [new File(["%PDF-1.7"], "notes.pdf", { type: "application/pdf" })] });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  for (let turn = 0; turn < 10 && bar() !== "Uploading…"; turn += 1) await act(async () => { await Promise.resolve(); });
  expect(bar(), "the upload is said on its own note").toBe("Uploading…");
  await act(async () => closer!());
  const other = [...host.querySelectorAll<HTMLButtonElement>(".waka-list-row")].find((b) => (b.textContent ?? "").includes("an older note"))!;
  await act(async () => other.click());
  await answer(true);
  expect(bar(), "and not on the next note").toBe("");
  await write();
  expect(slot.querySelector<HTMLButtonElement>('[aria-label="Add file"]')?.disabled, "whose tools it does not hold").toBe(false);
});

/* A READ THAT NEVER ANSWERS ENDS (review, 2026-10-18): after the limit the
   note is a failed read with Try again, never an editor stuck "Loading…". */
it("ends a full-text read that never answers as a failed read with Try again", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    await openSave(longRow, LONG); // the read is held and never answered
    expect(bar()).toBe("Loading…");
    await act(async () => { vi.advanceTimersByTime(20_001); });
    expect(bar()).toBe("Couldn’t open this inspiration.");
    expect(page().readOnly).toBe(true);
    expect([...slot.querySelectorAll("button")].some((b) => b.textContent === "Try again")).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it('reopens every saved photo, recording and file through an owned read URL', async () => {
  const attachments = [
    { id: 'photo-one', type: 'image', label: 'First photo' },
    { id: 'photo-two', type: 'image', label: 'Second photo' },
    { id: 'recording', type: 'audio', label: 'Recording.m4a' },
    { id: 'document', type: 'file', label: 'notes.txt' },
  ];
  // The archive returns at most three; the full note contains the fourth.
  state.detailAttachments = attachments;
  await openSave({ ...longRow, attachments: attachments.slice(0, 3) }, LONG);
  await answer(true);
  /* Each picture is the page's own (`NotePicture`, 2026-11-27). */
  expect([...host.querySelectorAll('.waka-note-picture img')].map(image => image.getAttribute('src')))
    .toEqual(['https://bucket.test/photo-one', 'https://bucket.test/photo-two']);
  expect(host.querySelector('audio')?.getAttribute('src')).toBe('https://bucket.test/recording');
  /* 2026-12-27 (audit NOTE-05): the recording is played by the page's own
     press, not the browser's white player, so the element has no
     `controls` and the press beside it carries the name. */
  expect(host.querySelector('audio')?.hasAttribute('controls')).toBe(false);
  expect(host.querySelector('.waka-voice-press')?.getAttribute('aria-label')).toBe('Play Recording.m4a');
  const file = host.querySelector<HTMLButtonElement>('.jar-saved-file');
  expect(file?.textContent).toContain('notes.txt');
  expect(file?.disabled).toBe(false);
  expect(host.querySelector('img[src*="preview-image"]')).toBeNull();
  expect(state.written).toEqual([]);
});

/* THE MIC ON A SAVED NOTE WRITES WHAT YOU SAY (2026-11-08), in the listening
   view the notepad and a chat use: it used to record an audio clip here and
   write words on the notepad, one glyph meaning two acts. */
it("opens the listening view from a saved note's mic, and Done drops the words into the note", async () => {
  class Engine {
    static live: Engine | null = null;
    lang = ""; continuous = false; interimResults = false;
    onresult: ((event: unknown) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    onend: (() => void) | null = null;
    constructor() { Engine.live = this; }
    start() {}
    stop() { this.onend?.(); }
    abort() {}
  }
  (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = Engine;
  try {
    await openSave(longRow, "an older line");
    await answer(true);
    await write();
    const mic = slot.querySelector<HTMLButtonElement>('.waka-dock-tool[aria-label="Your voice"]')!;
    expect(mic, "the saved note has no mic").toBeTruthy();
    await act(async () => mic.click());
    expect(host.querySelector(".waka-listening"), "the mic did not open the listening view").toBeTruthy();
    expect(page(), "the typing field stays up while listening").toBeNull();
    await act(async () => Engine.live!.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "and a new one" }], { isFinal: true })] }));
    await act(async () => host.querySelector<HTMLButtonElement>(".waka-listening-done")!.click());
    expect(host.querySelector(".waka-listening")).toBeNull();
    expect(page().value).toBe("an older line and a new one");
    expect(save().disabled, "spoken words are an edit like typed ones").toBe(false);
  } finally {
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  }
});

/* A NOTE THAT CLOSES ABORTS ITS MICROPHONE (review, 2026-11-09). It used to
   `stop`, which asks the engine for one more final; that late final then
   landed in whatever note was open next. Leaving keeps the words already
   heard, and nothing the session sends afterwards is written anywhere. */
it("aborts the mic when the note closes: the words heard are kept, a late result is dropped", async () => {
  class Engine {
    static live: Engine | null = null;
    lang = ""; continuous = false; interimResults = false; aborted = false; stopped = false;
    onresult: ((event: unknown) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    onend: (() => void) | null = null;
    constructor() { Engine.live = this; }
    start() {}
    stop() { this.stopped = true; }
    abort() { this.aborted = true; }
    say(text: string) { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] }); }
  }
  (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = Engine;
  try {
    await openSave(longRow, "an older line");
    await answer(true);
    await write();
    await act(async () => slot.querySelector<HTMLButtonElement>('.waka-dock-tool[aria-label="Your voice"]')!.click());
    const session = Engine.live!;
    await act(async () => session.say("and a new one"));
    await act(async () => { closer?.(); await Promise.resolve(); });
    expect(session.aborted, "the closing note stopped its mic instead of aborting it").toBe(true);
    expect(session.stopped, "stop asks for a late final").toBe(false);
    const kept = JSON.stringify(state.written);
    expect(kept, "leaving dropped the words that were heard").toContain("an older line and a new one");
    await act(async () => session.say("and a new one and a late tail"));
    expect(JSON.stringify(state.written), "a late result was written after the note closed").toBe(kept);
  } finally {
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  }
});

/* AN ADDRESS PASTED BESIDE THE WORDS (2026-12-28) has its own card under them:
   it stands in the field once the field is pressed, and is never lost. */
it("reads as their words, is written in whole, and never saves without the address", async () => {
  const at = "https://example.test/a", text = `Paper turning is the best sound\n${at}`;
  const row = { ...longRow, preview: text, attachments: [{ id: "l1", type: "link", label: "A page", url: at }] };
  await openSave(row, text);
  await answer(true);
  expect(page().value).toBe("Paper turning is the best sound");
  /* something that writes without pressing the field never writes from the short words */
  await type("Paper turning is the best sound!");
  expect([page().value, save()]).toEqual([text, null]);
  await act(async () => closer!());
  await act(async () => host.querySelector<HTMLButtonElement>(".waka-list-row")!.click());
  await answer(true);
  expect(page().value).toBe("Paper turning is the best sound");
  await act(async () => page().focus());
  expect(page().value).toBe(text);
  await type(`${text} again`);
  await act(async () => save().click());
  expect(state.written).toEqual([{ id: "long-1", text: `${text} again` }]);
});
it("keeps the address in sight when no card shows it", async () => {
  const text = "Paper turning is the best sound\nhttps://example.test/a";
  await openSave({ ...longRow, preview: text }, text);
  await answer(true);
  expect(page().value).toBe(text);
});

/* 2026-12-31: a moment saved in a talk opened on an empty page that said only what it lacked. */
it("a moment of a talk says which moment it is, over a quiet field that can be written in", async () => {
  await openSave({ ...longRow, id: "moment", preview: "Inspiration", attachments: [], fromProgram: { key: "talk", title: "작은 배로 시작하기", at: new Date(2026, 11, 31, 14, 15).toISOString() } }, "");
  await answer(true);
  expect(host.querySelector(".waka-note-moment")!.textContent).toBe("작은 배로 시작하기 · Saved moment, 2:15 PM");
  expect(page().value).toBe(""); expect(page().placeholder).toBe("Add a word (optional)");
  await type("그때 웃은 사람들"); expect(page().value).toBe("그때 웃은 사람들"); expect(host.querySelector(".waka-note-moment")).not.toBeNull();
});
it("any other empty save still says what it needs", async () => {
  await openSave({ ...longRow, id: "bare", preview: "Inspiration", attachments: [] }, "");
  await answer(true); expect(host.querySelector(".waka-note-moment")).toBeNull(); expect(page().placeholder).toMatch(/photo/);
});

it("offers Share for a photo with no caption, after its detail is loaded", async () => {
  await openSave({
    id: "photo-share",
    preview: "Photo",
    capturedMs: Date.UTC(2026, 9, 8),
    category: null,
    attachments: [{ id: "a1", type: "image", label: "IMG_0001.jpg" }],
  }, "");
  await answer(true);
  await openNoteActions();
  expect(document.querySelector('[aria-label="Share this inspiration"]')).not.toBeNull();
  expect(state.written).toEqual([]);
});

it("keeps the complete attachment list and unsaved words after adding another file", async () => {
  const attachments = Array.from({ length: 3 }, (_, index) => ({ id: `file-${index + 1}`, type: "file", label: `file-${index + 1}.pdf` }));
  state.detailAttachments = attachments;
  await openSave({ ...longRow, attachments: attachments.slice(0, 3) }, LONG);
  await answer(true);
  const labels = () => [...host.querySelectorAll(".jar-saved-file > span:first-of-type")].map(label => label.textContent);
  expect(labels()).toEqual(attachments.map(item => item.label));
  await write();
  const draft = LONG + " one more thought";
  await type(draft);
  state.detailAttachments = [...attachments, { id: "file-4", type: "file", label: "file-4.pdf" }];
  const input = [...slot.querySelectorAll<HTMLInputElement>('input[type="file"]')].find(node => node.accept.includes("application/pdf"))!;
  Object.defineProperty(input, "files", { configurable: true, value: [new File(["%PDF-1.7"], "file-4.pdf", { type: "application/pdf" })] });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  for (let turn = 0; turn < 20 && state.reads.length < 2; turn += 1) await act(async () => { await new Promise(done => setTimeout(done, 0)); });
  expect(state.reads).toHaveLength(2);
  await answer(true);
  expect(labels()).toEqual(state.detailAttachments.map(item => item.label));
  expect(page().value).toBe(draft);
  expect(state.written).toEqual([]);
});

it.each([false, true])("shows a confirmed attachment when its refresh is failed or stale (%s), without inviting a duplicate upload", async (staleRead) => {
  const attachments = Array.from({ length: 3 }, (_, index) => ({ id: `file-${index + 1}`, type: "file", label: `file-${index + 1}.pdf` }));
  state.detailAttachments = attachments;
  await openSave({ ...longRow, attachments }, LONG);
  await answer(true);
  await write();
  const draft = LONG + " still editing";
  await type(draft);
  const input = [...slot.querySelectorAll<HTMLInputElement>('input[type="file"]')].find(node => node.accept.includes("application/pdf"))!;
  Object.defineProperty(input, "files", { configurable: true, value: [new File(["%PDF-1.7"], "file-4.pdf", { type: "application/pdf" })] });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  for (let turn = 0; turn < 20 && state.reads.length < 2; turn += 1) await act(async () => { await new Promise(done => setTimeout(done, 0)); });
  expect(state.finalizes).toBe(1);
  const labels = () => [...host.querySelectorAll(".jar-saved-file > span:first-of-type")].map(label => label.textContent);
  expect(labels()).toContain("file-4.pdf");
  await answer(staleRead);
  expect(labels()).toContain("file-4.pdf");
  expect(bar()).not.toContain("upload");
  expect(page().value).toBe(draft);
  expect(state.written).toEqual([]);
  expect(state.finalizes).toBe(1);
});
