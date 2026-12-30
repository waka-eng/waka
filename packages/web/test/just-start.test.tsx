// @vitest-environment jsdom
/**
 * AT A DESK, A LETTER ON HOME BEGINS A NOTE, AND THE FIRST LETTER IS NEVER LOST
 * OR DOUBLED (2026-12-30, `src/lib/just-start.ts`).
 *
 * Held here: the field that waits has the caret before any key goes down; the
 * caret does not move while a Korean syllable is being written, not when the
 * note's page opens and not between two syllables; every word written meanwhile
 * is on that page; and then the caret goes over at the same place. "/" still
 * searches, Tab still walks home, selected words stay selected, and a phone
 * has no such field.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` and `lib/data` supply an owned
 * archive of one save and `lib/auth-context` its owner; fake-indexeddb replaces
 * `indexedDB` (the draft store) and `Blob` uses cloneable Node bytes; `matchMedia`
 * says mouse or finger; `helpers/canvas-stub` and `helpers/render-home` replace
 * drawing and time. The input method's events are built by hand in the order a
 * browser sends them (jsdom has none); a real browser was walked besides.
 */
import { act } from 'react';
import { Blob } from 'node:buffer';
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
let world: MountedWorld | undefined;
let desk = true;
beforeAll(() => { installCanvasStub(); setViewport(1440, 900); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  desk = true;
  vi.stubGlobal('indexedDB', new IDBFactory()); vi.stubGlobal('Blob', Blob); localStorage.clear(); sessionStorage.clear();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: /pointer:\s*fine/.test(query) ? desk : /pointer:\s*coarse/.test(query) && !desk, media: query,
    addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }));
});
afterEach(() => { world?.unmount(); world = undefined; vi.unstubAllGlobals(); });

const wait = async (turns = 40) => { for (let turn = 0; turn < turns; turn += 1) await act(async () => { await new Promise(done => setTimeout(done, 10)); }); };
async function home(): Promise<void> {
  world = await mountWorld(facts);
  await vi.waitFor(async () => { await act(async () => {}); expect(world!.container.querySelector('.waka-home-bar-pill button.waka-home-bar-field')).toBeTruthy(); });
  await wait(12);
}
const waiting = () => document.querySelector<HTMLTextAreaElement>('[data-waits-for-words]');
const notepad = () => world!.container.querySelector('.jar-inspiration-composer');
const words = () => world!.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text');
const mouse = async (kind = 'pointermove') => {
  const event = new Event(kind, { bubbles: true }); Object.defineProperty(event, 'pointerType', { value: 'mouse' });
  await act(async () => { document.body.dispatchEvent(event); }); await wait(12);
};
const key = (kind: string, init: KeyboardEventInit) => { const event = new KeyboardEvent(kind, { bubbles: true, cancelable: true, ...init }); document.activeElement!.dispatchEvent(event); return event; };
/** What the browser puts in the field that has the caret. */
const puts = (value: string) => { const at = document.activeElement as HTMLTextAreaElement; at.value = value; at.dispatchEvent(new Event('input', { bubbles: true })); };
const ime = (kind: string) => document.activeElement!.dispatchEvent(new Event(kind, { bubbles: true }));

it('takes the first Korean letter whole, and gives the caret over between syllables', async () => {
  await home(); await mouse();
  const field = waiting()!;
  expect(document.activeElement, 'the caret is not waiting before the first key').toBe(field);
  await act(async () => { key('keydown', { keyCode: 229 } as KeyboardEventInit); ime('compositionstart'); puts('ㅎ'); key('keyup', { key: 'g' }); });
  await vi.waitFor(async () => { await act(async () => {}); expect(notepad(), 'the letter opened no note').not.toBeNull(); });
  await wait(40);
  expect(words()!.value).toBe('ㅎ');
  expect(document.activeElement, 'the caret moved in the middle of a syllable').toBe(field);
  await act(async () => { puts('하'); puts('한'); });
  /* the next key ends one syllable and begins another */
  await act(async () => { ime('compositionend'); });
  await act(async () => { ime('compositionstart'); puts('한ㅂ'); key('keyup', { key: 'q' }); });
  await wait(30);
  expect(document.activeElement, 'the caret moved between two syllables').toBe(field);
  expect(words()!.value).toBe('한ㅂ');
  await act(async () => { puts('한바'); ime('compositionend'); puts('한바 '); });
  await act(async () => { key('keyup', { key: ' ' }); });
  await wait(20);
  expect(document.activeElement, 'the page never got the caret').toBe(words());
  expect(words()!.value).toBe('한바 ');
  expect(words()!.selectionStart).toBe(3);
  expect(field.value).toBe('');
});

it('begins nothing on "/", Space, Enter or Tab', async () => {
  await home(); await mouse();
  let slash!: KeyboardEvent, enter!: KeyboardEvent, space!: KeyboardEvent;
  await act(async () => { enter = key('keydown', { key: 'Enter' }); space = key('keydown', { key: ' ' }); });
  expect(enter.defaultPrevented && space.defaultPrevented).toBe(true);
  await act(async () => { slash = key('keydown', { key: '/' }); });
  expect(slash.defaultPrevented, '"/" was written instead of searching').toBe(true);
  await wait();
  expect(notepad()).toBeNull();
  expect(document.activeElement, 'the field kept the caret under the search').not.toBe(waiting());
});

it('leaves the keyboard to somebody who moves by it, and to selected words', async () => {
  await home();
  expect(document.activeElement, 'it took the caret before a mouse was used').toBe(document.body);
  await mouse();
  await act(async () => { key('keydown', { key: 'Tab' }); waiting()!.blur(); });
  await wait(12);
  expect(document.activeElement, 'it took the caret back after Tab').toBe(document.body);
  const selection = vi.spyOn(document, 'getSelection').mockReturnValue({ isCollapsed: false } as Selection);
  await mouse();
  expect(document.activeElement, 'it took selected words away').toBe(document.body);
  selection.mockRestore(); await mouse('pointerup');
  expect(document.activeElement).toBe(waiting());
});

const says = () => world!.container.querySelector('.waka-home-bar-field')!.textContent;
it('is said in the bar until it was done once', async () => {
  await home(); await mouse();
  expect(says()).toBe('Just type');
  await act(async () => { puts('a'); key('keyup', { key: 'a' }); });
  await vi.waitFor(async () => { await act(async () => {}); expect(notepad()).not.toBeNull(); });
  world!.unmount(); await home();
  expect(says(), 'it goes on saying what they know').toBe('New');
});

it('is not there under a finger', async () => {
  desk = false; await home();
  expect(says(), 'a phone is told to type').toBe('New');
  expect(waiting()).toBeNull();
});
