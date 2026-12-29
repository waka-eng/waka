// @vitest-environment jsdom
/**
 * ═══ THE DUMP-ANYTHING PAGE (founder, 2026-11-30) ══════════════════════════
 *
 * "make it easy to dump anything": pictures where
 * they were added (several as a grid), a url on its own line as a card, a
 * quote, a "/" menu. All of it read back out of the draft's ONE text, so the
 * data model is unchanged (`lib/compose-blocks.ts`).
 *
 * NO LINE IS A TITLE (founder, 2026-12-27: "i dont want first sentence to be
 * big title like this"). Until then the first line was its own block and its
 * own field, drawn large in a serif on the opened page (the J boards,
 * 2026-11-30). That ruling is replaced: the first line is in the same block,
 * field, face and size as the lines after it, and the cases below that used
 * to type "under the title" now type into the one field of words.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `URL` (its `createObjectURL`) for jsdom's
 * missing blob transport, and `navigator` (its clipboard) for one case that
 * holds the clipboard's answer back. `ComposeBlocks` runs unchanged under a
 * wrapper that holds the draft the way the draft store does.
 */
import { act, StrictMode, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComposeBlocks, type ComposeActions, type SlashChoice } from '../src/components/ComposeBlocks';
import { caretMove, composeBlocks, editBlock, forgetLegacyMarks, liftLegacyMarks, placeMedia, placedMediaIds, prunePlacements, remapPlacements, slashAt,
  type EditableBlock, type Placement } from '../src/lib/compose-blocks';
import type { InspirationDraftMedia } from '../src/lib/inspiration-draft-store';

const MARK = '\uFFFC';

describe('the page, read out of its words and where the media sit', () => {
  it('reads words (the first line among them), a quote, a link, and draws media between lines', () => {
    const text = `The river path\nSkipped dinner.\nWalked instead.\n> You don't have to make every walk productive.\nhttps://slowmornings.blog/one-thing`;
    const placements: Placement[] = [{ afterChar: text.length, ids: ['a', 'b', 'c'] }];
    expect(composeBlocks(text, placements).map(block => block.kind)).toEqual(['text', 'quote', 'link', 'media', 'tail']);
    const [words, quote, link, media] = composeBlocks(text, placements);
    expect(words).toMatchObject({ value: 'The river path\nSkipped dinner.\nWalked instead.' });
    expect(quote).toMatchObject({ value: "You don't have to make every walk productive." });
    expect(link).toMatchObject({ url: 'https://slowmornings.blog/one-thing' });
    expect(media).toMatchObject({ ids: ['a', 'b', 'c'] });
    /* Between two lines of a paragraph, the media split it into two fields. */
    expect(composeBlocks('Title\none\ntwo', [{ afterChar: 9, ids: ['p'] }]).map(block => block.kind)).toEqual(['text', 'media', 'text']);
  });

  it('always leaves somewhere to write: one field of words on an empty page, a tail after what is not words', () => {
    expect(composeBlocks('').map(block => block.kind)).toEqual(['text']);
    expect(composeBlocks('> said').map(block => block.kind)).toEqual(['quote', 'tail']);
    const tail = composeBlocks('> said').at(-1) as EditableBlock;
    expect(editBlock('> said', tail, 'dusk', 4)).toEqual({ text: '> said\ndusk', caret: 11 });
    const words = composeBlocks('A first line\nwords')[0] as EditableBlock;
    expect(words.value, 'the first line is not in the field with the rest').toBe('A first line\nwords');
    expect(editBlock('A first line\nwords', words, 'A new line\nwords', 10)).toEqual({ text: 'A new line\nwords', caret: 10 });
    const quote = composeBlocks('x\n> said').find(block => block.kind === 'quote') as EditableBlock;
    expect(editBlock('x\n> said', quote, 'said so', 7).text).toBe('x\n> said so');
  });

  it('places what arrives after the caret\'s line, all of one arrival together, above an empty line', () => {
    expect(placeMedia('one\ntwo', 2, ['p', 'q'])).toEqual([{ afterChar: 3, ids: ['p', 'q'] }]);
    expect(placeMedia('one\n\ntwo', 4, ['p'])).toEqual([{ afterChar: 3, ids: ['p'] }]);
    expect(placeMedia('', 0, ['p'])).toEqual([{ afterChar: -1, ids: ['p'] }]);
    expect([...placedMediaIds([{ afterChar: 1, ids: ['p', 'q'] }, { afterChar: 4, ids: ['r'] }])]).toEqual(['p', 'q', 'r']);
    expect(prunePlacements([{ afterChar: 1, ids: ['p', 'q'] }, { afterChar: 4, ids: ['r'] }], new Set(['q']))).toEqual([{ afterChar: 1, ids: ['q'] }]);
  });

  /* ═══ THE WORDS ARE ONLY WORDS (code review, 2026-11-30) ═══════════════ */
  it('moves the media with every edit to the words, from wherever it came', () => {
    const at: Placement[] = [{ afterChar: 9, ids: ['p'] }]; // after "dusk hill"
    /* Dictation appends to the end: the words are kept, the picture stays. */
    expect(remapPlacements('dusk hill', 'dusk hill and the river', at)).toEqual([{ afterChar: 23, ids: ['p'] }]);
    expect(remapPlacements('dusk hill', 'dusk hill\nthe river', at)).toEqual([{ afterChar: 9, ids: ['p'] }]);
    /* Typing before it moves it along; deleting across it lands it where the deletion was. */
    expect(remapPlacements('dusk hill', 'a dusk hill', at)).toEqual([{ afterChar: 11, ids: ['p'] }]);
    expect(remapPlacements('dusk hill', 'dusk', at)).toEqual([{ afterChar: 4, ids: ['p'] }]);
    expect(remapPlacements('dusk hill', '', at)).toEqual([{ afterChar: 0, ids: ['p'] }]);
  });

  it('lifts a first-version draft\'s marks out of the words, and keeps a U+FFFC somebody wrote', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    expect(liftLegacyMarks(`Title\n${MARK}${id}\nwords`, new Set([id]))).toEqual({ text: 'Title\nwords', placements: [{ afterChar: 5, ids: [id] }] });
    expect(liftLegacyMarks(`a ${MARK} b`, new Set([id]))).toEqual({ text: `a ${MARK} b`, placements: [] });
    expect(forgetLegacyMarks(`kept\n${MARK}${id}`)).toBe('kept');
    expect(forgetLegacyMarks(`${MARK} is a character`)).toBe(`${MARK} is a character`);
  });

  /* Code review, 2026-11-30: a caret move lands with its words. */
  it('applies a caret move with its words, waits a few renders for them, and forgets it otherwise', () => {
    expect(caretMove('same', 'same', 'same', 0, 3), 'a move that changes no words did not apply').toBe('apply');
    expect(caretMove('after', 'before', 'after', 0, 3)).toBe('apply');
    expect(caretMove('before', 'before', 'after', 0, 3), 'a move did not wait for words still coming').toBe('wait');
    expect(caretMove('before', 'before', 'after', 3, 3), 'a move waited for dropped words forever').toBe('forget');
    expect(caretMove('other', 'before', 'after', 0, 3), 'a move landed in other words').toBe('forget');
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
let placed: Placement[][];
const onSlash = vi.fn<(choice: Exclude<SlashChoice, 'quote' | 'link'>) => void>();
const onKeyDown = vi.fn();
const onFiles = vi.fn();
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('URL', class extends URL { static createObjectURL() { return 'blob:x'; } static revokeObjectURL() {} });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  texts = []; placed = []; onSlash.mockReset(); onKeyDown.mockReset(); onFiles.mockReset();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

/* Holds the draft as the draft store does: words, and where the media sit,
   moved through every edit to the words (`useInspirationDraft.setText`). */
let speak: (words: string) => void = () => undefined;
const pageActions: { current: ComposeActions | null } = { current: null };
/* An owner whose words land late: `nudge` renders without them, `flush` writes them. */
const late = { queued: null as string | null, nudge: () => undefined as void, flush: () => undefined as void };
function Page({ initial, media, readOnly = false, draftKey = 'draft-1', restoreCaret, dropTextFrom = false, lateText = false }: { initial: string; media: InspirationDraftMedia[]; readOnly?: boolean; draftKey?: string; restoreCaret?: number; dropTextFrom?: boolean; lateText?: boolean }) {
  const [draft, setDraft] = useState<{ text: string; placements: Placement[] }>({ text: initial, placements: [] });
  const [, setTick] = useState(0);
  late.nudge = () => setTick(tick => tick + 1);
  late.flush = () => { if (late.queued !== null) { const next = late.queued; late.queued = null; writeText(next); } };
  const now = useRef(draft); now.current = draft;
  const writeText = (next: string) => { texts.push(next); now.current = { text: next, placements: remapPlacements(now.current.text, next, now.current.placements) }; setDraft(now.current); };
  /* Dictation, as the page sees it: words appended to the draft from outside. */
  speak = words => act(() => writeText(`${now.current.text}${words}`)) as unknown as void;
  return <div className="jar-inspiration-composer"><ComposeBlocks onChatPasted={() => { chatPastes += 1; }} text={draft.text} placements={draft.placements} media={media} locale="en-US" readOnly={readOnly}
    draftKey={draftKey} restoreCaret={restoreCaret}
    onPlacements={update => { const next = update(now.current.placements, now.current.text); placed.push(next); now.current = { ...now.current, placements: next }; setDraft(now.current); }}
    onTextFrom={update => { if (dropTextFrom) return; const next = update(now.current.text); if (next) writeText(next.text); }}
    onText={next => { if (lateText) late.queued = next; else writeText(next); }}
    actions={pageActions}
    onKeyDown={onKeyDown} onFiles={onFiles} onSlash={onSlash}
    removeLinkLabel={site => `Remove the link to ${site}`}
    renderMedia={item => <li className="jar-tile" title={item.name}>{item.type === 'image' ? <img alt={item.name} /> : item.name}</li>} /></div>;
}
let shown = 0;
/* A fresh page each time (the key), as opening the notepad is. */
let chatPastes = 0;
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
  it('opens a blank page on one field of words, and the first line is never a title', async () => {
    await show();
    expect(fields().map(field => field.className.split(' ').filter(name => name.startsWith('waka-compose-field--'))[0]))
      .toEqual(['waka-compose-field--text']);
    expect(document.activeElement).toBe(fields()[0]);
    const first = fields()[0]!;
    await type(first, 'dusk on the hill');
    expect(texts.at(-1)).toBe('dusk on the hill');
    await type(first, 'dusk on the hill\nand the walk home, which was longer');
    /* The field typed into is the same element after the text gained its
       line: the first character never re-mounts it (Hangul mid-composition). */
    expect(fields()).toEqual([first]);
    expect(first.value, 'the first line left the field the second is in').toBe('dusk on the hill\nand the walk home, which was longer');
    expect(host.querySelector('.waka-compose-field--title'), 'a first line is drawn as a title').toBeNull();
    /* and the sheet has no rule that could draw one larger or in another face */
    const css = ['claims.css', 'chrome.css'].map(name => readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')).join('\n');
    expect(css).not.toMatch(/waka-compose-field--title|::first-line/);
  });

  it('turns a "/" into a menu of five, walked by the keyboard, and Quote makes a quoted line', async () => {
    await show('A title\n');
    await type(fields()[0]!, 'A title\n/');
    const options = () => [...host.querySelectorAll('[role="option"]')];
    expect(options().map(node => node.textContent)).toEqual(['Picture', 'Link', 'Voice', 'Quote', 'File']);
    expect(options()[0]!.getAttribute('aria-selected')).toBe('true');
    for (let step = 0; step < 3; step += 1) await key(fields()[0]!, 'ArrowDown');
    expect(options()[3]!.getAttribute('aria-selected')).toBe('true');
    await key(fields()[0]!, 'Enter');
    expect(texts.at(-1)).toBe('A title\n> ');
    expect(options()).toHaveLength(0);
    expect(host.querySelector('textarea.waka-compose-field--quote'), 'the quote is not drawn as a quote').not.toBeNull();
    expect(onKeyDown, 'the menu\'s keys reached the page (Enter would have saved)').not.toHaveBeenCalled();
  });

  it('closes the "/" menu on Escape without leaving the page, and hands Picture to the bar\'s own press', async () => {
    await show('A title\n');
    await type(fields()[0]!, 'A title\n/');
    await key(fields()[0]!, 'Escape');
    expect(host.querySelector('[role="listbox"]')).toBeNull();
    expect(onKeyDown, 'Escape left the page instead of closing the menu').not.toHaveBeenCalled();
    await type(fields()[0]!, 'A title\n/x');
    await type(fields()[0]!, 'A title\n/');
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
    await type(fields()[0]!, 'Read this\nhttps://example.com/x');
    expect(host.querySelector('.waka-compose-link'), 'the line turned into a card under the fingers').toBeNull();
    /* Pasted on an empty line: a card, and the caret goes on. */
    await show('Read this\n');
    await act(async () => {
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: { files: [], getData: () => 'https://example.com/pasted' } });
      fields()[0]!.setSelectionRange(10, 10);
      fields()[0]!.dispatchEvent(event);
    });
    expect(texts.at(-1)).toBe('Read this\nhttps://example.com/pasted\n');
    expect(host.querySelector('.waka-compose-link-url')?.textContent).toBe('https://example.com/pasted');
  });

  /* Founder, 2026-12-09: people save inside AI chats first. A chat copied
     out of one goes in with the AI's lines as quotes, so they are never
     read as the person's own words. */
  it('puts a pasted AI chat in with the AI\'s lines as quotes and the person\'s as words', async () => {
    await show('A title\n');
    await act(async () => {
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: { files: [],
        getData: () => 'You said:\nShould I take the charge nurse job?\nChatGPT said:\nIt depends on what you want.\n\nConsider the hours.' } });
      fields()[0]!.setSelectionRange(8, 8);
      fields()[0]!.dispatchEvent(event);
    });
    expect(texts.at(-1)).toBe('A title\nShould I take the charge nurse job?\n\n> It depends on what you want.\n> Consider the hours.');
    expect(host.querySelectorAll('.waka-compose-field--quote').length, 'the AI\'s words are not drawn as quotes').toBe(2);
    expect(chatPastes, 'the note was not told a chat came in, so its save cannot record the door').toBeGreaterThan(0);
  });

  it('places pictures that arrive while it is open where the caret was, as a grid, and forgets removed ones', async () => {
    await show('A title\nfirst line');
    await act(async () => root.render(<Page key={shown} initial="" media={[picture('p'), picture('q'), picture('r')]} />));
    /* THE WORDS ARE UNTOUCHED: where the pictures sit is the placements'. */
    expect(texts, 'a picture wrote into the words').toEqual([]);
    expect(placed.at(-1)).toEqual([{ afterChar: 18, ids: ['p', 'q', 'r'] }]);
    /* The pen stays on the line being written. */
    expect((document.activeElement as HTMLTextAreaElement | null)?.value).toBe('A title\nfirst line');
    expect(host.querySelector('.waka-compose-pictures')?.getAttribute('data-count')).toBe('3');
    expect([...host.querySelectorAll('.waka-compose-pictures img')].map(img => img.getAttribute('alt'))).toEqual(['p.png', 'q.png', 'r.png']);
    await act(async () => root.render(<Page key={shown} initial="" media={[picture('p'), picture('r')]} />));
    expect(texts).toEqual([]);
    expect(placed.at(-1)).toEqual([{ afterChar: 18, ids: ['p', 'r'] }]);
    expect(host.querySelector('.waka-compose-pictures')?.getAttribute('data-count')).toBe('2');
  });

  /* Code review, 2026-11-30: a photo then dictation lost the words when
     the photo's place was a line in them. Dictation writes the words; the
     picture stays after the line it was put under. */
  it('keeps the words dictation adds after a photo, and the photo where it was', async () => {
    await show('A title\nfirst line');
    await act(async () => root.render(<Page key={shown} initial="" media={[picture('p')]} />));
    const field = host.querySelector<HTMLTextAreaElement>('.waka-compose-field--text')!;
    await type(field, 'A title\nfirst line and what I said aloud');
    expect(texts.at(-1)).toBe('A title\nfirst line and what I said aloud');
    expect(placed.at(-1)).toEqual([{ afterChar: 18, ids: ['p'] }]);
    expect(texts.join('')).not.toContain(MARK);
  });

  it('keeps a U+FFFC somebody typed or pasted as their words', async () => {
    await show('A title\n');
    await type(fields()[0]!, `A title\na ${MARK} in the middle`);
    expect(texts.at(-1)).toBe(`A title\na ${MARK} in the middle`);
    expect(fields()[0]!.value).toBe(`A title\na ${MARK} in the middle`);
  });

  it('sizes each field to all of its lines, the edited one as it is typed in', async () => {
    const tall = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', { configurable: true, get() { return (this as HTMLTextAreaElement).value.split('\n').length * 32; } });
    try {
      await show('A title\n');
      await type(fields()[0]!, 'A title\none\ntwo\nthree');
      expect(fields()[0]!.style.height, 'a paragraph shows only some of its lines').toBe('128px');
    } finally {
      delete (HTMLTextAreaElement.prototype as { scrollHeight?: number }).scrollHeight;
      if (tall) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', tall);
    }
  });

  /* Code review, 2026-11-30: Link rewrote the page from the text before
     the clipboard answered, dropping whatever was typed meanwhile. */
  it('lands a link from the clipboard at the caret in the words as they are then, and begins one on refusal', async () => {
    let answer!: (value: string) => void, refuse!: () => void;
    vi.stubGlobal('navigator', { ...navigator, clipboard: { readText: () => new Promise<string>((resolve, reject) => { answer = resolve; refuse = () => reject(new Error('denied')); }) } });
    await show('A title\nfirst');
    await type(fields()[0]!, 'A title\nfirst\n/');
    await act(async () => { [...host.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(node => node.textContent === 'Link')!.click(); });
    expect(texts.at(-1)).toBe('A title\nfirst\n');
    await type(fields()[0]!, 'A title\nfirst, and more typed while it was asked\n');
    await act(async () => { answer('https://example.com/later'); await Promise.resolve(); });
    expect(texts.at(-1)).toBe('A title\nfirst, and more typed while it was asked\nhttps://example.com/later\n');
    const before = texts.length;
    await type(fields().at(-1)!, '/');
    await act(async () => { [...host.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(node => node.textContent === 'Link')!.click(); });
    const cleared = texts.at(-1)!;
    await act(async () => { refuse(); await Promise.resolve(); await Promise.resolve(); });
    /* It left an empty line and nothing to see (2026-12-29); an address pasted over what it begins with is whole. */
    expect(texts.at(-1), 'a refused clipboard left nothing to go on').toBe(`${cleared}https://`);
    expect((document.activeElement as HTMLTextAreaElement).selectionStart, 'the caret is not where the address goes').toBe((document.activeElement as HTMLTextAreaElement).value.length);
    expect(texts.length).toBeGreaterThan(before);
    /* Written on meanwhile: a refusal has nothing to add. */
    await show('A title\nfirst');
    await type(fields()[0]!, 'A title\nfirst\n/');
    await act(async () => { [...host.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(node => node.textContent === 'Link')!.click(); });
    await type(fields()[0]!, 'A title\nfirst\nmy own');
    const own = texts.length;
    await act(async () => { refuse(); await Promise.resolve(); await Promise.resolve(); });
    expect(texts.length).toBe(own);
  });

  /* Code review, 2026-11-30: the clipboard's answer is written into the
     draft's words as they are when it lands, and only while it is still
     the same draft, open, and not being saved. */
  it('keeps words dictated while the clipboard was asked, and writes nothing once a save began', async () => {
    let answer!: (value: string) => void;
    vi.stubGlobal('navigator', { ...navigator, clipboard: { readText: () => new Promise<string>(resolve => { answer = resolve; }) } });
    await show('A title\nfirst');
    await type(fields()[0]!, 'A title\nfirst\n/');
    await act(async () => { [...host.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(node => node.textContent === 'Link')!.click(); });
    speak('and what I said aloud');
    await act(async () => { answer('https://example.com/a'); await Promise.resolve(); });
    expect(texts.at(-1), 'the dictated words were lost').toBe('A title\nfirst\nand what I said aloud\nhttps://example.com/a\n');

    await show('A title\nfirst');
    await type(fields()[0]!, 'A title\nfirst\n/');
    await act(async () => { [...host.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(node => node.textContent === 'Link')!.click(); });
    /* Save pressed: the page is read-only while it is in flight. */
    await act(async () => root.render(<Page key={shown} initial="" media={[]} readOnly />));
    const before = texts.length;
    await act(async () => { answer('https://example.com/b'); await Promise.resolve(); });
    expect(texts.length, 'a link was written after Save').toBe(before);
  });

  /* Code review, 2026-11-30: under StrictMode the page mounts, unmounts and
     mounts again; the clipboard's link must still land. */
  it('lands the clipboard\'s link under StrictMode', async () => {
    let answer!: (value: string) => void;
    vi.stubGlobal('navigator', { ...navigator, clipboard: { readText: () => new Promise<string>(resolve => { answer = resolve; }) } });
    await act(async () => root.render(<StrictMode><Page key={shown += 1} initial={'A title\nfirst'} media={[]} /></StrictMode>));
    await type(fields()[0]!, 'A title\nfirst\n/');
    await act(async () => { [...host.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(node => node.textContent === 'Link')!.click(); });
    await act(async () => { answer('https://example.com/strict'); await Promise.resolve(); });
    expect(texts.at(-1)).toBe('A title\nfirst\nhttps://example.com/strict\n');
  });

  /* Code review, 2026-11-30: a field is measured whenever what it holds
     changes, typed or not (dictation, a share). */
  it('re-measures a field whose words changed without a keystroke', async () => {
    Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', { configurable: true, get() { return (this as HTMLTextAreaElement).value.split('\n').length * 32; } });
    try {
      await show('A title\none');
      speak('\ntwo\nthree');
      expect(fields()[0]!.style.height).toBe('128px');
    } finally { delete (HTMLTextAreaElement.prototype as { scrollHeight?: number }).scrollHeight; }
  });

  /* ═══ A PICTURE FIRST IS THE MAIN CHARACTER (founder, 2026-11-30) ═══════ */
  it('leads with a picture put on an empty page, large, with the words invited under it', async () => {
    await show('');
    await act(async () => root.render(<Page key={shown} initial="" media={[picture('p')]} />));
    const lead = host.querySelector('.waka-compose-lead img');
    expect(lead?.getAttribute('alt'), 'the first picture does not lead').toBe('p.png');
    const field = fields()[0]!;
    expect(field.getAttribute('aria-placeholder')).toBe('Add a word (optional)');
    expect(lead!.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING, 'the words are not under the picture').toBeTruthy();
    expect(document.activeElement, 'the caret is not under the picture').toBe(field);
    /* Words written later stay under it. */
    await type(field, 'the light at 5:10');
    expect(host.querySelector('.waka-compose-lead')!.compareDocumentPosition(fields()[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(fields()[0]!.getAttribute('aria-placeholder')).toBeNull();
  });

  it('leads two as a large pair, and past two the first leads over a grid', async () => {
    await show('');
    await act(async () => root.render(<Page key={shown} initial="" media={[picture('p'), picture('q')]} />));
    expect(host.querySelector('.waka-compose-pictures--lead')?.getAttribute('data-count')).toBe('2');
    expect(host.querySelector('.waka-compose-lead')).toBeNull();
    await show('');
    await act(async () => root.render(<Page key={shown} initial="" media={[picture('p'), picture('q'), picture('r')]} />));
    expect([...host.querySelectorAll('.waka-compose-lead img')].map(img => img.getAttribute('alt'))).toEqual(['p.png']);
    expect([...host.querySelectorAll('.waka-compose-pictures img')].map(img => img.getAttribute('alt'))).toEqual(['q.png', 'r.png']);
  });

  it('does not lead with a picture that came after the words', async () => {
    await show('A line first');
    await act(async () => root.render(<Page key={shown} initial="" media={[picture('p')]} />));
    expect(host.querySelector('.waka-compose-lead'), 'a picture after the words took the lead').toBeNull();
    expect(host.querySelector('.waka-compose-pictures img')?.getAttribute('alt')).toBe('p.png');
  });

  /* Code review, 2026-11-30: the first field keeps one identity whatever it
     is drawn as, so a picture arriving above it never re-mounts it. */
  it('keeps the first field the same element when a picture comes to lead above it', async () => {
    await show('');
    const first = fields()[0]!;
    await act(async () => root.render(<Page key={shown} initial="" media={[picture('p')]} />));
    expect(host.querySelector('.waka-compose-lead'), 'the picture does not lead').not.toBeNull();
    expect(fields()[0], 'the field was re-mounted under the picture').toBe(first);
  });

  /* Code review, 2026-11-30: a picture this page has not seen placed (one
     added while it was away, a home-bar photo) is placed at the caret the
     page remembers, never pushed to the front; and never while a save is in
     flight, only once the page is writable again. */
  it('places a picture that came while the page was away at the remembered caret, and never during a save', async () => {
    await act(async () => root.render(<Page key={shown += 1} initial={'A line\nsecond line'} media={[picture('p')]} restoreCaret={6} readOnly />));
    expect(placed, 'a placement was written during a save').toEqual([]);
    await act(async () => root.render(<Page key={shown} initial={'A line\nsecond line'} media={[picture('p')]} restoreCaret={6} />));
    expect(placed.at(-1), 'the picture was not placed at the remembered caret').toEqual([{ afterChar: 6, ids: ['p'] }]);
  });

  /* On an empty page, the same rule makes such a picture lead; typing never
     demotes it, and the next picture joins it. */
  it('turns what an empty page opened with into a lead that typing keeps and the next picture joins', async () => {
    await act(async () => root.render(<Page key={shown += 1} initial="" media={[picture('p')]} />));
    expect(placed.at(-1)).toEqual([{ afterChar: -1, ids: ['p'] }]);
    await type(fields()[0]!, 'words under it');
    expect(host.querySelector('.waka-compose-lead img')?.getAttribute('alt'), 'typing demoted the picture').toBe('p.png');
    await type(fields()[0]!, '');
    await act(async () => root.render(<Page key={shown} initial="" media={[picture('p'), picture('q')]} />));
    expect([...host.querySelectorAll('.waka-compose-pictures--lead img')].map(img => img.getAttribute('alt')), 'the next picture did not join the lead').toEqual(['p.png', 'q.png']);
  });

  /* Code review, 2026-11-30: never a field of no height; after links and
     pictures one line stays, inviting. */
  it('keeps one visible field after a page of only a link, with the invitation', async () => {
    await show('https://example.com/only');
    const tail = host.querySelector<HTMLTextAreaElement>('[data-tail]');
    expect(tail, 'no field after the link').not.toBeNull();
    /* and invites as a picture's line does (2026-12-29): the page is not blank */
    expect(tail!.getAttribute('aria-placeholder')).toBe('Add a word (optional)');
    /* drawn by the page and never by the browser (founder, 2026-12-28) */
    expect(tail!.hasAttribute('placeholder')).toBe(false);
    expect(host.querySelector('.waka-compose-hint')?.textContent).toBe('Add a word (optional)');
  });

  /* Code review, 2026-11-30: a caret move asked for with words the owner
     never wrote is forgotten, so a later render cannot take focus for it. */
  it('forgets a link\'s caret move when the owner drops the words, and never takes focus later', async () => {
    let answer!: (value: string) => void;
    vi.stubGlobal('navigator', { ...navigator, clipboard: { readText: () => new Promise<string>(resolve => { answer = resolve; }) } });
    await act(async () => root.render(<Page key={shown += 1} initial={'A title\nfirst'} media={[]} dropTextFrom />));
    await type(fields()[0]!, 'A title\nfirst\n/');
    await act(async () => { [...host.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(node => node.textContent === 'Link')!.click(); });
    await act(async () => { answer('https://example.com/dropped'); await Promise.resolve(); });
    /* Somewhere that is not a field (a button), so only the forgetting guards it. */
    const elsewhere = document.createElement('button'); document.body.append(elsewhere);
    await act(async () => elsewhere.focus());
    speak(' and more');
    speak(' and more again');
    expect(document.activeElement, 'a later render took focus for the dropped link').toBe(elsewhere);
    elsewhere.remove();
  });

  /* ...and words that arrive after a render in between still carry it. */
  it('carries a control\'s caret move to words that arrive after a render in between', async () => {
    await act(async () => root.render(<Page key={shown += 1} initial={'A line'} media={[]} lateText />));
    late.flush();
    await act(async () => { pageActions.current!.add('quote'); });
    /* A render before the owner's words land. */
    await act(async () => late.nudge());
    await act(async () => late.flush());
    expect((document.activeElement as HTMLElement | null)?.classList.contains('waka-compose-field--quote'), 'the caret did not land in the new quote').toBe(true);
  });

  /* Links are never placed: a draft holding one re-mounts without writing
     a place for it. */
  it('writes no place for a link the draft holds', async () => {
    await act(async () => root.render(<Page key={shown += 1} initial="words" media={[{ id: 'link-1', type: 'link', url: 'https://example.com/x' }]} />));
    expect(placed, 'a place was written for a link').toEqual([]);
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
  /* Excel and PowerPoint (2026-12-29): the page took the picture of the words and dropped the words. */
  it('leaves words copied with a picture of them to the field', async () => {
    await show();
    const event = new Event('paste', { bubbles: true, cancelable: true }), kinds: Record<string, string> = { 'text/plain': 'one\ttwo', 'text/html': '<table><tr><td>one</td><td>two</td></tr></table>' };
    Object.defineProperty(event, 'clipboardData', { value: { files: [new File(['p'], 'image.png', { type: 'image/png' })], getData: (kind: string) => kinds[kind] ?? '' } });
    await act(async () => { fields()[0]!.dispatchEvent(event); });
    expect(onFiles).not.toHaveBeenCalled(); expect(event.defaultPrevented).toBe(false);
  });
});

/* ═══ NO MODEL IS ASKED ANYTHING WHILE WRITING OR SAVING ═══════════════════
   Model spend stays on the queue (`model-spend-stays-on-the-queue.test.ts`
   on the API side). On this side: the page imports no API at all, and the
   earlier save the creature shows on home is one plain read: what the
   save's own queued job wrote, with the save it links to (2026-12-26; it was
   two reads, the line and then a list of near saves). */
describe('the page spends nothing', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = (path: string) => readFileSync(resolve(here, '../src', path), 'utf8');
  it('imports no API from the page or its blocks', () => {
    for (const file of ['components/ComposeBlocks.tsx', 'components/InspirationComposer.tsx', 'lib/compose-blocks.ts']) {
      /* `lib/api/file-accept` is a list of accepted types, not a request. */
      expect(source(file), `${file} reaches an API`).not.toMatch(/from ['"][./]*lib\/api(?!\/file-accept)/);
    }
  });
  it('reads the earlier save with a plain GET only', () => {
    /* The looking moved out of Home into one list (`lib/kept-lines`, 2026-12-28); Home itself asks nothing about it. */
    const calls = [...source('lib/kept-lines.ts').matchAll(/\b(fetch|create|update|post|request|ask|derive|generate)[A-Z]\w*\(/g)].map(match => match[0]);
    expect(source('pages/Home.tsx'), 'a second place looks for what was said').not.toMatch(/fetchSaveReaction\(/);
    expect([...new Set(calls)]).toEqual(['fetchSaveReaction(']);
  });
});
