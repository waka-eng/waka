// @vitest-environment jsdom
/**
 * AN OPENED INSPIRATION IS DRAWN (founder, 2026-12-28).
 *
 * It stands in place of WAKA's written thought, never on top of it; it comes
 * without moving what the person is reading; what it is woven from can be
 * pressed; and nothing a model wrote is ever markup.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): in `lib/api` the reads this part makes
 * (`fetchSaveReaction`, `fetchCloseSaves`, `markDrawingSeen`) and in
 * `lib/api/inspirations` the two that ask for a drawing (`openSaveDrawing`,
 * `fetchSaveDrawing`): they are HTTP, and what is under
 * test is what the page does with their answers. The rest of `lib/api`, the
 * layout and the drawing itself are real. The clock is faked for the looks.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SaveBecame } from '../src/components/SaveBecame';
import type { SaveDrawing, SaveDrawingLook } from '../src/lib/api/inspirations';
import { openingJournalNow } from '../src/lib/conversation-opening';

const reads = vi.hoisted(() => ({ reaction: vi.fn(), close: vi.fn(), open: vi.fn(), look: vi.fn(), seen: vi.fn() }));
vi.mock('../src/lib/api', async (importOriginal) => ({ ...await importOriginal<typeof import('../src/lib/api')>(),
  fetchSaveReaction: (...args: unknown[]) => reads.reaction(...args), fetchCloseSaves: (...args: unknown[]) => reads.close(...args), markDrawingSeen: (...args: unknown[]) => reads.seen(...args) }));
vi.mock('../src/lib/api/inspirations', async (importOriginal) => ({ ...await importOriginal<typeof import('../src/lib/api/inspirations')>(),
  openSaveDrawing: (...args: unknown[]) => reads.open(...args), fetchSaveDrawing: (...args: unknown[]) => reads.look(...args) }));

const THOUGHT = 'An oven lit that early wakes the street.', SENTENCE = 'Bread and pots may both be made by the waiting.', QUESTION = 'Is there pottery that can cool fast?';
const KILN = { id: 'kiln', words: 'A kiln takes three days to cool.', photoId: null, savedAt: '2026-10-14T00:00:00Z' }, ALONE = { id: 'alone', words: 'Weekends working alone are the fastest', photoId: null, savedAt: '2026-11-10T00:00:00Z' };
const drawing = (over: Partial<SaveDrawing> = {}): SaveDrawing => ({ sentence: SENTENCE, question: QUESTION, first: true,
  spec: { arrange: 'meeting', things: [{ id: 'a', words: 'the ovens before dawn' }, { id: 'b', words: 'a kiln cools for days' }, { id: 'c', words: 'the wait beside a fire' }, { id: 'd', words: 'start small, fix it daily' }],
    links: [{ from: 'a', how: 'leads', to: 'c' }, { from: 'b', how: 'leads', to: 'c' }, { from: 'd', how: 'holds_up', to: 'c' }], lit: 'c' } as SaveDrawing['spec'],
  from: [{ thing: 'b', kind: 'inspiration', id: 'kiln', opens: true }, { thing: 'd', kind: 'principle', id: 'p1', opens: true }], ...over });
const ready = (over?: Partial<SaveDrawing>): SaveDrawingLook => ({ phase: 'ready', drawing: drawing(over) });

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers(); Object.values(reads).forEach(read => read.mockReset());
  reads.reaction.mockResolvedValue({ phase: 'ready', outcome: 'none', thought: THOUGHT, link: null, ask: null }); reads.close.mockResolvedValue([KILN, ALONE]); reads.seen.mockResolvedValue(undefined);
  reads.open.mockResolvedValue({ phase: 'none' });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });
const wait = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const doors = { onOpen: vi.fn(), open: vi.fn(), ask: vi.fn() };
async function show(props: Partial<Parameters<typeof SaveBecame>[0]> = {}) {
  Object.values(doors).forEach(door => door.mockReset());
  await act(async () => root.render(<SaveBecame id="oven" profileId={null} locale="en-US" onOpen={doors.onOpen} pictures={{ open: doors.open, ask: doors.ask }} {...props} />)); await wait();
}
const figure = () => host.querySelector('.waka-drawing'), text = () => host.textContent ?? '', listed = () => [...host.querySelectorAll('.waka-became-list [data-linked-save]')].map(card => card.getAttribute('data-linked-save'));

it('stands in place of the written thought, and does not list again what it shows', async () => {
  reads.open.mockResolvedValue(ready({ first: false })); await show();
  expect(figure()).not.toBeNull(); expect(text()).not.toContain(THOUGHT); expect(text()).toContain(SENTENCE);
  expect(listed()).toEqual(['alone']); expect(reads.look).not.toHaveBeenCalled(); expect(reads.seen, 'only the first drawing is reported').not.toHaveBeenCalled();
  expect(figure()!.hasAttribute('data-draws'), 'it drew itself again on coming back').toBe(false);
});

it('takes the thought’s place when it comes, and nothing under it stood there to be moved', async () => {
  reads.open.mockResolvedValue({ phase: 'drawing' }); reads.look.mockResolvedValueOnce({ phase: 'drawing' }).mockResolvedValue(ready()); await show();
  expect(text()).toContain(THOUGHT); expect(listed(), 'something under it that would be pushed down').toEqual([]);
  await wait(700); expect(text()).toContain(THOUGHT); expect(listed()).toEqual([]);
  await wait(700); expect(figure()?.getAttribute('data-draws')).toBe(''); expect(text()).not.toContain(THOUGHT); expect(listed()).toEqual(['alone']);
  expect(reads.seen).toHaveBeenCalledTimes(1);
});

it.each(['wheel', 'touchmove', 'pointerdown', 'keydown'])('leaves what they have begun to read (%s): it stands the next time', async (kind) => {
  reads.open.mockResolvedValue({ phase: 'drawing' }); reads.look.mockResolvedValue(ready()); await show();
  await act(async () => { window.dispatchEvent(new Event(kind)); });
  await wait(3000);
  expect(figure()).toBeNull(); expect(text()).toContain(THOUGHT); expect(listed()).toEqual(['kiln', 'alone']); expect(reads.seen).not.toHaveBeenCalled();
});

it('keeps the thought when there is no drawing, when it fails, and when it never comes', async () => {
  await show(); expect(figure()).toBeNull(); expect(text()).toContain(THOUGHT); expect(listed()).toEqual(['kiln', 'alone']);
  reads.open.mockRejectedValue(new Error('offline')); await show({ id: 'second' }); expect(text()).toContain(THOUGHT); expect(listed()).toEqual(['kiln', 'alone']);
  reads.open.mockResolvedValue({ phase: 'drawing' }); reads.look.mockResolvedValue({ phase: 'drawing' }); await show({ id: 'third' }); await wait(20_000);
  expect(figure()).toBeNull(); expect(text()).toContain(THOUGHT); expect(listed()).toEqual(['kiln', 'alone']);
});

/* 2026-12-28, seven months of use: with nothing of WAKA's to stand there, "Let me try drawing it." held back the close
   inspirations for as long as it drew, and went without a word when there was none. */
it.each([['ready', SENTENCE], ['none', 'Nothing in this one to draw.'], ['drawing', 'This one takes longer to draw.']] as const)('says it is drawing under the close ones, and there it lands or says it did not (%s)', async (phase, said) => {
  reads.reaction.mockResolvedValue({ phase: 'ready', outcome: 'none', thought: null, link: null, ask: null });
  reads.open.mockResolvedValue({ phase: 'drawing' }); reads.look.mockResolvedValueOnce({ phase: 'drawing' }).mockResolvedValue(phase === 'ready' ? ready() : { phase }); await show();
  const after = (words: string) => text().indexOf(words) > text().indexOf(ALONE.words);
  expect(listed()).toEqual(['kiln', 'alone']); expect(after('Let me try drawing it.')).toBe(true); expect(host.querySelector('.chat-thinking-dots')).not.toBeNull();
  /* it lands under everything, so what they have begun on is not moved by it */
  await act(async () => { window.dispatchEvent(new Event('wheel')); });
  await wait(20_000);
  expect(listed(), 'nothing over it moved').toEqual(['kiln', 'alone']); expect(after(said)).toBe(true);
  expect(text()).not.toContain('Let me try drawing it.'); expect(host.querySelector('.chat-thinking-dots')).toBeNull(); expect(Boolean(figure())).toBe(phase === 'ready');
});

it('opens what a pressed part is, and asks the question as a chat', async () => {
  reads.open.mockResolvedValue(ready()); await show();
  const press = async (words: string) => { await act(async () => [...figure()!.querySelectorAll('button')].find(button => button.textContent === words)!.click()); };
  await press('a kiln cools for days'); expect(doors.onOpen).toHaveBeenCalledWith('kiln');
  await act(async () => figure()!.querySelector<HTMLButtonElement>('button[data-form="principle"]')!.click()); expect(doors.open).toHaveBeenCalledWith(expect.objectContaining({ kind: 'principle', id: 'p1' }));
  await press(QUESTION); expect(doors.ask).toHaveBeenCalledWith(SENTENCE, QUESTION, true);
  expect(figure()!.querySelectorAll('button'), 'an idea of this inspiration opens nothing').toHaveLength(3);
});

it('presses nothing while the page has unsaved words, nor a line home no longer says', async () => {
  reads.open.mockResolvedValue(ready()); await show({ onOpen: undefined });
  expect(figure()).not.toBeNull(); expect(figure()!.querySelector('button')).toBeNull(); expect(text()).toContain(QUESTION);
  reads.open.mockResolvedValue(ready({ from: [{ thing: 'b', kind: 'line', id: 'gone', opens: false }] })); await show({ id: 'second' });
  expect([...figure()!.querySelectorAll('button')].map(button => button.textContent)).toEqual([QUESTION]);
});

it('says in words what it shows, and draws what a model wrote as text', async () => {
  const hostile = '<img src=x onerror=a>'; const made = drawing(); made.spec.things[0]!.words = hostile; made.sentence = '<b>bread</b> waits.';
  reads.open.mockResolvedValue({ phase: 'ready', drawing: made }); await show();
  expect(host.querySelector('img, b')).toBeNull(); expect(text()).toContain('<b>bread</b> waits.');
  const label = figure()!.querySelector('[role="group"]')!.getAttribute('aria-label')!;
  expect(label).toContain('“a kiln cools for days” leads to “the wait beside a fire”'); expect(label).toContain('The lit part is “the wait beside a fire”');
});

it('is asked for on their own page of it only', async () => {
  await show({ pictures: undefined }); expect(reads.open).not.toHaveBeenCalled(); expect(text()).toContain(THOUGHT);
});

it('a chat from a drawing is not the chat from the inspiration alone', () => {
  const of = (drawn: boolean) => openingJournalNow({ locale: 'en-US', text: 'x', source: { kind: 'inspiration', id: 'oven', ...(drawn ? { drawing: true as const } : {}) } });
  expect(of(true)).not.toBe(of(false));
});
