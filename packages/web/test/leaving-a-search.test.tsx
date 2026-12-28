// @vitest-environment jsdom
/**
 * ESCAPE LEAVES THE SEARCH, NOT THE LIST (found by walking the desktop,
 * 2026-12-28). With words in the field one Escape went all the way home.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/data`, where the list's rows come
 * in (HTTP). The real `SavesOverlay` and its dialog run, in `helpers/archive`.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Archive } from './helpers/archive';

const row = { id: 'kiln', preview: 'A kiln takes three days to cool', capturedMs: Date.UTC(2026, 9, 8), category: null, attachments: [] };
vi.mock('../src/lib/data', async (importOriginal) => ({ ...await importOriginal<typeof import('../src/lib/data')>(),
  loadInspirations: async () => ({ inspirations: [row], total: 1, short: false }) }));

let host: HTMLDivElement, root: Root;
const back = vi.fn();
const settle = () => act(async () => { for (let turn = 0; turn < 12; turn += 1) await Promise.resolve(); });
const escape = async () => { await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await settle(); };
beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  back.mockReset(); host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<Archive locale="en-US" title="Inspirations" onBack={back} />)); await settle();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it('clears and closes the search first, with focus back where it opened, and leaves the list on the next', async () => {
  await act(async () => host.querySelector<HTMLButtonElement>('.waka-days-find-open')!.click());
  const field = host.querySelector<HTMLInputElement>('.waka-over-search')!;
  field.focus();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'kiln'); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await escape();
  expect(back, 'one Escape left the list').not.toHaveBeenCalled();
  expect(host.querySelector('.waka-over-search')).toBeNull();
  expect(document.activeElement?.className).toBe('waka-days-find-open');
  await escape();
  expect(back).toHaveBeenCalledTimes(1);
});
