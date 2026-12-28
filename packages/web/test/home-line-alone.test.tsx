// @vitest-environment jsdom
/**
 * AT REST, WHAT HOME SAYS STANDS ALONE (founder, 2026-12-27).
 *
 * "I feel like showing these preview of the inspirations make it more
 * confusing… now two things to read", and of the row of save tiles under the
 * creature's sentence: "didnt we decide this is too noisy".
 *
 * THE RULING. No line home says at rest draws save tiles under it: not the
 * top of mind, not an early guess, not the day's activity, the frontier line
 * or "still on your mind". A press on a sentence that stands on saves opens
 * them in place, with the words they share lit; the pair is shown without a
 * press only right after a save (`LinkedSave`, `LookingSaves`), which this
 * leaves as it was. The chat a line opens still stands on the line's saves,
 * though home no longer draws them at rest.
 * REPLACES 2026-12-26 "directly under it stand the two or three of the
 * person's OWN saves" for home at rest.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`,
 * `lib/data` (three saves, one signal, one reading carrying its ground saves
 * and their lit spans as the server sends them), `lib/api` (the verbs a
 * mounted world asks for on boot; `fetchTheWeather` so the day's activity
 * line has words; `fetchHunch` for the early guess), `lib/api/principles`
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
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { fetchTheWeather } from '../src/lib/api';

const A = 'I want evenings where nobody needs me after six', B = 'The founders who gave up their evenings to answer at 2am were the ones I trusted';
const FACTS = vi.hoisted(() => ({ inspirations: [
  { id: 'six', text: 'I want evenings where nobody needs me after six', daysAgo: 1 },
  { id: 'founders', text: 'The founders who gave up their evenings to answer at 2am were the ones I trusted', daysAgo: 9 },
  { id: 'other', text: 'Something unrelated.', daysAgo: 30 },
] }));
const STATE = vi.hoisted(() => ({ reading: true, hunch: null as null | { id: string; body: string; inspirationIds: string[]; status: 'pending' }, opener: null as unknown }));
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
  fetchPrinciples: vi.fn(async () => []), fetchTheWeather: vi.fn(), fetchHunch: vi.fn(async () => STATE.hunch) }));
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
beforeEach(() => { localStorage.clear(); STATE.reading = true; STATE.hunch = null; STATE.opener = null; vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.mocked(fetchTheWeather).mockReset(); vi.mocked(fetchTheWeather).mockResolvedValue({ told: null, antechamber: [],
    days: [{ daysAgo: 0, label: 'today', sentences: [{ text: 'you kept one memory', backing: 'inspirations' }] }] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); });
async function settle(turns = 10) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(200); }); } }

/** Every save tile drawn on home, wherever it is. */
const tiles = () => [...document.querySelectorAll<HTMLElement>('.waka-ground-save, .waka-ground-saves, .waka-linked-save, .jar-char-bubble-close-to')];
const sentence = () => world!.container.querySelector<HTMLElement>('.jar-char-bubble .jar-char-bubble-reading')!;
const press = async (node: Element) => act(async () => {
  node.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }));
  node.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 5, clientY: 5 }));
  node.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 5, clientY: 5 }));
});

it('the top of mind stands alone at rest, however long home is left; a press opens its pair in place with the shared words lit', async () => {
  world = await mountWorld(FACTS); await settle();
  expect(sentence().textContent).toBe('You ask for evenings nobody can touch.');
  expect(tiles(), 'home drew save tiles under its sentence with no press').toEqual([]);
  /* data arriving later moves nothing: the bubble holds the same things after every later read */
  const body = world.container.querySelector('.jar-char-bubble .jar-char-bubble-body')!;
  const drawn = () => [...body.children].map(child => child.className);
  const atRest = drawn();
  await settle(20);
  expect(drawn(), 'the bubble changed at rest').toEqual(atRest);
  expect(tiles()).toEqual([]);
  expect([...body.querySelectorAll('.jar-char-bubble-act')].map(b => b.textContent)).toEqual(['What would one more free evening change?']);

  await press(sentence()); await settle(2);
  const cards = [...body.querySelectorAll<HTMLElement>('.waka-ground-save')];
  expect(cards.map(card => [card.dataset.groundSave, card.textContent])).toEqual([['six', A], ['founders', B]]);
  expect([...body.querySelectorAll('.waka-lit')].map(mark => mark.textContent), 'the words the two saves share are not lit').toEqual(['evenings', 'evenings']);
  expect(body.textContent, 'a numeral or a label rides with the pair').not.toMatch(/\d+ |shared|in common|based on|From your/i);
  /* the sentence and the act are where they were in the order of things */
  expect([...body.children].map(child => child.className.split(' ')[0])).toEqual(['waka-reading-preview', 'jar-char-bubble-more', 'waka-ground-saves', 'waka-line-acts', 'jar-char-bubble-acts']);

  await press(sentence()); await settle(2);
  expect(tiles(), 'a second press left the pair open').toEqual([]);
  await press(sentence()); await settle(2);
  expect(tiles().length).toBeGreaterThan(0);
  await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(tiles(), 'Escape left the pair open').toEqual([]);
  await press(sentence()); await settle(2);
  await act(async () => world!.container.querySelector('canvas')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })));
  expect(tiles(), 'a press elsewhere left the pair open').toEqual([]);
});

it('the chat a line opens still stands on the line’s saves, though home does not draw them at rest', async () => {
  world = await mountWorld(FACTS); await settle();
  expect(tiles()).toEqual([]);
  const chat = [...world.container.querySelectorAll<HTMLButtonElement>('.jar-char-bubble .jar-char-bubble-act')].find(b => b.textContent === 'What would one more free evening change?')!;
  await act(async () => chat.click()); await settle(3);
  const opener = STATE.opener as { selection?: { text: string; source?: { kind: string; id: string; why?: boolean } }; sources?: Array<{ id: string; preview: string }> } | null;
  expect(opener?.selection?.source, 'the chat did not open on the line').toEqual({ kind: 'top_of_mind_entry', id: 'entry', why: true });
  expect(opener?.sources?.map(save => [save.id, save.preview]), 'the chat lost the saves home no longer draws').toEqual([['six', A], ['founders', B]]);
});

it('the day’s activity line stands alone too', async () => {
  world = await mountWorld(FACTS); await settle();
  const dots = [...world.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')];
  expect(dots.length, 'there is no second line to press').toBeGreaterThan(1);
  await act(async () => { dots[1]!.click(); }); await settle(12);
  const said = world.container.querySelector('.jar-char-bubble:not(.jar-char-bubble--review) .jar-char-bubble-reading')?.textContent ?? '';
  expect(said, 'the second line never spoke').not.toBe('');
  expect(said).not.toBe('You ask for evenings nobody can touch.');
  expect(tiles(), 'the activity line drew save tiles').toEqual([]);
});

it('an early guess stands alone under its label; a press opens the saves it names, and a second puts them away', async () => {
  STATE.reading = false;
  STATE.hunch = { id: 'h1', body: 'You seem to guard your evenings.', inspirationIds: ['six', 'founders'], status: 'pending' };
  world = await mountWorld(FACTS); await settle();
  const body = world.container.querySelector('.jar-char-bubble .jar-char-bubble-body')!;
  expect(body.querySelector('.jar-char-bubble-reading')?.textContent).toBe('You seem to guard your evenings.');
  expect(tiles(), 'the early guess drew save tiles with no press').toEqual([]);
  expect([...body.children].map(child => child.className.split(' ')[0])).toEqual(['jar-char-bubble-of', 'jar-char-bubble-reading', 'jar-char-bubble-more', 'jar-char-bubble-acts']);
  await act(async () => body.querySelector<HTMLElement>('.jar-char-bubble-reading')!.click());
  expect([...body.querySelectorAll<HTMLElement>('.waka-ground-save')].map(card => card.dataset.groundSave)).toEqual(['six', 'founders']);
  await act(async () => body.querySelector<HTMLElement>('.jar-char-bubble-reading')!.click());
  expect(tiles()).toEqual([]);
});

/* Every line home can say goes through one of these places in the page.
   This reads the page itself, so a line added later with tiles under it at
   rest (the frontier line, "still on your mind", any new one) fails here. */
it('nowhere on home are save tiles drawn under a line without a press, except right after a save', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const home = readFileSync(resolve(here, '../src/pages/Home.tsx'), 'utf8').replace(/\{\/\*[\s\S]*?\*\/\}|\/\*[\s\S]*?\*\//g, '');
  const reading = readFileSync(resolve(here, '../src/components/ReadingBubbleText.tsx'), 'utf8').replace(/\{\/\*[\s\S]*?\*\/\}|\/\*[\s\S]*?\*\//g, '');
  const uses = (source: string, tag: string) => [...source.matchAll(new RegExp(`(.{0,60})<${tag}\\b`, 'g'))].map(match => match[1]!.trim());
  /* the shared tile under a LINE: only behind a press. The one other use is
     not a line home says at rest: it is the review sitting's question
     ("Is this you?", `ClaimSlip`, ruled the same day, 2026-12-27), which the
     person entered by a press and answers by its saves. It is named here
     so a third use has to be argued for. */
  const drawn = [...home.matchAll(/(\{[^{}<]*\? )?<GroundSaves saves=\{(\w+)\}/g)].map(match => [match[2], (match[1] ?? '').trim()]);
  expect(drawn).toEqual([['claimGrounds', ''], ['hunchGrounds', '{hunchSaves.open ?']]);
  expect(home).toMatch(/<ClaimSlip[\s\S]*?<GroundSaves saves=\{claimGrounds\}[\s\S]*?<\/ClaimSlip>/);
  expect(uses(reading, 'GroundSaves')).toEqual(['{hasSaves && open ?']);
  /* the pair after a save: only while that save's reaction stands */
  expect(uses(home, 'LinkedSave')).toEqual(['{keptLink ?']);
  expect(uses(home, 'LookingSaves').length).toBe(1);
  expect(home).toMatch(/\{keptLooking \? <>[\s\S]*?<LookingSaves saves=\{keptLooking\}/);
  /* and no line is handed saves to draw by any other name */
  expect(home, 'a tile class is drawn by home directly').not.toMatch(/className="[^"]*(waka-ground-save|jar-char-bubble-close-to)/);
});

/* THE CREATURE IS CLEAR OF THE OPENED BUBBLE, OR OUT OF SIGHT, NEVER HALF
   (lead, 2026-12-28). jsdom lays nothing out, so the bubble's height is
   given: what is held is where the world puts the creature for it. */
it.each([
  ['a short opened bubble leaves it where it is', 40, 'same'],
  ['a tall one moves it down, wholly clear', 420, 'down'],
  ['one that leaves no room above the bar sends it out of sight, and the tail with it', 700, 'out'],
] as const)('%s', async (_, height, goes) => {
  const tall = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('jar-char-bubble-body') ? height : 0; });
  try {
    world = await mountWorld(FACTS); await settle();
    const jar = world.container.querySelector<HTMLElement>('.jar')!, px = (name: string) => parseFloat(jar.style.getPropertyValue(name));
    const bubble = world.container.querySelector<HTMLElement>('.jar-char-bubble--reading')!, rest = px('--jar-char-mid');
    /* the bar, where a 844px phone draws it (the canvas stub gives every box the whole page) */
    world.container.querySelector<HTMLElement>('.waka-home-bar')!.getBoundingClientRect = () => new DOMRect(0, 752, 390, 64);
    await press(sentence()); await settle(2);
    const mid = px('--jar-char-mid'), head = mid - px('--jar-char') / 2;
    expect(bubble.hasAttribute('data-over')).toBe(goes === 'out');
    if (goes === 'same') expect(mid).toBe(rest);
    if (goes === 'down') { expect(head).toBeGreaterThanOrEqual(height + 12); expect(mid + px('--jar-char') / 2).toBeLessThan(844); }
    if (goes === 'out') expect(head).toBeGreaterThan(844);
    await press(sentence()); await settle(2);
    expect([px('--jar-char-mid'), bubble.hasAttribute('data-over')], 'closed, it did not come back').toEqual([rest, false]);
  } finally { tall.mockRestore(); }
});
it('a scrolled list of saves fades at the end that has more, and only there', async () => {
  const more = [vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('waka-ground-saves') ? 200 : 0; }),
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('waka-ground-saves') ? 80 : 0; })];
  try {
    world = await mountWorld(FACTS); await settle();
    await press(sentence()); await settle(2);
    const list = world.container.querySelector<HTMLElement>('.waka-ground-saves--whole')!, ends = () => [list.hasAttribute('data-above'), list.hasAttribute('data-below')];
    expect(ends()).toEqual([false, true]);
    list.scrollTop = 60; list.dispatchEvent(new Event('scroll')); expect(ends()).toEqual([true, true]);
    list.scrollTop = 120; list.dispatchEvent(new Event('scroll')); expect(ends()).toEqual([true, false]);
  } finally { more.forEach(spy => spy.mockRestore()); }
});
