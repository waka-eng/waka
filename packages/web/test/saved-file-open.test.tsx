// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` provides a disposable owned
 * URL, `window.open` is a mock of the browser's popup. The actual document
 * row and its retry/cancel behavior run through InspirationAttachments. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { InspirationAttachments } from '../src/components/InspirationAttachments';

const reads = vi.hoisted(() => [] as { id: string; signal: AbortSignal; resolve: (url: string) => void; reject: () => void }[]);
vi.mock('../src/lib/api', async original => ({
  ...await original<typeof import('../src/lib/api')>(),
  fetchAttachmentUrl: (id: string, signal: AbortSignal) => new Promise<string>((resolve, fail) => reads.push({ id, signal, resolve, reject: () => fail(new Error('offline')) })),
}));

let host: HTMLDivElement, root: Root;
let tabs: Array<{ close: ReturnType<typeof vi.fn>; closed: boolean; opener: unknown; visited: string[]; document: { createElement: () => object; body: { append: () => void } } }>;
beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  reads.length = 0; tabs = [];
  vi.spyOn(window, 'open').mockImplementation(() => {
    const visited: string[] = [];
    const tab = { close: vi.fn(), closed: false, opener: {}, visited,
      document: { createElement: () => ({ href: '', rel: '', target: '', click() { expect(this.rel).toContain('noreferrer'); visited.push(this.href); } }), body: { append: () => undefined } } };
    tabs.push(tab);
    return tab as unknown as Window;
  });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<InspirationAttachments locale="en-US" quiet items={[{ id: 'doc-1', type: 'file', label: 'notes.pdf' }]} />));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.useRealTimers(); });
const file = () => host.querySelector<HTMLButtonElement>('.jar-saved-file')!;
const press = async () => act(async () => file().click());

it('shows the file before any read and fetches a fresh owned URL for each press', async () => {
  expect(reads).toHaveLength(0);
  expect(file().textContent).toContain('notes.pdf');
  await press();
  expect(tabs).toHaveLength(1); expect(tabs[0]!.opener).toBeNull();
  expect(reads[0]!.id).toBe('doc-1');
  expect(file().disabled).toBe(true);
  await act(async () => reads[0]!.resolve('https://bucket.test/doc?signature=one'));
  expect(tabs[0]!.visited).toEqual(['https://bucket.test/doc?signature=one']);
  expect(file().disabled).toBe(false);
  await press();
  expect(reads).toHaveLength(2);
  await act(async () => reads[1]!.resolve('https://bucket.test/doc?signature=two'));
  expect(tabs[1]!.visited).toEqual(['https://bucket.test/doc?signature=two']);
});
it('closes a failed tab; the same row is the retry control', async () => {
  await press();
  await act(async () => reads[0]!.reject());
  expect(tabs[0]!.close).toHaveBeenCalledOnce();
  expect(host.querySelector('[role=alert]')?.textContent).toContain('Couldn’t open this attachment.');
  expect(file().disabled).toBe(false);
  await press();
  expect(host.querySelector('[role=alert]')).toBeNull();
  await act(async () => reads[1]!.resolve('https://bucket.test/fresh'));
  expect(tabs[1]!.visited).toEqual(['https://bucket.test/fresh']);
});
it('aborts a hanging request and closes the blank tab, with retry available', async () => {
  vi.useFakeTimers();
  await press();
  await act(async () => vi.advanceTimersByTime(20_001));
  expect(reads[0]!.signal.aborted).toBe(true);
  expect(tabs[0]!.close).toHaveBeenCalledOnce();
  expect(file().disabled).toBe(false);
  await act(async () => reads[0]!.resolve('https://bucket.test/late'));
  expect(tabs[0]!.visited).toEqual([]);
});
it('cancels the pending read if the note is left', async () => {
  await press();
  await act(async () => root.render(null));
  expect(reads[0]!.signal.aborted).toBe(true);
  expect(tabs[0]!.close).toHaveBeenCalledOnce();
  await act(async () => reads[0]!.resolve('https://bucket.test/late'));
  expect(tabs[0]!.visited).toEqual([]);
});
it('does not navigate an unsafe response', async () => {
  await press();
  await act(async () => reads[0]!.resolve('https://user:pass@bucket.test/doc'));
  expect(tabs[0]!.visited).toEqual([]);
  expect(tabs[0]!.close).toHaveBeenCalledOnce();
  expect(file().disabled).toBe(false);
});
