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
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';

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
const tiles = () => [...document.querySelectorAll<HTMLElement>('.waka-ground-save, .waka-ground-saves, .waka-linked-save, .jar-char-bubble-close-to, .waka-line-saves')];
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
  const cards = [...body.querySelectorAll<HTMLElement>('.waka-line-save')];
  expect(cards.map(card => [card.dataset.groundSave, card.textContent])).toEqual([['six', A], ['founders', B]]);
  expect([...body.querySelectorAll('.waka-lit')].map(mark => mark.textContent), 'the words the two saves share are not lit').toEqual(['evenings', 'evenings']);
  expect(body.textContent, 'a numeral or a label rides with the pair').not.toMatch(/\d+ |shared|in common|based on|From your/i);
  /* the sentence and the act are where they were in the order of things */
  expect([...body.children].map(child => child.className.split(' ')[0])).toEqual(['waka-reading-preview', 'jar-char-bubble-acts', 'waka-line-saves']);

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

it('an early guess stands alone under its label; a press opens the saves it names, and a second puts them away', async () => {
  STATE.reading = false;
  STATE.hunch = { id: 'h1', body: 'You seem to guard your evenings.', inspirationIds: ['six', 'founders'], status: 'pending' };
  world = await mountWorld(FACTS); await settle();
  const body = world.container.querySelector('.jar-char-bubble .jar-char-bubble-body')!;
  expect(body.querySelector('.jar-char-bubble-reading')?.textContent).toBe('You seem to guard your evenings.');
  expect(tiles(), 'the early guess drew save tiles with no press').toEqual([]);
  expect([...body.children].map(child => child.className.split(' ')[0])).toEqual(['jar-char-bubble-of', 'waka-reading-preview', 'jar-char-bubble-acts']);
  await act(async () => body.querySelector<HTMLElement>('.jar-char-bubble-reading')!.click());
  expect([...body.querySelectorAll<HTMLElement>('.waka-line-save')].map(card => card.dataset.groundSave)).toEqual(['six', 'founders']);
  await act(async () => body.querySelector<HTMLElement>('.jar-char-bubble-reading')!.click());
  expect(tiles()).toEqual([]);
});

/* THE EARLY GUESS LEADS ON (2026-12-28): its question opens the chat on the
   guess and both its saves, already asked; a chat that stands is gone on with. */
it('an early guess offers their next question, and the chat opens on the guess with its saves', async () => {
  STATE.reading = false;
  STATE.hunch = { id: 'h1', body: 'You seem to guard your evenings.', inspirationIds: ['six', 'founders'], status: 'pending', asks: ['What are the evenings for?', 'Who gets the mornings?'], chatId: null };
  world = await mountWorld(FACTS); await settle();
  const act_ = [...world.container.querySelectorAll<HTMLButtonElement>('.jar-char-bubble .jar-char-bubble-act')];
  expect(act_.map(button => button.textContent)).toEqual(['What are the evenings for?']);
  await act(async () => act_[0]!.click()); await settle(3);
  expect(STATE.opener).toMatchObject({ ask: 'You seem to guard your evenings.', say: 'What are the evenings for?', asks: ['What are the evenings for?', 'Who gets the mornings?'],
    selection: { text: 'You seem to guard your evenings.', source: { kind: 'inspiration', id: 'six', hunch: 'h1' } }, sources: [{ id: 'six' }, { id: 'founders' }] });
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
  const drawn = [...home.matchAll(/(\{[^{}<]*\? )?<(?:Ground|Line)Saves saves=\{(\w+)\}/g)].map(match => [match[2], (match[1] ?? '').trim()]);
  expect(drawn).toEqual([['claimGrounds', ''], ['ownPrincipleSaves', '{principleOpens.open ?']]);
  expect(home).toMatch(/<ClaimSlip[\s\S]*?<GroundSaves saves=\{claimGrounds\}[\s\S]*?<\/ClaimSlip>/);
  expect(uses(reading, 'GroundSaves')).toEqual([]);
  expect(uses(reading, 'LineSaves')).toEqual(['{hasSaves && open ?']);
  /* the early guess is drawn by the same component as the reading (2026-12-28) */
  expect(home).toMatch(/<ReadingBubbleText key="hunch"[^>]*grounds=\{hunchGrounds\}/);
  /* the pair after a save: only while that save's reaction stands */
  expect(uses(home, 'LinkedSave')).toEqual(['{keptLink ?']);
  expect(uses(home, 'LookingSaves').length).toBe(1);
  expect(home).toMatch(/\{keptLooking \? <>[\s\S]*?<LookingSaves saves=\{keptLooking\}/);
  /* and no line is handed saves to draw by any other name */
  expect(home, 'a tile class is drawn by home directly').not.toMatch(/className="[^"]*(waka-ground-save|waka-line-save|jar-char-bubble-close-to)/);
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
/* REPLACES "a scrolled list of saves fades at the end that has more"
   (2026-12-28, earlier the same day): the saves stood in the bubble in a list
   that scrolled. They are cards of one height now and none is out of view. */
it('what a line came from is under the bubble, all of it in view, under one caption that says whose it is', async () => {
  world = await mountWorld(FACTS); await settle();
  await press(sentence()); await settle(2);
  const group = world.container.querySelector<HTMLElement>('.waka-line-saves')!;
  expect(document.getElementById(group.getAttribute('aria-labelledby')!)?.textContent).toBe('What you saved');
  expect(group.querySelector('.waka-line-saves-caption [data-home-action-icon="saves"]'), 'the mark the bar opens the saves with').not.toBeNull();
  expect(group.textContent!.match(/What you saved/g), 'a label on each card').toHaveLength(1);
  const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/claims.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  expect(css.match(/\.waka-line-saves(?:-row)? \{[^}]*\}/g)!.join(' '), 'the cards scroll').not.toMatch(/overflow/);
  /* outside the bubble's own flow: opened, the bubble keeps its shape */
  expect(css).toMatch(/\.waka-line-saves \{\s*position: absolute;[^}]*top: calc\(100% \+/);
});
it('the ⋯ is the menu every row in the product has: what it came from, then the answers to it; the ✕ in its place puts the saves back', async () => {
  world = await mountWorld(FACTS); await settle();
  const more = () => world!.container.querySelector<HTMLButtonElement>('.jar-char-bubble-more')!;
  expect([more().getAttribute('aria-haspopup'), more().getAttribute('aria-label')]).toEqual(['menu', 'More']);
  await act(async () => more().click());
  const rows = [...world.container.querySelectorAll<HTMLButtonElement>('.jar-char-bubble [role="menuitem"]')];
  expect(rows.map(row => row.textContent)).toEqual(['What you saved', 'Not quite', 'Edit', 'Share']);
  expect(document.activeElement).toBe(rows[0]);
  await act(async () => rows[0]!.click()); await settle(2);
  expect(tiles().length).toBeGreaterThan(0);
  expect([more().getAttribute('aria-label'), more().getAttribute('aria-expanded'), document.activeElement === more()]).toEqual(['Close', 'true', true]);
  await act(async () => more().click()); await settle(2);
  expect(tiles()).toEqual([]);
});
it('a press on the words that only puts the menu away opens nothing', async () => {
  world = await mountWorld(FACTS); await settle();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-bubble-more')!.click());
  await press(sentence()); await settle(2);
  expect([world.container.querySelector('.jar-char-bubble [role="menu"]'), tiles()]).toEqual([null, []]);
});
