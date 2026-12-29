/**
 * THE SHARE WORKER: what it answers, what it never answers, and how it goes.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the worker's global scope, because
 * nothing here is a service worker: listeners are collected and called, and
 * `Response.redirect` is recorded (Node's refuses a relative address).
 * `indexedDB` is `fake-indexeddb`, with real transactions. The worker file
 * itself is run exactly as it is served. A real browser posting a real form is
 * the walk's to prove; which requests reach a worker at all is the browser's.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { File } from 'node:buffer';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { MAX_PHOTO_BYTES } from '../src/lib/inspiration-photo';
import { KEEP_FILE_LIMIT } from '../src/lib/keep-ready';
import { canBeSharedTo, SHARE_IN } from '../src/lib/share-worker';
import { dropOldSharedPictures, dropSharedPictures, holdSharedPictures, keepOnlySharedPictures, letSharedPicturesGo, SHARED_MAX_AGE_MS } from '../src/lib/shared-pictures';

const at = (path: string) => resolve(__dirname, '../public', path);
const SOURCE = readFileSync(at('share-worker.js'), 'utf8');
const ORIGIN = 'https://waka.example';

let store: IDBFactory;
beforeEach(() => { store = new IDBFactory(); vi.stubGlobal('indexedDB', store); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

function run(source = SOURCE, idb: unknown = store) {
  const listeners = new Map<string, (event: unknown) => void>();
  const gone = vi.fn(async () => true);
  const self = { location: { origin: ORIGIN }, skipWaiting: vi.fn(), registration: { unregister: gone },
    addEventListener: (name: string, listener: (event: unknown) => void) => listeners.set(name, listener) };
  runInNewContext(source, { self, indexedDB: idb, URL, URLSearchParams, crypto, Date, Object, Promise, Error,
    Response: { redirect: (to: string, status: number) => ({ to, status }) } });
  const ask = async (request: Record<string, unknown>) => {
    let answer: Promise<{ to: string; status: number }> | null = null;
    listeners.get('fetch')?.({ request, respondWith: (value: typeof answer) => { answer = value; } });
    return answer === null ? null : await (answer as Promise<{ to: string; status: number }>);
  };
  return { listeners, gone, ask };
}
const form = (words: Record<string, string>, pictures: unknown[] = []) => ({
  get: (name: string) => words[name] ?? null, getAll: (name: string) => (name === 'pictures' ? pictures : []),
});
const post = (words: Record<string, string>, pictures: unknown[] = []) =>
  ({ method: 'POST', mode: 'navigate', url: `${ORIGIN}${SHARE_IN}`, formData: async () => form(words, pictures) });
const picture = (name: string) => new File(['bytes'], name, { type: 'image/png' });
const said = (answer: { to: string } | null) => Object.fromEntries(new URLSearchParams(answer!.to.split('#')[1]));
const waiting = () => new Promise<Array<{ id: string }>>((done, fail) => {
  const opening = store.open('waka-shared-pictures', 1);
  opening.onupgradeneeded = () => { opening.result.createObjectStore('waiting', { keyPath: 'id' }); };
  opening.onerror = () => fail(opening.error);
  opening.onsuccess = () => { const all = opening.result.transaction('waiting').objectStore('waiting').getAll();
    all.onsuccess = () => { opening.result.close(); done(all.result as Array<{ id: string }>); }; };
});

it('answers a form posted to the one address, and nothing else', async () => {
  const { ask } = run();
  const formData = async () => form({ text: 'x' });
  for (const other of [
    { method: 'GET', url: `${ORIGIN}${SHARE_IN}`, mode: 'navigate' },
    { method: 'POST', url: `${ORIGIN}${SHARE_IN}`, mode: 'cors' },
    { method: 'POST', url: `${ORIGIN}/share`, mode: 'navigate' },
    { method: 'POST', url: `${ORIGIN}${SHARE_IN}/more`, mode: 'navigate' },
    { method: 'POST', url: `${ORIGIN}/share/indeed`, mode: 'navigate' },
    { method: 'POST', url: `${ORIGIN}/api/inspirations`, mode: 'cors' },
    { method: 'GET', url: `${ORIGIN}/`, mode: 'navigate' },
    { method: 'POST', url: `https://elsewhere.example${SHARE_IN}`, mode: 'navigate' },
  ]) expect(await ask({ ...other, formData }), `${other.method} ${other.url}`).toBeNull();
  expect((await ask(post({ text: 'x' })))!.status).toBe(303);
});

it('holds no cache and asks the network for nothing', () => {
  const code = SOURCE.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  expect(code).not.toMatch(/\bcaches\b|\bfetch\s*\(|clients|importScripts/);
});

it('puts the pictures down and sends only an id and the words on, after the #', async () => {
  const { ask } = run();
  const answer = await ask(post({ title: 'Screenshot', text: 'a line', url: '' }, [picture('one.png'), picture('two.png')]));
  expect(answer!.to.startsWith('/share#'), 'words after ? would reach a server log').toBe(true);
  const { in: id, ...words } = said(answer);
  expect(words).toEqual({ title: 'Screenshot', text: 'a line' });
  /* 2026-12-29: read again after a reload they are still there, until the share is saved or put away */
  expect(await holdSharedPictures(id!, 'p')).toHaveLength(2);
  expect(await holdSharedPictures(id!, 'p')).toHaveLength(2);
  expect(await holdSharedPictures(id!, 'somebody else')).toBeNull();
  await letSharedPicturesGo(id!);
  expect(await waiting()).toEqual([]);
});

it('stores nothing for a link: it goes the way a link always went', async () => {
  const answer = await run().ask(post({ title: 'A page', url: 'https://example.com/a' }));
  expect(said(answer)).toEqual({ title: 'A page', url: 'https://example.com/a' });
  expect(await waiting()).toEqual([]);
});

it('takes no more than one save holds, none over the size, and says so', async () => {
  const { ask } = run();
  const many = said(await ask(post({}, Array.from({ length: KEEP_FILE_LIMIT + 1 }, (_, i) => picture(`${i}.png`)))));
  expect(many.left).toBe('many');
  expect(await holdSharedPictures(many.in!, 'p')).toHaveLength(KEEP_FILE_LIMIT);
  const large = { name: 'huge.png', size: MAX_PHOTO_BYTES + 1 };
  expect(said(await ask(post({ text: 'words stay' }, [large])))).toEqual({ text: 'words stay', left: 'large' });
  expect((await waiting()).map((row) => row.id)).toEqual([many.in]);
  expect(said(await ask(post({ text: 'w'.repeat(30000) }))).text).toHaveLength(20000);
});

/* 2026-12-29: one arrival waited at a time, so a second share took the first one's pictures away. */
it('two shares both stand; a site that keeps posting still cannot fill the phone, nor clear what is somebody\'s', async () => {
  let ask: ReturnType<typeof run>['ask'];
  const send = async (name: string) => { vi.setSystemTime(Date.now() + 1000); return said(await ask(post({}, [picture(name)]))).in!; };
  vi.useFakeTimers({ toFake: ['Date'] });
  ask = run().ask;
  try {
    const first = await send('1.png'), second = await send('2.png');
    expect(await holdSharedPictures(first, 'p')).toHaveLength(1);
    const more = [await send('3.png'), await send('4.png'), await send('5.png')];
    expect((await waiting()).map((row) => row.id).sort()).toEqual([first, ...more].sort());
    expect(await holdSharedPictures(second, 'p')).toBeNull();
    vi.setSystemTime(Date.now() + SHARED_MAX_AGE_MS + 1);
    const late = await send('6.png');
    expect((await waiting()).map((row) => row.id).sort(), 'nobody\'s and old: gone').toEqual([first, late].sort());
    await dropOldSharedPictures(); expect(await holdSharedPictures(first, 'p'), 'theirs has no time to it').toHaveLength(1);
    await keepOnlySharedPictures('somebody else', []); expect(await holdSharedPictures(first, 'p')).toHaveLength(1);
    await keepOnlySharedPictures('p', []); expect((await waiting()).map((row) => row.id)).toEqual([late]);
    await dropSharedPictures(); expect(await waiting()).toEqual([]);
  } finally { vi.useRealTimers(); }
});

it('says when the device is full, or the form cannot be read, and keeps the words', async () => {
  const full = { open: () => { const opening: Record<string, unknown> = { error: Object.assign(new Error('full'), { name: 'QuotaExceededError' }) };
    queueMicrotask(() => (opening.onerror as () => void)()); return opening; } };
  expect(said(await run(SOURCE, full).ask(post({ text: 'mine' }, [picture('1.png')])))).toEqual({ text: 'mine', missed: 'full' });
  expect(said(await run().ask({ ...post({}), formData: async () => { throw new Error('unreadable'); } }))).toEqual({ missed: '1' });
  expect(said(await run().ask(post({}, [{ name: '', size: 0 }]))), 'nothing chosen').toEqual({ missed: '1' });
});

it('TURNED OFF: answers nothing, empties what waits and removes itself', async () => {
  await run().ask(post({}, [picture('1.png')]));
  expect(await waiting()).toHaveLength(1);
  expect(SOURCE.match(/^const ON = (true|false);$/gm), 'one switch').toHaveLength(1);
  const off = run(SOURCE.replace(/^const ON = \w+;$/m, 'const ON = false;'));
  expect(off.listeners.has('fetch')).toBe(false);
  let work: Promise<unknown> | undefined;
  off.listeners.get('activate')!({ waitUntil: (value: Promise<unknown>) => { work = value; } });
  await work;
  expect(await waiting()).toEqual([]);
  expect(off.gone).toHaveBeenCalledOnce();
});

it('clears what was never picked up once it is old, and gives nothing old out', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const { ask } = run();
  const id = said(await ask(post({}, [picture('1.png')]))).in!;
  await dropOldSharedPictures();
  expect(await waiting(), 'still fresh').toHaveLength(1);
  vi.setSystemTime(Date.now() + SHARED_MAX_AGE_MS + 1);
  expect(await holdSharedPictures(id, 'p')).toBeNull();
  const next = said(await ask(post({}, [picture('2.png')]))).in!;
  vi.setSystemTime(Date.now() + SHARED_MAX_AGE_MS + 1);
  await dropOldSharedPictures();
  expect(await waiting()).toEqual([]);
  expect(await holdSharedPictures(next, 'p')).toBeNull();
  await ask(post({}, [picture('3.png')]));
  await dropSharedPictures();
  expect(await waiting()).toEqual([]);
});

it('agrees with the page on the address and the limits, and both manifests send there', () => {
  expect(SOURCE).toContain(`const ADDRESS = '${SHARE_IN}';`);
  expect(SOURCE).toContain(`const MOST_PICTURES = ${KEEP_FILE_LIMIT};`);
  expect(SOURCE).toContain('const LARGEST_PICTURE = 25 * 1024 * 1024;');
  expect(MAX_PHOTO_BYTES).toBe(25 * 1024 * 1024);
  for (const name of ['manifest.webmanifest', 'manifest.ko.webmanifest']) {
    const { share_target: target, scope } = JSON.parse(readFileSync(at(name), 'utf8'));
    expect(target).toEqual({ action: SHARE_IN, method: 'POST', enctype: 'multipart/form-data',
      params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'pictures', accept: ['image/*'] }] } });
    expect(SHARE_IN.startsWith(scope)).toBe(true);
  }
});

it('is put in place only where a share menu can send WAKA a picture', () => {
  const win = (userAgent: string, more: { standalone?: boolean; installed?: boolean; none?: boolean } = {}) => ({
    navigator: { userAgent, ...(more.none ? {} : { serviceWorker: {} }), ...(more.standalone === undefined ? {} : { standalone: more.standalone }) },
    matchMedia: () => ({ matches: more.installed === true }),
  }) as unknown as Window;
  expect(canBeSharedTo(win('Mozilla/5.0 (Linux; Android 14) Chrome/131'))).toBe(true);
  expect(canBeSharedTo(win('Mozilla/5.0 (Macintosh) Chrome/131'))).toBe(false);
  expect(canBeSharedTo(win('Mozilla/5.0 (X11; CrOS x86_64) Chrome/131', { installed: true })), 'its links go by this address now too').toBe(true);
  expect(canBeSharedTo(win('Mozilla/5.0 (iPhone) Safari', { standalone: true, installed: true }))).toBe(false);
  expect(canBeSharedTo(win('Mozilla/5.0 (Linux; Android 14)', { none: true }))).toBe(false);
});
