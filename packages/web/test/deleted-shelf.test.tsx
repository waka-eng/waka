// @vitest-environment jsdom
/**
 * DELETE AT ONCE, TRASH FOR THIRTY DAYS.
 *
 * Founder, 2026-10-15: "just delete when user clicks on this". Then,
 * 2026-11-26: "lets not have deleted undo. instead lets have a trash place
 * and it is truly gone after 30 days", "i dont like all and deleted as
 * categories", and "put trash in profile": no Undo line, no Deleted tab.
 * There is one Trash (2026-12-28): Settings' page of it, which the saves
 * open too, by the word on the month's line. The rows here are that page's;
 * the thread's cards with a ⋯ each (`TrashRow`, 2026-12-27) are gone.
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
    viewState: { query: '', category: null, scrollTop: 0 } })); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  if (trash) await press(host!.querySelector('.waka-days-trash'));
}
const leads = () => [...host!.querySelectorAll(".waka-list-lead")].map((node) => node.textContent);
const press = async (node: Element | null | undefined) => {
  expect(node, "nothing to press").toBeTruthy();
  await act(async () => { (node as HTMLElement).click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
};
const byText = (selector: string, text: string) => [...document.querySelectorAll(selector)].find((node) => node.textContent?.trim() === text);
/* A row opens in place, and its two acts are under its words. */
const rowAct = async (which: 'restore' | 'forget') => {
  if (!host!.querySelector(`[data-trash-${which}]`)) await press(host!.querySelector('[data-trash-row]'));
  await press(host!.querySelector(`[data-trash-${which}]`));
};
const trashRows = () => [...host!.querySelectorAll('[data-trash-row]')].map(node => node.textContent);

it("confirms the move to Trash, with no Undo line and no Deleted tab", async () => {
  await mount();
  expect(leads()).toEqual(["Second thing", "First thing"]);
  await press(host!.querySelector(".waka-list-row"));
  await openNoteActions();
  await press(document.querySelector('[aria-label="Delete"]'));
  await act(async () => document.querySelector<HTMLButtonElement>(".waka-dock-tool--erase")!.click());
  expect(leads()).toEqual(["First thing"]);
  expect(host!.querySelector(".waka-over-undo"), "an Undo line came back").toBeNull();
  expect(byText(".waka-tab", "Deleted") ?? byText(".waka-tab", "Trash"), "Trash came back as a tab").toBeUndefined();
});

it("tells the server when the page is left before Undo's moment passes", async () => {
  await mount();
  await press(host!.querySelector(".waka-list-row"));
  await openNoteActions();
  await press(document.querySelector('[aria-label="Delete"]'));
  await act(async () => document.querySelector<HTMLButtonElement>(".waka-dock-tool--erase")!.click());
  await act(async () => { root!.unmount(); });
  root = null;
  expect(calls.deleted).toEqual(["b"]);
});

it("opens on Trash, says how long it keeps things, and brings a thing back from it", async () => {
  shelf.rows = [{ id: "z", text: "Something I threw away", kind: null, hadPhoto: true, keptAt: new Date().toISOString(), deletedAt: new Date().toISOString(), goneAt: new Date().toISOString() }];
  await mount(undefined, true);
  expect(host!.querySelector(".waka-surface-title")?.textContent).toBe("Trash");
  expect(host!.textContent).toContain("Gone for good after 30 days.");
  expect(trashRows()).toEqual(["Something I threw away"]);
  expect(host!.querySelector('[data-settings-frame]'), "Trash is a second design again").not.toBeNull();
  expect(host!.querySelector('input[type="search"]'), "Trash grew a search field").toBeNull();
  await rowAct('forget');
  expect(host!.textContent).toContain("Delete for good?");
  expect(calls.forgotten, "one press deleted for good").toEqual([]);
  /* AN UNRECOVERABLE ACT ASKS IN PLACE: the question, Cancel and Delete. */
  await press(byText(".waka-settings-confirm button", "Cancel"));
  expect(host!.textContent, "Cancel left the question up").not.toContain("Delete for good?");
  expect(calls.forgotten, "Cancel deleted for good").toEqual([]);
  expect(host!.textContent).toContain("Attachments can’t be restored");
  await rowAct('forget');
  await press(byText(".waka-settings-confirm button", "Delete"));
  expect(calls.forgotten, "the question's Delete did not delete for good").toEqual(["z"]);
  expect(trashRows(), "the forgotten save is still listed").toEqual([]);
});

it("opens a deleted save in place, with its two acts, and restores it", async () => {
  shelf.rows = [{ id: "z", text: "Something I threw away", kind: null, hadPhoto: false, keptAt: new Date().toISOString(), deletedAt: new Date().toISOString(), goneAt: new Date().toISOString() }];
  await mount(undefined, true);
  await press(host!.querySelector("[data-trash-row]"));
  expect([...host!.querySelectorAll('.waka-settings-pair button')].map(row => row.textContent), "the row is not the two acts").toEqual(["Delete for good", "Restore"]);
  await press(host!.querySelector("[data-trash-restore]"));
  expect(calls.restored).toEqual(["z"]);
});

/* Emptied while it is open, it says so, and its "<" is the list (the way
   out of the saves altogether is the list's own). */
it("shows an emptied Trash as empty, and goes back to the list", async () => {
  const left = vi.fn();
  shelf.rows = [{ id: "z", text: "Something I threw away", kind: null, hadPhoto: false, keptAt: new Date().toISOString(), deletedAt: new Date().toISOString(), goneAt: new Date().toISOString() }];
  await mount(undefined, true, left);
  await rowAct('restore');
  expect(host!.querySelector(".waka-surface-title")?.textContent, "an empty Trash fell back to the list").toBe("Trash");
  expect(host!.textContent).toContain("Empty");
  const back = host!.querySelector<HTMLButtonElement>(".waka-surface-back")!;
  expect(back.textContent).toBe("Back");
  await press(back);
  expect(left, "Trash's < left the saves altogether").not.toHaveBeenCalled();
  expect(leads()).toEqual(["Second thing", "First thing"]);
  expect(host!.querySelector('.waka-days-trash'), "the word stands over an empty Trash").toBeNull();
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
  expect(trashRows()).toEqual(['Photo']);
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
  await press(byText('[role="status"] button', 'Open'));
  expect(host!.querySelector<HTMLTextAreaElement>('textarea')?.value).toBe('An older restored thought.');
});
