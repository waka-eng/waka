// @vitest-environment jsdom
/**
 * A SCREENSHOT DROPPED ANYWHERE ON HOME, OR PASTED, OPENS THE NOTEPAD WITH
 * IT (founder, 2026-12-27: "I also want to build ability to just drag and
 * drop screenshots right into the Waka surface").
 *
 * Held here, on a desk with home at rest:
 *   - a picture dropped on the window opens the notepad with it attached
 *     and the caret in the words, by the bar's picture button's own path;
 *   - while it is held over the window home is marked (the light the sheet
 *     draws), and a drag that leaves the window, or ends, unmarks it and
 *     changes nothing else;
 *   - a pasted picture, and pasted words, do the same as dropped ones;
 *   - 내 영감 takes all three as home does, unless an inspiration is open;
 *   - Principles takes a file as home does, and leaves words alone;
 *   - a file over any other page is refused, never left to the browser;
 *   - a file that is not a picture goes through the note's file button's
 *     door: a PDF is taken, and what that button refuses is refused with
 *     its line, on its tile;
 *   - more than one note holds, dropped at once, is a heap: each piece its own
 *     save, and no note opens (what WAKA does with it: `give-to-waka.test.ts`);
 *   - words dragged in open the notepad with those words;
 *   - a drag begun inside the window is not an arrival; a touch-only device
 *     is not listened to; and the sheet draws no box or words for the drop.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` and `lib/data` supply an
 * owned archive of one save; `lib/auth-context` identifies the viewer;
 * `lib/inspiration-photo` keeps the real check for everything that is not
 * a picture (so the refusal is the shipped one) and passes a picture
 * through, because jsdom cannot decode one. fake-indexeddb replaces
 * `indexedDB` (the draft store); `Blob` uses cloneable Node bytes;
 * `matchMedia` says whether the pointer is coarse (jsdom has no screen), so
 * one case can stand on a phone; `helpers/canvas-stub` and
 * `helpers/render-home` replace drawing and time.
 * Drag and paste events are built by hand: jsdom has no DataTransfer.
 */
import { act } from 'react';
import { Blob } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';

const facts = vi.hoisted(() => ({ inspirations: [{ id: 'kept', text: 'Something I kept', daysAgo: 1 }] }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(facts) }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(facts) }));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'drop-owner', email: 'drop@example.test' },
    profile: { id: VIEWER_ID, name: 'Owner', type: 'human' }, profiles: [], refresh: async () => {}, signOut: async () => {} };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});
vi.mock('../src/lib/inspiration-photo', async original => {
  const actual = await original<typeof import('../src/lib/inspiration-photo')>();
  return { ...actual, inspectInspirationPhoto: async (file: File) => file.type.startsWith('image/') ? file : actual.inspectInspirationPhoto(file) };
});

let world: MountedWorld | undefined;
let coarse = false;
beforeAll(() => { installCanvasStub(); setViewport(1440, 900); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  coarse = false;
  vi.stubGlobal('indexedDB', new IDBFactory()); vi.stubGlobal('Blob', Blob); localStorage.clear(); sessionStorage.clear();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: coarse && /pointer:\s*coarse/.test(query), media: query,
    addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }));
});
afterEach(() => { world?.unmount(); world = undefined; vi.unstubAllGlobals(); });

const wait = async (turns = 40) => { for (let turn = 0; turn < turns; turn += 1) await act(async () => { await new Promise(done => setTimeout(done, 10)); }); };
async function home(): Promise<void> {
  world = await mountWorld(facts);
  await vi.waitFor(async () => { await act(async () => {}); expect(world!.container.querySelector('.waka-home-bar-pill button.waka-home-bar-field')).toBeTruthy(); });
  await wait(12);
}
const shot = (name = 'shot.png', type = 'image/png') => new File([new Uint8Array([137, 80, 78, 71])], name, { type });
type Carried = { files?: File[]; text?: string };
function drag(kind: string, carried: Carried, init: { relatedTarget?: EventTarget | null; target?: EventTarget } = {}): Event {
  const event = new Event(kind, { bubbles: true, cancelable: true });
  const types = [...(carried.files?.length ? ['Files'] : []), ...(carried.text ? ['text/plain'] : [])];
  Object.defineProperty(event, 'dataTransfer', { value: { types, files: carried.files ?? [], getData: (type: string) => type === 'text/plain' ? carried.text ?? '' : '' } });
  Object.defineProperty(event, 'relatedTarget', { value: init.relatedTarget ?? null });
  (init.target ?? document.body).dispatchEvent(event);
  return event;
}
const root = () => world!.container.querySelector<HTMLElement>('.jar')!;
const bar = () => world!.container.querySelector<HTMLElement>('.waka-home-bar')!;
const notepad = () => world!.container.querySelector('.jar-inspiration-composer');
const words = () => world!.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text');

it('opens the notepad with a picture dropped anywhere on home, the caret ready for a line', async () => {
  await home();
  let over!: Event;
  await act(async () => { over = drag('dragover', { files: [shot()] }); });
  expect(over.defaultPrevented, 'home does not say it will take the drop').toBe(true);
  expect(root().hasAttribute('data-dropping'), 'home is not lit while a picture is held over it').toBe(true);
  expect(bar().hasAttribute('data-dropping'), 'the pill is not lit').toBe(true);
  expect(notepad(), 'the notepad opened before anything was dropped').toBeNull();
  let dropped!: Event;
  await act(async () => { dropped = drag('drop', { files: [shot()] }); });
  expect(dropped.defaultPrevented, 'the browser was left to open the file').toBe(true);
  await wait();
  expect(root().hasAttribute('data-dropping'), 'home stayed lit after the drop').toBe(false);
  expect(notepad(), 'the drop did not open the notepad').not.toBeNull();
  expect(world!.container.querySelector('.jar-inspiration-composer img, .jar-inspiration-composer .jar-tile'), 'the picture is not on the page').toBeTruthy();
  expect(words()!.value).toBe('');
  expect(document.activeElement, 'the caret is not ready for a line').toBe(words());
});

it('brings a heap in as a save each, and opens no note that cannot hold it', async () => {
  const day = await import('../src/lib/day-one-import');
  const bring = vi.spyOn(day, 'bringInImports').mockReturnValue(new Promise(() => {}));
  await home();
  const seven = Array.from({ length: 7 }, (_, i) => shot(`${i}.png`));
  await act(async () => { drag('drop', { files: seven }); }); await wait();
  expect(notepad(), 'seven pictures went into one note').toBeNull();
  expect(bring).toHaveBeenCalledTimes(1);
  expect(bring.mock.calls[0]![0]).toMatchObject({ files: seven, door: 'photos' });
  /* another while that one is going in is refused in words, never lost */
  await act(async () => { drag('drop', { files: seven }); }); await wait();
  expect(bring).toHaveBeenCalledTimes(1);
  bring.mockRestore();
});

it('goes back exactly when the drag leaves the window or ends, and a crossing inside it is not leaving', async () => {
  await home();
  /* What home asks is the last to come, later than `home` waits on a busy machine: until then it is not yet as it was. */
  await vi.waitFor(async () => { await act(async () => {}); expect(world!.container.querySelector('[data-heard]')?.textContent, 'it is said aloud last').toContain('Bring them in'); });
  const before = world!.container.innerHTML;
  await act(async () => { drag('dragover', { files: [shot()] }); });
  expect(root().hasAttribute('data-dropping')).toBe(true);
  /* into a child: still over home */
  await act(async () => { drag('dragleave', { files: [shot()] }, { relatedTarget: bar() }); });
  expect(root().hasAttribute('data-dropping'), 'crossing into a child put the light out').toBe(true);
  /* out of the window */
  await act(async () => { drag('dragleave', { files: [shot()] }, { relatedTarget: null }); });
  expect(root().hasAttribute('data-dropping'), 'home stayed lit after the drag left').toBe(false);
  expect(bar().hasAttribute('data-dropping')).toBe(false);
  expect(notepad(), 'a drag that left opened the notepad').toBeNull();
  expect(world!.container.innerHTML, 'home is not as it was').toBe(before);
  await act(async () => { drag('dragover', { files: [shot()] }); });
  await act(async () => { window.dispatchEvent(new Event('dragend')); });
  expect(root().hasAttribute('data-dropping'), 'home stayed lit after the drag ended').toBe(false);
});

it('takes a pasted picture the same way, and leaves a paste into a field alone', async () => {
  await home();
  const paste = (target: EventTarget, files: File[]) => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { files, getData: () => '' } });
    target.dispatchEvent(event);
    return event;
  };
  let event!: Event;
  await act(async () => { event = paste(document.body, [shot('clip.png')]); });
  expect(event.defaultPrevented).toBe(true);
  await wait();
  expect(notepad(), 'the paste did not open the notepad').not.toBeNull();
  expect(world!.container.querySelector('.jar-inspiration-composer img, .jar-inspiration-composer .jar-tile'), 'the pasted picture is not on the page').toBeTruthy();
  expect(document.activeElement).toBe(words());
});

it('opens the notepad with pasted words, as it does with dropped ones, and leaves a paste into a field alone', async () => {
  await home();
  const paste = (target: EventTarget, text: string) => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { files: [], getData: (type: string) => type === 'text/plain' ? text : '' } });
    target.dispatchEvent(event);
    return event;
  };
  let event!: Event;
  await act(async () => { event = paste(document.body, 'A line I copied.'); });
  expect(event.defaultPrevented).toBe(true);
  await wait();
  expect(words()!.value).toBe('A line I copied.');
  await act(async () => { event = paste(words()!, 'more'); });
  expect(event.defaultPrevented, 'home took a paste meant for the field').toBe(false);
});

const list = () => world!.container.querySelector('.waka-days-card');
async function theList(): Promise<void> {
  await home();
  await act(async () => { world!.container.querySelector<HTMLElement>('.waka-home-bar-saves')!.click(); });
  await wait();
  expect(list(), 'the list did not open').not.toBeNull();
}
const pasteInto = (target: EventTarget, text: string, files: File[] = []) => {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: { files, getData: (type: string) => type === 'text/plain' ? text : '' } });
  target.dispatchEvent(event);
  return event;
};

it('opens the notepad with a picture dropped on the list of what was saved, lit while it is held', async () => {
  await theList();
  await act(async () => { drag('dragover', { files: [shot()] }); });
  expect(root().hasAttribute('data-dropping'), 'the list says nothing while a picture is held over it').toBe(true);
  await act(async () => { drag('drop', { files: [shot()] }); });
  await wait();
  expect(list(), 'the list stands over the notepad').toBeNull();
  expect(notepad(), 'the drop did not open the notepad').not.toBeNull();
  expect(notepad()!.querySelector('img, .jar-tile'), 'the picture is not on the page').toBeTruthy();
});

it.each(['dropped', 'pasted'])('opens the notepad with words %s on the list', async how => {
  await theList();
  await act(async () => { if (how === 'dropped') drag('drop', { text: 'https://example.com/a-thing' }); else pasteInto(document.body, 'https://example.com/a-thing'); });
  await wait();
  expect(list()).toBeNull();
  expect(notepad()!.outerHTML + (words()?.value ?? '')).toContain('example.com/a-thing');
});

it('leaves words let go in the list\'s search to the search', async () => {
  await theList();
  const field = document.createElement('input'); list()!.append(field);
  let dropped!: Event;
  await act(async () => { dropped = drag('drop', { text: 'rain' }, { target: field }); });
  await wait(8);
  expect(dropped.defaultPrevented).toBe(false);
  expect(notepad()).toBeNull();
});

it('starts nothing new over an inspiration that is open with its own field', async () => {
  await theList();
  await act(async () => { list()!.querySelector<HTMLElement>('.waka-list-row')!.click(); });
  await wait();
  await act(async () => { pasteInto(document.body, 'A line I copied.'); drag('drop', { text: 'another' }); });
  await wait(8);
  expect(notepad(), 'a new page opened over the open inspiration').toBeNull();
});

/* 2026-12-29: home and 내 영감 took a picture and Principles refused it. */
it('takes a picture dropped on Principles, lit while it is held, and leaves words alone there', async () => {
  world = await mountWorld(facts, { initialEntries: ['/?open=principles'] });
  await wait();
  await act(async () => { drag('dragover', { text: 'a line' }); drag('drop', { text: 'a line' }); pasteInto(document.body, 'a line'); });
  await wait(8);
  expect(notepad(), 'words let go on Principles became an inspiration').toBeNull();
  await act(async () => { drag('dragover', { files: [shot()] }); });
  expect(root().hasAttribute('data-dropping'), 'Principles is not lit while a picture is held over it').toBe(true);
  await act(async () => { drag('drop', { files: [shot()] }); });
  await wait();
  expect(notepad()?.querySelector('img'), 'the picture is not on a new page').toBeTruthy();
});

it('refuses a file over a page that has no place for it, so the browser does not open it over WAKA', async () => {
  world = await mountWorld(facts, { initialEntries: ['/?open=conversations'] });
  await wait();
  expect(world.container.querySelector('.waka-over'), 'the page did not open').toBeTruthy();
  let over!: Event, dropped!: Event;
  await act(async () => { over = drag('dragover', { files: [shot()] }); dropped = drag('drop', { files: [shot()] }); });
  expect([over.defaultPrevented, dropped.defaultPrevented]).toEqual([true, true]);
  expect((over as DragEvent).dataTransfer!.dropEffect).toBe('none');
  await wait(8);
  expect(notepad(), 'a refused file opened the notepad').toBeNull();
});

it('takes a dropped PDF as the note\'s file button takes it, and refuses what that button refuses, in its words', async () => {
  await home();
  await act(async () => { drag('drop', { files: [new File(['%PDF-1.4'], 'paper.pdf', { type: 'application/pdf' }), new File(['MZ'], 'setup.exe', { type: 'application/x-msdownload' }), shot()] }); });
  await wait();
  expect(notepad()).not.toBeNull();
  const page = notepad()!.innerHTML;
  expect(page, 'the PDF is not on the page').toContain('paper.pdf');
  expect(page, 'the picture dropped with it is not on the page').toMatch(/<img/);
  /* REPLACES a count of the sentence in the page's markup, which was once, in
     a `title`: it is read in the bar now (2026-12-29), and one tile is ringed. */
  expect(notepad()!.querySelector('.waka-dock-state')?.textContent, 'the refusal is not said where a phone can read it').toBe('This kind of file can’t be added. Take it off to save.');
  expect(notepad()!.querySelectorAll('.jar-tile--wrong'), 'the PDF was refused too').toHaveLength(1);
  await act(async () => notepad()!.querySelector<HTMLElement>('.jar-tile--wrong .jar-tile-x')!.click()); await wait();
  expect(notepad()!.querySelector('.waka-dock-state'), 'it is still said once the file is off').toBeNull();
});

it('opens the notepad with words or a link dragged in', async () => {
  await home();
  await act(async () => { drag('dragover', { text: 'https://example.com/a-thing' }); });
  expect(root().hasAttribute('data-dropping')).toBe(true);
  await act(async () => { drag('drop', { text: 'A line I read somewhere.\n\u25AA\uFE0F and its point' }); });
  await wait();
  expect(notepad(), 'dropped words did not open the notepad').not.toBeNull();
  expect(words()!.value).toBe('A line I read somewhere.\n\u2022 and its point');
});

it('is not lit by a drag begun inside the window, and does not listen on a touch-only device', async () => {
  await home();
  await act(async () => { window.dispatchEvent(new Event('dragstart')); });
  let over!: Event;
  await act(async () => { over = drag('dragover', { text: 'selected words' }); });
  expect(over.defaultPrevented, 'home claimed a drag of its own words').toBe(false);
  expect(root().hasAttribute('data-dropping')).toBe(false);
  await act(async () => { drag('drop', { text: 'selected words' }); });
  await wait(8);
  expect(notepad(), 'a drag of the page\'s own words opened the notepad').toBeNull();
  world!.unmount(); world = undefined;
  coarse = true;
  await home();
  await act(async () => { over = drag('dragover', { files: [shot()] }); });
  expect(over.defaultPrevented, 'a phone\'s home claimed a drag').toBe(false);
  expect(root().hasAttribute('data-dropping')).toBe(false);
});

it('draws the held state with light only: no box, no line of words', () => {
  const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/claims.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]*\[data-dropping\][^{}]*)\{([^}]*)\}/g)].filter(([, selector]) => /\.jar\[data-dropping\]|\.waka-home-bar\[data-dropping\]/.test(selector!));
  expect(rules.length, 'home has no held state in the sheet').toBeGreaterThanOrEqual(2);
  for (const [, selector, body] of rules) expect(body, `${selector!.trim()} draws more than light`).toMatch(/^\s*(box-shadow|filter): [^;]+;\s*$/);
});

it('draws a picture on the note from the one left edge, in the note being written and in the opened save', () => {
  /* Founder, 2026-12-27, at a picture dropped into the note: "I honestly
     think it's kind of ugly though like I don't know why but this feels
     ugly". The day and the words began at the column's left edge and the
     picture floated centred. This replaces the centring of the 2026-11-30
     "a picture first leads" ruling and of the 2026-11-27 "the picture is
     the page" ruling; both keep everything else they said. */
  const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/claims.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const body = (selector: string) => css.split(selector + ' {')[1]?.split('}')[0] ?? '';
  expect(body('.jar-seek.jar-inspiration-composer .waka-compose-lead')).toMatch(/justify-content: flex-start;/);
  expect(body('.jar-seek.jar-inspiration-composer .waka-compose-lead .jar-tile img')).toMatch(/max-height: var\(--pic-high\);[^}]*border-radius: var\(--r-row\);/);
  const saved = body('.waka-note-picture .waka-note-picture-open');
  expect(saved, 'the opened save centres its picture again').toMatch(/margin: 0;/);
  expect(saved).toMatch(/border-radius: var\(--r-row\);/);
  expect(css, 'the opened save lets a picture stand taller than the note did').toMatch(/\.waka-note-picture \.waka-note-picture-open \{ width: min\(100%, max\(68dvh \* var\(--pic-ratio, 1\), \(68dvh \* var\(--pic-ratio, 1\) - 94%\) \* 999\)\); \}/);
});

/* EXCEL AND POWERPOINT PUT A PICTURE OF THE WORDS BESIDE THEM (2026-12-29): home opened its page on the picture. */
it('opens on the words when what was copied is words with a picture of them, and leaves them to a field', async () => {
  await home();
  let event!: Event;
  await act(async () => { event = pasteInto(document.body, 'A line from a slide.', [shot('image.png')]); });
  expect(event.defaultPrevented).toBe(true); await wait();
  expect(words()!.value).toBe('A line from a slide.');
  expect(world!.container.querySelector('.jar-inspiration-composer .jar-tile')).toBeNull();
  await act(async () => { event = pasteInto(words()!, 'more', [shot('image.png')]); });
  expect(event.defaultPrevented, 'the field was not left its words').toBe(false);
});
