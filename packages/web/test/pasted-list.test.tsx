// @vitest-environment jsdom
/**
 * A PASTED LIST IS PLAIN BULLETS, AND THE FIRST LINE IS A LINE (founder,
 * 2026-12-27, of a bulleted list pasted into a new note: "i dont want first
 * sentence to be big title like this"; in the same picture every bullet
 * stood as a little grey box).
 *
 * Held here: `plainListText` (the marks a screen draws as boxes or emoji
 * squares become "•", the indent is kept, nothing else changes), that the
 * page applies it to a paste and reads only the clipboard's plain text, and
 * that the first line of what was pasted is in the same field and class as
 * the second, in the editor and in the opened save.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing of ours. A paste event is
 * built by hand because jsdom has no clipboard; `ComposeBlocks` runs as
 * shipped under a wrapper that holds its one text. The opened save's half
 * reads the shipped stylesheets and `SavesOverlay`'s source, since jsdom
 * does not lay out or cascade layered sheets.
 */
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { ComposeBlocks } from '../src/components/ComposeBlocks';
import { plainListText } from '../src/lib/pasted-list';

const here = dirname(fileURLToPath(import.meta.url));
const source = (path: string) => readFileSync(resolve(here, '../src', path), 'utf8');

it('turns the marks a screen draws as boxes into plain bullets, and keeps the indent', () => {
  expect(plainListText('\u25AA\uFE0F Don\u2019t compete with AI.')).toBe('\u2022 Don\u2019t compete with AI.');
  expect(plainListText('\u25AA one\n    \u25AB two\n\t\u25A0 three')).toBe('\u2022 one\n    \u2022 two\n\t\u2022 three');
  /* a word processor's private-use bullet, which no face has */
  expect(plainListText('\uF0A7\tDefine problems')).toBe('\u2022 Define problems');
  expect(plainListText('\u00B7 \uac00\ub098\ub2e4')).toBe('\u2022 \uac00\ub098\ub2e4');
  /* a notes app's "bullet, tab, words": the tab becomes one space, the mark stays */
  expect(plainListText('\u2022\tRespect all work\n\t\u25E6\tGet out there\n-\tand a hyphen')).toBe('\u2022 Respect all work\n\t\u25E6 Get out there\n- and a hyphen');
  expect(plainListText('one\r\ntwo')).toBe('one\ntwo');
});

it('leaves everything that is not a line\'s list mark exactly as written', () => {
  for (const words of ['Try to be comfortable with uncertainty', '- a hyphen line', '* a star line', '  indented words', 'a \u25AA in the middle', '\u2022 already plain',
    '1. numbered', '\u25AA', 'tab\tinside', '\uac00\u00B7\ub098 \uac00\uc6b4\ub383\uc810']) expect(plainListText(words), words).toBe(words);
});

let host: HTMLDivElement, root: Root;
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

let text = '';
function Page() {
  const [words, setWords] = useState('');
  text = words;
  return <div className="jar-inspiration-composer"><ComposeBlocks text={words} media={[]} locale="en-US" readOnly={false}
    onPlacements={() => undefined} onText={setWords} onKeyDown={() => undefined} onFiles={() => undefined} onSlash={() => undefined}
    removeLinkLabel={site => site} renderMedia={() => null} /></div>;
}
const LIST = 'Try to be comfortable with uncertainty\n\u25AA\uFE0F Don\u2019t compete with AI. Create value with it.\n    \u25AA\uFE0F Discover your interests.';

it('pastes a list as plain text with plain bullets, and draws its first line like its second', async () => {
  await act(async () => root.render(<Page />));
  const field = () => host.querySelector<HTMLTextAreaElement>('textarea')!;
  const asked: string[] = [];
  await act(async () => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { files: [], getData: (kind: string) => { asked.push(kind); return kind === 'text/plain' ? LIST : '<h1>rich</h1>'; } } });
    field().dispatchEvent(event);
    expect(event.defaultPrevented, 'the boxes were left to the browser to paste').toBe(true);
  });
  expect(text).toBe('Try to be comfortable with uncertainty\n\u2022 Don\u2019t compete with AI. Create value with it.\n    \u2022 Discover your interests.');
  expect(asked.every(kind => kind === 'text/plain'), 'something other than plain text was read off the clipboard').toBe(true);
  /* ONE FIELD, ONE CLASS: the first line cannot be drawn in another size or
     face than the second, because they are the same element's text. */
  const fields = [...host.querySelectorAll<HTMLTextAreaElement>('textarea')];
  expect(fields).toHaveLength(1);
  expect(fields[0]!.value.split('\n').slice(0, 2)).toEqual(['Try to be comfortable with uncertainty', '\u2022 Don\u2019t compete with AI. Create value with it.']);
  expect(fields[0]!.className).toContain('waka-compose-field--text');
  expect(host.querySelector('.waka-compose-field--title')).toBeNull();
});

it('has no rule, in the editor or the opened save, that draws a first line apart from the rest', () => {
  const css = ['styles/claims.css', 'styles/chrome.css', 'styles/chat.css'].map(source).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  expect(css, 'a first line is styled apart').not.toMatch(/::first-line|waka-compose-field--title/);
  /* the editor's words and the opened save's words are both the one reading size */
  expect(css).toMatch(/\.jar-seek\.jar-inspiration-composer \.waka-compose-page \.waka-compose-field \{[^}]*font-size: var\(--t-page-body\)/);
  expect(css).toMatch(/\.waka-over--note \.waka-note-page \{[^}]*font-size: var\(--t-page-body\)/);
  expect(source('styles/system.css')).toMatch(/--t-page-body: var\(--t-read\);/);
  /* THE OPENED SAVE'S WORDS ARE ONE ELEMENT: a single field holding the
     whole text, so its first line has the second's size, face and weight. */
  const opened = source('components/SavesOverlay.tsx');
  expect(opened.match(/className="jar-panel-text waka-note-page"/g), 'the opened save draws its words in more than one element').toHaveLength(1);
  expect(opened).not.toMatch(/waka-note-title|note-headline/);
});
