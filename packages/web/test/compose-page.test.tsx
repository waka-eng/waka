// @vitest-environment jsdom
/**
 * ═══ THE DUMP-ANYTHING PAGE (founder, 2026-11-30) ══════════════════════════
 *
 * "make it easy to dump anything": a big optional first line, pictures where
 * they were added (several as a grid), a url on its own line as a card, a
 * quote, a "/" menu. All of it read back out of the draft's ONE text, so the
 * data model is unchanged (`lib/compose-blocks.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `URL` (its `createObjectURL`) for jsdom's
 * missing blob transport. `ComposeBlocks` runs unchanged under a wrapper that
 * holds the text the way `Home` does.
 */
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComposeBlocks, type SlashChoice } from '../src/components/ComposeBlocks';
import { composeBlocks, editBlock, placeMedia, placedMediaIds, pruneMediaMarks, slashAt, withoutMediaMarks, type EditableBlock } from '../src/lib/compose-blocks';
import type { InspirationDraftMedia } from '../src/lib/inspiration-draft-store';

const MARK = '￼';

describe('the page, read out of one text', () => {
  it('reads a title, words, a quote, a link and a picture line', () => {
    const text = `The river path\nSkipped dinner.\nWalked instead.\n> You don't have to make every walk productive.\nhttps://slowmornings.blog/one-thing\n${MARK}a b c`;
    expect(composeBlocks(text).map(block => block.kind)).toEqual(['title', 'text', 'quote', 'link', 'media', 'tail']);
    const [title, words, quote, link, media] = composeBlocks(text);
    expect(title).toMatchObject({ value: 'The river path' });
    expect(words).toMatchObject({ value: 'Skipped dinner.\nWalked instead.' });
    expect(quote).toMatchObject({ value: "You don't have to make every walk productive." });
    expect(link).toMatchObject({ url: 'https://slowmornings.blog/one-thing' });
    expect(media).toMatchObject({ ids: ['a', 'b', 'c'] });
  });

  it('always leaves somewhere to write, and words typed there are body, never title', () => {
    expect(composeBlocks('').map(block => block.kind)).toEqual(['title', 'tail']);
    const tail = composeBlocks('').at(-1) as EditableBlock;
    expect(editBlock('', tail, 'dusk', 4)).toEqual({ text: '\ndusk', caret: 5 });
    const title = composeBlocks('A title\nwords')[0] as EditableBlock;
    expect(editBlock('A title\nwords', title, 'A new title', 11)).toEqual({ text: 'A new title\nwords', caret: 11 });
    const quote = composeBlocks('x\n> said').find(block => block.kind === 'quote') as EditableBlock;
    expect(editBlock('x\n> said', quote, 'said so', 7).text).toBe('x\n> said so');
  });

  it('places what arrives after the caret\'s line, all of one arrival on one line, and takes an empty line for it', () => {
    expect(placeMedia('one\ntwo', 2, ['p', 'q'])).toEqual({ text: `one\n${MARK}p q\ntwo`, caret: 4 + 4 });
    expect(placeMedia('one\n\ntwo', 4, ['p'])).toEqual({ text: `one\n${MARK}p\ntwo`, caret: 6 });
    expect(placeMedia('', 0, ['p']).text).toBe(`${MARK}p`);
    expect([...placedMediaIds(`a\n${MARK}p q\n${MARK}r`)]).toEqual(['p', 'q', 'r']);
  });

  it('forgets removed media and never lets a placement line reach a save', () => {
    expect(pruneMediaMarks(`a\n${MARK}p q\nb`, new Set(['q']))).toBe(`a\n${MARK}q\nb`);
    expect(pruneMediaMarks(`a\n${MARK}p\nb`, new Set())).toBe('a\nb');
    const same = 'nothing placed';
    expect(pruneMediaMarks(same, new Set())).toBe(same);
    expect(withoutMediaMarks(`Title\n${MARK}p q\nwords\n\n${MARK}r\n\nmore`)).toBe('Title\nwords\n\nmore');
    expect(withoutMediaMarks('plain')).toBe('plain');
  });

  it('opens the "/" menu only for a "/" alone at the start of a line, with the caret after it', () => {
    expect(slashAt('a\n/', 3)).toEqual({ start: 2, end: 3 });
    expect(slashAt('/', 1)).toEqual({ start: 0, end: 1 });
    expect(slashAt('a/', 2)).toBeNull();
    expect(slashAt('/b', 1)).toBeNull();
  });
});

let host: HTMLDivElement, root: Root;
let texts: string[];
const onSlash = vi.fn<(choice: Exclude<SlashChoice, 'quote' | 'link'>) => void>();
const onKeyDown = vi.fn();
const onFiles = vi.fn();
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('URL', class extends URL { static createObjectURL() { return 'blob:x'; } static revokeObjectURL() {} });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  texts = []; onSlash.mockReset(); onKeyDown.mockReset(); onFiles.mockReset();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

function Page({ initial, media }: { initial: string; media: InspirationDraftMedia[] }) {
  const [text, setText] = useState(initial);
  return <div className="jar-inspiration-composer"><ComposeBlocks text={text} media={media} locale="en-US" readOnly={false}
    onText={next => { texts.push(next); setText(next); }} onKeyDown={onKeyDown} onFiles={onFiles} onSlash={onSlash}
    removeLinkLabel={site => `Remove the link to ${site}`}
    renderMedia={item => <li className="jar-tile" title={item.name}>{item.type === 'image' ? <img alt={item.name} /> : item.name}</li>} /></div>;
}
let shown = 0;
/* A fresh page each time (the key), as opening the notepad is. */
const show = (initial = '', media: InspirationDraftMedia[] = []) => act(async () => root.render(<Page key={shown += 1} initial={initial} media={media} />));
const fields = () => [...host.querySelectorAll<HTMLTextAreaElement>('textarea')];
const type = async (field: HTMLTextAreaElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, value);
  field.setSelectionRange(value.length, value.length);
  field.dispatchEvent(new Event('input', { bubbles: true }));
});
const key = async (field: HTMLTextAreaElement, name: string) => act(async () => { field.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })); });
const picture = (id: string): InspirationDraftMedia => ({ id, type: 'image', name: `${id}.png`, blob: new Blob(['p'], { type: 'image/png' }) });

describe('the page, drawn', () => {
  it('opens a blank page on its first line, big, with the words under it', async () => {
    await show();
    expect(fields().map(field => field.className.split(' ').filter(name => name.startsWith('waka-compose-field--'))[0]))
      .toEqual(['waka-compose-field--title', 'waka-compose-field--text']);
    expect(document.activeElement).toBe(fields()[0]);
    await type(fields()[1]!, 'dusk on the hill');
    expect(texts.at(-1)).toBe('\ndusk on the hill');
    /* The field typed into is the same element after the text gained its
       line: the first character never re-mounts it (Hangul mid-composition). */
    expect(fields()).toHaveLength(2);
    expect(fields()[1]!.value).toBe('dusk on the hill');
  });

  it('turns a "/" into a menu of five, walked by the keyboard, and Quote makes a quoted line', async () => {
    await show('A title\n');
    await type(fields()[1]!, '/');
    const options = () => [...host.querySelectorAll('[role="option"]')];
    expect(options().map(node => node.textContent)).toEqual(['Picture', 'Link', 'Voice', 'Quote', 'File']);
    expect(options()[0]!.getAttribute('aria-selected')).toBe('true');
    for (let step = 0; step < 3; step += 1) await key(fields()[1]!, 'ArrowDown');
    expect(options()[3]!.getAttribute('aria-selected')).toBe('true');
    await key(fields()[1]!, 'Enter');
    expect(texts.at(-1)).toBe('A title\n> ');
    expect(options()).toHaveLength(0);
    expect(host.querySelector('textarea.waka-compose-field--quote'), 'the quote is not drawn as a quote').not.toBeNull();
    expect(onKeyDown, 'the menu\'s keys reached the page (Enter would have saved)').not.toHaveBeenCalled();
  });

  it('closes the "/" menu on Escape without leaving the page, and hands Picture to the bar\'s own press', async () => {
    await show('A title\n');
    await type(fields()[1]!, '/');
    await key(fields()[1]!, 'Escape');
    expect(host.querySelector('[role="listbox"]')).toBeNull();
    expect(onKeyDown, 'Escape left the page instead of closing the menu').not.toHaveBeenCalled();
    await type(fields()[1]!, '/x');
    await type(fields()[1]!, '/');
    await act(async () => host.querySelector<HTMLButtonElement>('[role="option"]')!.click());
    expect(onSlash).toHaveBeenCalledExactlyOnceWith('picture');
    expect(texts.at(-1), 'the "/" stayed in the words').toBe('A title\n');
  });

  it('draws a url on its own line as a card once the caret leaves it, and a pasted one at once', async () => {
    await show('Read this\nhttps://slowmornings.blog/one-thing\nafter');
    expect(host.querySelector('.waka-compose-link-site')?.textContent).toBe('slowmornings.blog');
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Remove the link to slowmornings.blog"]')!.click());
    expect(texts.at(-1)).toBe('Read this\nafter');
    /* Typed: still words while it is being typed. */
    await show('Read this\n');
    await type(fields()[1]!, 'https://example.com/x');
    expect(host.querySelector('.waka-compose-link'), 'the line turned into a card under the fingers').toBeNull();
    /* Pasted on an empty line: a card, and the caret goes on. */
    await show('Read this\n');
    await act(async () => {
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: { files: [], getData: () => 'https://example.com/pasted' } });
      fields()[1]!.dispatchEvent(event);
    });
    expect(texts.at(-1)).toBe('Read this\nhttps://example.com/pasted\n');
    expect(host.querySelector('.waka-compose-link-url')?.textContent).toBe('https://example.com/pasted');
  });

  it('places pictures that arrive while it is open where the caret was, as a grid, and forgets removed ones', async () => {
    await show('A title\nfirst line');
    await act(async () => root.render(<Page key={shown} initial="" media={[picture('p'), picture('q'), picture('r')]} />));
    expect(texts.at(-1)).toBe(`A title\nfirst line\n${MARK}p q r`);
    /* The pen stays on the line being written. */
    expect((document.activeElement as HTMLTextAreaElement | null)?.value).toBe('first line');
    expect(host.querySelector('.waka-compose-pictures')?.getAttribute('data-count')).toBe('3');
    expect([...host.querySelectorAll('.waka-compose-pictures img')].map(img => img.getAttribute('alt'))).toEqual(['p.png', 'q.png', 'r.png']);
    await act(async () => root.render(<Page key={shown} initial="" media={[picture('p'), picture('r')]} />));
    expect(texts.at(-1)).toBe(`A title\nfirst line\n${MARK}p r`);
    expect(host.querySelector('.waka-compose-pictures')?.getAttribute('data-count')).toBe('2');
  });

  it('hands pasted files to the same callback as the bar', async () => {
    await show();
    const file = new File(['p'], 'p.png', { type: 'image/png' });
    await act(async () => {
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: { files: [file], getData: () => '' } });
      fields()[0]!.dispatchEvent(event);
    });
    expect(onFiles).toHaveBeenCalledExactlyOnceWith([file]);
  });
});

/* ═══ NO MODEL IS ASKED ANYTHING WHILE WRITING OR SAVING ═══════════════════
   Model spend stays on the queue (`model-spend-stays-on-the-queue.test.ts`
   on the API side). On this side: the page imports no API at all, and the
   creature's "close to" on home is two plain reads — the reaction the save's
   own queued job wrote, and the save it cites. */
describe('the page spends nothing', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = (path: string) => readFileSync(resolve(here, '../src', path), 'utf8');
  it('imports no API from the page or its blocks', () => {
    for (const file of ['components/ComposeBlocks.tsx', 'components/InspirationComposer.tsx', 'lib/compose-blocks.ts']) {
      /* `lib/api/file-accept` is a list of accepted types, not a request. */
      expect(source(file), `${file} reaches an API`).not.toMatch(/from ['"][./]*lib\/api(?!\/file-accept)/);
    }
  });
  it('reads "close to" with plain GETs only', () => {
    const home = source('pages/Home.tsx');
    const at = home.indexOf('"CLOSE TO" (founder, 2026-11-30');
    expect(at, 'the close-to block moved').toBeGreaterThan(0);
    const block = home.slice(at, home.indexOf('const closeToShown', at));
    const calls = [...block.matchAll(/\b(fetch|create|update|post|request|ask|derive|generate)[A-Z]\w*\(/g)].map(match => match[0]);
    expect(calls).toEqual(['fetchInspiration(']);
  });
});
