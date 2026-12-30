// @vitest-environment jsdom
/**
 * ═══ EVERY SAVE DRAWS SOMETHING TRUE OF IT, AND TRASH IS THE SAME ROWS ═══
 * The desktop audit of 2026-12-27, batches B (saves list rows) and C
 * (trash). Held here, by rendering the real sheet and pressing things:
 *
 *   SAV-01   "A save that is only a link or only a voice note is a blank
 *            card in the saves list": a link, a recording and a file each
 *            draw their mark and a line a person can see.
 *   A11Y-01  "Screen-reader names in English inside the Korean product":
 *            no "Recording", "Photo" or "File" in a Korean list.
 *   SAV-02   "it grows from 226 to 376px when the picture loads": one frame
 *            for every picture, and a picture's card hugs what it holds.
 *   SAV-05   "offers two ways to clear, and the empty list is one 13px grey
 *            line in the corner": the field's x alone clears a search; the
 *            empty list is said on the centre line.
 *   SAV-06   the save card's converged corners and padding, from the tokens.
 *   TRB-02   "nothing is said": an address that leads nowhere and a delete
 *            that did not happen each say so where the list begins.
 *   DEL-01   "nothing on the saves sheet tells where it went": the list
 *            ends in the word Trash while Trash holds something, and its
 *            "<" comes back to the list.
 *   TRASH-01 is held in `deleted-shelf.test.tsx`, beside the rest of Trash.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `helpers/note-actions` opens the real
 * header menu. `lib/data` (the archive's rows are
 * fixtures; reading them is a network act) and `lib/api` (the server's
 * search, the delete verb and the list of deleted saves, for the same
 * reason; the delete is made to refuse in one case). The dock the note's
 * tools portal into is the bare element `Home` lends. The real
 * `SavesOverlay`, `ArchiveDays`, `SettingsTrash` and `DialogSurface` run, mounted
 * through `helpers/archive` (Home's recorder provider, real). The style
 * sheets are read as text: jsdom lays nothing out.
 */
import { readFileSync } from "node:fs";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { openNoteActions } from "./helpers/note-actions";
import { keptLines } from "../src/components/ArchiveDays";

const state = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  shelf: [] as Array<Record<string, unknown>>,
  refuseDelete: false,
  deleted: [] as string[],
}));
vi.mock("../src/lib/data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/data")>();
  const { ApiError } = await vi.importActual<typeof import("../src/lib/api/http")>("../src/lib/api/http");
  return {
    ...actual,
    loadInspirations: async () => ({ inspirations: state.rows, total: state.rows.length, short: false }),
    loadInspiration: async (id: string) => {
      const row = state.rows.find((item) => item.id === id);
      if (!row) throw new ApiError({ status: 404, message: "Not found" });
      return { ...row, text: row.preview, reflections: [] };
    },
  };
});
vi.mock("../src/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/api")>()),
  fetchInspirationPage: async () => ({ inspirations: [], total: 0 }),
  listDeletedInspirations: async () => state.shelf,
  restoreInspiration: async (id: string) => { state.shelf = state.shelf.filter((item) => item.id !== id); },
  deleteInspiration: async (id: string) => { state.deleted.push(id); if (state.refuseDelete) throw new Error("refused"); },
}));

const css = (name: string) => readFileSync(`${process.cwd()}/src/styles/${name}.css`, "utf8");
const at = Date.now() - 3_600_000;
const row = (id: string, preview: string, attachments: Array<Record<string, unknown>> = []) => ({
  id, preview, capturedMs: at, updatedMs: at, category: null, attachments, isPublic: false, kind: null, source: "human", reflectionCount: 0,
});
/* A list row's preview for a save with no words is the name the reader of
   the list gave what is attached (`inspirationPreview`), which is how the
   row knows there are no words of the person's. */
const LINK = row("link", "How to Do Great Work", [{ id: "l1", type: "link", label: "How to Do Great Work" }]);
const BARE = row("bare", "www.youtube.com", [{ id: "l2", type: "link", label: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1&index=4" }]);
const VOICE = row("voice", "Recording", [{ id: "a1", type: "audio", label: "https://files.example.test/p1/9f2c.webm" }]);
const FILE = row("file", "File", [{ id: "f1", type: "file", label: "수강신청 안내.pdf" }]);
const PHOTO = row("photo", "Photo", [{ id: "i1", type: "image", label: "IMG_4001.jpg" }]);
const WORDS = row("words", "작게 시작하고 매일 고친다");
const gone = (id: string, text: string) => ({ id, text, kind: null, hadPhoto: false, keptAt: new Date(at).toISOString(), deletedAt: new Date(at).toISOString(), goneAt: new Date(at).toISOString() });

let root: Root | null = null, host: HTMLElement | null = null, dock: HTMLElement | null = null;
beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { state.rows = []; state.shelf = []; state.refuseDelete = false; state.deleted = []; });
afterEach(() => {
  if (root) act(() => root!.unmount());
  host?.remove(); dock?.remove();
  root = null; host = null; dock = null;
});
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
async function mount(props: Record<string, unknown> = {}) {
  const { Archive } = await import("./helpers/archive");
  dock = document.createElement("span"); document.body.appendChild(dock);
  host = document.createElement("div"); document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(createElement(Archive, { locale: "ko-KR", title: "저장한 메모", onBack: () => undefined,
    viewState: { query: "", category: null, scrollTop: 0 }, ...props } as never)); });
  await settle(); await settle();
}
const press = async (node: Element | null | undefined) => {
  expect(node, "nothing to press").toBeTruthy();
  await act(async () => { (node as HTMLElement).click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
};
/** What a person can see of a row: its text outside anything kept for a screen reader. */
const seen = (id: string) => {
  const card = host!.querySelector(`[data-save="${id}"]`)!.cloneNode(true) as HTMLElement;
  card.querySelectorAll(".sr-only").forEach((node) => node.remove());
  return card.textContent?.trim() ?? "";
};

it("SAV-01: a save that is only a link, a recording or a file draws its mark and a line that can be seen", async () => {
  state.rows = [LINK, BARE, VOICE, FILE, WORDS];
  await mount();
  expect(seen("link")).toBe("How to Do Great Work");
  expect(host!.querySelector('[data-save="link"] [data-kept="link"] [data-home-action-icon="link"]'), "a link has no mark").not.toBeNull();
  /* With no title it is where it is from, never the raw address. */
  expect(seen("bare")).toBe("youtube.com");
  /* A recording: its mark and the word for one. Never its stored name. */
  expect(seen("voice")).toBe("녹음");
  expect(host!.querySelector('[data-save="voice"] [data-kept="record"] [data-home-action-icon="record"]'), "a recording has no mark").not.toBeNull();
  expect(seen("file")).toBe("수강신청 안내.pdf");
  expect(host!.querySelector('[data-save="file"] [data-kept="file"] [data-home-action-icon="file"]'), "a file has no mark").not.toBeNull();
  /* A save of words is its words, with no mark. */
  expect(seen("words")).toBe("작게 시작하고 매일 고친다");
  expect(host!.querySelector('[data-save="words"] [data-kept]')).toBeNull();
  for (const id of ["link", "bare", "voice", "file", "words"]) expect(seen(id), `${id} is a blank card`).not.toBe("");
});

it("SAV-01: a link says its host under its title when the row carries its address", () => {
  expect(keptLines([{ id: "l", type: "link", label: "How to Do Great Work", url: "https://www.paulgraham.com/greatwork.html" }], "en-US"))
    .toEqual([{ id: "l", kind: "link", lead: "How to Do Great Work", from: "paulgraham.com" }]);
  /* An unnamed upload's label is its address in storage: it is called what it is. */
  expect(keptLines([{ id: "f", type: "file", label: "https://files.example.test/p1/77.bin" }], "en-US")[0]!.lead).toBe("File");
  expect(keptLines([{ id: "i", type: "image", label: "IMG_1.jpg" }], "en-US"), "a picture is its picture, not a line").toEqual([]);
});

it("A11Y-01: nothing on a Korean list is named in English, seen or heard", async () => {
  state.rows = [VOICE, PHOTO, FILE];
  await mount();
  const list = host!.querySelector(".waka-days-months")!.textContent ?? "";
  for (const word of ["Recording", "Photo", "File", "Saved link"]) expect(list, `"${word}" is in a Korean list`).not.toContain(word);
  /* A picture with nothing read off it is its picture; its name is a reader's. */
  /* its day too, since 2026-12-29 */ expect(host!.querySelector('[data-save="photo"] .sr-only')?.textContent).toMatch(/^\d{1,2}월 \d{1,2}일 사진$/);
  expect(seen("photo")).toBe("");
  expect(host!.querySelector('[data-save="photo"] [data-picture="i1"]'), "the picture's frame is missing").not.toBeNull();
});

/* 2026-12-28 (founder, circling "Inspiration" in a Korean list): the stored
   name of a save with no words is English on purpose, because it is compared
   against; what is DRAWN is said in the reader's language, and as what it is,
   never how many. Rendered, not only the function. */
it("a save with nothing in it, and a search over wordless saves, are named in Korean on the rendered list", async () => {
  const { inspirationPreview, shownPreview } = await import("../src/lib/inspiration-preview");
  const { onlyAttachments } = await import("../src/components/SavedPhoto");
  state.rows = [row("nothing", inspirationPreview("", [])), VOICE, PHOTO, FILE, WORDS];
  await mount();
  expect(seen("nothing")).toBe("빈 메모");
  const list = host!.querySelector(".waka-days-months")!.textContent ?? "";
  for (const word of ["Inspiration", "Recording", "Photo", "File", "Saved link", "photos"]) expect(list, `"${word}" is in a Korean list`).not.toContain(word);
  /* The stored name is untouched, so what compares against it still holds. */
  const three = [1, 2, 3].map((n) => ({ id: `p${n}`, type: "image" as const, label: `IMG_${n}.jpg` }));
  expect(inspirationPreview("", three)).toBe("3 photos");
  expect(onlyAttachments("3 photos", three)).toBe(true);
  /* Drawn: the reader's language, no numeral. */
  expect(shownPreview("ko-KR", "3 photos", three)).toBe("사진");
  expect(shownPreview("en-US", "3 photos", three)).toBe("Photo");
  expect(shownPreview("ko-KR", "Photo · Recording")).toBe("사진 · 녹음");
  expect(shownPreview("ko-KR", "Saved link")).toBe("링크");
  expect(shownPreview("ko-KR", "2 links · File")).toBe("링크 · 파일");
  /* A person's own words are never translated, even when they are that word. */
  expect(shownPreview("ko-KR", "Photo", [])).toBe("Photo");
  expect(shownPreview("ko-KR", "Photo of the whiteboard")).toBe("Photo of the whiteboard");
  expect(shownPreview("ko-KR", "How to Do Great Work", [{ type: "link", label: "How to Do Great Work" }])).toBe("How to Do Great Work");
});

/* 2026-12-27: a picture-only row says the line read off it. 2026-12-28: and
   nothing else. "shot9.png" stood under pictures in the size of the person's
   own words; a file's name, even a tidy one, says how it was stored. */
it("a picture-only row says the line read off it, and never its file's name", async () => {
  state.rows = [
    row("named", "Photo", [{ id: "n1", type: "image", label: "제주 바다.jpg" }]),
    row("read", "Photo", [{ id: "r1", type: "image", label: "IMG_1.jpg", readLine: "오늘 할 일 세 가지" }]),
    PHOTO,
  ];
  await mount();
  const beside = (id: string) => host!.querySelector<HTMLElement>(`[data-save="${id}"] .waka-days-words`);
  expect(beside("named"), "the picture says it").toBeNull();
  expect(host!.textContent).not.toMatch(/\.(jpg|png)/);
  expect(beside("read")?.textContent).toBe("오늘 할 일 세 가지");
  expect(beside("read")?.hasAttribute("data-of-picture")).toBe(true);
  expect(beside("photo"), "nothing true to say: the picture alone").toBeNull();
  expect(css("claims")).toContain(".waka-days-card .waka-days-words[data-of-picture] { color: var(--ink-soft); }");
});

it("SAV-02: a picture's height is set before it comes and never changes", () => {
  const claims = css("claims");
  expect(claims, "a second, taller frame came back").not.toMatch(/--frame-tall-[wh]:|\.waka-days-frame--tall/);
  /* 2026-12-30 (founder: "못생겼고 헷갈림"): a picture fills its card's side, a row,
     or the column. Its height is one of these, whatever it turns out to be. */
  expect(claims).toContain('[data-shape="beside"] .waka-days-pictures { flex: none; width: var(--pic-side); height: var(--pic-side-h); }');
  expect(claims).toMatch(/\[data-shape="several"\] \.waka-days-pictures \{[^}]*height: var\(--pic-row-h\);/);
  expect(claims).toContain('[data-shape="alone"] .waka-days-pictures { width: 100%; height: var(--pic-h); }');
  expect([...claims.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, on, body]) => /data-(?:tall|upright|read)/.test(on!) && /height:/.test(body!)).map(([, on]) => on!.trim()), "what a picture turns out to be moves the rows under it").toEqual([]);
  /* Cut at the foot, never at a heading or a face. */
  expect(claims).toContain(".waka-days-card .waka-days-frame > .waka-days-photo > img { object-position: top; }");
  expect(claims).not.toMatch(/\.waka-days-[^{]*img \{[^}]*object-position: (?!top)/);
});

it("each row says what shape it is, by what it holds", async () => {
  state.rows = [
    row("alone", "Photo", [{ id: "n1", type: "image", label: "a.jpg" }]),
    row("read", "Photo", [{ id: "r1", type: "image", label: "b.jpg", readLine: "오늘 할 일 세 가지" }]),
    row("several", "2 photos", [{ id: "s1", type: "image", label: "c.jpg" }, { id: "s2", type: "image", label: "d.jpg" }]),
    WORDS,
  ];
  await mount();
  const shape = (id: string) => host!.querySelector(`[data-save="${id}"]`)!.closest("li")!.dataset.shape;
  expect([shape("alone"), shape("read"), shape("several"), shape(WORDS.id)]).toEqual(["alone", "beside", "several", "words"]);
  expect(host!.querySelector('[data-picture="r1"]')!.hasAttribute("data-read")).toBe(true);
  expect(host!.querySelector('[data-picture="n1"]')!.hasAttribute("data-read")).toBe(false);
});

it("SAV-06: the save card's corners and padding are the converged ones, set once", () => {
  const system = css("system");
  expect(system).toContain("--save-card-r: var(--sp-20);");
  expect(system).toContain("--save-card-pad-y: var(--sp-12);");
  expect(system).toContain("--save-card-pad-x: var(--sp-16);");
});

it("SAV-05: a search with no result is cleared by the field's x alone, and an empty list is said on the centre line", async () => {
  state.rows = [WORDS];
  await mount({ viewState: { query: "zzzzqq", category: null, scrollTop: 0 } });
  await vi.waitFor(() => expect(host!.textContent).toContain("검색 결과가 없어요."));
  expect(host!.querySelector(".waka-over-clear"), "a second way to clear the search stands beside the x").toBeNull();
  expect(host!.querySelector(".waka-over-find-clear"), "the field's x is gone").not.toBeNull();
  act(() => root!.unmount()); host!.remove(); dock!.remove();
  /* They are looking (2026-12-28): the first step looks again, the save comes after it. */
  const saved = vi.fn();
  await mount({ onNewSave: saved, viewState: { query: "zzzzqq", category: null, scrollTop: 0 } });
  await vi.waitFor(() => expect(host!.textContent).toContain("검색 결과가 없어요."));
  const steps = [...host!.querySelectorAll<HTMLButtonElement>(".waka-over-empty > button")];
  expect(steps.map((node) => node.textContent)).toEqual(["다른 말로 찾기", "메모 저장하기"]);
  act(() => steps[0]!.click());
  const looked = host!.querySelector<HTMLInputElement>(".waka-over-search")!;
  expect([document.activeElement === looked, looked.selectionStart, looked.selectionEnd, looked.value]).toEqual([true, 0, 6, "zzzzqq"]);
  act(() => steps[1]!.click()); expect(saved).toHaveBeenCalledWith("zzzzqq");
  act(() => root!.unmount()); host!.remove(); dock!.remove();
  state.rows = [];
  /* 2026-12-28 (founder: every place gives a question, a thought or an act):
     the empty list gives its one step, and it opens the notepad. */
  const onNewSave = vi.fn();
  await mount({ onNewSave });
  const empty = host!.querySelector(".waka-over-status.waka-over-empty");
  expect(empty?.firstChild?.textContent).toBe("아직 저장한 메모가 없어요.");
  const step = empty!.querySelector("button")!;
  expect(step.textContent).toBe("메모 저장하기");
  act(() => step.click());
  expect(onNewSave).toHaveBeenCalledTimes(1);
  expect(css("claims")).toMatch(/\.waka-days-card > \.waka-over-status\.waka-over-empty \{[^}]*margin-block: auto;[^}]*text-align: center;/);
});

/* 2026-12-28: the word stood at the list's end (DEL-01), under every month
   and only once the last of them was read. It is on the month's own line,
   where a delete lands, and what it opens is Settings' own Trash. */
it("DEL-01: the word Trash is on the month's line while Trash holds something, and its way back is the list", async () => {
  const left = vi.fn();
  state.rows = [WORDS]; state.shelf = [gone("z", "버린 생각")];
  await mount({ onBack: left });
  const word = host!.querySelector<HTMLButtonElement>(".waka-days-top .waka-days-trash");
  expect(word?.textContent).toBe("휴지통");
  expect(word!.nextElementSibling!.className, "it is not beside the search").toBe("waka-days-find-open");
  await press(word);
  /* ONE TRASH: Settings' frame and its rows, not a second design. */
  expect(host!.querySelector("[data-settings-frame] .waka-surface-title")?.textContent).toBe("휴지통");
  expect(host!.querySelector(".waka-settings-line")?.textContent).toBe("30일이 지나면 완전히 지워져요.");
  expect(host!.querySelector('[data-trash-row="z"]')?.textContent).toBe("버린 생각");
  expect(host!.querySelector(".waka-days-card"), "the list is still up under it").toBeNull();
  await press(host!.querySelector(".waka-surface-back"));
  expect(left, "Trash's < left the saves altogether").not.toHaveBeenCalled();
  expect(host!.querySelector('[data-save="words"]'), "the list did not come back").not.toBeNull();
  expect(host!.querySelector("[data-settings-frame]")).toBeNull();
});

it("Trash says how long things stay only while something is in it", async () => {
  state.rows = [WORDS]; state.shelf = [gone("z", "버린 생각")];
  await mount();
  await press(host!.querySelector(".waka-days-trash"));
  await press(host!.querySelector("[data-trash-row]"));
  await press(host!.querySelector("[data-trash-restore]"));
  expect(host!.querySelector(".waka-settings-line")?.textContent, "a promise to erase nothing").toBe("");
  expect(host!.querySelector("[data-settings-frame]")?.textContent).toContain("비어 있어요");
  expect(host!.querySelector("[data-settings-frame] [role=status]")?.textContent).toContain("복원했어요.");
});

it("DEL-01: with Trash empty there is no word", async () => {
  state.rows = [WORDS];
  await mount();
  expect(host!.querySelector(".waka-days-trash")).toBeNull();
});

it("says a link by its card's words: alone when the words are only its address, under them when a word was added", async () => {
  const link = (id: string, label: string, url: string) => ({ id, type: "link", label, url });
  const url = "https://www.paulgraham.com/greatwork.html";
  state.rows = [
    { ...WORDS, id: "address", preview: url, attachments: [link("l1", "How to Do Great Work", url)] },
    { ...WORDS, id: "later", preview: "나중에 다시 읽기", attachments: [link("l2", "How to Do Great Work", url)] },
  ];
  await mount();
  const words = (id: string) => [...host!.querySelectorAll(`[data-save="${id}"] :is(.waka-list-lead, .waka-list-meta)`)].map((node) => node.textContent);
  expect(words("address"), "the whole address was read out").toEqual(["How to Do Great Work", "paulgraham.com"]);
  expect(words("later"), "a save to read again did not say what").toEqual(["나중에 다시 읽기", "How to Do Great Work", "paulgraham.com"]);
});

it("an empty list is its one sentence: no search over nothing and no month", async () => {
  state.rows = [];
  await mount();
  expect(host!.querySelector(".waka-over-empty")?.textContent).toContain("아직 저장한 메모가 없어요.");
  expect(host!.querySelector(".waka-days-find-open, .waka-over-search, .waka-days-month-name")).toBeNull();
});

it("TRB-02: an address to a save that is not here says so, once, where the list begins", async () => {
  const told = vi.fn();
  state.rows = [WORDS];
  await mount({ note: "not-here", onNoteAddress: told });
  expect(told).toHaveBeenCalledWith("missing", "not-here");
  const line = host!.querySelector('.waka-over-status[role="alert"]');
  expect(line?.textContent).toBe("그 메모는 이제 없어요.");
  expect(line!.compareDocumentPosition(host!.querySelector(".waka-days-months")!) & Node.DOCUMENT_POSITION_FOLLOWING, "the line is not above the list").toBeTruthy();
  /* It goes when a save is opened. */
  await press(host!.querySelector('[data-save="words"]'));
  expect(document.body.textContent).not.toContain("그 메모는 이제 없어요.");
});

it("TRB-02: a delete the server refuses says so where the list begins, with the save back in it", async () => {
  state.rows = [WORDS]; state.refuseDelete = true;
  await mount();
  await press(host!.querySelector('[data-save="words"]'));
  await openNoteActions();
  await press(document.querySelector('[aria-label="삭제"]'));
  /* The server is told with the press (2026-12-28), so a refusal is known at once. */
  await settle();
  expect(state.deleted).toEqual(["words"]);
  const line = host!.querySelector('.waka-over-status[role="alert"]');
  expect(line?.textContent).toBe("삭제하지 못했어요. 내용은 그대로예요.");
  const list = host!.querySelector(".waka-days-months");
  expect(list?.querySelector('[data-save="words"]'), "the save is not back in the list").not.toBeNull();
  expect(line!.compareDocumentPosition(list!) & Node.DOCUMENT_POSITION_FOLLOWING, "the line is not above the list").toBeTruthy();
  expect(host!.querySelector(".waka-over-undo"), "the boxed pill at the foot came back").toBeNull();
});
