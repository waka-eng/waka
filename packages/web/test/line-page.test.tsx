// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `fetchTopOfMind` in `lib/api/top-of-mind`, the read Edit makes, answers with the
 * line shown, because this file tests the page and not the network. The page, its field, its menu
 * and home's order of lines are real.
 * One test hands the page its picture addresses in place of the store that reads them, so a slow
 * and a failed picture can be made.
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
import { STANDS_MS } from '../src/lib/bubble-comes-along';
import type { Entry } from '../src/lib/data';
import { homeLines } from '../src/lib/home-lines';
import en from '../src/lib/i18n/messages/en-US.json';
import ko from '../src/lib/i18n/messages/ko-KR.json';
import { fromLit } from '../src/lib/lit-words';
import { askBeyond } from '../src/lib/same-thought';
import { inspirationPreview, shownPreview } from '../src/lib/inspiration-preview';
import { smallOf, ThumbnailProvider, ThumbnailStore } from '../src/lib/thumbnail-reads';

vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<object>(), fetchTopOfMind: vi.fn(async () => ({ entries: [{ id: 'e', body: LINE, dismissed: false, citedSignals: [] }] })) }));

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
const draw = (content: Partial<LineContent> | null = {}, more: { arrives?: boolean; asking?: boolean; from?: DOMRect } = {}) => act(async () => root.render(
  <LinePage content={content && { id: 'line', line: LINE, saves: SAVES, ...content }} locale="en-US" onOpen={open} onBack={back} {...more} />));
const $ = <E extends HTMLElement = HTMLElement>(query: string) => host.querySelector<E>(query);
const all = <E extends HTMLElement = HTMLElement>(query: string) => [...host.querySelectorAll<E>(query)];
const key = (node: Element, name: string) => act(async () => { node.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })); });
const source = (file: string) => readFileSync(resolve(process.cwd(), 'src', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('the thought, what it came from, then one question', () => {
  /* THE THOUGHT FIRST (founder, 2026-12-30: "lets explore better design for this as well"): it was last and in
     the type of what it came from. REPLACES "with no box round any of it": something saved is a filled card. */
  it('is WAKA\'s own bubble first, WAKA under it, then each of theirs as a card, then the question', async () => {
    const run = vi.fn();
    await draw({ of: 'Top of Mind', ask: { label: 'What would I keep?', run } });
    expect(all('.waka-over--line > *').map(node => node.className.split(' ')[0])).toEqual(['waka-line-page', 'waka-line-asks', 'chat-bar']);
    expect(all('.waka-line-page > *').map(node => node.className)).toEqual(['waka-line-says', 'waka-line-theirs']);
    expect($('.waka-line-says > .jar-char-bubble-body')!.textContent, 'the bubble of home, with what it is').toBe(`Top of Mind${LINE}`);
    expect($('.waka-line-bubble button'), 'the bubble it came from opens itself').toBeNull();
    expect($('.waka-line-bubble + .waka-line-waka .waka-companion')).not.toBeNull();
    expect(all('.waka-line-from').map(node => node.dataset.groundSave)).toEqual(['a', 'b', 'c']);
    await act(async () => $<HTMLButtonElement>('.waka-line-ask')!.click());
    expect(run).toHaveBeenCalledOnce();
    const card = /\n\.waka-line-theirs \.waka-line-from \{([^}]*)\}/.exec(source('styles/claims.css'))![1]!;
    expect(card).toContain('padding: var(--save-card-pad)'); expect(card).toContain('border-radius: var(--save-card-r)'); expect(card).toMatch(/background: color-mix\(in srgb, var\(--ink\) 8%/);
  });

  it('says the thought alone when there is nothing of theirs to show', async () => {
    await draw({ saves: [] }); expect($('.waka-line-said')?.textContent).toBe(LINE);
    expect($('.waka-line-theirs'), 'an empty half of the page').toBeNull(); expect($('.waka-line-page')!.dataset.alone).toBe('');
  });

  /* What they share is said only in the words its writer stored: nothing is made up here, and never a count. */
  it('one line says what they have in common, in place of the label; with none, or with one of theirs, the label stands', async () => {
    const common = 'Evenings somebody was reached in.';
    await draw({ common }); expect($('.waka-line-common')?.textContent).toBe(common); expect($('.waka-line-title'), 'two lines over the cards').toBeNull();
    for (const none of [{}, { common: null }, { common: '  ' }, { common, saves: SAVES.slice(0, 1) }]) { await draw(none); expect($('.waka-line-common')).toBeNull(); expect($('.waka-line-title')?.textContent).toBe('From these inspirations'); }
  });

  /* A picture's own words are for WAKA to read (founder, 2026-12-30); what the person wrote beside it is theirs. */
  it('a picture is a small square beside what it is, or beside words only where the person wrote them; a link is marked', async () => {
    await draw({ saves: [{ id: 'read', words: 'read off a screenshot', photoId: 'p-1' }, { id: 'own', words: 'mine', photoId: 'p-2', theirs: true }, { id: 'link', words: 'A page', kind: 'link' }] });
    const words = (id: string) => [...$(`[data-ground-save="${id}"] .waka-line-words`)!.children].filter(node => node.tagName === 'SPAN' && !node.classList.contains('sr-only')).map(node => node.textContent).join();
    expect([words('read'), words('own'), words('link')]).toEqual(['A photo', 'mine', 'A page']);
    expect($('[data-ground-save="read"] .sr-only')?.textContent, 'said to nobody').toBe(' read off a screenshot');
    expect($('[data-ground-save="link"] .waka-line-kind')).not.toBeNull();
    expect(source('styles/claims.css')).toMatch(/\.waka-line-from > \.waka-saved-photo\.waka-line-photo \{[^}]*width: var\(--sp-56\); height: var\(--sp-56\)/);
  });

  it('one too long for its card begins where what lights is, never cut before it nor inside a word', async () => {
    const long = `${'It rained all day and nobody came by. '.repeat(6)}Then the evenings began. After that it was quiet.`, at = long.indexOf('evenings');
    await draw({ saves: [...SAVES.slice(0, 2), { id: 'long', words: long, lit: [{ start: at, end: at + 8, text: 'evenings' }] }] });
    const said = $('[data-ground-save="long"] .waka-line-words')!;
    expect(said.textContent).toBe('… Then the evenings began. After that it was quiet.'); expect(said.querySelector('.waka-lit')?.textContent).toBe('evenings');
    /* with no sentence to begin at, it begins at a word, in either language */
    for (const [filler, word] of [['그날은 하루 종일 비가 와서 아무도 오지 않았고 ', '그물을'], ['it rained all day and nobody came by and ', 'net']] as const) {
      const words = `${filler.repeat(8)}${word} 쳤다`, start = words.lastIndexOf(word), out = fromLit(words, [{ start, end: start + word.length, text: word }], 90);
      expect(out.words.startsWith('… ')).toBe(true); expect(words[words.indexOf(out.words.slice(2)) - 1], 'it begins inside a word').toBe(' ');
      expect(out.words.slice(out.lit![0]!.start, out.lit![0]!.end)).toBe(word);
    }
  });

  /* MEASURED at 1728x993: beside it was 1,400px of night (founder, 2026-12-30). */
  it('with room beside it the question is under the thought, and theirs stand level with it', async () => {
    const was = window.matchMedia;
    window.matchMedia = ((query: string) => ({ matches: query.includes('min-width: 900px'), media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
    try { await draw({ ask: { label: 'What would I keep?', run: vi.fn() } }); } finally { window.matchMedia = was; }
    expect($('.waka-line-says > .waka-line-asks')).not.toBeNull(); expect(all('.waka-line-ask')).toHaveLength(1);
    expect(source('styles/claims.css')).toMatch(/grid-template-columns: minmax\(0, 360px\) minmax\(0, 480px\);[^}]*align-items: center/);
  });

  /* It went out on home and came in somewhere else: now it is the same bubble (`bubble-comes-along.ts`). */
  it('comes along from where home\'s bubble stood, once, with WAKA never gone from under it, and not for somebody who asked for stillness', async () => {
    const went: Keyframe[][] = [], proto = HTMLElement.prototype as unknown as { animate?: unknown }, had = proto.animate, at = { x: 33, y: 60, left: 33, top: 60, width: 324, height: 100, right: 357, bottom: 160 } as DOMRect;
    const from = { ...at, y: 170, top: 170, bottom: 270 } as DOMRect, rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(at);
    proto.animate = function (this: HTMLElement, frames: Keyframe[]) { if (this.matches('.waka-line-bubble, .waka-line-waka')) went.push(frames); return {} as Animation; };
    try {
      await draw({}, { arrives: true, from });
      expect(went.map(frames => frames.at(-1)!.transform)).toEqual(['none', 'none']); expect(went[0]![0]!.transform).toBe('translate(0px, 110px)');
      /* home's goes when the veil is in (`veil.ts`), which is when the bubble goes on: the page's is there before that */
      expect(went[1]!.find(frame => frame.opacity === 1)!.offset!, 'nobody under the bubble').toBeLessThan(went[0]![1]!.offset!);
      await draw({}, { arrives: true, from }); expect(went, 'it came twice').toHaveLength(2);
      await act(async () => root.unmount()); root = createRoot(host);
      await draw({}, { from }); expect(went, 'come back to, it moved').toHaveLength(2);
    } finally { proto.animate = had; rect.mockRestore(); }
    expect(source('lib/bubble-comes-along.ts')).toMatch(/if \(prefersStillness\(\) \|\|/);
    expect(source('styles/system.css'), 'the veil has another time than the bubble stands').toContain(`--veil-ms: ${STANDS_MS}ms;`);
  });

  /* The words over them wore the mark of a menu, and could not be pressed (2026-12-29). */
  it('the words over them have no mark that looks like a press', async () => {
    await draw();
    expect($('.waka-line-title')?.textContent).toBe('From these inspirations');
    expect($('.waka-line-title svg')).toBeNull();
  });

  it('each is a press that opens that one, says its day, and a picture is its picture', async () => {
    await draw();
    const [first, picture] = all<HTMLButtonElement>('.waka-line-from');
    expect(first!.querySelector('.waka-line-day')?.textContent).toBe('Mar 2, 2020');
    expect(picture!.querySelector('.waka-saved-photo')).not.toBeNull();
    expect(picture!.querySelector('.waka-line-what')?.textContent).toBe('A photo');
    await act(async () => all<HTMLButtonElement>('.waka-line-from')[2]!.click());
    expect(open.mock.calls).toEqual([['c']]);
  });

  it('words with no inspiration of their own are shown, and are not a door', async () => {
    await draw({ saves: [{ id: 'words:x', words: 'Said long ago', savedAt: '2020-03-02T09:00:00Z' }] });
    const one = $<HTMLButtonElement>('.waka-line-from')!;
    expect(one.disabled).toBe(true); expect(one.querySelector('.waka-line-opens'), 'it says it opens').toBeNull();
  });

  /* LIT IS LIGHT, AND ONLY WHERE THE WORDS REALLY STAND (founder law: light is the only meaning channel; 2026-12-27) */
  it('lights the words they share, exactly where they stand, and nothing else', async () => {
    await draw({ saves: [SAVES[0]!, SAVES[2]!,
      /* shown words differ from the string the spans were made for: nothing is lit, never a near word */
      { id: 'd', words: 'Only a first line is shown here', lit: [{ start: 31, end: 39, text: 'evenings' }, { start: 0, end: 4, text: 'only' }] },
      { id: 'e', words: 'A quiet street' }] });
    const words = (id: string) => $(`[data-ground-save="${id}"] .jar-char-bubble-close-to-words`)!;
    expect(all('.waka-lit').map(mark => mark.textContent)).toEqual(['evenings', 'evenings']);
    expect(words('a').textContent).toBe(A);
    expect(words('d').querySelector('.waka-lit'), 'a span was lit where its words do not stand').toBeNull();
    /* no row is dimmed beside another, so the one that shares nothing is never the bright one (2026-12-30; it was marked `data-lit` and dimmed) */
    expect(['a', 'd', 'e'].map(id => words(id).hasAttribute('data-lit')), 'a row was marked to be dimmed').toEqual([false, false, false]);
    expect(host.textContent, 'a numeral or a label rides with the light').not.toMatch(/\d+ (shared|words)|shared|in common/i);
    /* Words in two languages share no word to light: then none of them steps back. */
    expect($('.waka-line-froms')!.dataset.lights).toBe('');
    await draw({ saves: [{ id: 'd', words: 'A quiet street' }, { id: 'e', words: '조용한 골목' }] }); expect($('.waka-line-froms')!.dataset.lights, 'all of them went dim').toBeUndefined();
  });

  it('lights by ink alone, and the question never scrolls away under what is read', () => {
    const css = source('styles/claims.css');
    const one = (selector: string) => { const at = css.indexOf(`\n${selector} {`); expect(at, `no rule for ${selector}`).toBeGreaterThan(-1); return css.slice(at, css.indexOf('}', at)); };
    expect(one('.waka-lit')).toContain('background: none'); expect(one('.waka-lit')).toContain('color: var(--ink)');
    for (const rule of [one('.waka-lit'), one('.jar-char-bubble .waka-lit')]) expect(rule, 'the lit words carry more than light').not.toMatch(/underline|text-decoration|border|font-weight|font-size|box-shadow|outline/);
    expect(one('.waka-line-page')).toMatch(/flex: 0 1 auto; min-height: 0;[^}]*overflow-y: auto/);
    for (const still of ['.waka-line-title', '.waka-line-asks']) expect(one(still), `${still} can stand over the words`).toContain('flex: none');
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.waka-over--line :is\([^)]*waka-line-theirs[^)]*waka-lit[^)]*waka-line-said\) \{ animation: none; \} \}/);
  });

  /* Past thoughts and the first screens stand on these: rewriting this page took them away once (2026-12-30). */
  it('leaves the light, the line down and the day of a row to the pages that still draw them', () => {
    const css = source('styles/claims.css');
    expect(css).toMatch(/\n\.waka-line-light \{ flex: none;[^}]*radial-gradient/); expect(css).toMatch(/\n\.waka-line-stem \{ flex: none; width: 1px;/);
    /* The week opens this page outside home, where the bubble had no colours of its own. */
    expect(css, 'the bubble is dark on the dark').toMatch(/\n\.waka-line-page \{ --jar-live: var\(--moon-warm\); --jar-deep: var\(--moon-ground\); \}/);
    expect(css, 'an empty row stands where a day would').toMatch(/\.waka-line-from:not\(:has\(> \.waka-line-day\)\) \.waka-line-words \{ grid-area: 1 \/ 2; \}/);
    expect(css, 'a card\'s own layout reached every row').not.toMatch(/\n\.waka-line-from > \.waka-line-day \{/);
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

/* "다른 메모 옆에 놓기" (founder, 2026-12-29): this one stays, another comes. */
describe('another of theirs beside this one', () => {
  const [mine, other, third] = [{ ...SAVES[2]!, id: 'mine' }, SAVES[0]!, { ...SAVES[0]!, id: 'd', words: 'A lamp left on over evenings of nothing' }];
  const NEXT = 'What would I keep?';
  it('is the page\'s one row, and the next question is the first thing behind the ⋯', async () => {
    const ask = vi.fn(), beside = vi.fn();
    await draw({ saves: [other!, mine], ask: { label: NEXT, run: ask }, beside, acts: [{ first: true, label: 'Not quite', run: vi.fn() }] });
    expect(all('.waka-line-ask').map(node => node.textContent), 'two rows compete').toEqual(['Put another beside it']);
    await act(async () => $<HTMLButtonElement>('.waka-line-ask')!.click());
    expect([beside.mock.calls.length, ask.mock.calls.length]).toEqual([1, 0]);
    await act(async () => $<HTMLButtonElement>('.waka-line-more > button')!.click());
    expect(all('[role="menuitem"]').map(row => row.textContent)).toEqual([NEXT, 'Not quite']);
    await act(async () => all<HTMLButtonElement>('[role="menuitem"]')[0]!.click());
    expect(ask).toHaveBeenCalledOnce();
  });
  it('is not there with no other, and the question is the row', async () => {
    await draw({ saves: [other!, mine], ask: { label: NEXT, run: vi.fn() } });
    expect(all('.waka-line-ask').map(node => node.textContent)).toEqual([NEXT]);
    expect($('.waka-line-more'), 'the question is said twice').toBeNull();
  });
  it('the one that stays is the same one on the page, what came is told, and a second press never lands on what took its place', async () => {
    const ask = vi.fn(), page = (id: string, save: typeof mine, more: Partial<LineContent>) => ({ id, line: `line ${id}`, saves: [save, mine], ...more });
    await draw(page('one', other!, { ask: { label: NEXT, run: ask }, beside: vi.fn() }));
    const stays = $('[data-ground-save="mine"]');
    await act(async () => $<HTMLButtonElement>('.waka-line-ask')!.click());
    await draw(page('two', third!, { ask: { label: NEXT, run: ask } }));
    expect($('[data-ground-save="mine"]'), 'it was drawn again').toBe(stays);
    expect(all('.waka-line-from').map(node => node.dataset.groundSave)).toEqual(['d', 'mine']);
    expect($('.waka-over--line')!.dataset.turned).toBe('next');
    expect($('p[role="status"]')!.textContent).toBe(`${third!.words} line two`);
    await act(async () => $<HTMLButtonElement>('.waka-line-ask')!.click());
    expect(ask, 'the same press asked the question').not.toHaveBeenCalled();
    await act(async () => new Promise(resolve => setTimeout(resolve, 480)));
    await act(async () => $<HTMLButtonElement>('.waka-line-ask')!.click());
    expect(ask).toHaveBeenCalledOnce();
    await draw(page('one', other!, { beside: vi.fn() }));
    expect($('.waka-over--line')!.dataset.turned, 'back comes from the other side').toBe('back');
  });
  it('moves nothing for somebody who asked for stillness', () => {
    expect(source('lib/line-turn.ts')).toMatch(/if \(still \|\| /);
  });
});

describe('what can be done with it is behind the ⋯', () => {
  const details = { profileId: 'p', onMutation: () => () => undefined, onUpdated: () => undefined };
  const menu = async () => { await act(async () => $<HTMLButtonElement>('.waka-line-more > button')!.click()); return all<HTMLButtonElement>('[role="menuitem"]'); };

  it('has no ⋯ when there is nothing behind it', async () => { await draw(); expect($('.waka-line-more')).toBeNull(); });

  it('puts "Not quite" first, then Edit, then the rest, and does the one pressed', async () => {
    const share = vi.fn();
    await draw({ edit: details, acts: [{ first: true, label: 'Not quite', run: vi.fn() }, { label: 'Share', run: share }] });
    expect((await menu()).map(row => row.textContent)).toEqual(['Not quite', 'Edit', 'Share']);
    expect($('[role="menu"] svg'), 'a line\'s rows have marks a principle\'s have not').toBeNull();
    await act(async () => all<HTMLButtonElement>('[role="menuitem"]')[2]!.click());
    expect(share).toHaveBeenCalledOnce(); expect($('[role="menu"]')).toBeNull();
    await menu();
    await key($('[role="menuitem"]')!, 'Escape');
    expect([$('[role="menu"]'), back.mock.calls.length], 'Escape left the page with the menu').toEqual([null, 0]);
  });

  /* 2026-12-30: small floating words on an empty page, and what it came from was gone. */
  it('opens Edit where the sentence stands, with what it came from still there, closes by Escape, and returns focus', async () => {
    await draw({ edit: details });
    const froms = all('[data-ground-save]').length; expect(froms).toBeGreaterThan(0);
    await menu();
    await act(async () => all<HTMLButtonElement>('[role="menuitem"]')[0]!.click());
    await vi.waitFor(() => expect($<HTMLTextAreaElement>('.waka-line-bubble textarea')?.value, 'the field is not in the bubble').toBe(LINE));
    expect(all('[data-ground-save]'), 'what it came from went while it was put right').toHaveLength(froms);
    expect(all('.waka-line-said, .waka-line-more, .waka-line-share'), 'two things to do at once').toHaveLength(0);
    expect(all('.waka-line-says .waka-line-ask').map(b => b.textContent), 'Save is not the one clear press').toEqual(['Save']);
    await key($('.waka-line-bubble textarea')!, 'Escape');
    expect($('textarea')).toBeNull(); expect($('.waka-line-said')?.textContent).toBe(LINE);
    expect(back, 'it closed the page under it too').not.toHaveBeenCalled();
    await vi.waitFor(() => expect(document.activeElement, 'focus fell to the page body').toBe($('.waka-line-more > button')));
  });
  it('what its foot offers is the word alone (founder: "이모콘만 있으니깐 뭐가 뭔지 모르겠음")', async () => {
    await draw({ edit: details, share: vi.fn() });
    expect(all('.waka-line-share, .waka-line-more > button').map(b => [b.textContent, Boolean(b.querySelector('svg'))])).toEqual([['Share', false], ['More', false]]);
  });
});

/* "top of mind는 확실히 질문이 아닌 top of mind가 있어야하고, 그 뒤에는 이런저런 thought
   provoking questions and claims 있으면 좋을 듯." (founder, 2026-12-28) */
describe('what home says first, and what comes after', () => {
  const entry = (id: string, body: string, sortOrder: number, pinned = false) => ({ id, body, sortOrder, pinned, belief: null, citedSignals: [] }) as unknown as Entry;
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
  /* 2026-12-28: home opened the next morning on the line it had closed on. */
  it('one read on an earlier day gives its place to a statement not read yet; a pinned one, a question and a reading all read change nothing', () => {
    const read = (...rows: Entry[]) => (body: string) => rows.some(row => row.body === body), NEXT = entry('next', 'You left the party for the walk home.', 4);
    const first = (rows: Entry[], seen: (body: string) => boolean) => { const { first: one, behind } = homeLines(rows, seen); return [one?.id, behind.map(row => row.id)]; };
    expect(first([STATES, NEXT, ASKS], read(STATES))).toEqual(['next', ['asks', 'states']]);
    expect(first([{ ...STATES, pinned: true }, NEXT], read(STATES))[0]).toBe('states');
    expect(first([STATES, ASKS], read(STATES))).toEqual(['states', ['asks']]);
    expect(first([STATES, NEXT], read(STATES, NEXT))[0]).toBe('states');
  });
  it('what stands in for a line that asks brings what its own inspirations have in common, never the asking line\'s', () => {
    const asks = { ...ASKS, inCommon: 'of the question', states: { signalId: 's', text: 'Nobody waits for you there.', inCommon: 'of the statement' } } as Entry;
    expect(homeLines([asks]).first?.inCommon).toBe('of the statement');
    expect(homeLines([{ ...asks, states: { signalId: 's', text: 'Nobody waits for you there.' } } as Entry]).first?.inCommon).toBeUndefined();
  });
  it('never says the same words twice, and has nothing to say of nothing', () => {
    expect(ids([STATES, { ...STATES, id: 'again', body: 'You keep the last hour for yourself' }])).toEqual(['states', []]);
    expect(ids(null)).toEqual([null, []]);
  });
  /* REPLACES "one still leads, unnamed" (founder, 2026-12-29); what is said instead is held by `top-of-mind-first`. */
  it('with only questions, none of them leads, and each is a dot behind', () => {
    expect(ids([ASKS, MORE])).toEqual(['nothing-stated', ['asks', 'more']]);
  });
});

/* "질문도 질문인데 밑에 써 있는 그 버튼 누르는 버튼 저걸 왜 눌러야 되는지 사실 감이 안 잡히거든."
   (founder, 2026-12-28, of a question with the same question in other words under it) */
describe('a row says what pressing it gives', () => {
  const home = source('pages/Home.tsx'), rows = [
    ...home.matchAll(/ (?:row|page|open)=\{(?:entryRow|guessAsks|pageRow|\{ label)[\s\S]*?\/>/g), ...home.matchAll(/<BubbleFoot row=\{[\s\S]*?\/>/g), ...home.matchAll(/ open=\{(?:[^{}]|\{[^{}]*\})*\}/g), ...source('components/PairToFind.tsx').matchAll(/ open=\{(?:[^{}]|\{[^{}]*\})*\}/g), ...source('components/ReadingBubbleText.tsx').matchAll(/export const fromRow[^\n]*/g),
    ...home.matchAll(/const (?:pageRow|entryRow|goOn) = [\s\S]*?;\n/g),
    ...source('components/ReadingBubbleText.tsx').matchAll(/const shown[^\n]*/g),
  ].map(match => match[0]);
  const keys = [...new Set(rows.flatMap(row => [...row.matchAll(/'(world\w+)'|"(world\w+)"/g)].map(match => (match[1] ?? match[2])!)))];

  it('no row on home is a question, in either language, and none is words written for a line', () => {
    expect(keys.sort()).toEqual(['worldKeepTalking', 'worldLineAnswer', 'worldLineMore', 'worldLineOpens', 'worldLineThen', 'worldLineTogether', 'worldLineWhole', 'worldOpenRestored', 'worldSaveRefusedOpen']);
    for (const key of keys) for (const words of [en, ko] as Record<string, string>[]) expect(words[key], key).toMatch(/[^?？]$/);
    for (const row of rows) for (const label of row.matchAll(/label: (?!string)([^,}\n]+)/g)) expect(label[1], 'a row wears words that could be another line').toMatch(/^(?:say|t)\(/);
  });

  it('the page\'s question is never its line in other words: the next one that is not, or none', () => {
    const line = 'What if the bookshop could start without the shop?', again = 'Could the bookshop start without a shop first?', other = 'Who already asks me what to read?';
    expect(askBeyond(line, [again, other])).toBe(other);
    expect(askBeyond(line, [again])).toBeNull();
    expect(askBeyond('가게 없이 추천부터 시작하면 어때요?', ['가게 없이 추천만 먼저 해 보면 어떨까?', '누가 먼저 물어볼까?'])).toBe('누가 먼저 물어볼까?');
    expect(askBeyond(line, [line])).toBeNull(); expect(askBeyond(line, undefined)).toBeNull();
    /* a question ABOUT its line names what the line is about, and stands */
    for (const [said, ask] of [['You guard your evenings.', 'What are the evenings for?'], ['불을 켜 두는 사람 곁에 오래 있어요.', '나는 언제 불을 켜 두지?']]) expect(askBeyond(said!, [ask!])).toBe(ask);
  });
  it('every page of a line asks through that check', () => {
    const page = home.slice(home.indexOf('const askUnder = '), home.indexOf('const openedLine = '));
    expect(page).toMatch(/const beyond = askBeyond\(line, asks\)[\s\S]*?label: beyond \?\? say\('worldLineMore'\)/);
    expect(page.match(/\bask: [^\n]*/g)!.filter(row => !/askUnder\(|ask: (?:said|pair\.why), turn/.test(row))).toEqual([]);
  });
});

describe('a picture that has not landed (2026-12-29)', () => {
  /* REPLACES the words read off it standing in its place until it lands: they are for WAKA (founder, 2026-12-30), and
     in the small square they were cut. What it is stands beside it, so one that never lands is not a day over nothing. */
  it('is asked for small, in a square of one size, and what it is stands beside it whether it lands or fails', async () => {
    const asked: string[] = []; let give: (url: string | null) => void = () => {};
    vi.spyOn(ThumbnailStore.prototype, 'observe').mockImplementation((_node, id, change) => { asked.push(id); give = change; return () => {}; });
    await act(async () => root.render(<ThumbnailProvider owner="p1"><LinePage content={{ id: 'l', line: LINE, saves: [{ id: 'x', words: '', photoId: 'p-1' }] }} locale="ko-KR" onOpen={open} onBack={back} /></ThumbnailProvider>));
    expect(asked, 'the whole photograph was read for a square').toEqual([smallOf('p-1')]);
    const said = () => $('.waka-line-from .waka-line-what')?.textContent;
    expect(said()).toBe('사진');
    await act(async () => give('blob:one')); expect($('.waka-line-photo > img')!.getAttribute('loading')).toBeNull();
    await act(async () => { $('.waka-line-photo > img')!.dispatchEvent(new Event('error')); }); expect(said()).toBe('사진');
  });
  it('one with no picture and no words is said by what it is, never by a file name', () => {
    const home = source('pages/Home.tsx');
    expect(home).not.toMatch(/attachments\[0\]\?\.label/);
    expect(home.match(/calledBy\(/g)!.length).toBeGreaterThanOrEqual(2);
    const attached = (type: 'audio' | 'file', label: string) => [{ type, label }];
    for (const [type, word] of [['audio', '녹음'], ['file', '파일']] as const) expect(shownPreview('ko-KR', inspirationPreview('', attached(type, 'a.m4a')), attached(type, 'a.m4a'))).toBe(word);
  });
});
