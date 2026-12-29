// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6)
 * jsdom has no layout, so `scrollHeight` is given, and `CSS` (its `supports`) answers
 * as an iPhone before iOS 26.2 does (no `field-sizing`), then as one since.
 *
 * On those iPhones the chat box stayed one line and an opened inspiration was
 * cut at 40% of the window (found 2026-12-29, in a real WebKit).
 */
import { useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { useFieldGrows } from '../src/lib/use-field-grows';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
function Field({ words }: { words: string }) {
  const field = useRef<HTMLTextAreaElement>(null);
  useFieldGrows(field, words);
  return <div className="page"><textarea ref={field} value={words} readOnly /></div>;
}
function draw(known: boolean) {
  vi.stubGlobal('CSS', { supports: () => known });
  vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLTextAreaElement) {
    /* collapsed for the measure, the page around it jumps to its top */
    if (this.style.height === 'auto') (this.closest('.page') as HTMLElement).scrollTop = 0;
    return this.value.split('\n').length * 24;
  });
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host);
  const say = (words: string) => act(() => root.render(<Field words={words} />));
  say('one');
  return { say, field: host.querySelector('textarea')!, page: host.querySelector<HTMLElement>('.page')! };
}
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.replaceChildren(); });

it('is as tall as its words where the browser cannot do it, and the page stays where it was', () => {
  const { say, field, page } = draw(false);
  expect(field.style.height).toBe('24px');
  page.scrollTop = 80;
  say('one\ntwo\nthree');
  expect(field.style.height).toBe('72px');
  expect(page.scrollTop).toBe(80);
  say('one');
  expect(field.style.height).toBe('24px');
});
it('leaves the height to the stylesheet where the browser can', () => {
  const { say, field } = draw(true);
  say('one\ntwo');
  expect(field.style.height).toBe('');
});
it('holds every field the stylesheet asks to grow with its words', () => {
  const read = (path: string) => readFileSync(join(__dirname, '../src', path), 'utf8');
  expect(read('components/ConversationPanel.tsx')).toMatch(/useFieldGrows\(editor,/);
  expect(read('components/SavesOverlay.tsx')).toMatch(/useFieldGrows\(page, pageWords,/);
  /* no floor is left behind for the browsers that are helped */
  expect(read('styles/claims.css')).not.toMatch(/@supports \(field-sizing/);
});
