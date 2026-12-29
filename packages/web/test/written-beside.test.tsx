// @vitest-environment jsdom
/**
 * THE PAGE A NEW INSPIRATION IS WRITTEN ON, WALKED FROM HOME TO SAVED
 * (2026-12-29).
 *
 * Held here:
 *   - where the opened page stands its words beside a picture, so does the page
 *     being written, wherever in the words the picture came; and nowhere else;
 *   - it is only drawn so: the draft keeps the picture's own place, and the
 *     field being typed in is the same field before and after;
 *   - whatever came first (a link, a file, a recording), the line under it says
 *     it can be written on, as a picture's does;
 *   - the line being written is never left under the bar;
 *   - the "/" menu stands on the window, clear of the bar;
 *   - Link's "https://" is not written twice;
 *   - taking a picture away leaves the keyboard in the words;
 *   - one screenshot taller than any phone shows its top.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `URL` (its `createObjectURL`) for jsdom's missing
 * blob transport, and `matchMedia`, which jsdom lacks, to stand the page on a
 * laptop or a phone. jsdom lays nothing out, so the sizes the page reads
 * (`getBoundingClientRect`, `scrollHeight`) are given per case, and what they
 * looked like was seen in a browser at 320, 390, 844x390, 1000 and 1440. The
 * composer runs unchanged, over a draft held as the draft store holds it.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, useState, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { InspirationComposer } from '../src/components/InspirationComposer';
import { oneScheme, remapPlacements, type Placement } from '../src/lib/compose-blocks';
import type { InspirationDraftMedia } from '../src/lib/inspiration-draft-store';

type Props = ComponentProps<typeof InspirationComposer>;
let host: HTMLDivElement, root: Root;
let draft: { text: string; media: InspirationDraftMedia[]; placements: Placement[] };
let put: (next: Partial<typeof draft>) => Promise<void>;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('URL', class extends URL { static createObjectURL() { return 'blob:x'; } static revokeObjectURL() {} });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** `wide`: a laptop, or a phone on its side; otherwise a phone held upright. */
const stand = (wide: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({
  matches: wide ? query.startsWith('(min-width: 900px)') : query.includes('max-width: 899px'), media: query,
  addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));

function Page() {
  const [now, set] = useState({ text: '', media: [] as InspirationDraftMedia[], placements: [] as Placement[] });
  draft = now;
  put = next => act(async () => set(was => ({ ...was, ...next })));
  const props = {
    ...now, linkText: '', onLinkText: vi.fn(), locale: 'en-US', ready: true, busy: false, error: '', uploadingId: null, inputRef: null,
    save: { phase: 'idle', pending: null, busy: false }, recording: { phase: 'idle', seconds: 0, error: '', notice: '' },
    onText: (text: string) => set(was => ({ ...was, text, placements: remapPlacements(was.text, text, was.placements) })),
    onPlacements: (update: (placements: Placement[], text: string) => Placement[]) => set(was => ({ ...was, placements: update(was.placements, was.text) })),
    onRemove: (id: string) => set(was => ({ ...was, media: was.media.filter(item => item.id !== id) })),
    onFiles: vi.fn(), onRetryFile: vi.fn(), onChooseRecording: vi.fn(), onClose: vi.fn(), onBack: vi.fn(), onSubmit: vi.fn(), onKeyDown: vi.fn(), onForkDraft: vi.fn(),
    draftConflict: false, noteBar: { mic: null, save: null, state: null },
  } as unknown as Props;
  return <InspirationComposer {...props} />;
}
const open = async (wide: boolean) => { stand(wide); await act(async () => root.render(<Page />)); };
const $ = <T extends Element = HTMLElement>(selector: string) => host.querySelector<T>(selector);
const field = () => [...host.querySelectorAll<HTMLTextAreaElement>('.waka-compose-field')].pop()!;
const type = (value: string) => act(async () => {
  const node = field();
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(node, value);
  node.setSelectionRange(value.length, value.length); node.dispatchEvent(new Event('input', { bubbles: true }));
});
const thing = (id: string, kind: InspirationDraftMedia['type'] = 'image'): InspirationDraftMedia => ({ id, type: kind, name: `${id}.x`, blob: new Blob(['x']) });
const sheet = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/claims.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

it('stands the words beside a picture where the opened page does, wherever in the words it came', async () => {
  await open(true);
  await type('before the picture');
  const typed = field();
  expect($('.jar-composer-body')!.hasAttribute('data-beside')).toBe(false);
  await put({ media: [thing('a')] });
  expect($('.jar-composer-body')!.hasAttribute('data-beside')).toBe(true);
  expect($('.jar-composer-body')!.dataset.open, 'a picture and its columns do not fit the small paper').toBe('1');
  expect($('.waka-compose-seen img')).not.toBeNull();
  expect($('.waka-compose-said img')).toBeNull();
  expect($('.waka-compose-said')!.contains(typed) && field() === typed, 'the field being typed in was drawn again').toBe(true);
  /* only drawn first: the draft still says where it was put */
  expect(draft.placements).toEqual([{ afterChar: 'before the picture'.length, ids: ['a'] }]);
});

it('keeps a picture where it was put on a phone held upright', async () => {
  await open(false);
  await type('before the picture');
  await put({ media: [thing('a')] });
  expect($('.jar-composer-body')!.hasAttribute('data-beside')).toBe(false);
  expect($('.waka-compose-field')!.compareDocumentPosition($('.jar-tile')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('draws both pages from the same numbers', () => {
  const room = '@media (min-width: 900px), (min-width: 640px) and (max-height: 559px)';
  expect(sheet).toContain(room);
  expect(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/components/InspirationComposer.tsx'), 'utf8')).toContain(`'${room.slice('@media '.length)}'`);
  for (const page of ['.jar-composer-body[data-beside]', '.waka-over-one[data-beside]']) {
    const own = sheet.split('}').filter(rule => rule.includes(page)).join('}');
    expect(own, page).toContain('grid-template-columns: fit-content(56%) minmax(0, 1fr); column-gap: var(--sp-40);');
    expect(own, page).toContain('--back-column: min(var(--wide), var(--beside)); --pic-high: max(calc(100dvh - 13.5rem), 9rem);');
  }
});

it('says the line under a link, a file or a recording can be written on', async () => {
  await open(false);
  for (const next of [{ text: 'https://example.com/a\n', media: [] }, { text: '', media: [thing('f', 'file')] }, { text: '', media: [thing('v', 'audio')] }]) {
    await put({ text: '', media: [], placements: [] });
    expect($('.waka-compose-hint')?.textContent).toBe('Save an inspiration');
    await put(next);
    expect($('.waka-compose-hint')?.textContent).toBe('Add a word (optional)');
  }
  await type('heard on the bus');
  expect($('.waka-compose-hint')).toBeNull();
});

it('keeps the line being written over the bar, and a page read further up where it was', async () => {
  await open(false);
  const page = $('.waka-compose-page')!;
  vi.spyOn(page, 'getBoundingClientRect').mockReturnValue({ bottom: 300 } as DOMRect);
  vi.spyOn(field(), 'getBoundingClientRect').mockReturnValue({ bottom: 340 } as DOMRect);
  page.scrollTop = 100;
  await type('the last line, ended');
  expect(page.scrollTop).toBe(140);
  await act(async () => { field().setSelectionRange(3, 3); page.dispatchEvent(new Event('load')); });
  expect(page.scrollTop, 'the page moved under somebody editing higher up').toBe(140);
});

it('stands the "/" menu clear of the bar, over its line when there is only room there', async () => {
  await open(false);
  const at = (rect: Partial<DOMRect>) => ({ left: 22, top: 0, bottom: 0, ...rect }) as DOMRect;
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('waka-compose-row') ? at({ top: 400 }) : at({ top: 300, bottom: 327 });
  });
  await type('/');
  expect($('.waka-compose-slash')!.style.top).toBe('100px');
  expect(sheet).toMatch(/\.waka-compose-slash \{\s*position: fixed;/);
});

it('writes one "https://" when an address is put after the one Link began', async () => {
  expect(oneScheme('read\nhttps://https://a.example', 29)).toEqual({ text: 'read\nhttps://a.example', caret: 21 });
  expect(oneScheme('https://a.example/?to=https://b.example', 5)).toEqual({ text: 'https://a.example/?to=https://b.example', caret: 5 });
  await open(false);
  await type('https://https://a.example');
  expect(draft.text).toBe('https://a.example');
});

it('leaves the keyboard in the words when a picture is taken away', async () => {
  await open(true);
  await put({ media: [thing('a')] });
  const x = $<HTMLButtonElement>('.jar-tile-x')!;
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  x.dispatchEvent(down);
  expect(down.defaultPrevented, 'a press on × takes the caret, and a phone\'s keys with it').toBe(true);
  await act(async () => { x.focus(); x.click(); });
  expect(draft.media).toEqual([]);
  expect(document.activeElement).toBe(field());
});

it('shows the top of a picture taller than any phone, and a phone\'s own screen whole', async () => {
  await open(false);
  await put({ media: [thing('a')] });
  const image = $<HTMLImageElement>('.jar-tile img')!;
  const size = (width: number, height: number) => act(async () => {
    Object.defineProperties(image, { naturalWidth: { value: width, configurable: true }, naturalHeight: { value: height, configurable: true } });
    image.dispatchEvent(new Event('load'));
  });
  await size(1080, 12000);
  expect($('.jar-tile')!.hasAttribute('data-goes-on')).toBe(true);
  await size(1080, 2340);
  expect($('.jar-tile')!.hasAttribute('data-goes-on')).toBe(false);
});
