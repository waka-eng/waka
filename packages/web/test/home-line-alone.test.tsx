// @vitest-environment jsdom
/**
 * AT REST, WHAT HOME SAYS STANDS ALONE (founder, 2026-12-27).
 *
 * "I feel like showing these preview of the inspirations make it more
 * confusing… now two things to read", and of the row of save tiles under the
 * creature's sentence: "didnt we decide this is too noisy".
 *
 * THE RULING. No line home says draws save tiles under it: not the top of
 * mind, not an early guess, not the day's activity, the frontier line or
 * "still on your mind". What it came from is a page of its own (founder,
 * 2026-12-28: "should never be shown here like this but it should open up a
 * page just to show it ... too much going on"): the bubble is the sentence and
 * one row that opens it.
 * REPLACES 2026-12-27 "a press on a sentence opens its saves in place", the ⋯
 * and its menu in the bubble, and the pair drawn under it after a save. The
 * creature making room is held where home still draws two cards
 * (`pair-to-find.test.tsx`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`,
 * `lib/data` (three saves, one signal, one reading carrying its ground saves
 * and their lit spans as the server sends them), `lib/api` (the verbs a
 * mounted world asks for on boot; `fetchHunch` for the early guess), `lib/api/principles`
 * (no principles, so nothing stands in front of the line), `lib/auth-context` (a
 * signed-in owner), the canvas (`helpers/canvas-stub`), and
 * `components/ConversationPanel`, a stand-in that records what home hands
 * the chat, because this file tests what home sends, not the chat page.
 * Home's source is read from disk, unmocked.
 */
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import en from '../src/lib/i18n/messages/en-US.json';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';

const A = 'I want evenings where nobody needs me after six', B = 'The founders who gave up their evenings to answer at 2am were the ones I trusted';
const FACTS = vi.hoisted(() => ({ inspirations: [
  { id: 'six', text: 'I want evenings where nobody needs me after six', daysAgo: 1 },
  { id: 'founders', text: 'The founders who gave up their evenings to answer at 2am were the ones I trusted', daysAgo: 9 },
  { id: 'other', text: 'Something unrelated.', daysAgo: 30 },
] }));
const STATE = vi.hoisted(() => ({ reading: true, hunch: null as null | { id: string; body: string; inspirationIds: string[]; status: 'pending'; asks?: string[]; chatId?: string | null }, opener: null as unknown }));
vi.mock('../src/lib/data', async (original) => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadSignals: async () => [{ id: 'sig', inspirationIds: ['six', 'founders'], statement: 'Evenings', status: 'active',
    confidence: 60, evidenceCount: 2, lastEvidenceMs: Date.now(), createdMs: Date.now(), locked: false, unsupported: false }],
  loadTopOfMind: async () => STATE.reading ? ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), entries: [{
    id: 'entry', type: 'tension', body: 'You ask for evenings nobody can touch.', belief: null, prompt: null, locked: false, pinned: false,
    dismissed: false, sortOrder: 0, citedSignals: [{ id: 'sig', statement: 'Evenings' }], createdMs: Date.now(),
    /* as `packages/api/src/lib/shared-words.ts` serves them: spans of `preview` */
    asks: ['What would one more free evening change?'], groundSaves: [
      { inspirationId: 'six', preview: 'I want evenings where nobody needs me after six', quote: null, attachments: [], savedAt: '2026-12-26T10:00:00.000Z', lit: [{ start: 7, end: 15, text: 'evenings' }], litFrom: 'overlap' },
      { inspirationId: 'founders', preview: 'The founders who gave up their evenings to answer at 2am were the ones I trusted', quote: null, attachments: [], savedAt: '2026-12-18T10:00:00.000Z', lit: [{ start: 31, end: 39, text: 'evenings' }], litFrom: 'overlap' },
    ] }] }) : null,
}));
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: vi.fn(async () => ({ principles: [], status: { phase: 'ready', eligible: false } })) }));
vi.mock('../src/lib/api', async (original) => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchPrinciples: vi.fn(async () => []), fetchHunch: vi.fn(async () => STATE.hunch) }));
vi.mock('../src/lib/auth-context', async (original) => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});
vi.mock('../src/components/ConversationPanel', () => ({ ConversationPanel: (props: { opener?: unknown }) => { STATE.opener = props.opener ?? null; return <main className="chat-page" />; } }));

let world: MountedWorld | undefined;
const hadAnimate = 'animate' in Element.prototype;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (!hadAnimate) (Element.prototype as unknown as { animate: () => void }).animate = () => undefined; });
afterAll(() => { if (!hadAnimate) delete (Element.prototype as unknown as { animate?: unknown }).animate; });
beforeEach(() => { localStorage.clear(); STATE.reading = true; STATE.hunch = null; STATE.opener = null; vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); });
async function settle(turns = 10) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(200); }); } }

/** Every save tile drawn on home, wherever it is. */
const tiles = () => [...document.querySelectorAll<HTMLElement>('.waka-ground-save, .waka-ground-saves, .waka-linked-save, .jar-char-bubble-close-to, .jar-char-bubble [data-ground-save]')];
const sentence = () => world!.container.querySelector<HTMLElement>('.jar-char-bubble .jar-char-bubble-reading')!;
const bubble = () => world!.container.querySelector<HTMLElement>('.jar-char-bubble .jar-char-bubble-body')!;
const rows = () => [...bubble().querySelectorAll<HTMLButtonElement>('.jar-char-bubble-act')];
/** The page a line opens. */
const page = () => document.querySelector<HTMLElement>('.waka-over--line');
const froms = () => [...page()!.querySelectorAll<HTMLElement>('.waka-line-from')];
const theirWords = () => froms().map(one => [one.dataset.groundSave, one.querySelector('.jar-char-bubble-close-to-words')?.textContent]);
const ask = () => page()!.querySelector<HTMLButtonElement>('.waka-line-ask');
const press = async (node: Element) => act(async () => {
  node.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }));
  node.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 5, clientY: 5 }));
  node.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 5, clientY: 5 }));
});

it('the top of mind stands alone, however long home is left; a press opens its page, with the shared words lit', async () => {
  world = await mountWorld(FACTS); await settle();
  expect(sentence().textContent).toBe('You ask for evenings nobody can touch.');
  expect(tiles(), 'home drew save tiles under its sentence with no press').toEqual([]);
  /* data arriving later moves nothing: the bubble holds the same things after every later read */
  /* (the last is the mark for what they felt, drawn only where nothing fits under WAKA: 2026-12-29) */
  const drawn = () => [...bubble().children].map(child => child.className.split(' ')[0]);
  expect(drawn()).toEqual(['jar-char-bubble-of', 'waka-reading-preview', 'jar-char-bubble-acts', 'waka-feel-open']);
  expect(bubble().querySelector('.jar-char-bubble-of')?.textContent).toBe('Top of Mind');
  await settle(20);
  expect(drawn(), 'the bubble changed at rest').toEqual(['jar-char-bubble-of', 'waka-reading-preview', 'jar-char-bubble-acts', 'waka-feel-open']);
  /* and at the row's end, home as a picture (2026-12-29) */
  expect(rows().map(row => row.textContent || row.getAttribute('aria-label')), 'the question stood beside the thought').toEqual(['See where this came from', 'Share as a picture']);

  for (const opens of [() => press(sentence()), () => press(rows()[0]!)]) {
    await opens(); await settle(2);
    expect(tiles(), 'the press opened them under the bubble too').toEqual([]);
    /* in the order they were lived, a light between */
    expect(theirWords()).toEqual([['founders', B], ['six', A]]);
    expect(page()!.querySelectorAll('.waka-line-light')).toHaveLength(1);
    expect([...page()!.querySelectorAll('.waka-lit')].map(mark => mark.textContent), 'the words the two saves share are not lit').toEqual(['evenings', 'evenings']);
    expect(page()!.querySelector('.waka-line-said')?.textContent).toBe('You ask for evenings nobody can touch.');
    expect(page()!.textContent, 'a count or a label rides with the pair').not.toMatch(/\d+ (shared|words)|shared|in common|based on/i);
    expect(ask()?.textContent).toBe('What would one more free evening change?');
    expect(page()!.querySelectorAll('.waka-line-asks button'), 'more than one thing is asked').toHaveLength(1);
    await act(async () => { page()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await settle(2);
    expect(page(), 'Escape left the page open').toBeNull();
    expect(sentence().textContent).toBe('You ask for evenings nobody can touch.');
  }
});

it('the chat a line opens still stands on the line’s saves, though home does not draw them', async () => {
  world = await mountWorld(FACTS); await settle();
  await press(sentence()); await settle(2);
  await act(async () => ask()!.click()); await settle(3);
  const opener = STATE.opener as { say?: string; selection?: { text: string; source?: { kind: string; id: string; why?: boolean } }; sources?: Array<{ id: string; preview: string }> } | null;
  expect(opener?.selection?.source, 'the chat did not open on the line').toEqual({ kind: 'top_of_mind_entry', id: 'entry', why: true });
  expect(opener?.say, 'the question pressed was not said').toBe('What would one more free evening change?');
  expect(opener?.sources?.map(save => [save.id, save.preview]), 'the chat lost the saves home does not draw').toEqual([['six', A], ['founders', B]]);
});

/* FOUNDER, 2026-12-28, of two dots: "1번이랑 2번 똑같은데? 심지어 2로 넘어가려다
   1로 돌아와". The second line was the day's activity; with none it fell back
   and the same sentence welled up again. */
it('one thing to say draws no dots, and a tap answers in light without saying the same sentence again', async () => {
  world = await mountWorld(FACTS); await settle();
  expect(world.container.querySelectorAll('.jar-char-line-go')).toHaveLength(0);
  const line = sentence(), before = line.textContent;
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click());
  expect(world.container.querySelector('.jar--dissolving'), 'the line went, to come back the same').toBeNull();
  expect(world.container.querySelector('.jar-char-bubble .jar-char-bubble-reading'), 'the line was drawn anew').toBe(sentence());
  await settle(12);
  expect(sentence().textContent).toBe(before);
});

it('an early guess stands alone under its label; a press opens the page of the saves it names', async () => {
  STATE.reading = false;
  STATE.hunch = { id: 'h1', body: 'You seem to guard your evenings.', inspirationIds: ['six', 'founders'], status: 'pending' };
  world = await mountWorld(FACTS); await settle();
  expect(sentence().textContent).toBe('You seem to guard your evenings.');
  expect(tiles(), 'the early guess drew save tiles').toEqual([]);
  expect([...bubble().children].map(child => child.className.split(' ')[0])).toEqual(['jar-char-bubble-of', 'waka-reading-preview', 'jar-char-bubble-acts', 'waka-feel-open']);
  expect(bubble().querySelector('.jar-char-bubble-of')?.textContent, 'a guess was called the top of mind').not.toBe('Top of Mind');
  await press(sentence()); await settle(2);
  expect(theirWords().map(([id]) => id).sort()).toEqual(['founders', 'six']);
  expect(tiles()).toEqual([]);
  expect(ask(), 'a question nobody wrote was offered').toBeNull();
});

/* THE EARLY GUESS LEADS ON (2026-12-28): its question opens the chat on the
   guess and both its saves, already asked; a chat that stands is gone on with. */
it('an early guess offers their next question on its page, and the chat opens on the guess with its saves', async () => {
  STATE.reading = false;
  STATE.hunch = { id: 'h1', body: 'You seem to guard your evenings.', inspirationIds: ['six', 'founders'], status: 'pending', asks: ['What are the evenings for?', 'Who gets the mornings?'], chatId: null };
  world = await mountWorld(FACTS); await settle();
  expect(rows().map(row => row.textContent || row.getAttribute('aria-label'))).toEqual(['See where this came from', 'Share as a picture']);
  await press(rows()[0]!); await settle(2);
  expect(ask()?.textContent).toBe('What are the evenings for?');
  await act(async () => ask()!.click()); await settle(3);
  expect(STATE.opener).toMatchObject({ ask: 'You seem to guard your evenings.', say: 'What are the evenings for?', asks: ['What are the evenings for?', 'Who gets the mornings?'],
    selection: { text: 'You seem to guard your evenings.', source: { kind: 'inspiration', id: 'six', hunch: 'h1' } }, sources: [{ id: 'six' }, { id: 'founders' }] });
});

/* Every line home can say goes through one of these places in the page.
   This reads the page itself, so a line added later with tiles under it at
   rest (the frontier line, "still on your mind", any new one) fails here. */
it('nowhere on home are save tiles drawn under a line', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const read = (file: string) => readFileSync(resolve(here, '../src', file), 'utf8').replace(/\{\/\*[\s\S]*?\*\/\}|\/\*[\s\S]*?\*\//g, '');
  const home = read('pages/Home.tsx');
  /* and none in a question either (founder, 2026-12-28; REPLACES the review sitting's exception, ruled 2026-12-27) */
  /* the two to pick between are the pair's own (`PairToFind`), and only while they are picked between */
  expect(home).not.toMatch(/<GroundSaves\b|<OwnSave\b|<LineSaves?\b|<SaveWords\b|<SavedPhoto\b/);
  expect(read('components/PairToFind.tsx').match(/<LineSave\b/g)).toHaveLength(1);
  for (const file of ['components/ReadingBubbleText.tsx', 'components/PrinciplesOverlay.tsx', 'components/PrincipleQuestion.tsx', 'components/ClaimSlip.tsx', 'components/AgentPick.tsx']) expect(read(file), file).not.toMatch(/<(GroundSaves|LineSave|SaveWords|SavedPhoto)\b/);
  /* and no line is handed saves to draw by any other name */
  expect(home, 'a tile class is drawn by home directly').not.toMatch(/className="[^"]*(waka-ground-save|waka-line-save|jar-char-bubble-close-to)/);
});

/* REPLACES "with the mark the bar opens them with" (2026-12-28): over words that cannot be pressed it read as a menu (2026-12-29). */
it('the page says once whose they are, in words', async () => {
  world = await mountWorld(FACTS); await settle();
  await press(sentence()); await settle(2);
  const title = page()!.querySelector<HTMLElement>('.waka-line-title')!;
  expect(title.textContent).toBe('Your inspirations');
  expect(title.querySelector('svg')).toBeNull();
  expect(page()!.textContent!.match(/Your inspirations/g), 'a label on each one').toHaveLength(1);
  expect(page()!.getAttribute('aria-label')).toBe('Your inspirations');
});

it('what answers a line is behind the page’s ⋯, the menu every row in the product has', async () => {
  world = await mountWorld(FACTS); await settle();
  expect(bubble().querySelector('[aria-haspopup]'), 'the bubble has a menu again').toBeNull();
  await press(sentence()); await settle(2);
  const more = page()!.querySelector<HTMLButtonElement>('.waka-line-more > button')!;
  expect([more.getAttribute('aria-haspopup'), more.getAttribute('aria-label')]).toEqual(['menu', 'More']);
  await act(async () => more.click());
  const items = [...page()!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  expect(items.map(row => row.textContent)).toEqual(['Not quite', 'Edit', 'Share']);
  expect(document.activeElement).toBe(items[0]);
  /* one layer at a time: Escape puts the menu away, and the page stays */
  await act(async () => { items[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await settle(1);
  expect(page()?.querySelector('[role="menu"]')).toBeNull(); expect(page()).not.toBeNull();
  /* "Not quite" is answered where the thought is */
  await act(async () => more.click());
  await act(async () => page()!.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click()); await settle(3);
  expect(page()).toBeNull();
  expect(world.container.querySelector(`[placeholder="${en.worldReadingCloser}"]`), 'nothing asks what is not quite right').not.toBeNull();
});
