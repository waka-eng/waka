// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6)
 * `navigator` (its clipboard), as an iPhone has it: one read for one press, and a
 * refusal for anything asked after it. jsdom has no clipboard.
 */
import { afterEach, expect, it, vi } from 'vitest';
import { readClipboard } from '../src/lib/read-clipboard';

const holds = (...items: Array<Record<string, Blob>>) => {
  let given = false;
  const once = async <T,>(value: T) => { if (given) throw new DOMException('no gesture', 'NotAllowedError'); given = true; return value; };
  vi.stubGlobal('navigator', { clipboard: {
    read: () => once(items.map((item) => ({ types: Object.keys(item), getType: async (type: string) => item[type] }))),
    readText: () => once('asked again'),
  } });
};
const says = (words: string) => ({ text: async () => words }) as Blob;
afterEach(() => vi.unstubAllGlobals());

it('has the words of the one read a phone gives', async () => {
  holds({ 'text/html': says('<b>빵집</b>'), 'text/plain': says(' 문 닫은 빵집 \n') });
  expect(await readClipboard()).toEqual({ pictures: [], words: '문 닫은 빵집' });
});
it('has an address copied in Safari, and a picture', async () => {
  holds({ 'text/uri-list': says('https://example.com/a') });
  expect((await readClipboard()).words).toBe('https://example.com/a');
  holds({ 'image/png': new Blob([new Uint8Array([1])], { type: 'image/png' }) });
  expect((await readClipboard()).pictures.map((one) => one.type)).toEqual(['image/png']);
});
it('has the words of what was copied with a picture of them, and the picture of what was only a picture (2026-12-29)', async () => {
  const shot = new Blob([new Uint8Array([1])], { type: 'image/png' });
  holds({ 'text/plain': says('92'), 'text/html': says('<table><tr><td>92</td></tr></table>'), 'image/png': shot });
  expect(await readClipboard()).toEqual({ pictures: [], words: '92' });
  holds({ 'text/html': says('<img src="https://example.com/a.png" alt="빵집">'), 'image/png': shot });
  expect((await readClipboard()).pictures).toHaveLength(1);
});
