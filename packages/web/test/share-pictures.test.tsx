// @vitest-environment jsdom
/**
 * A PICTURE SHARED FROM THE PHONE, FROM `/share` TO THE SAVE.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` and `lib/api` via
 * `dataMockFrom` / `apiMockFrom` (the seams Home reads through), with
 * `createInspiration` recorded and `lib/inspiration-media-upload` answering as
 * if each file went up, so what a press saves can be read; `lib/auth-context` states who is signed in.
 * `indexedDB` is `fake-indexeddb`, `Blob` and `File` are Node's (they clone),
 * and object URLs are named, since jsdom makes none. `helpers/canvas-stub` and
 * `helpers/render-home` replace drawing and time. The worker's half is
 * `share-worker.test`.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Blob, File } from 'node:buffer';
import { IDBFactory } from 'fake-indexeddb';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { SHARED_KEY, ShareArrival } from '../src/components/ShareArrival';
import { clearUnsentDrafts } from '../src/lib/draft-eviction';
import { loadInspirationDraft } from '../src/lib/inspiration-draft-store';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'river', text: 'Walked home the long way to hear the river.', daysAgo: 1 }] }));
const created = vi.hoisted(() => ({ calls: [] as unknown[] }));
const who = vi.hoisted(() => ({ session: {} as Record<string, unknown> }));
vi.mock('../src/lib/data', async (original) => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS) }));
vi.mock('../src/lib/api', async (original) => { const real = await original<typeof import('../src/lib/api')>(); return { ...real, ...apiMockFrom(FACTS),
  fetchInspirationSaveRequest: async () => { throw new real.ApiError({ status: 404, code: 'save_not_found', message: 'no such save' }); },
  createInspiration: async (input: unknown) => { created.calls.push(input); throw new Error('not in this test'); } }; });
vi.mock('../src/lib/inspiration-media-upload', () => ({
  uploadInspirationMedia: async ({ media }: { media: Array<{ id: string; blob?: { size: number; type: string } }> }) =>
    media.map((item) => ({ ...item, uploaded: { key: `k/${item.id}`, contentType: item.blob!.type, size: item.blob!.size } })),
}));
vi.mock('../src/lib/auth-context', async (original) => ({ ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => who.session, useAuth: () => who.session }));

const signedIn = () => ({ status: 'authenticated', isAuthenticated: true, isLoading: false, account: { id: 'account-1', email: 'you@example.test' },
  profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined });
const PNG = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0];
const png = (name: string) => new File([new Uint8Array(PNG)], name, { type: 'image/png' });

let world: MountedWorld | null = null, store: IDBFactory;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); created.calls = []; who.session = signedIn();
  store = new IDBFactory(); vi.stubGlobal('indexedDB', store); vi.stubGlobal('Blob', Blob); vi.stubGlobal('File', File);
  let made = 0;
  Object.assign(URL, { createObjectURL: () => `blob:picture-${++made}`, revokeObjectURL: () => undefined });
});
afterEach(() => { world?.unmount(); world = null; vi.unstubAllGlobals(); });

const settle = async (turns = 14) => { for (let i = 0; i < turns; i += 1) { await world?.step(60); await act(async () => { await new Promise((done) => setTimeout(done, 15)); }); } };
function table<T>(work: (rows: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((done, fail) => {
    const opening = store.open('waka-shared-pictures', 1);
    opening.onupgradeneeded = () => { opening.result.createObjectStore('waiting', { keyPath: 'id' }); };
    opening.onerror = () => fail(opening.error);
    opening.onsuccess = () => {
      const tx = opening.result.transaction('waiting', 'readwrite'), asked = work(tx.objectStore('waiting') as unknown as IDBObjectStore);
      tx.oncomplete = () => { opening.result.close(); done(asked.result); };
    };
  });
}
const waiting = () => table((rows) => rows.getAll());
/** As the worker leaves it, and as `/share` hands it on. */
async function shared(pictures: File[], more: Record<string, unknown> = {}) {
  await table((rows) => rows.put({ id: 'arrival', at: Date.now(), pictures }));
  sessionStorage.setItem(SHARED_KEY, JSON.stringify({ title: '', text: '', url: '', via: 'share', at: Date.now(), pictures: 'arrival', account: 'account-1', ...more }));
}
const bubble = () => world!.container.querySelector('.jar-char-bubble')!;
const drawn = () => bubble().querySelectorAll('.waka-share-pictures img').length;
const button = (label: string) => [...world!.container.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent?.trim() === label);
async function press(label: string) { expect(button(label), `no control named ${label}`).toBeTruthy(); await act(async () => { button(label)!.click(); }); await settle(); }

function Where() { const at = useLocation(); return <output>{JSON.stringify({ path: at.pathname, state: at.state })}</output>; }
async function arrive(address: string) {
  const host = document.createElement('div'), root = createRoot(host);
  await act(async () => root.render(<MemoryRouter initialEntries={[address]}><Routes>
    <Route path="/share" element={<ShareArrival />} /><Route path="*" element={<Where />} /></Routes></MemoryRouter>));
  await act(async () => { await new Promise((done) => setTimeout(done, 30)); });
  const text = host.textContent;
  await act(async () => root.unmount());
  return text ? JSON.parse(text) as { path: string; state: unknown } : null;
}

it('/share marks a picture with the account that is signed in', async () => {
  expect(await arrive('/share#text=a+line&in=arrival')).toMatchObject({ path: '/' });
  expect(JSON.parse(sessionStorage.getItem(SHARED_KEY)!)[0]).toMatchObject({ text: 'a line', pictures: 'arrival', account: 'account-1' });
});

it('/share waits to know who is here before it decides whose a picture is', async () => {
  who.session = { ...signedIn(), isLoading: true };
  expect(await arrive('/share#in=arrival')).toBeNull();
  expect(sessionStorage.getItem(SHARED_KEY)).toBeNull();
});

it('signed out: the picture is deleted at once, its words stay, and sign-in asks for it again', async () => {
  await table((rows) => rows.put({ id: 'arrival', at: Date.now(), pictures: [png('a.png')] }));
  who.session = { account: null, profile: null, isLoading: false, isAuthenticated: false };
  expect(await arrive('/share#text=a+line&in=arrival')).toEqual({ path: '/login', state: { from: '/', shareAgain: true } });
  expect(await waiting()).toEqual([]);
  const kept = JSON.parse(sessionStorage.getItem(SHARED_KEY)!)[0];
  expect(kept.text).toBe('a line');
  expect(kept).not.toHaveProperty('pictures');
});

it('shows the picture, saves nothing by itself, and keeps it with its words in one press', async () => {
  await shared([png('Screenshot_1.png')], { text: 'a line with it' });
  world = await mountWorld(FACTS); await settle();
  expect(drawn()).toBe(1);
  expect(bubble().textContent).toContain('a line with it');
  /* 2026-12-29: it left the device as it was drawn, and a reload lost it. */
  expect(await waiting()).toMatchObject([{ id: 'arrival', held: VIEWER_ID }]);
  expect(created.calls).toEqual([]);
  await press('Just save it');
  expect(created.calls).toHaveLength(1);
  expect(created.calls[0]).toMatchObject({ text: 'a line with it', arrivedVia: 'share', attachments: [{ type: 'image', contentType: 'image/png' }] });
  expect(await waiting(), 'saved, and still on the device').toEqual([]);
});

it('keeps a picture that came with no words', async () => {
  await shared([png('1.png'), png('2.png')]);
  world = await mountWorld(FACTS); await settle();
  expect(drawn()).toBe(2);
  expect(bubble().textContent, 'an empty quote').not.toContain('“”');
  await press('Just save it');
  expect(created.calls).toHaveLength(1);
  expect((created.calls[0] as { attachments: unknown[] }).attachments).toHaveLength(2);
});

it('never lands in a draft under way: the draft waits as it was', async () => {
  world = await mountWorld(FACTS, { initialEntries: ['/?compose=1'] }); await settle();
  const field = world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'half a thought'); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await settle(); world.unmount(); world = null;
  await shared([png('1.png')]);
  world = await mountWorld(FACTS); await settle();
  await press('Just save it');
  expect(created.calls).toHaveLength(1);
  expect(created.calls[0]).toMatchObject({ text: '' });
  const drafts = await new Promise<Array<{ text: string }>>((done) => { const opening = store.open('waka-inspiration-drafts', 1);
    opening.onsuccess = () => { const all = opening.result.transaction('drafts').objectStore('drafts').getAll(); all.onsuccess = () => { opening.result.close(); done(all.result); }; }; });
  expect(drafts.map((row) => row.text)).toContain('half a thought');
});

it('drops it on Not this', async () => {
  await shared([png('1.png')]);
  world = await mountWorld(FACTS); await settle();
  await press('Not this');
  expect(world.container.querySelector('.waka-share-pictures')).toBeNull();
  expect(await waiting()).toEqual([]);
  expect((await loadInspirationDraft({ accountId: 'account-1', profileId: VIEWER_ID }))?.media ?? []).toEqual([]);
});

it('checks the bytes: a page dressed as a picture is refused, and the photo button is offered', async () => {
  await shared([new File(['<html><script>1</script></html>'], 'page.png', { type: 'image/png' })]);
  world = await mountWorld(FACTS); await settle();
  expect(drawn()).toBe(0);
  expect(bubble().textContent).toContain('Use a JPEG, PNG');
  expect(button('Just save it')).toBeUndefined();
  expect(button('Add photo')).toBeTruthy();
  await press('Not now');
  expect(world.container.textContent).not.toContain('Use a JPEG, PNG');
});

it('shows what it can keep and says why something was left', async () => {
  const six = Array.from({ length: 6 }, (_, i) => png(`${i}.png`));
  await shared(six, { text: 'https://example.com/a' });
  world = await mountWorld(FACTS); await settle();
  expect(drawn(), 'a link takes one of the six places').toBe(5);
  expect(bubble().textContent).toContain('Up to 6 at a time.');
});

it.each([
  [{ pictures: undefined, left: 'large' }, 'This photo is over 25 MB'],
  [{ pictures: undefined, missed: 'full' }, 'This device is out of space'],
  [{ pictures: undefined, missed: 'unknown' }, 'That didn’t reach me'],
  [{ pictures: 'gone-by-now' }, 'That didn’t reach me'],
])('says what happened when nothing came: %j', async (more, words) => {
  await shared([], more);
  world = await mountWorld(FACTS); await settle();
  expect(bubble().textContent).toContain(words);
  expect(button('Add photo')).toBeTruthy();
});

it('never shows one account’s picture to another, and deletes it', async () => {
  await shared([png('1.png')], { account: 'account-2', text: 'theirs' });
  world = await mountWorld(FACTS); await settle();
  expect(world.container.querySelector('.waka-share-pictures')).toBeNull();
  expect(world.container.textContent).not.toContain('theirs');
  expect(await waiting()).toEqual([]);
});

it('signing out empties what waits', async () => {
  await shared([png('1.png')]);
  await clearUnsentDrafts({ accountId: 'account-1', profileId: VIEWER_ID });
  expect(await waiting()).toEqual([]);
});

/* WHAT WAS SHARED STAYS UNTIL IT IS SAVED OR PUT AWAY (2026-12-29). */
it('a picture not yet answered is still there after a reload, and goes when it is put away', async () => {
  await shared([png('1.png')], { text: 'a line with it' });
  world = await mountWorld(FACTS); await settle(); expect(drawn()).toBe(1);
  await act(async () => world!.unmount());
  world = await mountWorld(FACTS); await settle();
  expect(drawn()).toBe(1); expect(bubble().textContent).toContain('a line with it');
  await press('Not this');
  expect(await waiting()).toEqual([]); expect(world.container.querySelector('.waka-share-pictures')).toBeNull();
});

it('signing out takes the shares and their pictures, and the door is empty too', async () => {
  await shared([png('1.png')], { text: 'private words' });
  world = await mountWorld(FACTS); await settle(); expect(JSON.stringify({ ...localStorage })).toContain('private words');
  sessionStorage.setItem(SHARED_KEY, JSON.stringify([{ title: '', text: 'at the door', url: '', via: 'share', at: Date.now() }]));
  await clearUnsentDrafts({ accountId: 'account-1', profileId: VIEWER_ID });
  expect(await waiting()).toEqual([]);
  expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toMatch(/private words|at the door/);
});
