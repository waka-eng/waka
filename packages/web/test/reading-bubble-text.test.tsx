// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. The bubble is drawn as it is; jsdom lays
 * nothing out, so `scrollHeight` and `clientHeight` are given to it where a line is cut.
 *
 * HOME SAYS ONE THING (founder, 2026-12-28: "where the thoughts came from and these
 * specific inspiration save should never be shown here like this but it should open up a
 * page just to show it ... too much going on"). The bubble is the sentence and one row.
 * REPLACES the cards that opened under it, the ⋯ and its menu, and the line opened whole in
 * place (all 2026-12-27 and 2026-12-28). What stood behind them is held in
 * `line-page.test.tsx`: the saves with their shared words lit, the menu, Edit, Share. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ReadingBubbleText, type BubbleRow } from '../src/components/ReadingBubbleText';

let root: Root, host: HTMLElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); host.className = 'jar-char-bubble-body'; document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); window.getSelection()?.removeAllRanges(); vi.restoreAllMocks(); });
const SENTENCE = 'You ask for evenings nobody can touch.';
const draw = (props: { text?: string; row?: BubbleRow; onWhole?: () => void } = {}) => act(async () => root.render(<ReadingBubbleText text={SENTENCE} locale="en-US" {...props} />));
const words = () => host.querySelector<HTMLElement>('.jar-char-bubble-reading')!;
const press = async (node: Element) => act(async () => {
  for (const kind of ['pointerdown', 'pointerup', 'click']) node.dispatchEvent(new MouseEvent(kind, { bubbles: true, clientX: 5, clientY: 5 }));
});
const cutWhere = (long: () => boolean) => {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => long() ? 90 : 36);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => 36);
};

it('is the sentence and one row, and nothing else', async () => {
  const run = vi.fn();
  await draw({ row: { label: 'See where this came from', run } });
  expect([...host.children].map(child => child.className)).toEqual(['waka-reading-preview', 'jar-char-bubble-acts']);
  expect(words().textContent).toBe(SENTENCE);
  expect([...host.querySelectorAll('button')].map(button => button.textContent)).toEqual(['See where this came from']);
  expect(host.querySelector('[data-ground-save], [role="menu"], [aria-haspopup], [aria-expanded]'), 'something opens in the bubble').toBeNull();
  await act(async () => host.querySelector('button')!.click());
  expect(run).toHaveBeenCalledOnce();
  expect([...host.children].map(child => child.className), 'the press opened something here').toEqual(['waka-reading-preview', 'jar-char-bubble-acts']);
});

it('a press on the words does what the row does; a scroll, a hold or a selection does nothing', async () => {
  const run = vi.fn();
  await draw({ row: { label: 'See where this came from', run } });
  await act(async () => { for (const kind of ['pointerdown', 'pointerup', 'contextmenu']) words().dispatchEvent(new MouseEvent(kind, { bubbles: true, cancelable: true })); });
  expect(run).not.toHaveBeenCalled();
  window.getSelection()!.selectAllChildren(words());
  await press(words());
  expect(run, 'selecting the words left home').not.toHaveBeenCalled();
  window.getSelection()!.removeAllRanges();
  await press(words());
  expect(run).toHaveBeenCalledOnce();
});

it('says a row that opens a chat is one, in the language of its words', async () => {
  await draw({ row: { label: '그 저녁에 뭘 하고 싶어요?', run: () => undefined, chat: true } });
  const row = host.querySelector('button')!;
  expect([row.dataset.invites, row.lang]).toEqual(['chat', 'ko']);
  await draw({ row: { label: 'See where this came from', run: () => undefined } });
  expect(host.querySelector('button')!.dataset.invites).toBeUndefined();
});

it('a row that waits is not pressed by its words either', async () => {
  const run = vi.fn();
  await draw({ row: { label: 'Answer', run, chat: true, disabled: true } });
  expect(host.querySelector('button')!.disabled).toBe(true);
  await press(words());
  expect(run).not.toHaveBeenCalled(); expect(words().dataset.opens).toBeUndefined();
});

it('offers no row when there is nothing to do, and the sentence is not a control', async () => {
  cutWhere(() => false);
  for (const onWhole of [undefined, vi.fn()]) {
    await draw({ onWhole });
    expect(host.querySelector('.jar-char-bubble-acts, button')).toBeNull();
    expect(words().dataset.opens).toBeUndefined();
    await press(words());
    if (onWhole) expect(onWhole, 'a line in full view opened itself again').not.toHaveBeenCalled();
  }
});

/* A LONG LINE IS NEVER ONLY CUT (founder, 2026-12-26: "clicking on speech bubble should
   reveal whole thing"; law: "fading never deletes"). REPLACES opening whole in place. */
it('a sentence cut at rest with no row of its own has one that opens the whole of it', async () => {
  cutWhere(() => true);
  const onWhole = vi.fn();
  await draw({ onWhole });
  expect(words().dataset.more, 'the cut foot does not say it goes on').toBe('');
  expect([...host.querySelectorAll('button')].map(button => button.textContent)).toEqual(['Show the whole sentence']);
  await press(words());
  expect(onWhole).toHaveBeenCalledOnce();
  /* its own row leads to the page, where it is whole */
  await draw({ onWhole, row: { label: 'See where this came from', run: () => undefined } });
  expect([...host.querySelectorAll('button')].map(button => button.textContent)).toEqual(['See where this came from']);
});

const sheet = async () => {
  const { readFileSync } = await import('node:fs'); const { dirname, resolve } = await import('node:path'); const { fileURLToPath } = await import('node:url');
  return readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/claims.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
};
it('clamps a save to two lines where saves stand in a row, the same for every language; one a card is about is whole and never widens it', async () => {
  const css = await sheet();
  expect(css).toMatch(/\.waka-ground-save > \.jar-char-bubble-close-to-words \{\s*display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2;/);
  expect(css).toMatch(/\.waka-ground-saves > \.waka-ground-save \{[^}]*height: calc\(var\(--t-ui\) \* var\(--bubble-lh\) \* 2 \+ var\(--sp-8\) \* 2\);/);
  expect(css, 'a language got its own clamp').not.toMatch(/:lang\([^)]*\)[^{]*waka-ground-save/);
  /* whole: no clamp, as tall as the words */
  expect(css).toMatch(/\.waka-ground-saves--whole > \.waka-ground-save > \.jar-char-bubble-close-to-words \{ display: block; -webkit-line-clamp: none; line-clamp: none;/);
  /* opened in place they take the bubble's width and add none, so the sentence keeps its lines (the world moves only as far as the press asked) */
  expect(css).toMatch(/\.jar-char-bubble \.waka-ground-saves--whole \{ width: 0; min-width: 100%;/);
  expect(css).toMatch(/\.waka-ground-saves--whole\.waka-ground-saves \{[^}]*flex-shrink: 9999;/);
});

/* ═══ NOTHING IS BEHIND A LONG PRESS, A PULL OR A RIGHT CLICK ALONE (founder,
   2026-12-28) ═══ Every place that listens for one is named here with the
   visible way to the same thing. A new one fails until it has one. */
it('every long press, pull and right click opens something that has a visible way too', async () => {
  const { readFileSync, readdirSync } = await import('node:fs'); const { join, resolve, dirname } = await import('node:path'); const { fileURLToPath } = await import('node:url');
  const src = resolve(dirname(fileURLToPath(import.meta.url)), '../src');
  const VISIBLE: Record<string, string> = {
    'components/ConversationsOverlay.tsx': 'the row’s ⋯, always drawn',
  };
  const listens = (readdirSync(src, { recursive: true }) as string[]).filter(file => /\.tsx?$/.test(file)
    && /contextmenu|onContextMenu|long-?press\(|setTimeout\([^\n]*(?:HOLD_MS|, 500\))/.test(readFileSync(join(src, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')) && file !== 'lib/pebble.ts');
  expect(listens.sort()).toEqual(Object.keys(VISIBLE).sort());
});
