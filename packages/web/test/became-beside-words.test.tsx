// @vitest-environment jsdom
/**
 * WHAT WAKA MADE OF AN INSPIRATION IS ASKED FOR WITH THE PRESS (2026-12-28).
 *
 * Its reads used to begin only once the words had come back. They run beside the read of the
 * words now, once each, and nothing of them shows until the words stand.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` (the list row, and the read
 * of the words held open so "before the words" is a state to stand in), and
 * the two reads under test in `lib/api`: they are HTTP, and when they are
 * asked for is the question. `fetch` is counted, to see that nothing else is
 * asked of an opened inspiration. The real `SavesOverlay` and `SaveBecame`
 * run, in `helpers/archive`.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Archive } from './helpers/archive';
import en from '../src/lib/i18n/messages/en-US.json';

const THOUGHT = 'An oven lit that early wakes the street.', ASKS = 'Who is it lit for?', WORDS = 'The baker on our street starts the ovens before anyone is awake.';
const row = { id: 'oven', preview: WORDS, capturedMs: Date.UTC(2026, 9, 8), category: null, attachments: [] };
const reads = vi.hoisted(() => ({ reaction: vi.fn(), close: vi.fn(), words: vi.fn(), ask: vi.fn(), notQuite: vi.fn() }));
vi.mock('../src/lib/data', async (importOriginal) => ({ ...await importOriginal<typeof import('../src/lib/data')>(),
  loadInspirations: async () => ({ inspirations: [row], total: 1, short: false }), loadInspiration: (...args: unknown[]) => reads.words(...args) }));
vi.mock('../src/lib/api', async (importOriginal) => ({ ...await importOriginal<typeof import('../src/lib/api')>(),
  fetchSaveReaction: (...args: unknown[]) => reads.reaction(...args), fetchCloseSaves: (...args: unknown[]) => reads.close(...args) }));

let host: HTMLDivElement, root: Root, arrive: () => void, fail: () => void;
const settle = () => act(async () => { for (let turn = 0; turn < 12; turn += 1) await Promise.resolve(); });
beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.values(reads).forEach(read => read.mockReset());
  reads.reaction.mockResolvedValue({ phase: 'ready', outcome: 'none', thought: THOUGHT, asks: [ASKS], link: null, ask: null });
  reads.close.mockResolvedValue([]);
  reads.words.mockImplementation(() => new Promise((done, refuse) => { arrive = () => done({ ...row, text: WORDS, reflections: [] }); fail = () => refuse(new Error('gone')); }));
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<Archive locale="en-US" title="Inspirations" onBack={() => undefined} onWaka={{ ask: reads.ask, notQuite: reads.notQuite }} />)); await settle();
  await act(async () => host.querySelector<HTMLButtonElement>('.waka-list-row')!.click()); await settle();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const became = () => host.querySelector('.waka-became');

it('asks with the press, once, and shows nothing until the words stand', async () => {
  expect(reads.words).toHaveBeenCalledTimes(1);
  expect(reads.reaction, 'WAKA\'s part waited for the words').toHaveBeenCalledTimes(1);
  expect(became(), 'it stood before the words it is about').toBeNull();
  await act(async () => arrive()); await settle();
  expect(host.querySelector<HTMLTextAreaElement>('.waka-note-page')!.value).toBe(WORDS);
  expect(became()?.textContent).toContain(THOUGHT);
  for (const read of [reads.reaction, reads.close]) expect(read, 'asked for twice').toHaveBeenCalledTimes(1);
});

it('says nothing about an inspiration whose words did not come', async () => {
  await act(async () => fail()); await settle();
  expect(became()).toBeNull();
});

it('begins the talk on the thought, and what comes next goes into it', async () => {
  await act(async () => arrive()); await settle();
  const next = became()!.querySelector<HTMLButtonElement>('.waka-became-says .jar-char-bubble-act');
  expect(next?.textContent, 'the thought was the end of the page').toBe('Tell me more');
  await act(async () => next!.click());
  expect(reads.ask).toHaveBeenCalledWith({ id: 'oven', text: WORDS, sentence: THOUGHT, asks: [ASKS] });
});

/* NO DRAWING OF AN INSPIRATION (founder, 2026-12-29: "too many things dont
   generate a good image to view sinpirations"). REPLACES 2026-12-28 "says what
   the lights are for while it is drawn": nothing is waited for any more. */
it('shows the thought and the way to the close ones together, and asks for no drawing', async () => {
  const asked = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"phase":"drawing"}', { status: 200 }));
  reads.close.mockResolvedValue([{ id: 'kiln', words: 'A kiln takes days to cool.', photoId: null, savedAt: new Date().toISOString() }]);
  await act(async () => root.unmount()); root = createRoot(host);
  await act(async () => root.render(<Archive locale="ko-KR" title="내 영감" onBack={() => undefined} onWaka={{ ask: reads.ask, notQuite: reads.notQuite }} />)); await settle();
  await act(async () => host.querySelector<HTMLButtonElement>('.waka-list-row')!.click()); await settle();
  await act(async () => arrive()); await settle();
  expect([...became()!.children].map(part => part.className), 'a list nobody asked for').toEqual(['waka-became-says']);
  expect([...became()!.querySelectorAll<HTMLElement>('button:not(.waka-companion-press)')].map(one => one.title || one.textContent), 'more than the label and the talk').toEqual(['비슷한 메모', '더 들어보기']);
  expect(became()!.querySelector('[role="status"], .chat-thinking-dots'), 'something is still waited for').toBeNull();
  expect(became()!.textContent).not.toContain('그림');
  expect(asked.mock.calls.map(call => String(call[0])).filter(url => /drawing/.test(url))).toEqual([]);
  asked.mockRestore();
});

it('lets them call the thought wrong from the \u22ef, naming the very sentence that stands there', async () => {
  await act(async () => arrive()); await settle();
  await act(async () => host.querySelector<HTMLButtonElement>('.jar-note-actions-trigger')!.click());
  const wrong = [...host.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(row => row.textContent === en.worldReadingNotQuite);
  expect(wrong, 'an inspiration\'s own thought could not be called wrong').toBeTruthy();
  await act(async () => wrong!.click());
  expect(reads.notQuite).toHaveBeenCalledWith({ id: 'oven', line: THOUGHT });
});

/* THEIRS ON THE LEFT, WAKA ON THE RIGHT, WHERE THERE IS ROOM (founder, 2026-12-30). A phone is as it was. */
describe('in a wide window', () => {
  const was = window.matchMedia;
  const wide = (yes: boolean) => Object.defineProperty(window, 'matchMedia', { configurable: true, value: (query: string) => ({ matches: yes && query.includes('min-width: 56.25em'), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }) });
  const again = async () => {
    await act(async () => root.unmount()); root = createRoot(host);
    await act(async () => root.render(<Archive locale="en-US" title="Inspirations" onBack={() => undefined} onWaka={{ ask: reads.ask, notQuite: reads.notQuite }} />)); await settle();
    await act(async () => host.querySelector<HTMLButtonElement>('.waka-list-row')!.click()); await settle();
    await act(async () => arrive()); await settle();
  };
  const word = () => host.querySelector<HTMLButtonElement>('.waka-became-word');
  afterEach(() => { Object.defineProperty(window, 'matchMedia', { configurable: true, value: was }); row.attachments = []; });

  it('WAKA stands there with nothing said, and with no empty bubble; on a phone nothing stands', async () => {
    reads.reaction.mockResolvedValue({ phase: 'none' });
    wide(true); await again();
    expect(became()?.querySelector('.waka-became-says[data-quiet] .waka-became-waka')).toBeTruthy();
    expect(became()?.querySelector('.jar-char-bubble-body')).toBeNull();
    expect(word(), 'a memo has its words').toBeNull();
    wide(false); await again(); expect(became()).toBeNull();
  });

  it('is the same WAKA when it begins to speak', async () => {
    let say: (row: unknown) => void = () => undefined;
    reads.reaction.mockImplementation(() => new Promise(done => { say = done; }));
    wide(true); await again();
    const stood = became()!.querySelector('.waka-became-waka');
    await act(async () => say({ phase: 'ready', outcome: 'none', thought: THOUGHT, asks: [], link: null, ask: null })); await settle();
    expect(became()!.textContent).toContain(THOUGHT);
    expect(became()!.querySelector('.waka-became-waka')).toBe(stood);
  });

  it('stays when the only thing here is the way to somebody who answers', async () => {
    reads.reaction.mockResolvedValue({ phase: 'none', help: 'soon', last: true });
    const open = async () => { await act(async () => root.unmount()); root = createRoot(host);
      await act(async () => root.render(<Archive locale="en-US" title="Inspirations" onBack={() => undefined} onWaka={{ ask: reads.ask, notQuite: reads.notQuite, somebody: () => undefined }} />)); await settle();
      await act(async () => host.querySelector<HTMLButtonElement>('.waka-list-row')!.click()); await settle(); await act(async () => arrive()); await settle(); };
    wide(true); await open();
    expect(host.querySelector('.waka-became-helps .jar-char-bubble-act')).toBeTruthy(); expect(host.querySelector('.waka-became-helps .waka-became-waka')).toBeTruthy();
    wide(false); await open();
    expect(host.querySelector('.waka-became-helps .jar-char-bubble-act')).toBeTruthy(); expect(host.querySelector('.waka-became-helps .waka-became-waka')).toBeNull();
  });

  it('a photo with no words says that a word is theirs to add or not, and a press opens the place for it', async () => {
    row.attachments = [{ id: 'p1', type: 'image', url: 'https://example.com/gate.jpg', label: 'gate' }] as never;
    reads.reaction.mockResolvedValue({ phase: 'none' }); reads.words.mockImplementation(() => new Promise(done => { arrive = () => done({ ...row, preview: 'Photo', text: '', reflections: [] }); }));
    wide(false); await again(); expect(word()).toBeNull();
    wide(true); await again();
    expect(word()?.textContent).toBe(en.worldComposeLeadPlaceholder); expect(word()!.textContent).toMatch(/optional/i);
    await act(async () => word()!.click()); await settle();
    expect(host.querySelector('.waka-note-page')).toBeTruthy(); expect(word(), 'asked for while they write it').toBeNull();
    expect(host.querySelectorAll('.waka-note-day'), 'the day was said twice').toHaveLength(1);
    expect(host.querySelector('.waka-note-said > .waka-note-day'), 'beside a picture the day is with what is said of it').toBeTruthy();
  });

  /* A word waited for WAKA's answer: on a slow line there was a photo and no way to write (2026-12-31). */
  it('beside a photo a word can be written before WAKA has said anything, and what comes late takes nothing from it', async () => {
    let say: (row: unknown) => void = () => undefined;
    row.attachments = [{ id: 'p1', type: 'image', url: 'https://example.com/gate.jpg', label: 'gate' }] as never;
    reads.reaction.mockImplementation(() => new Promise(done => { say = done; })); reads.words.mockImplementation(() => new Promise(done => { arrive = () => done({ ...row, preview: 'Photo', text: '', reflections: [] }); }));
    wide(true); await again();
    const stood = word(); expect(stood, 'no way to write until WAKA answered').toBeTruthy(); expect(stood!.style.visibility).toBe('');
    await act(async () => say({ phase: 'none' })); await settle(); expect(word()).toBe(stood);
    reads.reaction.mockImplementation(() => new Promise(done => { say = done; })); await again();
    await act(async () => word()!.click()); await settle();
    await act(async () => say({ phase: 'ready', outcome: 'link_with_why', thought: null, asks: [], ask: null, link: { save: { id: 'kiln', words: 'A kiln takes days to cool.', photoId: null, savedAt: '2026-09-03T19:30:00Z' }, why: THOUGHT } })); await settle();
    expect(host.querySelector('.waka-became-two'), 'the older one never came').toBeTruthy(); expect(host.querySelector('.waka-note-page')).toBeTruthy();
    expect(readFileSync(resolve(process.cwd(), 'src/styles/opened.css'), 'utf8'), 'over WAKA it sent WAKA down behind the bar').toMatch(/\[data-has\]:not\(\[data-has="two"\]\) \.waka-became-two \{ position: absolute; top: 100%;/);
  });

  it('a few words of theirs are the largest on the page, and what they type does not change their size', async () => {
    const page = () => host.querySelector<HTMLElement>('.waka-over-one')!;
    wide(true); await again();
    expect(page().hasAttribute('data-large')).toBe(true);
    const field = host.querySelector<HTMLTextAreaElement>('.waka-note-page')!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, WORDS.repeat(6)); field.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(page().hasAttribute('data-large'), 'the words shrank under the caret').toBe(true);
    reads.words.mockImplementation(() => new Promise(done => { arrive = () => done({ ...row, text: WORDS.repeat(6), reflections: [] }); }));
    await again(); expect(page().hasAttribute('data-large'), 'a long text is read at reading size').toBe(false);
    wide(false); await again(); expect(page().hasAttribute('data-large')).toBe(false);
  });
});
