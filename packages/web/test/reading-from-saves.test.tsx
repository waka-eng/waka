// @vitest-environment jsdom
/**
 * A READING SHOWS THE SAVES IT CAME FROM (insight goal, phase 1, 2026-11-26).
 *
 * A read you can trace is a read you believe.
 *
 * THE RULING THIS FILE HELD WAS REPLACED ON 2026-12-26. It asserted one act,
 * "From your inspirations", that opened the saves the reading rests on in the
 * sheet. Founder, 2026-12-26: "this current top of mind feels so complex and
 * not wow". The lead is now one sentence with the two or three saves it rests
 * on standing under it as cards (chosen by the server, `groundSaves`), each
 * opened by a press. The act said the same thing as the cards (Law 4), so
 * what is asserted now is the cards, the absence of the act, and that a press
 * opens that one save through the saves page's own address.
 *
 * AND THAT ONE WAS REPLACED ON 2026-12-27. Founder: "I feel like showing
 * these preview of the inspirations make it more confusing… now two things to
 * read", and of the tiles under the line: "didnt we decide this is too
 * noisy". At rest the sentence stands alone; a press on it opens the saves in
 * place. What is asserted now: nothing under the sentence at rest, the same
 * saves in the same order after a press, still no act that says it again, and
 * that a press on a save opens that one save.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`, `lib/data`
 * (the three layers the world reads: three saves, one signal, one reading
 * citing the signal and carrying its ground saves as the server sends them),
 * `lib/api` (the verbs a mounted world asks for on boot), `lib/auth-context`
 * (a signed-in owner) and the canvas (`helpers/canvas-stub`). The page, the
 * cards and the navigation are the shipped ones.
 */
import { act } from 'react';
import { useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';

const FACTS = vi.hoisted(() => ({ inspirations: [
  { id: 'river', text: 'Walked home the long way to hear the river.', daysAgo: 1 },
  { id: 'quit', text: 'I want to quit my job and build something of my own.', daysAgo: 2 },
  { id: 'other', text: 'Something unrelated.', daysAgo: 3 },
] }));
const GROUNDS = vi.hoisted(() => ({ saves: [] as Array<Record<string, unknown>> }));
const THREE = [
  { inspirationId: 'river', preview: 'Walked home the long way to hear the river.', quote: 'the long way', attachments: [], savedAt: '2026-12-25T10:00:00.000Z' },
  /* a picture with no words: it is its picture */
  { inspirationId: 'other', preview: '', quote: null, attachments: [{ id: 'photo-1', type: 'image', label: 'IMG_1.jpg' }], savedAt: '2026-12-20T10:00:00.000Z' },
  { inspirationId: 'quit', preview: 'I want to quit my job and build something of my own.', quote: null, attachments: [], savedAt: '2026-12-01T10:00:00.000Z' },
];
vi.mock('../src/lib/data', async (original) => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadSignals: async () => [{ id: 'sig', inspirationIds: ['river', 'quit'], statement: 'Choosing your own path', status: 'active',
    confidence: 60, evidenceCount: 2, lastEvidenceMs: Date.now(), createdMs: Date.now(), locked: false, unsupported: false }],
  loadTopOfMind: async () => ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), entries: [{
    id: 'entry', type: 'pattern', body: 'You keep choosing places over plans.', belief: null, prompt: null, locked: false, pinned: false,
    dismissed: false, sortOrder: 0, citedSignals: [{ id: 'sig', statement: 'Choosing your own path' }], groundSaves: GROUNDS.saves, asks: ['What would one more free evening change?'], createdMs: Date.now() }] }),
}));
vi.mock('../src/lib/api', async (original) => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS) }));
vi.mock('../src/lib/auth-context', async (original) => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

let world: MountedWorld | undefined, location: ReturnType<typeof useLocation>;
function Where() { location = useLocation(); return null; }
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { localStorage.clear(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); });
async function settle() { for (let turn = 0; turn < 8; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(100); }); } }

const cards = () => [...world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-bubble .waka-line-save')];
const acts = () => [...world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-bubble .jar-char-bubble-act')].map(b => b.textContent);

const press = async (node: Element) => act(async () => {
  node.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }));
  node.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 5, clientY: 5 }));
  node.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 5, clientY: 5 }));
});

/* REWRITTEN 2026-12-27 (founder: "now two things to read"): this pinned the
   three saves standing under the sentence at rest (2026-12-26). They stand
   behind a press now. */
it('keeps the three saves a reading rests on behind a press on its one sentence, and a press on one opens that save', async () => {
  GROUNDS.saves = THREE;
  world = await mountWorld(FACTS, { routerTools: <Where /> }); await settle();
  const sentence = world.container.querySelector<HTMLElement>('.jar-char-bubble .jar-char-bubble-reading')!;
  expect(sentence.textContent).toBe('You keep choosing places over plans.');
  expect(cards(), 'the saves were drawn under the sentence at rest').toEqual([]);
  /* THE SAVES ARE THE WHY: no second control says it, no label names them. */
  expect(acts()).toEqual(['What would one more free evening change?']);
  await press(sentence); await settle();
  /* their own quoted words first, else the save's first line; the picture is a picture */
  expect(cards().map(card => card.dataset.groundSave)).toEqual(['river', 'other', 'quit']);
  expect(cards()[0]!.querySelector('.jar-char-bubble-close-to-words')?.textContent).toBe('the long way');
  expect(cards()[1]!.querySelector('.waka-saved-photo'), 'the picture save shows no picture').not.toBeNull();
  expect(cards()[1]!.querySelector('.jar-char-bubble-close-to-words'), 'a wordless picture was given words').toBeNull();
  expect(cards()[2]!.textContent).toBe('I want to quit my job and build something of my own.');
  expect(acts()).toEqual(['What would one more free evening change?']);
  expect(world.container.querySelector('.jar-char-bubble')?.textContent).not.toMatch(/based on|From your/i);
  await act(async () => cards()[2]!.click()); await settle();
  const address = new URLSearchParams(location.search);
  expect([address.get('open'), address.get('note')], 'the press did not open that save').toEqual(['saves', 'quit']);
});

it('shows the sentence alone when no saves stand under it', async () => {
  GROUNDS.saves = [];
  world = await mountWorld(FACTS, { routerTools: <Where /> }); await settle();
  expect(world.container.querySelector('.jar-char-bubble .jar-char-bubble-reading')?.textContent).toBe('You keep choosing places over plans.');
  expect(world.container.querySelector('.waka-ground-saves, .waka-line-saves')).toBeNull();
  expect(acts()).toEqual(['What would one more free evening change?']);
});
