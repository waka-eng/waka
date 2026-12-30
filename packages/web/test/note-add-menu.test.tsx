// @vitest-environment jsdom
/**
 * ═══ A NOTE'S ＋: ADD PHOTO, ADD FILE (2026-10-16) ═══════════════════════
 *
 * Founder: "the bar's PHOTO icon becomes ＋. Pressing ＋ opens a small pop-up
 * menu with two rows: 'Add photo' and 'Add file'. Add photo = the existing
 * photo picker … Add file = a file picker … whose files are attached to the
 * note as type 'file'." So the note's bar is All inspirations │ dictate · ＋ ·
 * save │ Close (`home-navigation.test.tsx` holds the shape), and what is held
 * here is the menu — it opens upward as a menu, keyboard-first, and closes on
 * Escape without closing the note under it — and the file row's whole path:
 * a PDF chosen there lands on the note's shelf as a file tile, and the save
 * sends it as `{ type: 'file', contentType: 'application/pdf' }` under kind
 * 'note' (there is no 'file' kind).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `helpers/note-actions` presses into the words, as a person does; `lib/data` supplies the three layers
 * (`helpers/render-home`'s fixtures) and `lib/auth-context` the signed-in
 * viewer — the world renders nothing without one; `lib/api/principles`
 * answers "no principles yet" so the world settles. `lib/api` is spread
 * through with the upload's two network steps (`presignAttachment`,
 * `uploadToPresignedUrl`) and the save's two (`fetchInspirationSaveRequest`
 * answering "no such save yet", and `createInspiration`, which records the
 * request and then never settles — the request is the claim). `indexedDB` is
 * `fake-indexeddb`: the draft store is the real one and it needs a database,
 * or the notepad disables its tools and every case passes for the wrong
 * reason. Canvas, viewport, clock and randomness are `helpers/canvas-stub`'s.
 * The real notepad, the real `AddMenu`, the real `inspectAttachmentFile` and
 * the real save rule run. For the saved note, `finalizeAttachment` records the
 * attach-to-this-note write and then never settles.
 */
import { write } from './helpers/note-actions';
import { act } from 'react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, chooseFromMenu, openWritingPage, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { ApiError, createInspiration, fetchInspirationSaveRequest, finalizeAttachment, presignAttachment, uploadToPresignedUrl } from '../src/lib/api';

const FACTS = vi.hoisted(() => ({
  inspirations: [{ id: 'kept', text: 'an older thought', daysAgo: 3 }],
  groups: [] as never[],
}));
vi.mock('../src/lib/api/principles', async original => ({
  ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: vi.fn(async () => ({ principles: [], status: { phase: 'ready', eligible: false } })),
}));
vi.mock('../src/lib/data', async original => ({
  ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
}));
vi.mock('../src/lib/api', async original => ({
  ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchPrinciples: vi.fn(async () => []),
  fetchInspirationSaveRequest: vi.fn(), createInspiration: vi.fn(),
  presignAttachment: vi.fn(), uploadToPresignedUrl: vi.fn(), finalizeAttachment: vi.fn(),
}));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

let world: MountedWorld;
beforeAll(() => { installCanvasStub(); setViewport(1280, 900); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  (globalThis as { indexedDB?: IDBFactory }).indexedDB = new IDBFactory();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.mocked(presignAttachment).mockImplementation(async (input) => ({ uploadUrl: 'https://bucket.test/put', key: `profiles/${VIEWER_ID}/attachments/1-${input.filename}`,
    expiresAt: '2026-10-16T01:00:00Z', profileId: VIEWER_ID, headers: { 'Content-Type': input.contentType, 'Content-Length': String(input.size) } }));
  vi.mocked(uploadToPresignedUrl).mockResolvedValue(undefined);
  vi.mocked(fetchInspirationSaveRequest).mockRejectedValue(new ApiError({ status: 404, code: 'save_not_found', message: 'not found' }));
  vi.mocked(createInspiration).mockImplementation(() => new Promise(() => undefined));
});
afterEach(() => { world?.unmount(); vi.useRealTimers(); vi.clearAllMocks(); });

async function settle() {
  for (let turn = 0; turn < 8; turn += 1) { await world.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(100); }); }
}
async function openNotepad(): Promise<void> {
  world = await mountWorld(FACTS); await settle();
  /* By the bar's own door (`openWritingPage`): a press on "Save an inspiration". */
  await openWritingPage(world.container); await settle();
  expect(world.container.querySelector('.jar-inspiration-composer'), 'the notepad did not open').toBeTruthy();
}
/** Hand the chooser behind a row a file, the way the operating system would. */
async function choose(accepting: (accept: string) => boolean, file: File): Promise<void> {
  const input = [...world.container.querySelectorAll<HTMLInputElement>('.waka-note-bar input[type="file"], .jar-inspiration-composer input[type="file"], nav.waka-dock input[type="file"]')].find(node => accepting(node.accept));
  expect(input, 'the bar has no chooser for this').toBeTruthy();
  Object.defineProperty(input!, 'files', { configurable: true, value: [file] });
  await act(async () => { input!.dispatchEvent(new Event('change', { bubbles: true })); });
  await settle();
}

/* PHOTO AND FILE SIT ON THE BAR, NO ＋ MENU (founder, 2026-11-05): two
   presses, each opening its own chooser directly, and no menu in between. */
it('puts Add photo and Add file directly on the note bar, with no ＋ menu', async () => {
  await openNotepad();
  const bar = world.container.querySelector<HTMLElement>('.waka-note-bar-row')!;
  expect(bar, 'the notepad has no note bar').toBeTruthy();
  /* The one menu the bar holds is a phone's More (2026-11-30, the J boards):
     Link, File and Quote, which a phone's row has no room for. Photo and
     File still open their choosers in one press. */
  const menus = [...bar.querySelectorAll('button[aria-haspopup="menu"]')];
  expect(menus.map(node => node.getAttribute('aria-label')), 'the ＋ menu is back on the note bar').toEqual(['More']);
  const photo = bar.querySelector<HTMLButtonElement>('button[aria-label="Add photo"]');
  const file = bar.querySelector<HTMLButtonElement>('button[aria-label="Add file"]');
  expect(photo?.querySelector('[data-home-action-icon="photo"]'), 'no photo press on the bar').toBeTruthy();
  expect(file?.querySelector('[data-home-action-icon="file"]'), 'no file press on the bar').toBeTruthy();
  const clicked: string[] = [];
  for (const input of world.container.querySelectorAll<HTMLInputElement>('.jar-inspiration-composer input[type="file"]'))
    input.addEventListener('click', event => { event.preventDefault(); clicked.push(input.accept); });
  await act(async () => photo!.click());
  await act(async () => file!.click());
  expect(clicked[0], 'Add photo did not open the photo chooser').toContain('image/png');
  expect(clicked[1], 'Add file did not open the file chooser').toContain('application/pdf');
  expect(world.container.querySelector('[role="menu"]'), 'a menu opened').toBeNull();
});

it('puts a chosen file on the shelf as a file tile and saves it as type file under kind note', async () => {
  await openNotepad();
  const pdf = new File(['%PDF-1.7 a lease'], 'Lease.pdf', { type: 'application/pdf' });
  await choose(accept => accept.includes('application/pdf'), pdf);
  const tile = world.container.querySelector('.waka-compose-page .jar-tile-file');
  expect(tile, 'the file did not land on the note as a file tile').toBeTruthy();
  expect(tile!.textContent, 'the tile does not say the file\'s name').toContain('Lease.pdf');
  expect(tile!.querySelector('[data-home-action-icon="file"]'), 'the tile has no file glyph').toBeTruthy();
  expect(tile!.textContent, 'the tile does not say how big it is').toMatch(/\d+ KB/);

  const save = world.container.querySelector<HTMLButtonElement>('.waka-note-bar button.waka-dock-tool--keep');
  expect(save?.disabled, 'Save is dim with a file on the note').toBe(false);
  await act(async () => save!.click()); await settle();
  expect(presignAttachment, 'the file was never uploaded').toHaveBeenCalled();
  expect(vi.mocked(presignAttachment).mock.calls[0]![0]).toMatchObject({ filename: 'Lease.pdf', contentType: 'application/pdf' });
  expect(createInspiration, 'the note was never saved').toHaveBeenCalledOnce();
  const input = vi.mocked(createInspiration).mock.calls[0]![0];
  expect(input.kind, 'a note of a file alone is not kind note').toBe('note');
  expect(input.attachments).toEqual([expect.objectContaining({ type: 'file', contentType: 'application/pdf', name: 'Lease.pdf' })]);
});

it('an unnamed file is called "File" on its tile and saved with no name at all', async () => {
  await openNotepad();
  await choose(accept => accept.includes('application/pdf'), new File(['%PDF-1.7 a lease'], '', { type: 'application/pdf' }));
  const tile = world.container.querySelector('.waka-compose-page .jar-tile');
  expect(tile?.getAttribute('title'), 'the unnamed file has no label on screen').toBe('File');
  const save = world.container.querySelector<HTMLButtonElement>('.waka-note-bar button.waka-dock-tool--keep');
  await act(async () => save!.click()); await settle();
  const [attached] = vi.mocked(createInspiration).mock.calls[0]![0].attachments!;
  expect(attached, 'the screen\'s label was saved as the file\'s name').not.toHaveProperty('name');
});

it('marks a file the server would refuse before anything is uploaded', async () => {
  await openNotepad();
  await choose(accept => accept.includes('application/pdf'), new File(['MZ'], 'run.exe', { type: 'application/x-msdownload' }));
  const tile = world.container.querySelector('.waka-compose-page .jar-tile--wrong');
  expect(tile, 'a refused file was not marked on the shelf').toBeTruthy();
  expect(tile!.querySelector('.jar-tile-x')?.getAttribute('title')).toBe('This kind of file can’t be added.');
  expect(presignAttachment, 'a refused file was uploaded').not.toHaveBeenCalled();
});

it('gives a saved note open in the archive the same direct presses, and attaches a chosen file to it as type file', async () => {
  vi.mocked(finalizeAttachment).mockImplementation(() => new Promise(() => undefined));
  world = await mountWorld(FACTS); await settle();
  await chooseFromMenu(world.container, 'Inspirations'); await settle();
  await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-list-row')!.click()); await settle();
  const lent = () => world.container.querySelector<HTMLElement>('.waka-note-bar--saved');
  /* Its one menu is the ⋯ about the note (share, download, delete), in the
     bar beside Back since 2026-11-30; nothing else there opens one. */
  expect(lent()?.querySelector('button[aria-haspopup="menu"]:not(.jar-note-actions-trigger)'), 'the saved note still has a ＋ menu').toBeNull();
  /* Looked at first (2026-12-30): the tools come with a press into its words. */
  await write();
  expect(lent()?.querySelector('button[aria-label="Add photo"] [data-home-action-icon="photo"]'), 'the saved note has no Add photo').toBeTruthy();
  expect(lent()?.querySelector('button[aria-label="Add file"] [data-home-action-icon="file"]'), 'the saved note has no Add file').toBeTruthy();
  await choose(accept => accept.includes('application/pdf'), new File(['plain words'], 'notes.md', { type: '' }));
  /* A `.md` arrives with no type; the verdict's type is the one sent. */
  expect(vi.mocked(presignAttachment).mock.calls[0]![0]).toMatchObject({ filename: 'notes.md', contentType: 'text/markdown' });
  expect(vi.mocked(finalizeAttachment).mock.calls[0]![0]).toMatchObject({ type: 'file', inspirationId: 'kept', name: 'notes.md', contentType: 'text/markdown' });
});

/* ═══ THE WORDS ARE ONLY WORDS (code review, 2026-11-30) ════════════════════
   A picture's place on the page used to be a U+FFFC line in the draft's
   words, so home's resting box and the next save could carry it. Its place
   is the draft's own `placements` now: Later goes home with the words as
   written, and they come back as written. */
it('goes home on Later with the words exactly as written beside a picture', async () => {
  await openNotepad();
  const field = world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'dusk on the hill');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
  await choose(accept => accept.includes('image/png'), new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'hill.png', { type: 'image/png' }));
  expect(world.container.querySelector('.waka-compose-pictures'), 'the picture is not on the page').not.toBeNull();
  await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-compose-back')!.click()); await settle();
  expect(world.container.querySelector('.jar-inspiration-composer'), 'Later did not go home').toBeNull();
  expect(world.container.textContent ?? '', 'a mark reached home').not.toContain('￼');
  expect(localStorage.getItem(Object.keys(localStorage).find(key => key.endsWith(':draft')) ?? '') ?? '', 'the text journal holds a mark').not.toContain('￼');
  const inspiration = [...world.container.querySelectorAll<HTMLButtonElement>('.waka-home-bar-door')].find(row => row.getAttribute('aria-label') === 'New inspiration')!;
  await act(async () => inspiration.click()); await settle();
  expect(world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')?.value).toBe('dusk on the hill');
  expect(world.container.querySelector('.waka-compose-pictures'), 'the picture did not come back').not.toBeNull();
});

/* ONE OWNER OF A FIELD'S HEIGHT (code review, 2026-11-30): Home's own
   autosize cleared the page field's height after every keystroke, so a
   paragraph showed only its first lines. */
it('shows every line of a paragraph written on the page', async () => {
  Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', { configurable: true, get() { return (this as HTMLTextAreaElement).value.split('\n').length * 32; } });
  try {
    await openNotepad();
    const field = world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'one\ntwo\nthree\nfour');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle();
    const fields = [...world.container.querySelectorAll<HTMLTextAreaElement>('.waka-compose-field')];
    /* The first line is in the paragraph's field (no line is a title:
       founder, 2026-12-27), so the one field holds all four lines. */
    const paragraph = fields.find(node => node.value === 'one\ntwo\nthree\nfour')!;
    expect(paragraph, 'the paragraph is not one field').toBeTruthy();
    expect(paragraph.style.height, 'the paragraph field lost its height').toBe('128px');
  } finally {
    delete (HTMLTextAreaElement.prototype as { scrollHeight?: number }).scrollHeight;
  }
});
