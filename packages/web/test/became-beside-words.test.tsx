// @vitest-environment jsdom
/**
 * WHAT WAKA MADE OF AN INSPIRATION IS ASKED FOR WITH THE PRESS (2026-12-28).
 *
 * Its reads used to begin only once the words had come back, so a drawing
 * already made still arrived after the page. They run beside the read of the
 * words now, once each, and nothing of them shows until the words stand.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` (the list row, and the read
 * of the words held open so "before the words" is a state to stand in), and
 * the four reads under test in `lib/api` and `lib/api/inspirations`: they are
 * HTTP, and when they are asked for is the question. The real `SavesOverlay`,
 * `SaveBecame` and `useSaveDrawing` run, in `helpers/archive`.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Archive } from './helpers/archive';
import en from '../src/lib/i18n/messages/en-US.json';

const THOUGHT = 'An oven lit that early wakes the street.', ASKS = 'Who is it lit for?', WORDS = 'The baker on our street starts the ovens before anyone is awake.';
const row = { id: 'oven', preview: WORDS, capturedMs: Date.UTC(2026, 9, 8), category: null, attachments: [] };
const reads = vi.hoisted(() => ({ reaction: vi.fn(), close: vi.fn(), open: vi.fn(), words: vi.fn(), ask: vi.fn(), notQuite: vi.fn() }));
vi.mock('../src/lib/data', async (importOriginal) => ({ ...await importOriginal<typeof import('../src/lib/data')>(),
  loadInspirations: async () => ({ inspirations: [row], total: 1, short: false }), loadInspiration: (...args: unknown[]) => reads.words(...args) }));
vi.mock('../src/lib/api', async (importOriginal) => ({ ...await importOriginal<typeof import('../src/lib/api')>(),
  fetchSaveReaction: (...args: unknown[]) => reads.reaction(...args), fetchCloseSaves: (...args: unknown[]) => reads.close(...args) }));
vi.mock('../src/lib/api/inspirations', async (importOriginal) => ({ ...await importOriginal<typeof import('../src/lib/api/inspirations')>(),
  openSaveDrawing: (...args: unknown[]) => reads.open(...args) }));

let host: HTMLDivElement, root: Root, arrive: () => void, fail: () => void;
const settle = () => act(async () => { for (let turn = 0; turn < 12; turn += 1) await Promise.resolve(); });
beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.values(reads).forEach(read => read.mockReset());
  reads.reaction.mockResolvedValue({ phase: 'ready', outcome: 'none', thought: THOUGHT, asks: [ASKS], link: null, ask: null });
  reads.close.mockResolvedValue([]); reads.open.mockResolvedValue({ phase: 'none' });
  reads.words.mockImplementation(() => new Promise((done, refuse) => { arrive = () => done({ ...row, text: WORDS, reflections: [] }); fail = () => refuse(new Error('gone')); }));
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<Archive locale="en-US" title="Inspirations" onBack={() => undefined} onDrawn={{ open: () => undefined, ask: reads.ask, notQuite: reads.notQuite }} />)); await settle();
  await act(async () => host.querySelector<HTMLButtonElement>('.waka-list-row')!.click()); await settle();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const became = () => host.querySelector('.waka-became');

it('asks with the press, once, and shows nothing until the words stand', async () => {
  expect(reads.words).toHaveBeenCalledTimes(1);
  expect(reads.reaction, 'WAKA\'s part waited for the words').toHaveBeenCalledTimes(1);
  expect(reads.open, 'the drawing waited for the words').toHaveBeenCalledTimes(1);
  expect(became(), 'it stood before the words it is about').toBeNull();
  await act(async () => arrive()); await settle();
  expect(host.querySelector<HTMLTextAreaElement>('.waka-note-page')!.value).toBe(WORDS);
  expect(became()?.textContent).toContain(THOUGHT);
  for (const read of [reads.reaction, reads.close, reads.open]) expect(read, 'asked for twice').toHaveBeenCalledTimes(1);
});

it('says nothing about an inspiration whose words did not come', async () => {
  await act(async () => fail()); await settle();
  expect(became()).toBeNull();
});

it('asks what comes next under a written thought, and begins the chat on that thought, not on a drawing', async () => {
  await act(async () => arrive()); await settle();
  const next = became()!.querySelector<HTMLButtonElement>('button.waka-drawing-ask');
  expect(next?.textContent, 'the thought was the end of the page').toBe(ASKS);
  await act(async () => next!.click());
  expect(reads.ask).toHaveBeenCalledWith({ id: 'oven', text: WORDS, sentence: THOUGHT, question: ASKS, drawn: false });
});

it('lets them call the thought wrong from the \u22ef, naming the very sentence that stands there', async () => {
  await act(async () => arrive()); await settle();
  await act(async () => host.querySelector<HTMLButtonElement>('.jar-note-actions-trigger')!.click());
  const wrong = [...host.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(row => row.textContent === en.worldReadingNotQuite);
  expect(wrong, 'an inspiration\'s own thought could not be called wrong').toBeTruthy();
  await act(async () => wrong!.click());
  expect(reads.notQuite).toHaveBeenCalledWith({ id: 'oven', line: THOUGHT, drawn: false });
});
