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
      why={[{ id: 'a', preview: 'x' }]} onWhy={onWhy} onShare={share} chatLabel="What would I keep?" onChat={chat} details={details} />));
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
    expect(acts.map(b => b.textContent || b.getAttribute('aria-label'))).toEqual(['Why?', 'What would I keep?']);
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
    await act(async () => root.render(<ReadingBubbleText text="You keep returning to small rituals." locale="en-US" why={why} onWhy={onWhy} chatLabel="What would I keep?" onChat={chat} />));
    const acts = () => [...host.querySelectorAll<HTMLButtonElement>('.jar-char-bubble-acts button')];
    expect(acts().map(button => button.textContent)).toEqual(['Why?', 'What would I keep?']);
    await act(async () => acts()[0]!.click());
    expect(onWhy).toHaveBeenCalledOnce();
    expect(host.textContent, 'the bubble folded into a list').toContain('You keep returning to small rituals.');
  } finally { await act(async () => root.unmount()); host.remove(); }
});

/* ═══ THE SENTENCE ALONE; A PRESS OPENS ITS SAVES (founder, 2026-12-27:
   "I feel like showing these preview of the inspirations make it more
   confusing… now two things to read", and of the row of tiles under the
   line: "didnt we decide this is too noisy") ═══
   REWRITTEN 2026-12-27 for that ruling. These tests pinned the ruling of
   2026-12-26 ("this current top of mind feels so complex and not wow": the
   saves stand under the sentence at rest, clamped to two lines, and a press
   shows them whole in the middle of the screen). What they pin now: at rest
   the sentence stands alone; a press on it opens its saves in place, whole,
   with the shared words lit; a press again, a press outside the bubble, or
   Escape puts them away. The tests above still hold for what did not change
   (the acts row, the long press, Edit). */
const GROUNDS = [
  { id: 'a', words: 'I want evenings where nobody needs me after six', lit: [{ start: 7, end: 15, text: 'evenings' }] },
  { id: 'b', words: '', photoId: 'photo-1' },
  { id: 'c', words: 'The founders who gave up their evenings to answer at 2am', lit: [{ start: 31, end: 39, text: 'evenings' }] },
];
const press = async (node: Element) => act(async () => {
  node.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }));
  node.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 5, clientY: 5 }));
  node.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 5, clientY: 5 }));
});
/** The bubble as home draws it: the body is what "outside" is measured from. */
const inBubble = () => { const host = document.createElement('div'); host.className = 'jar-char-bubble-body'; document.body.append(host); return host; };
const SENTENCE = 'You ask for evenings nobody can touch.';
it('at rest the sentence stands alone over its one act: no saves are drawn until it is pressed', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = inBubble(), root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text={SENTENCE} locale="en-US" grounds={GROUNDS} onOpenGround={() => undefined} chatLabel="What would I keep?" onChat={() => undefined} />));
    expect([...host.children].map(child => child.className.split(' ')[0])).toEqual(['waka-reading-preview', 'jar-char-bubble-acts']);
    expect(host.querySelector('.waka-ground-save, .waka-ground-saves'), 'a save was drawn under the sentence at rest').toBeNull();
    expect(document.querySelector('.waka-reading-whole')).toBeNull();
    const sentence = host.querySelector<HTMLElement>('.jar-char-bubble-reading')!;
    expect(sentence.textContent).toBe(SENTENCE);
    /* the sentence is the control, named by its own words; nothing new is drawn to say so */
    expect([sentence.getAttribute('role'), sentence.getAttribute('aria-expanded'), sentence.getAttribute('aria-label'), sentence.tabIndex]).toEqual(['button', 'false', null, 0]);
    expect(host.querySelectorAll('button, svg').length, 'a control was added for opening the saves').toBe(1);
    expect(host.textContent).not.toMatch(/based on|from your/i);
    expect([...host.querySelectorAll('.jar-char-bubble-acts button')].map(b => b.textContent)).toEqual(['What would I keep?']);
  } finally { await act(async () => root.unmount()); host.remove(); }
});
it('a press on the sentence opens its saves in place, whole, between the words and the act; a press again puts them away', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const open = vi.fn(), host = inBubble(), root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text={SENTENCE} locale="en-US" grounds={GROUNDS} onOpenGround={open} chatLabel="What would I keep?" onChat={() => undefined} />));
    const sentence = host.querySelector<HTMLElement>('.jar-char-bubble-reading')!;
    /* the lift alone opens nothing: a scroll or a hold is not a press */
    await act(async () => {
      sentence.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }));
      sentence.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 5, clientY: 5 }));
    });
    expect(host.querySelector('.waka-ground-save')).toBeNull();
    await act(async () => sentence.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect([...host.children].map(child => child.className.split(' ')[0])).toEqual(['waka-reading-preview', 'waka-ground-saves', 'jar-char-bubble-acts']);
    expect(sentence.getAttribute('aria-expanded')).toBe('true');
    /* in place: not the surface in the middle of the screen */
    expect(document.querySelector('.waka-reading-whole')).toBeNull();
    const cards = [...host.querySelectorAll<HTMLButtonElement>('.waka-ground-save')];
    expect(cards.map(card => card.dataset.groundSave)).toEqual(['a', 'b', 'c']);
    /* the existing tile, each save in full (the row that does not clamp) */
    expect(cards.every(card => card.classList.contains('jar-char-bubble-close-to'))).toBe(true);
    expect(host.querySelector('.waka-ground-saves')!.classList.contains('waka-ground-saves--whole')).toBe(true);
    expect(cards[0]!.textContent).toBe(GROUNDS[0]!.words);
    /* a picture with no words shows as its picture, named only for a screen reader */
    expect(cards[1]!.querySelector('.waka-saved-photo')).not.toBeNull();
    expect(cards[1]!.querySelector('.sr-only')?.textContent).toBe('A photo');
    /* a save opens that save, and only that */
    await act(async () => cards[2]!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })));
    await act(async () => cards[2]!.click());
    expect(open.mock.calls).toEqual([['c']]);
    expect(document.querySelector('.waka-action-sheet')).toBeNull();
    await press(sentence);
    expect(host.querySelector('.waka-ground-save'), 'a second press left the saves open').toBeNull();
    expect(sentence.getAttribute('aria-expanded')).toBe('false');
  } finally { await act(async () => root.unmount()); host.remove(); }
});
it('Escape, a press outside the bubble, and a key on the sentence: each does what a press does', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = inBubble(), root = createRoot(host);
  const isOpen = () => host.querySelector('.waka-ground-save') !== null;
  try {
    await act(async () => root.render(<ReadingBubbleText text={SENTENCE} locale="en-US" grounds={GROUNDS} onOpenGround={() => undefined} chatLabel="What would I keep?" onChat={() => undefined} />));
    const sentence = host.querySelector<HTMLElement>('.jar-char-bubble-reading')!;
    await act(async () => sentence.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })));
    expect(isOpen(), 'Enter did not open the saves').toBe(true);
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(isOpen(), 'Escape left them open').toBe(false);
    await act(async () => sentence.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })));
    expect(isOpen(), 'Space did not open the saves').toBe(true);
    /* a press inside the bubble (its act row) is not "elsewhere" */
    await act(async () => host.querySelector('.jar-char-bubble-acts')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })));
    expect(isOpen()).toBe(true);
    await act(async () => document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })));
    expect(isOpen(), 'a press elsewhere left them open').toBe(false);
  } finally { await act(async () => root.unmount()); host.remove(); }
});
it('a new sentence starts shut: nothing opens that the person did not open', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = inBubble(), root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text={SENTENCE} locale="en-US" grounds={GROUNDS} />));
    await press(host.querySelector('.jar-char-bubble-reading')!);
    expect(host.querySelector('.waka-ground-save')).not.toBeNull();
    await act(async () => root.render(<ReadingBubbleText text="Another sentence entirely." locale="en-US" grounds={GROUNDS} />));
    expect(host.querySelector('.waka-ground-save'), 'the new line arrived with its saves open').toBeNull();
  } finally { await act(async () => root.unmount()); host.remove(); }
});
it('shows the sentence alone with no saves behind it, and it is not a control', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = inBubble(), root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text={SENTENCE} locale="en-US" grounds={[]} onOpenGround={() => undefined} />));
    const sentence = host.querySelector<HTMLElement>('.jar-char-bubble-reading')!;
    expect(sentence.textContent).toBe(SENTENCE);
    expect([sentence.getAttribute('role'), sentence.getAttribute('aria-expanded'), sentence.dataset.opens]).toEqual(['region', null, undefined]);
    await press(sentence);
    expect(host.querySelector('.waka-ground-saves')).toBeNull();
    expect(document.querySelector('.waka-reading-whole')).toBeNull();
    expect(host.querySelector('.jar-char-bubble-acts')).toBeNull();
  } finally { await act(async () => root.unmount()); host.remove(); }
});

/* ═══ LIT IS LIGHT, AND ONLY WHERE THE WORDS REALLY STAND (founder law:
   light is the only meaning channel; ruling of 2026-12-27) ═══ */
it('lights the words the saves share, exactly where they stand, and nothing else', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = inBubble(), root = createRoot(host);
  const grounds = [GROUNDS[0]!, GROUNDS[2]!,
    /* shown words differ from the string the spans were made for: nothing is lit, never a near word */
    { id: 'd', words: 'Only a first line is shown here', lit: [{ start: 31, end: 39, text: 'evenings' }, { start: 0, end: 4, text: 'only' }] },
    { id: 'e', words: 'A quiet street' }];
  try {
    await act(async () => root.render(<ReadingBubbleText text={SENTENCE} locale="en-US" grounds={grounds} />));
    await press(host.querySelector('.jar-char-bubble-reading')!);
    const words = (id: string) => host.querySelector<HTMLElement>(`[data-ground-save="${id}"] .jar-char-bubble-close-to-words`)!;
    expect([...host.querySelectorAll('.waka-lit')].map(mark => mark.textContent)).toEqual(['evenings', 'evenings']);
    /* the text is unchanged by the lighting */
    expect(words('a').textContent).toBe(GROUNDS[0]!.words);
    expect(words('a').dataset.lit).toBe('');
    expect(words('d').querySelector('.waka-lit'), 'a span was lit where its words do not stand').toBeNull();
    expect([words('d').dataset.lit, words('e').dataset.lit], 'a save with nothing lit was dimmed').toEqual([undefined, undefined]);
    /* no numeral, no chip, no label rides with the light */
    expect(host.querySelector('.waka-ground-saves')!.textContent).not.toMatch(/\d+ (shared|words)|shared|in common/i);
  } finally { await act(async () => root.unmount()); host.remove(); }
});
const sheet = async () => {
  const { readFileSync } = await import('node:fs'); const { dirname, resolve } = await import('node:path'); const { fileURLToPath } = await import('node:url');
  return readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/claims.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
};
it('lights by ink alone: no underline, no fill, no weight, no border, no new size', async () => {
  const css = await sheet();
  const lit = css.match(/\.waka-lit \{([^}]*)\}/)?.[1] ?? '';
  expect(lit).toMatch(/color: var\(--waka-on-light\)/);
  expect(lit).toMatch(/background: none/);
  expect(lit, 'the lit words carry more than light').not.toMatch(/underline|text-decoration|border|font-weight|font-size|box-shadow|outline/);
  /* the save steps back; the lit words keep the full ink */
  expect(css).toMatch(/\.jar-char-bubble-close-to-words\[data-lit\] \{ color: color-mix\(in srgb, var\(--waka-on-light\) \d+%, transparent\); \}/);
  /* the pressable sentence gets no new shape either: a pointer, and its own ink answering */
  const opens = [...css.matchAll(/\.jar-char-bubble-reading\[data-opens\][^{]*\{([^}]*)\}/g)].map(rule => rule[1]).join(' ');
  expect(opens).toMatch(/cursor: pointer/);
  expect(opens, 'the sentence was dressed as a button').not.toMatch(/underline|text-decoration|background|border:|font-size|font-weight|content:/);
});
it('clamps a save to two lines where saves stand in a row, the same for every language; opened under the sentence each is whole and never widens the bubble', async () => {
  const css = await sheet();
  expect(css).toMatch(/\.waka-ground-save > \.jar-char-bubble-close-to-words \{\s*display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2;/);
  expect(css).toMatch(/\.waka-ground-saves > \.waka-ground-save \{[^}]*height: calc\(var\(--t-ui\) \* var\(--bubble-lh\) \* 2 \+ var\(--sp-8\) \* 2\);/);
  expect(css, 'a language got its own clamp').not.toMatch(/:lang\([^)]*\)[^{]*waka-ground-save/);
  /* whole: no clamp, as tall as the words */
  expect(css).toMatch(/\.waka-ground-saves--whole > \.waka-ground-save > \.jar-char-bubble-close-to-words \{ display: block; -webkit-line-clamp: none; line-clamp: none;/);
  /* opened in place they take the bubble's width and add none, so the sentence keeps its lines (the world moves only as far as the press asked) */
  expect(css).toMatch(/\.jar-char-bubble \.waka-ground-saves--whole \{ width: 0; min-width: 100%;/);
  /* the whole bubble has a fill outside the world, and is never taller than the screen */
  expect(css).toMatch(/\.waka-reading-whole \{ --jar-deep: var\(--moon-ground\); grid-template-rows: minmax\(0, 1fr\);/);
});

/* ═══ A LONG LINE WITH NO SAVES STILL OPENS WHOLE (founder, 2026-12-26:
   "clicking on speech bubble should reveal whole thing"; law: "fading never
   deletes") ═══ REWRITTEN 2026-12-27 (founder: "now two things to read"):
   the whole no longer carries saves, because a line with saves opens them
   in place instead. jsdom lays nothing out, so "runs on below" is given to
   it: the sentence is asked whether it runs past its box. */
const cutWhere = (long: (node: Element) => boolean) => {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) { return long(this) ? 90 : 36; });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return 36; });
};
it('a press on a sentence that runs on below, with no saves, shows it whole with its act; a press anywhere puts it back', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  cutWhere(node => node.classList.contains('jar-char-bubble-reading'));
  const chat = vi.fn(), host = inBubble(), root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text={SENTENCE} locale="en-US" chatLabel="What would I keep?" onChat={chat} />));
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
    expect(whole.querySelector('.waka-reading-whole-words')?.textContent).toBe(SENTENCE);
    expect(whole.querySelector('.waka-ground-saves')).toBeNull();
    expect([...whole.querySelectorAll('.jar-char-bubble-acts button')].map(b => b.textContent)).toEqual(['What would I keep?']);
    await act(async () => document.querySelector<HTMLElement>('.waka-reading-whole')!.click());
    expect(document.querySelector('.waka-reading-whole')).toBeNull();
    /* Enter on the sentence does what a press does */
    await act(async () => sentence.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })));
    expect(document.querySelector('.waka-reading-whole')).not.toBeNull();
    await act(async () => document.querySelector<HTMLElement>('.waka-reading-whole')!.click());
  } finally { await act(async () => root.unmount()); host.remove(); }
});
it('a press shows nothing more when nothing is cut and no saves stand behind the line', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  cutWhere(() => false);
  const host = inBubble(), root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text={SENTENCE} locale="en-US" />));
    await press(host.querySelector('.jar-char-bubble-reading')!);
    expect(document.querySelector('.waka-reading-whole')).toBeNull();
    expect(host.querySelector('.waka-ground-saves')).toBeNull();
  } finally { await act(async () => root.unmount()); host.remove(); }
});
