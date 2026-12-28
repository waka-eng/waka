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
  const share = vi.fn(), chat = vi.fn(), onWhy = vi.fn(), host = inBubble();
  const root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text="A long reading that the bubble holds whole." locale="en-US"
      why={[{ id: 'a', preview: 'x' }]} onWhy={onWhy} onShare={share} chatLabel="What would I keep?" onChat={chat} details={details} />));
    /* NO "READ IN FULL": the sentence is plain words, not a door. */
    expect(host.querySelector('.waka-reading-preview button')).toBeNull();
    const read = host.querySelector<HTMLElement>('.jar-char-bubble-reading')!;
    expect(read.textContent).toBe('A long reading that the bubble holds whole.');
    /* TWO ACTS ON THE BUBBLE (2026-11-26: "so many action buttons in a
       small space"); Share and Edit come from a long press or right click on
       the words, as an action sheet. */
    const acts = [...host.querySelectorAll<HTMLButtonElement>('.jar-char-bubble-acts button')];
    expect(acts.map(b => b.textContent || b.getAttribute('aria-label'))).toEqual(['Why?', 'What would I keep?', 'More']);
    /* Edit and Share are rows of the ⋯ (2026-12-28; they were grey words in the opened bubble). */
    expect(host.querySelector('[role="menu"]')).toBeNull();
    await act(async () => host.querySelector<HTMLButtonElement>('.jar-char-bubble-more')!.click());
    const sheet = host.querySelector<HTMLElement>('[role="menu"]')!;
    expect([...sheet.querySelectorAll('button')].map(b => b.textContent)).toEqual(['Edit', 'Share']);
    await act(async () => [...sheet.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent === 'Share')!.click());
    expect(share).toHaveBeenCalledOnce();
  } finally { await act(async () => root.unmount()); host.remove(); }
});
it('opens Edit on the quiet page already editing, closes by Escape, and returns focus', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = inBubble();
  const root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text="Every word remains available." locale="en-US" details={details} />));
    await act(async () => host.querySelector<HTMLButtonElement>('.jar-char-bubble-more')!.click());
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(b => b.textContent === 'Edit')!.click());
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
  const host = inBubble();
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
  const onWhy = vi.fn(), chat = vi.fn(), host = inBubble();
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
   (the acts row, Edit).
   2026-12-28, of that bubble opened, twice: "so uglyyyy", "여전히 못생겼다고
   생각합니다만". The saves stand under the bubble, and one ⋯ at its foot holds
   them and what can be done with the line.
   2026-12-28, earlier ("speech bubble 누르면 이게 보이고 길게 누르면 이게 보인다는건 전혀
   유저가 모를 듯ㅋㅋ"): a chevron says it opens and is the control; the whole
   line, the saves and its words to press are in the one opened bubble. */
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
    expect(host.querySelector('.waka-line-save, .waka-line-saves'), 'a save was drawn under the sentence at rest').toBeNull();
    const sentence = host.querySelector<HTMLElement>('.jar-char-bubble-reading')!;
    expect(sentence.textContent).toBe(SENTENCE);
    /* one small sign that there is more, and it is the control */
    const more = host.querySelector<HTMLButtonElement>('.jar-char-bubble-more')!;
    expect([more.getAttribute('aria-expanded'), more.getAttribute('aria-label'), more.textContent]).toEqual(['false', 'Your inspirations', '']);
    expect(host.querySelectorAll('button').length).toBe(2);
    expect(host.textContent).not.toMatch(/based on|from your/i);
    expect([...host.querySelectorAll('.jar-char-bubble-acts button')].map(b => b.textContent)).toEqual(['What would I keep?', '']);
  } finally { await act(async () => root.unmount()); host.remove(); }
});
it('a press on the sentence shows the saves it came from under the bubble, whose own parts stay as they were; a press again puts them away', async () => {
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
    expect(host.querySelector('.waka-line-save')).toBeNull();
    await act(async () => sentence.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect([...host.children].map(child => child.className.split(' ')[0])).toEqual(['waka-reading-preview', 'jar-char-bubble-acts', 'waka-line-saves']);
    expect(host.querySelector('.jar-char-bubble-more')!.getAttribute('aria-expanded')).toBe('true');
    const cards = [...host.querySelectorAll<HTMLButtonElement>('.waka-line-save')];
    expect(cards.map(card => card.dataset.groundSave)).toEqual(['a', 'b', 'c']);
    expect(cards[0]!.textContent).toBe(GROUNDS[0]!.words);
    /* a picture with no words shows as its picture, named only for a screen reader */
    expect(cards[1]!.querySelector('.waka-saved-photo')).not.toBeNull();
    expect(cards[1]!.querySelector('.sr-only')?.textContent).toBe('A photo');
    /* a save opens that save, and only that */
    await act(async () => cards[2]!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })));
    await act(async () => cards[2]!.click());
    expect(open.mock.calls).toEqual([['c']]);
    await press(sentence);
    expect(host.querySelector('.waka-line-save'), 'a second press left the saves open').toBeNull();
    expect(host.querySelector('.jar-char-bubble-more')!.getAttribute('aria-expanded')).toBe('false');
  } finally { await act(async () => root.unmount()); host.remove(); }
});
it('Escape, a press outside the bubble, and the ⋯: each does what a press does', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = inBubble(), root = createRoot(host);
  const isOpen = () => host.querySelector('.waka-line-save') !== null;
  try {
    await act(async () => root.render(<ReadingBubbleText text={SENTENCE} locale="en-US" grounds={GROUNDS} onOpenGround={() => undefined} chatLabel="What would I keep?" onChat={() => undefined} />));
    const more = host.querySelector<HTMLButtonElement>('.jar-char-bubble-more')!;
    await act(async () => more.click());
    expect(isOpen(), 'the ⋯ did not open the saves').toBe(true);
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(isOpen(), 'Escape left them open').toBe(false);
    await act(async () => more.click());
    expect(isOpen(), 'the ⋯ did not open them again').toBe(true);
    /* a right click opens the same thing, and nothing else */
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await act(async () => host.querySelector('.jar-char-bubble-reading')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    expect(isOpen()).toBe(true);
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
    expect(host.querySelector('.waka-line-save')).not.toBeNull();
    await act(async () => root.render(<ReadingBubbleText text="Another sentence entirely." locale="en-US" grounds={GROUNDS} />));
    expect(host.querySelector('.waka-line-save'), 'the new line arrived with its saves open').toBeNull();
  } finally { await act(async () => root.unmount()); host.remove(); }
});
it('shows the sentence alone with no saves behind it, and it is not a control', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = inBubble(), root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text={SENTENCE} locale="en-US" grounds={[]} onOpenGround={() => undefined} />));
    const sentence = host.querySelector<HTMLElement>('.jar-char-bubble-reading')!;
    expect(sentence.textContent).toBe(SENTENCE);
    expect([host.querySelector('.jar-char-bubble-more'), sentence.dataset.opens]).toEqual([null, undefined]);
    await press(sentence);
    expect(host.querySelector('.waka-line-saves')).toBeNull();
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
    expect(host.querySelector('.waka-line-saves')!.textContent).not.toMatch(/\d+ (shared|words)|shared|in common/i);
  } finally { await act(async () => root.unmount()); host.remove(); }
});
const sheet = async () => {
  const { readFileSync } = await import('node:fs'); const { dirname, resolve } = await import('node:path'); const { fileURLToPath } = await import('node:url');
  return readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/claims.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
};
it('lights by ink alone: no underline, no fill, no weight, no border, no new size', async () => {
  const css = await sheet();
  const lit = css.match(/\n\.waka-lit \{([^}]*)\}/)?.[1] ?? '';
  expect(lit).toMatch(/color: var\(--waka-on-light\)/);
  expect(lit).toMatch(/background: none/);
  expect(lit, 'the lit words carry more than light').not.toMatch(/underline|text-decoration|border|font-weight|font-size|box-shadow|outline/);
  expect(css, 'on the night, the night’s full ink').toMatch(/\.waka-line-save \.waka-lit \{ color: var\(--ink\); \}/);
  /* the save steps back; the lit words keep the full ink */
  expect(css).toMatch(/\.jar-char-bubble-close-to-words\[data-lit\] \{ color: color-mix\(in srgb, var\(--waka-on-light\) \d+%, transparent\); \}/);
});
it('clamps a save to two lines where saves stand in a row, the same for every language; one a card is about is whole and never widens it', async () => {
  const css = await sheet();
  expect(css).toMatch(/\.waka-ground-save > \.jar-char-bubble-close-to-words \{\s*display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2;/);
  expect(css).toMatch(/\.waka-ground-saves > \.waka-ground-save \{[^}]*height: calc\(var\(--t-ui\) \* var\(--bubble-lh\) \* 2 \+ var\(--sp-8\) \* 2\);/);
  expect(css, 'a language got its own clamp').not.toMatch(/:lang\([^)]*\)[^{]*waka-ground-save/);
  /* whole: no clamp, as tall as the words */
  expect(css).toMatch(/\.waka-ground-saves--whole > \.waka-ground-save > \.jar-char-bubble-close-to-words \{ display: block; -webkit-line-clamp: none; line-clamp: none;/);
  /* opened in place they take the bubble's width and add none, so the sentence keeps its lines (the world moves only as far as the press asked) */
  expect(css).toMatch(/\.jar-char-bubble \.waka-ground-saves--whole \{ width: 0; min-width: 100%;/);
  /* opened, the line has no cap; the saves are what gives way */
  expect(css).toMatch(/\.jar-char-bubble-reading\[data-whole\] \{ max-height: none; \}/);
  expect(css).toMatch(/\.waka-ground-saves--whole\.waka-ground-saves \{[^}]*flex-shrink: 9999;/);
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
it('a sentence cut at rest, with no saves, has the ⋯, opens whole in place, and closes', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  cutWhere(node => node.classList.contains('jar-char-bubble-reading') && !node.hasAttribute('data-whole'));
  const host = inBubble(), root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text={SENTENCE} locale="en-US" />));
    const sentence = host.querySelector<HTMLElement>('.jar-char-bubble-reading')!, more = () => host.querySelector<HTMLButtonElement>('.jar-char-bubble-more')!;
    expect(sentence.dataset.more).toBe('');expect(more().getAttribute('aria-expanded')).toBe('false');
    await press(sentence);
    expect([sentence.dataset.whole, sentence.dataset.more, more().getAttribute('aria-expanded')]).toEqual(['', undefined, 'true']);
    await act(async () => more().click());
    expect([sentence.dataset.whole, more().getAttribute('aria-expanded')]).toEqual([undefined, 'false']);
  } finally { await act(async () => root.unmount()); host.remove(); }
});
it('a press shows nothing more when nothing is cut and no saves stand behind the line', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  cutWhere(() => false);
  const host = inBubble(), root = createRoot(host);
  try {
    await act(async () => root.render(<ReadingBubbleText text={SENTENCE} locale="en-US" />));
    await press(host.querySelector('.jar-char-bubble-reading')!);
    expect(host.querySelector('.waka-line-saves')).toBeNull();
  } finally { await act(async () => root.unmount()); host.remove(); }
});

/* ═══ NOTHING IS BEHIND A LONG PRESS, A PULL OR A RIGHT CLICK ALONE (founder,
   2026-12-28) ═══ Every place that listens for one is named here with the
   visible way to the same thing. A new one fails until it has one. */
it('every long press, pull and right click opens something that has a visible way too', async () => {
  const { readFileSync, readdirSync } = await import('node:fs'); const { join, resolve, dirname } = await import('node:path'); const { fileURLToPath } = await import('node:url');
  const src = resolve(dirname(fileURLToPath(import.meta.url)), '../src');
  const VISIBLE: Record<string, string> = {
    'lib/use-line-open.ts': 'the ⋯ at the bubble’s foot (BubbleMore)',
    'components/ConversationsOverlay.tsx': 'the row’s ⋯, always drawn',
  };
  const listens = (readdirSync(src, { recursive: true }) as string[]).filter(file => /\.tsx?$/.test(file)
    && /contextmenu|onContextMenu|long-?press\(|setTimeout\([^\n]*(?:HOLD_MS|, 500\))/.test(readFileSync(join(src, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')) && file !== 'lib/pebble.ts');
  expect(listens.sort()).toEqual(Object.keys(VISIBLE).sort());
});
