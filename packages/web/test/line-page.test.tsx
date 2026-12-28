// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `components/ReadingDetails` reads the entry from
 * the API; here it is a stand-in that shows its words in a field, because this file tests
 * the page, not the edit flow. The page, its menu and home's order of lines are real.
 *
 * WHERE IT CAME FROM IS A PAGE (founder, 2026-12-28: "it should open up a page just to show
 * it ... too much going on"). REPLACES what `reading-bubble-text.test.tsx` held of the bubble:
 * the saves with their shared words lit, the menu, Edit and Share are here now. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LinePage, type LineContent } from '../src/components/LinePage';
import type { Entry } from '../src/lib/data';
import { homeLines } from '../src/lib/home-lines';

vi.mock('../src/components/ReadingDetails', () => ({ default: ({ text }: { text: string }) => <textarea readOnly value={text} /> }));

let root: Root, host: HTMLElement;
const open = vi.fn(), back = vi.fn();
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.clearAllMocks(); });
const LINE = 'You ask for evenings nobody can touch.';
const A = 'I want evenings where nobody needs me after six', C = 'The founders who gave up their evenings to answer at 2am';
const SAVES = [
  { id: 'a', words: A, lit: [{ start: 7, end: 15, text: 'evenings' }], savedAt: '2020-03-02T09:00:00Z' },
  { id: 'b', words: '', photoId: 'photo-1', savedAt: '2020-03-09T09:00:00Z' },
  { id: 'c', words: C, lit: [{ start: 31, end: 39, text: 'evenings' }], savedAt: '2020-04-01T09:00:00Z' },
];
const draw = (content: Partial<LineContent> | null = {}, more: { arrives?: boolean; asking?: boolean } = {}) => act(async () => root.render(
  <LinePage content={content && { id: 'line', line: LINE, saves: SAVES, ...content }} locale="en-US" onOpen={open} onBack={back} {...more} />));
const $ = <E extends HTMLElement = HTMLElement>(query: string) => host.querySelector<E>(query);
const all = <E extends HTMLElement = HTMLElement>(query: string) => [...host.querySelectorAll<E>(query)];
const key = (node: Element, name: string) => act(async () => { node.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })); });
const source = (file: string) => readFileSync(resolve(process.cwd(), 'src', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('what it came from, then what WAKA made of it, then one question', () => {
  it('stands in that order, with no box round any of it', async () => {
    const run = vi.fn();
    await draw({ ask: { label: 'What would I keep?', run } });
    expect(all('.waka-over--line > *').map(node => node.className.split(' ')[0])).toEqual(['waka-line-title', 'waka-line-body', 'waka-line-asks', 'chat-bar']);
    expect(all('.waka-line-column > *').map(node => node.className)).toEqual(['waka-line-froms', 'waka-line-stem', 'waka-line-said']);
    expect(all('.waka-line-from').map(node => node.dataset.groundSave)).toEqual(['a', 'b', 'c']);
    expect(all('.waka-line-light'), 'one light between each two').toHaveLength(2);
    expect($('.waka-ground-save, .waka-line-save'), 'a card').toBeNull();
    await act(async () => $<HTMLButtonElement>('.waka-line-ask')!.click());
    expect(run).toHaveBeenCalledOnce();
  });

  it('each is a press that opens that one, says its day, and a picture is its picture', async () => {
    await draw();
    const [first, picture] = all<HTMLButtonElement>('.waka-line-from');
    expect(first!.querySelector('.waka-line-day')?.textContent).toBe('Mar 2, 2020');
    expect(picture!.querySelector('.waka-saved-photo')).not.toBeNull();
    expect(picture!.querySelector('.sr-only')?.textContent).toBe('A photo');
    await act(async () => all<HTMLButtonElement>('.waka-line-from')[2]!.click());
    expect(open.mock.calls).toEqual([['c']]);
  });

  it('words with no inspiration of their own are shown, and are not a door', async () => {
    await draw({ saves: [{ id: 'words:x', words: 'Said long ago', savedAt: '2020-03-02T09:00:00Z' }] });
    const one = $<HTMLButtonElement>('.waka-line-from')!;
    expect(one.disabled).toBe(true); expect(one.querySelector('.waka-line-day svg'), 'it says it opens').toBeNull();
  });

  /* LIT IS LIGHT, AND ONLY WHERE THE WORDS REALLY STAND (founder law: light is the only meaning channel; 2026-12-27) */
  it('lights the words they share, exactly where they stand, and nothing else', async () => {
    await draw({ saves: [SAVES[0]!, SAVES[2]!,
      /* shown words differ from the string the spans were made for: nothing is lit, never a near word */
      { id: 'd', words: 'Only a first line is shown here', lit: [{ start: 31, end: 39, text: 'evenings' }, { start: 0, end: 4, text: 'only' }] },
      { id: 'e', words: 'A quiet street' }] });
    const words = (id: string) => $(`[data-ground-save="${id}"] .jar-char-bubble-close-to-words`)!;
    expect(all('.waka-lit').map(mark => mark.textContent)).toEqual(['evenings', 'evenings']);
    expect([words('a').textContent, words('a').dataset.lit]).toEqual([A, '']);
    expect(words('d').querySelector('.waka-lit'), 'a span was lit where its words do not stand').toBeNull();
    expect([words('d').dataset.lit, words('e').dataset.lit], 'one with nothing lit was dimmed').toEqual([undefined, undefined]);
    expect(host.textContent, 'a numeral or a label rides with the light').not.toMatch(/\d+ (shared|words)|shared|in common/i);
  });

  it('lights by ink alone, and what is read scrolls between the title and the question', () => {
    const css = source('styles/claims.css');
    const one = (selector: string) => { const at = css.indexOf(`\n${selector} {`); expect(at, `no rule for ${selector}`).toBeGreaterThan(-1); return css.slice(at, css.indexOf('}', at)); };
    expect(one('.waka-lit')).toContain('background: none'); expect(one('.waka-line-from .waka-lit')).toContain('color: var(--ink)');
    for (const rule of [one('.waka-lit'), one('.waka-line-from .waka-lit')]) expect(rule, 'the lit words carry more than light').not.toMatch(/underline|text-decoration|border|font-weight|font-size|box-shadow|outline/);
    expect(one('.waka-line-body')).toMatch(/flex: 1 1 auto; min-height: 0;[^}]*overflow-y: auto/);
    for (const still of ['.waka-line-title', '.waka-line-asks']) expect(one(still), `${still} can stand over the words`).toContain('flex: none');
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.waka-over--line\[data-arrives\] :is\([^)]*waka-line-light[^)]*\) \{ animation: none; \} \}/);
  });

  it('comes in its light once, when it was opened, not when it is come back to', async () => {
    await draw({}, { arrives: true }); expect($('.waka-over--line')!.dataset.arrives).toBe('');
    await act(async () => root.unmount()); root = createRoot(host);
    await draw(); expect($('.waka-over--line')!.dataset.arrives).toBeUndefined();
  });

  it('waits in three lights while the line it names is still being read', async () => {
    await draw(null);
    expect($('[role="status"] .chat-thinking-dots')!.children).toHaveLength(3);
    expect($('.waka-line-asks')).toBeNull(); expect($('.waka-back'), 'no way out while it waits').not.toBeNull();
  });

  it('leaves by its one way back, and by Escape', async () => {
    await draw();
    await act(async () => $<HTMLButtonElement>('.waka-back')!.click());
    await key($('.waka-over--line')!, 'Escape');
    expect(back).toHaveBeenCalledTimes(2);
  });

  it('lets go of the question while a chat is being opened', async () => {
    await draw({ ask: { label: 'What would I keep?', run: vi.fn() } }, { asking: true });
    expect($<HTMLButtonElement>('.waka-line-ask')!.disabled).toBe(true);
  });
});

describe('what can be done with it is behind the ⋯', () => {
  const details = { profileId: 'p', onMutation: () => () => undefined, onUpdated: () => undefined };
  const menu = async () => { await act(async () => $<HTMLButtonElement>('.waka-line-more > button')!.click()); return all<HTMLButtonElement>('[role="menuitem"]'); };

  it('has no ⋯ when there is nothing behind it', async () => { await draw(); expect($('.waka-line-more')).toBeNull(); });

  it('puts "Not quite" first, then Edit, then the rest, and does the one pressed', async () => {
    const share = vi.fn();
    await draw({ edit: details, acts: [{ icon: 'bubble', label: 'Not quite', run: vi.fn() }, { icon: 'share', label: 'Share', run: share }] });
    expect((await menu()).map(row => row.textContent)).toEqual(['Not quite', 'Edit', 'Share']);
    await act(async () => all<HTMLButtonElement>('[role="menuitem"]')[2]!.click());
    expect(share).toHaveBeenCalledOnce(); expect($('[role="menu"]')).toBeNull();
    await menu();
    await key($('[role="menuitem"]')!, 'Escape');
    expect([$('[role="menu"]'), back.mock.calls.length], 'Escape left the page with the menu').toEqual([null, 0]);
  });

  it('opens Edit on the quiet page already editing, closes by Escape, and returns focus', async () => {
    await draw({ edit: details });
    await menu();
    await act(async () => all<HTMLButtonElement>('[role="menuitem"]')[0]!.click());
    const dialog = document.querySelector<HTMLElement>('.waka-reading-full[role="dialog"]')!;
    await vi.waitFor(() => expect(dialog.querySelector('textarea')?.value).toBe(LINE));
    expect(dialog.querySelector('.waka-surface-back')?.textContent).toBe('Back');
    await key(dialog, 'Escape');
    expect(document.querySelector('.waka-reading-full')).toBeNull();
    expect(back, 'it closed the page under it too').not.toHaveBeenCalled();
    expect(document.activeElement, 'focus fell to the page body').not.toBe(document.body);
  });
});

/* "top of mind는 확실히 질문이 아닌 top of mind가 있어야하고, 그 뒤에는 이런저런 thought
   provoking questions and claims 있으면 좋을 듯." (founder, 2026-12-28) */
describe('what home says first, and what comes after', () => {
  const entry = (id: string, body: string, sortOrder: number, pinned = false) => ({ id, body, sortOrder, pinned }) as Entry;
  const ASKS = entry('asks', 'What if the hours were never it?', 0), STATES = entry('states', 'You keep the last hour for yourself.', 1), CLAIMS = entry('claims', 'Maybe the quiet is the work.', 2), MORE = entry('more', 'Who else keeps one?', 3);
  const ids = (rows: Entry[] | null) => { const { first, behind } = homeLines(rows); return [first?.id ?? null, behind.map(row => row.id)]; };

  it('is what is stated, though a question was written before it; the others follow in their own order, two at most', () => {
    expect(ids([ASKS, STATES])).toEqual(['states', ['asks']]);
    expect(ids([MORE, CLAIMS, STATES, ASKS])).toEqual(['states', ['asks', 'claims']]);
  });
  it('a pinned statement is first; a pinned question is not', () => {
    expect(ids([STATES, { ...CLAIMS, pinned: true }])[0]).toBe('claims');
    expect(ids([STATES, { ...ASKS, pinned: true }])).toEqual(['states', ['asks']]);
  });
  it('never says the same words twice, and has nothing to say of nothing', () => {
    expect(ids([STATES, { ...STATES, id: 'again', body: 'You keep the last hour for yourself' }])).toEqual(['states', []]);
    expect(ids(null)).toEqual([null, []]);
  });
  it('with only questions, one still leads, and has no Top of Mind over it', () => {
    expect(ids([ASKS, MORE])).toEqual(['asks', ['more']]);
    expect(source('pages/Home.tsx')).toMatch(/asksOrOffers\(shownLead\.body\) \? null : <span className="jar-char-bubble-of">\{say\(.worldTopOfMind.\)\}/);
  });
});
