// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `components/ReadingDetails` reads the entry from
 * the API; here it is a stand-in that shows its words in a field, because this file tests the bubble, not the edit flow. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { ReadingBubbleText } from '../src/components/ReadingBubbleText';

vi.mock('../src/components/ReadingDetails', () => ({
  default: ({ text }: { text: string }) => <textarea readOnly value={text} />,
}));

afterEach(() => vi.restoreAllMocks());
const details = { profileId: 'p', onMutation: () => () => undefined, onUpdated: () => undefined };
it('shows the whole read with nothing to open, and its acts in one row', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const share = vi.fn(), chat = vi.fn(), onWhy = vi.fn(), host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text="A long reading that the bubble holds whole." locale="en-US"
      why={[{ id: 'a', preview: 'x' }]} onWhy={onWhy} onShare={share} onChat={chat} details={details} />));
    /* NO "READ IN FULL": the sentence is plain words, not a door. */
    expect(host.querySelector('.waka-reading-preview button')).toBeNull();
    const read = host.querySelector<HTMLElement>('.jar-char-bubble-reading')!;
    expect(read.textContent).toBe('A long reading that the bubble holds whole.');
    /* A long read scrolls in the bubble, so a keyboard can reach it. */
    expect(read.tabIndex).toBe(0);
    /* TWO ACTS ON THE BUBBLE (2026-11-26: "so many action buttons in a
       small space"); Share and Edit come from a long press or right click on
       the words, as an action sheet. */
    const acts = [...host.querySelectorAll<HTMLButtonElement>('.jar-char-bubble-acts button')];
    expect(acts.map(b => b.textContent || b.getAttribute('aria-label'))).toEqual(['Why?', 'Chat about this']);
    await act(async () => read.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    const sheet = document.querySelector<HTMLElement>('.waka-action-sheet')!;
    expect([...sheet.querySelectorAll<HTMLButtonElement>('.waka-action-sheet-group button')].map(b => b.textContent)).toEqual(['Edit', 'Share']);
    await act(async () => [...sheet.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent === 'Share')!.click());
    expect(share).toHaveBeenCalledOnce();
    expect(document.querySelector('.waka-action-sheet'), 'the sheet stayed after its choice').toBeNull();
  } finally { await act(async () => root.unmount()); host.remove(); }
});
it('opens Edit on the quiet page already editing, closes by Escape, and returns focus', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text="Every word remains available." locale="en-US" details={details} />));
    const read = host.querySelector<HTMLElement>('.jar-char-bubble-reading')!;
    read.focus();
    await act(async () => read.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    await act(async () => [...document.querySelectorAll<HTMLButtonElement>('.waka-action-sheet button')].find(b => b.textContent === 'Edit')!.click());
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    await vi.waitFor(() => expect(dialog.querySelector('textarea')?.value).toBe('Every word remains available.'));
    expect(dialog.querySelector('.waka-surface-back')?.textContent).toBe('Back');
    await act(async () => dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement, 'focus fell to the page body').not.toBe(document.body);
  } finally { await act(async () => root.unmount()); host.remove(); }
});
it('offers no acts row when there is nothing to do', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text="Just words." locale="en-US" />));
    expect(host.querySelector('.jar-char-bubble-acts')).toBeNull();
    expect(host.querySelector('button')).toBeNull();
  } finally { await act(async () => root.unmount()); host.remove(); }
});

/* DESIGN F2: "Why?" turns the bubble over to the saves behind the read —
   "Because you saved these", each quoted — with Back and See all saves. */
/* WHY? OPENS A CHAT (founder, 2026-11-12): the bubble hands the press to
   Home, which opens WAKA's account of how the read was formed. */
it('hands Why? to Home rather than folding into a list', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const onWhy = vi.fn(), chat = vi.fn(), host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  const why = [{ id: 'a', preview: 'Small rituals hold a day together.' }];
  try {
    await act(async () => root.render(<ReadingBubbleText text="You keep returning to small rituals." locale="en-US" why={why} onWhy={onWhy} onChat={chat} />));
    const acts = () => [...host.querySelectorAll<HTMLButtonElement>('.jar-char-bubble-acts button')];
    expect(acts().map(button => button.textContent)).toEqual(['Why?', 'Chat about this']);
    await act(async () => acts()[0]!.click());
    expect(onWhy).toHaveBeenCalledOnce();
    expect(host.textContent, 'the bubble folded into a list').toContain('You keep returning to small rituals.');
  } finally { await act(async () => root.unmount()); host.remove(); }
});

/* ═══ ONE SENTENCE OVER THE SAVES (founder, 2026-12-26: "this current top of
   mind feels so complex and not wow") ═══ This REPLACES the 2026-11-12 ruling
   that the bubble holds the whole reading in words: the lead is one sentence
   and the saves it rests on stand under it. The tests above still hold for
   what did not change (the acts row, the long press, Edit); these pin what
   did. */
const GROUNDS = [
  { id: 'a', words: 'I want a job where nobody needs me after six' },
  { id: 'b', words: '', photoId: 'photo-1' },
  { id: 'c', words: 'the founders who answered at 2am were the ones I trusted' },
];
it('stands three saves under the sentence, between the words and the acts, with no label', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text="You ask for evenings nobody can touch." locale="en-US" grounds={GROUNDS} onOpenGround={() => undefined} onChat={() => undefined} />));
    expect([...host.children].map(child => child.className.split(' ')[0])).toEqual(['waka-reading-preview', 'waka-ground-saves', 'jar-char-bubble-acts']);
    const cards = [...host.querySelectorAll<HTMLButtonElement>('.waka-ground-save')];
    expect(cards).toHaveLength(3);
    /* the save card the bubble already had, not a new one */
    expect(cards.every(card => card.classList.contains('jar-char-bubble-close-to'))).toBe(true);
    expect(cards[0]!.textContent).toBe('I want a job where nobody needs me after six');
    /* a picture with no words shows as its picture, named only for a screen reader */
    expect(cards[1]!.querySelector('.waka-saved-photo')).not.toBeNull();
    expect(cards[1]!.querySelector('.sr-only')?.textContent).toBe('A photo');
    expect(host.textContent).not.toMatch(/based on|from your/i);
    expect([...host.querySelectorAll('.jar-char-bubble-acts button')].map(b => b.textContent)).toEqual(['Chat about this']);
  } finally { await act(async () => root.unmount()); host.remove(); }
});
it('shows the sentence alone with no saves under it', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text="You ask for evenings nobody can touch." locale="en-US" grounds={[]} onOpenGround={() => undefined} />));
    expect(host.querySelector('.waka-ground-saves')).toBeNull();
    expect(host.querySelector('.jar-char-bubble-reading')?.textContent).toBe('You ask for evenings nobody can touch.');
    expect(host.querySelector('.jar-char-bubble-acts')).toBeNull();
  } finally { await act(async () => root.unmount()); host.remove(); }
});
it('opens the save a card stands for when it is pressed', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const open = vi.fn(), host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text="You ask for evenings nobody can touch." locale="en-US" grounds={GROUNDS} onOpenGround={open} />));
    await act(async () => host.querySelector<HTMLButtonElement>('[data-ground-save="c"]')!.click());
    expect(open.mock.calls).toEqual([['c']]);
    /* a press on a card is not a press on the sentence: nothing else opened */
    expect(document.querySelector('.waka-reading-whole, .waka-action-sheet')).toBeNull();
  } finally { await act(async () => root.unmount()); host.remove(); }
});

/* ═══ TWO LINES A SAVE, AND A PRESS SHOWS EACH WHOLE (founder, 2026-12-26:
   "Every single text and design component must earn its place"; "clicking on
   speech bubble should reveal whole thing"; law: "fading never deletes") ═══
   jsdom lays nothing out, so "cut" is given to it: the row asks each save's
   words whether they run past their box, and here the long one says yes. */
const cutWhere = (long: (node: Element) => boolean) => {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) { return long(this) ? 90 : 36; });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return 36; });
};
const press = async (node: Element) => act(async () => {
  node.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }));
  node.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 5, clientY: 5 }));
  node.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 5, clientY: 5 }));
});
it('clamps a save to two lines in the stylesheet, the same for every language, and a tile is as tall as two lines', async () => {
  const { readFileSync } = await import('node:fs'); const { dirname, resolve } = await import('node:path'); const { fileURLToPath } = await import('node:url');
  const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/claims.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  expect(css).toMatch(/\.waka-ground-save > \.jar-char-bubble-close-to-words \{\s*display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2;/);
  expect(css).toMatch(/\.waka-ground-saves > \.waka-ground-save \{[^}]*height: calc\(var\(--t-ui\) \* var\(--bubble-lh\) \* 2 \+ var\(--sp-8\) \* 2\);/);
  expect(css, 'a language got its own clamp').not.toMatch(/:lang\([^)]*\)[^{]*waka-ground-save/);
  /* whole: no clamp, as tall as the words */
  expect(css).toMatch(/\.waka-ground-saves--whole > \.waka-ground-save > \.jar-char-bubble-close-to-words \{ display: block; -webkit-line-clamp: none; line-clamp: none;/);
  /* the whole bubble has a fill outside the world, and is never taller than the screen */
  expect(css).toMatch(/\.waka-reading-whole \{ --jar-deep: var\(--moon-ground\); grid-template-rows: minmax\(0, 1fr\);/);
});
it('a press on the sentence shows every save whole when one is cut, and a save there still opens', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  cutWhere(node => node.classList.contains('jar-char-bubble-close-to-words') && node.textContent!.length > 50);
  const open = vi.fn(), chat = vi.fn(), host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text="You ask for evenings nobody can touch." locale="en-US" grounds={GROUNDS} onOpenGround={open} onChat={chat} />));
    const sentence = host.querySelector('.jar-char-bubble-reading')!;
    /* the lift alone opens nothing: opened then, the tap's own click landed on the whole and closed it (a phone, 2026-12-26) */
    await act(async () => {
      sentence.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }));
      sentence.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 5, clientY: 5 }));
    });
    expect(document.querySelector('.waka-reading-whole')).toBeNull();
    await act(async () => sentence.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    const whole = document.querySelector('.waka-reading-whole')!;
    expect(whole, 'the press showed nothing').not.toBeNull();
    expect(whole.querySelector('.waka-reading-whole-words')?.textContent).toBe('You ask for evenings nobody can touch.');
    /* the same saves, in the same order, each in full, in the row that does not clamp */
    expect(whole.querySelector('.waka-ground-saves')!.classList.contains('waka-ground-saves--whole')).toBe(true);
    expect([...whole.querySelectorAll<HTMLElement>('.waka-ground-save')].map(card => card.dataset.groundSave)).toEqual(['a', 'b', 'c']);
    expect(whole.querySelector('[data-ground-save="c"]')!.textContent).toBe(GROUNDS[2]!.words);
    expect([...whole.querySelectorAll('.jar-char-bubble-acts button')].map(b => b.textContent)).toEqual(['Chat about this']);
    /* a save there opens that save, and the whole is put back */
    await act(async () => whole.querySelector<HTMLButtonElement>('[data-ground-save="c"]')!.click());
    expect(open.mock.calls).toEqual([['c']]);
    expect(document.querySelector('.waka-reading-whole')).toBeNull();
    /* Enter on the sentence does what a press does; a press anywhere puts it back */
    await act(async () => sentence.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })));
    expect(document.querySelector('.waka-reading-whole')).not.toBeNull();
    await act(async () => document.querySelector<HTMLElement>('.waka-reading-whole')!.click());
    expect(document.querySelector('.waka-reading-whole')).toBeNull();
  } finally { await act(async () => root.unmount()); host.remove(); }
});
it('a press shows nothing more when nothing is cut, and a press on a save in the bubble is only that save', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  cutWhere(() => false);
  const open = vi.fn(), host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text="You ask for evenings nobody can touch." locale="en-US" grounds={GROUNDS} onOpenGround={open} />));
    await press(host.querySelector('.jar-char-bubble-reading')!);
    expect(document.querySelector('.waka-reading-whole')).toBeNull();
    await press(host.querySelector('[data-ground-save="a"]')!);
    expect(open.mock.calls).toEqual([['a']]);
    expect(document.querySelector('.waka-reading-whole')).toBeNull();
  } finally { await act(async () => root.unmount()); host.remove(); }
});
