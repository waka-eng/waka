// @vitest-environment jsdom
/**
 * A LONG MESSAGE HAS THE BAR'S WHOLE WIDTH (walked, 2026-12-31).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing of ours. It says how tall the words are, which jsdom does not lay
 * out: `scrollHeight` says how many lines they take in the place the bar gives them. The
 * hook and the stylesheet are the shipped ones.
 */
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useLongWords } from '../src/lib/long-words';

const SRC = resolve(__dirname, '../src');
const LINE = 24, SHORT = 10, WIDE = 30;
let host: HTMLDivElement, root: Root;
function Bar({ words }: { words: string }) {
  const field = useRef<HTMLTextAreaElement>(null); useLongWords(field, words);
  return <div data-note-bar="1"><textarea ref={field} value={words} onChange={() => {}} style={{ lineHeight: `${LINE}px`, padding: '6px 0' }} /></div>;
}
const show = (words: string) => act(async () => root.render(<Bar words={words} />));
const bar = () => host.querySelector<HTMLElement>('[data-note-bar]')!, field = () => host.querySelector('textarea')!;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLTextAreaElement) {
    return 12 + LINE * Math.max(1, Math.ceil(this.value.length / (this.closest('[data-long]') ? WIDE : SHORT)));
  });
  vi.spyOn(HTMLTextAreaElement.prototype, 'clientHeight', 'get').mockReturnValue(12 + LINE * 3);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); });

it('one line stays as it is; the second turns it, and it turns back only when they fit one line again', async () => {
  await show('a'.repeat(SHORT)); expect(bar().hasAttribute('data-long')).toBe(false);
  await show('a'.repeat(SHORT + 1)); expect(bar().hasAttribute('data-long')).toBe(true);
  /* it is one line in the wide place: it does not go back and forth */
  await show('a'.repeat(SHORT + 2)); expect(bar().hasAttribute('data-long')).toBe(true);
  await show('a'.repeat(SHORT)); expect(bar().hasAttribute('data-long')).toBe(false);
  await show(''); expect(bar().hasAttribute('data-long')).toBe(false);
});
it('the edge past which there is more is marked, so it fades and no line is cut', async () => {
  await show('a'.repeat(WIDE * 5));
  field().scrollTop = 30; field().dispatchEvent(new Event('scroll'));
  expect(field().hasAttribute('data-over')).toBe(true); expect(field().hasAttribute('data-under')).toBe(true);
  field().scrollTop = LINE * 2; field().dispatchEvent(new Event('scroll'));
  expect(field().hasAttribute('data-under')).toBe(false);
  field().scrollTop = 0; field().dispatchEvent(new Event('scroll'));
  expect(field().hasAttribute('data-over')).toBe(false);
});
it('the chat uses it, and the stylesheet gives the words the whole row and fades the edges', () => {
  const chat = readFileSync(resolve(SRC, 'components/ConversationPanel.tsx'), 'utf8'), css = readFileSync(resolve(SRC, 'styles/chat.css'), 'utf8');
  expect(chat).toMatch(/useLongWords\(editor,/);
  expect(css).toMatch(/\[data-long\] > \.waka-note-bar-field \{[^}]*flex-basis: 100%/);
  for (const edge of ['data-over', 'data-under']) expect(css).toMatch(new RegExp(`textarea\\[${edge}\\] \\{[^}]*--fade-`));
});
