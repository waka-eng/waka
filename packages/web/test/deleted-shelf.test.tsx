// @vitest-environment jsdom
/**
 * DELETE AT ONCE, TRASH FOR THIRTY DAYS.
 *
 * Founder, 2026-10-15: "just delete when user clicks on this". Then,
 * 2026-11-26: "lets not have deleted undo. instead lets have a trash place
 * and it is truly gone after 30 days", "i dont like all and deleted as
 * categories", and "put trash in profile": no Undo line, no Deleted tab;
 * Settings opens the archive on Trash, whose "<" returns to the list.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `helpers/note-actions` opens the real header menu.. `lib/data` (the archive reader) and
 * `lib/api` (the four inspiration verbs), because the claim is about what the page does with a
 * press — which call it makes, and when — not about the server, whose half
 * is `api/src/routes/inspirations-deleted.db.test.ts` on real SQL. The dock
 * the note's tools portal into is stood up as the bare element `Home`
 * lends, since the world around it is not what is being asserted.
 *
 * `helpers/archive` plays `Home`'s part: the archive's recorder lives in
 * `Home` now (L12), so the archive is mounted with the real
 * `useArchiveRecorder` handed to it, as `Home` mounts it.
 */
import { openNoteActions } from './helpers/note-actions';
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ deleted: [] as string[], restored: [] as string[], forgotten: [] as string[], scopes: [] as unknown[] }));
const shelf = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>> }));

vi.mock("../src/lib/data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/data")>();
  const row = (id: string, text: string, daysAgo: number) => ({ id, preview: text, text, capturedMs: Date.now() - daysAgo * 86_400_000, attachments: [], category: null });
  /* The full-text read a note now waits on before it can be edited. */
  const all = [row("b", "Second thing", 1), row("a", "First thing", 2)];
  return { ...actual, loadInspiration: async (id: string) => ({ ...(all.find((item) => item.id === id) ?? row(id, String(shelf.rows.find(item => item.id === id)?.text ?? ''), 90)), reflections: [] }), loadInspirations: async () => ({ inspirations: [row("b", "Second thing", 1), row("a", "First thing", 2)].reverse(), total: 2, short: false }) };
});
vi.mock("../src/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/api")>();
  return {
    ...actual,
    fetchInspirationPage: async ({ q }: { q?: string }) => ({ inspirations: ['First thing', 'Second thing'].filter(text => !q || text.toLowerCase().includes(q.toLowerCase())).map(text => ({ id: text.startsWith('First') ? 'a' : 'b', textPreview: text, kind: 'note', source: 'app', visibility: 'private', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), attachmentSummary: [], reflectionCount: 0 })) }),
    deleteInspiration: async (id: string) => { calls.deleted.push(id); },
    restoreInspiration: async (id: string, options: unknown) => { calls.restored.push(id); calls.scopes.push(options); },
    forgetDeletedInspiration: async (id: string) => { calls.forgotten.push(id); },
    listDeletedInspirations: async (options: unknown) => { calls.scopes.push(options); return shelf.rows; },
  };
});

let root: Root | null = null;
let host: HTMLElement | null = null;
let dock: HTMLElement | null = null;

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { calls.deleted = []; calls.restored = []; calls.forgotten = []; shelf.rows = []; calls.scopes=[]; });
afterEach(() => {
  if (root) act(() => root!.unmount());
  host?.remove(); dock?.remove();
  root = null; host = null; dock = null;
});

async function mount(profileId?: string, trash = false, onBack: () => void = () => undefined) {
  const { Archive } = await import("./helpers/archive");
  dock = document.createElement("span");
  document.body.appendChild(dock);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(createElement(Archive, { profileId, locale: "en-US", title: "Your inspirations", onBack,
    viewState: { query: '', category: null, onShelf: trash, scrollTop: 0 } })); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}
const leads = () => [...host!.querySelectorAll(".waka-list-lead")].map((node) => node.textContent);
const press = async (node: Element | null | undefined) => {
  expect(node, "nothing to press").toBeTruthy();
  await act(async () => { (node as HTMLElement).click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
};
const byText = (selector: string, text: string) => [...document.querySelectorAll(selector)].find((node) => node.textContent?.trim() === text);
/* TRASH IS THE SAVES' OWN ROWS, ITS TWO ACTS IN THE ROW'S ⋯ (audit TRASH-01,
   2026-12-27, replacing the two words at the row's far end of 2026-11-26):
   the row's card, or its ⋯, opens the menu Restore and Delete for good are
   rows of. */
const rowAct = async (which: 'restore' | 'forget', at = 0) => {
  await press(host!.querySelectorAll('.waka-shelf .waka-rail-item .waka-row-more')[at]);
  await press(host!.querySelector(`.waka-shelf [role="menu"] [data-row-${which}]`));
};

it("deletes on one press, with no Undo line and no Deleted tab", async () => {
  await mount();
  expect(leads()).toEqual(["Second thing", "First thing"]);
  await press(host!.querySelector(".waka-list-row"));
  await openNoteActions();
  await press(document.querySelector('[aria-label="Delete"]'));
  expect(leads()).toEqual(["First thing"]);
  expect(host!.querySelector(".waka-over-undo"), "an Undo line came back").toBeNull();
  expect(byText(".waka-tab", "Deleted") ?? byText(".waka-tab", "Trash"), "Trash came back as a tab").toBeUndefined();
});

it("tells the server when the page is left before Undo's moment passes", async () => {
  await mount();
  await press(host!.querySelector(".waka-list-row"));
  await openNoteActions();
  await press(document.querySelector('[aria-label="Delete"]'));
  await act(async () => { root!.unmount(); });
  root = null;
  expect(calls.deleted).toEqual(["b"]);
});

it("opens on Trash, says how long it keeps things, and brings a thing back from it", async () => {
  shelf.rows = [{ id: "z", text: "Something I threw away", kind: null, hadPhoto: true, keptAt: new Date().toISOString(), deletedAt: new Date().toISOString(), goneAt: new Date().toISOString() }];
  await mount(undefined, true);
  expect(host!.querySelector(".waka-surface-title")?.textContent).toBe("Trash");
  expect(host!.textContent).toContain("Gone for good after 30 days.");
  expect(host!.querySelector(".waka-shelf .waka-list-lead")?.textContent).toBe("Something I threw away");
  expect(host!.textContent).toContain("Attachments can’t be restored");
  /* The same row a save is: the thread's card under its day, no ruled table. */
  expect(host!.querySelector(".waka-shelf .waka-days-day .waka-rail-item > .waka-list-row.waka-thread-row"), "a deleted save is not the thread's card").not.toBeNull();
  expect(host!.querySelector(".waka-shelf-row, .waka-shelf-acts"), "the ruled table came back").toBeNull();
  expect(host!.querySelector('.waka-days-card input[type="search"]'), "Trash grew a search field").toBeNull();
  await rowAct('forget');
  expect(calls.forgotten, "one press deleted for good").toEqual([]);
  /* AN UNRECOVERABLE ACT ASKS IN PLACE: the question, Cancel and Delete. */
  const ask = () => host!.querySelector(".waka-shelf-ask");
  expect(ask()?.getAttribute("aria-label")).toBe("Delete for good?");
  expect(ask()?.textContent).toContain("Delete for good?");
  await press(byText(".waka-shelf-ask button", "Cancel"));
  expect(ask(), "Cancel left the question up").toBeNull();
  expect(calls.forgotten, "Cancel deleted for good").toEqual([]);
  await rowAct('forget');
  await press(byText(".waka-shelf-ask button", "Delete"));
  expect(calls.forgotten, "the question's Delete did not delete for good").toEqual(["z"]);
  expect(host!.querySelector(".waka-shelf .waka-rail-item"), "the forgotten save is still listed").toBeNull();
});

it("opens a deleted save's menu from its card, and restores from it", async () => {
  shelf.rows = [{ id: "z", text: "Something I threw away", kind: null, hadPhoto: false, keptAt: new Date().toISOString(), deletedAt: new Date().toISOString(), goneAt: new Date().toISOString() }];
  await mount(undefined, true);
  /* A finger has no hover to bring the ⋯ up: the card's press opens the menu. */
  await press(host!.querySelector(".waka-shelf .waka-rail-item > .waka-list-row"));
  const menu = host!.querySelector('.waka-shelf [role="menu"]');
  expect([...menu!.querySelectorAll('[role="menuitem"]')].map(row => row.textContent), "the menu is not the two acts").toEqual(["Restore", "Delete for good"]);
  await press(menu!.querySelector("[data-row-restore]"));
  expect(calls.restored).toEqual(["z"]);
});

/* Trash closes in one press (founder, 2026-11-27: "You need to be able to
   just close it immediately"), never by way of the list. */
it("closes Trash in one press, and shows an empty Trash as empty", async () => {
  const left = vi.fn();
  await mount(undefined, true, left);
  expect(host!.querySelector(".waka-surface-title")?.textContent, "an empty Trash fell back to the list").toBe("Trash");
  expect(leads(), "an empty Trash showed the list").toEqual([]);
  const close = host!.querySelector<HTMLButtonElement>(".waka-surface-back")!;
  expect(close.textContent, "Trash's way out is Back to Settings").toBe("Back");
  await press(close);
  expect(left, "Close on Trash did not leave").toHaveBeenCalledTimes(1);
  expect(leads(), "Close on Trash went to the list instead").toEqual([]);
});

it("offers to share the open note", async () => {
  await mount();
  await press(host!.querySelector(".waka-list-row"));
  await openNoteActions();
  expect(document.querySelector('[aria-label="Share this inspiration"]')).toBeTruthy();
});


it('shows search even for two inspirations and filters without leaving the archive',async()=>{
  await mount();
  /* It is the glyph until asked for, on a desk too (2026-12-27): there for two saves, and one press from the field. */
  await act(async()=>host!.querySelector<HTMLButtonElement>('.waka-days-find-open')!.click());
  const field=host!.querySelector<HTMLInputElement>('input[type="search"]')!;
  expect(field).not.toBeNull();
  await act(async()=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(field,'Second');
    field.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await vi.waitFor(() => expect(leads()).toEqual(['Second thing']));
});
it('lists and restores an agent’s media-only inspiration in that same profile',async()=>{
  shelf.rows=[{id:'agent-photo',text:'',kind:'image',hadPhoto:true,attachmentCount:1,attachmentName:'Sunset.jpg',keptAt:new Date().toISOString(),deletedAt:new Date().toISOString(),goneAt:new Date().toISOString()}];
  await mount('noah', true);
  expect(calls.scopes).toContainEqual({profile:'noah'});
  /* A deleted picture is named as what it is, never by its file name (audit
     TRASH-01, 2026-12-27: "a picture save named by its file name"). */
  expect(host!.querySelector('.waka-shelf [data-kept="photo"] .waka-list-lead')?.textContent).toBe('Photo');
  expect(host!.textContent).not.toContain('Sunset.jpg');
  expect(host!.querySelector('.waka-surface-title')?.textContent).toBe('Trash');
  expect(host!.textContent).not.toContain('Attachments can’t be restored');
  await rowAct('restore');
  expect(calls.restored).toEqual(['agent-photo']);
  expect(calls.scopes.at(-1)).toEqual({profile:'noah'});
});

it('confirms restoration and opens that exact old note even outside the loaded archive', async () => {
  shelf.rows = [{ id: 'old-note', text: 'An older restored thought.', kind: null, hadPhoto: false, keptAt: '2026-01-01T00:00:00Z', deletedAt: new Date().toISOString(), goneAt: new Date().toISOString() }];
  await mount('noah', true);
  await rowAct('restore');
  expect(host!.textContent).toContain('Restored.');
  await press(byText('.waka-restore-notice button', 'Open'));
  expect(host!.querySelector<HTMLTextAreaElement>('textarea')?.value).toBe('An older restored thought.');
});
