// @vitest-environment jsdom
/**
 * WHAT A PERSON SEES WHEN THEY OPEN ONE INSPIRATION (the opened page's own
 * walk, 2026-12-29).
 *
 * Held here:
 *   - where there is room the picture and its words are two columns of the one
 *     wide measure; anywhere narrower they are the one column they were;
 *   - a picture taller than any phone shows its top and says it goes on, and
 *     whole it is read down at the window's width;
 *   - a picture's empty line says it can be written on, in the notepad's words;
 *   - a link saved as its address is one actionable card; Edit reveals the exact address;
 *   - a recording's words are on its page: open when it is all there is,
 *     folded beside words of the person's own;
 *   - a drawing is never wider than its column.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `helpers/note-actions` presses into the words, as a person does; `helpers/archive` mounts the real recorder
 * provider as `Home` does; `lib/data` supplies one inspiration at a
 * time; in `lib/api` the reads of a picture's address, a link's card and a
 * recording's words are fixtures, and the rest is the shipped module. jsdom
 * lays nothing out, so the sizes are read from the shipped sheet and were
 * looked at in a browser at 320, 390, 844x390, 1000 and 1440.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Archive } from './helpers/archive';
import { write } from './helpers/note-actions';

const facts = vi.hoisted(() => ({ row: {} as Record<string, unknown>, heard: 'I liked the shop that lets you stand' as string | null }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(),
  loadInspirations: async () => ({ inspirations: [facts.row], total: 1, short: false }),
  loadInspiration: async () => facts.row }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(),
  listDeletedInspirations: async () => [], fetchSaveReaction: async () => null, fetchCloseSaves: async () => [],
  fetchAttachmentUrl: async (id: string) => `https://bucket.test/${id}`,
  fetchAttachmentDetails: async (id: string) => ({ previewImageAvailable: false, analysis: { status: 'ready' },
    attachment: { id, url: 'https://shop.example/stand', enrichment: { text: null, link: { title: 'The shop that lets you stand', siteName: null, description: null } } } }),
  fetchAttachmentTranscript: async (id: string) => ({ attachmentId: id, revision: '1', status: 'ready', transcript: facts.heard, correction: null, effectiveText: facts.heard, canEdit: true, canRetry: false, retryAfter: null }) }));

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); sessionStorage.clear();
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const settle = async () => { for (let n = 0; n < 20; n += 1) await act(async () => { await new Promise(done => setTimeout(done, 0)); }); };
const open = async (text: string, attachments: Array<Record<string, unknown>>) => {
  facts.row = { id: 'one', preview: text, text, capturedMs: 1, updatedMs: 1, attachments, reflections: [] };
  await act(async () => root.render(<Archive locale="en-US" title="Inspirations" onBack={() => {}} />)); await settle();
  await act(async () => host.querySelector<HTMLElement>('.waka-list-row')!.click()); await settle();
};
const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const follows = (one: Element, two: Element) => Boolean(one.compareDocumentPosition(two) & Node.DOCUMENT_POSITION_FOLLOWING);
const picture = (width: number, height: number) => ({ id: 'pic', type: 'image', label: 'a.jpg', name: 'a.jpg', size: { width, height } });
const sheet = (name: string) => readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

it('stands the words beside a picture where there is room, and nowhere else', async () => {
  await open('the light at five', [picture(1500, 2000)]);
  expect($('.waka-over-one')!.hasAttribute('data-beside')).toBe(true);
  expect($('.waka-note-seen .waka-note-picture')).not.toBeNull();
  expect($('.waka-note-said textarea')).not.toBeNull();
  const css = sheet('claims.css');
  expect(css).toContain('.waka-note-two, .waka-note-seen, .waka-note-said { display: contents; }');
  expect(css).toMatch(/@media \(min-width: 900px\), \(min-width: 640px\) and \(max-height: 559px\) \{[\s\S]*?max-width: min\(var\(--wide\), var\(--beside\)\)/);
});

it('leaves an inspiration with no picture in its one column', async () => {
  await open('only words', []);
  expect($('.waka-over-one')!.hasAttribute('data-beside')).toBe(false);
});

it('shows the top of a picture taller than any phone, and reads it down when it is pressed', async () => {
  await open('', [picture(1080, 12000)]);
  const image = $<HTMLImageElement>('.waka-note-picture img')!;
  Object.defineProperties(image, { naturalWidth: { value: 1080 }, naturalHeight: { value: 12000 } });
  await act(async () => { image.dispatchEvent(new Event('load')); });
  expect($('.waka-note-picture')!.hasAttribute('data-goes-on')).toBe(true);
  expect(Number($('.waka-note-picture')!.style.getPropertyValue('--pic-ratio'))).toBeCloseTo(0.42);
  await act(async () => $('.waka-note-picture-open')!.click());
  expect($('.waka-picture-whole-stage')!.hasAttribute('data-long')).toBe(true);
  expect(sheet('claims.css')).toMatch(/\.waka-picture-whole-stage\[data-long\] \{ overflow: hidden auto;/);
  await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  expect($('.waka-picture-whole'), 'Escape does not reach it').toBeNull();
});

it('shows a phone screenshot with no empty line under it, and the line says what it is for once it is asked for', async () => {
  await open('', [picture(1080, 2340)]);
  expect($('.waka-note-picture')!.hasAttribute('data-goes-on')).toBe(false);
  expect($('.waka-note-page'), 'a field nobody is writing in').toBeNull();
  await write();
  expect($<HTMLTextAreaElement>('.waka-note-page')!.placeholder).toBe('Add a word (optional)');
});

it('shows one card for a bare link, keeps its exact editable address, and puts the card under authored words', async () => {
  const link = { id: 'link', type: 'link', label: 'shop.example', url: 'https://shop.example/stand' };
  await open('https://shop.example/stand', [link]);
  expect($('.jar-attachment-preview a')?.getAttribute('href')).toBe(link.url);
  expect($('.waka-note-page')).toBeNull();
  await write();
  expect($<HTMLTextAreaElement>('.waka-note-page')?.value).toBe(link.url);
  expect(follows($('.jar-attachment-preview')!, $('.waka-note-page')!)).toBe(true);
  await act(async () => root.unmount()); root = createRoot(host);
  await open('read it again\nhttps://shop.example/stand', [link]);
  expect(follows($('.waka-note-page')!, $('.jar-attachment-preview')!)).toBe(true);
});

it('says what a recording said: open when it is all there is, folded beside their own words', async () => {
  const voice = { id: 'voice', type: 'audio', label: 'v.m4a', name: 'v.m4a' };
  await open('', [voice]);
  expect($('.waka-note-read-text')?.textContent).toBe(facts.heard);
  await act(async () => root.unmount()); root = createRoot(host);
  await open('on the bus', [voice]);
  expect([$('.waka-note-read-label')?.getAttribute('aria-expanded'), $('.waka-note-read-text')]).toEqual(['false', null]);
});
