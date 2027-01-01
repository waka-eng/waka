// @vitest-environment jsdom
/**
 * WAKA FACES WHAT IT IS ATTENDING TO, AND TURNS BACK TO YOU WHEN IT HAS
 * SOMETHING TO SAY (2026-12-29). Each look has one cause, and it is true:
 *   - what was just saved is caught (`lib/give-to-waka`), and only once the
 *     server has it; "Saved" is said when it is there;
 *   - 내 영감, while the server says earlier ones are being gone through;
 *   - a picture held over home.
 * Otherwise it faces you.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` and `lib/data` supply an owned
 * archive, a save, what follows it and one sentence to answer, with
 * `lib/api/principles` and `lib/api/conversations` for the reads home makes;
 * `lib/auth-context` the viewer; `Element.prototype.animate` (jsdom has none) is
 * finished by hand; fake-indexeddb stands
 * in for `indexedDB`, the draft store; `helpers/canvas-stub`
 * and `helpers/render-home` replace drawing and time. The page and the
 * simulation are the shipped ones, and which way WAKA faces is read from where
 * its eyes are drawn.
 */
import { act } from 'react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, pressHomeBar, type MountedWorld } from './helpers/render-home';
import type { SimApi } from '../src/canvas/simulation';
import { towards } from '../src/character/raster';
import { createInspiration, fetchSaveReaction, type ApiPrinciple } from '../src/lib/api';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'kept', text: 'Something I kept', daysAgo: 1 }] }));
const server = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS) }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  createInspiration: vi.fn(), fetchSaveReaction: vi.fn(), createFeedback: vi.fn(async () => ({ id: 'verdict' })),
  fetchInspirationSaveRequest: vi.fn(async () => { const { ApiError } = await import('../src/lib/api/http'); throw new ApiError({ status: 404, code: 'save_not_found', message: 'Not saved yet' }); }),
  fetchPrinciples: vi.fn(async () => server.rows), fetchCloseSaves: vi.fn(async () => []),
  fetchUnsaidReaction: vi.fn(async () => null), markReactionSaid: vi.fn(async () => {}), markLinkOpened: vi.fn(async () => {}),
  listClaims: vi.fn(async () => ({ claims: [], more: false })), fetchHunch: vi.fn(async () => null) }));
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: vi.fn(async () => ({ principles: server.rows, status: { phase: 'ready', eligible: false } })) }));
vi.mock('../src/lib/api/conversations', async original => ({ ...await original<typeof import('../src/lib/api/conversations')>(),
  prepareConversationOpening: vi.fn(), listConversations: vi.fn(async (profileId: string) => ({ profileId, conversations: [], generationEnabled: false })) }));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'attend-owner', email: 'attend@example.test' },
    profile: { id: 'profile-viewer', name: 'Owner', type: 'human' }, profiles: [], refresh: async () => {}, signOut: async () => {} };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

let world: MountedWorld | undefined, arrive: () => void = () => {};
beforeAll(() => { installCanvasStub(); setViewport(1440, 900); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  server.rows = []; vi.stubGlobal('indexedDB', new IDBFactory()); localStorage.clear(); sessionStorage.clear();
  (Element.prototype as { animate?: unknown }).animate = () => ({ finished: new Promise<void>(done => { arrive = done; }), effect: { setKeyframes: () => {} }, cancel: () => {}, finish: () => {} });
  vi.mocked(createInspiration).mockReset().mockImplementation(async (input: { text?: string }) => ({ id: 'new-save', profileId: 'profile-viewer', text: input.text ?? '', kind: 'note', source: 'app', visibility: 'private',
    attachments: [], reflections: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }) as never);
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'none' });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); delete (Element.prototype as { animate?: unknown }).animate; });

async function settle(ms = 100, turns = 8) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(4); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } }
const sim = () => (window as unknown as { wakaSim: () => SimApi }).wakaSim();
/** Every place home told WAKA to look, newest last (null: at you). */
function looks() { const told: Array<{ x: number; y: number } | null> = [], real = sim().look; sim().look = at => { told.push(at); real(at); }; return told; }
/** How far across WAKA's eyes are drawn from where they sit when it faces you. */
const eyes = () => { const pen = world!.container.querySelector<HTMLCanvasElement>('.jar-creature')!.getContext('2d')!; const drawn = vi.fn(pen.ellipse); pen.ellipse = drawn; return async () => {
  drawn.mockClear(); await world!.step(2); return drawn.mock.calls.reduce((sum, call) => sum + Number(call[0]), 0) / drawn.mock.calls.length; }; };
async function save(words: string) {
  await pressHomeBar(world!.container, 'New inspiration'); await settle();
  const field = world!.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, words); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await settle();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-dock-save')!.click());
}
const given = () => document.querySelector('.waka-given');
const held = () => world!.container.querySelector('.jar')!.hasAttribute('data-given');

it('turns its head to a place and back to you, and is still again after', async () => {
  world = await mountWorld(FACTS); await settle();
  const at = eyes(), front = await at(), me = sim().creatureAt()!;
  act(() => sim().look({ x: me.x + 400, y: me.y })); await world.step(60);
  const right = await at(); expect(right, 'nobody could see it turn').toBeGreaterThan(front + me.size * 0.06);
  act(() => sim().look({ x: me.x - 400, y: me.y })); await world.step(60);
  expect(await at()).toBeLessThan(front - me.size * 0.06);
  act(() => sim().look(null)); await world.step(120);
  expect(Math.abs(await at() - front)).toBeLessThan(me.size * 0.03);
  expect(towards(0, 0)).toEqual({ x: 0, y: 0 }); expect(towards(0, 9)).toEqual({ x: 0, y: 1 });
});

it('takes what was saved only once it is saved, catches it, and then says so', async () => {
  world = await mountWorld(FACTS); await settle();
  let landed!: () => void; const real = vi.mocked(createInspiration).getMockImplementation()!;
  vi.mocked(createInspiration).mockImplementation(async input => { await new Promise<void>(done => { landed = done; }); return real(input); });
  const said = vi.fn(), acknowledge = sim().acknowledge, take = vi.spyOn(sim(), 'take'); sim().acknowledge = how => { said(how); acknowledge(how); };
  await save('The bus window and a finger'); await settle();
  expect(given(), 'it went to WAKA before anything was saved').toBeNull();
  await act(async () => landed()); await settle(10, 3);
  expect(given()?.textContent).toBe('The bus window and a finger'); expect(held()).toBe(true);
  /* reaching up for it already (2026-12-30: it catches the thing, where the thing faded into it) */
  expect(take).toHaveBeenCalledTimes(1); expect(said).not.toHaveBeenCalled();
  await act(async () => { arrive(); }); await settle(100, 8);
  expect(given()).toBeNull(); expect(held()).toBe(false); expect(said.mock.calls, 'said twice, or before it had it').toEqual([['kept']]);
});

/* 2026-12-31: "나 진짜 죽고 싶어" stood on a small paper in WAKA's hands, over the way to somebody. */
it.each(['나 진짜 죽고 싶어', '더는 살고 싶지 않다', '할머니가 어젯밤에 돌아가셨다'])('takes nothing and chews nothing when the words are of danger or pain: %s', async words => {
  world = await mountWorld(FACTS); await settle();
  const said = vi.fn(), take = vi.spyOn(sim(), 'take'), read = vi.spyOn(sim(), 'read'), acknowledge = sim().acknowledge; sim().acknowledge = how => { said(how); acknowledge(how); };
  vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'pending' });
  await save(words); await settle(100, 20);
  expect(createInspiration, 'it was not saved, so this proves nothing').toHaveBeenCalled();
  expect(take).not.toHaveBeenCalled(); expect(given()).toBeNull(); expect(held()).toBe(false);
  expect(read.mock.calls.filter(([on]) => on), 'it chews').toEqual([]); expect(said).not.toHaveBeenCalledWith('kept');
});
it('lets go quietly when only the server hears it, after it began', async () => {
  world = await mountWorld(FACTS); await settle();
  let answer: unknown = { phase: 'pending' }; vi.mocked(fetchSaveReaction).mockImplementation(async () => answer as never);
  const letGo = vi.spyOn(sim(), 'letGo'), said = vi.fn(), acknowledge = sim().acknowledge; sim().acknowledge = how => { said(how); acknowledge(how); };
  await save('The bus window and a finger'); await settle(10, 3);
  expect(given()).not.toBeNull(); expect(letGo).not.toHaveBeenCalled();
  answer = { phase: 'none', still: true }; await settle(200, 20);
  expect(letGo).toHaveBeenCalled(); expect(given(), 'their words are still on the way').toBeNull(); expect(said).not.toHaveBeenCalledWith('kept');
});

it('looks to their inspirations while earlier ones are gone through, and at them when it has the answer', async () => {
  world = await mountWorld(FACTS); await settle();
  const earlier = { id: 'kept', words: 'The moon on the lake', photoId: null, savedAt: '2026-12-01T00:00:00Z' };
  let answer: unknown = { phase: 'pending', candidates: [earlier] };
  vi.mocked(fetchSaveReaction).mockImplementation(async () => answer as never);
  const told = looks(); await save('Glued the chair myself'); await settle(10, 3); await act(async () => { arrive(); }); await settle(300, 6);
  const door = world.container.querySelector('.waka-home-bar-round')!.getBoundingClientRect();
  expect(told.at(-1)).toEqual({ x: door.left + door.width / 2, y: door.top + door.height / 2 });
  answer = { phase: 'ready', outcome: 'link_with_why', link: { save: earlier, why: 'Both slow work.' }, ask: null };
  await settle(500, 12);
  expect(world.container.querySelector('.jar-char-bubble')?.textContent).toContain('Both slow work.'); expect(told.at(-1), 'it says it to the bar').toBeNull();
});

it.each([['yes', 'me'], ['no', 'no']] as const)('answers a %s to "Is this you?" with its body, once, at the press, and turns to nothing else', async (answer, feeling) => {
  const row = (id: string, asked: boolean) => ({ id, statement: `Sentence ${id}.`, statementRevision: '1', type: 'maxim', state: 'held', origin: 'minted', rank: 1, locked: false, heldSince: asked ? null : '2026-12-01T00:00:00Z',
    conflictsWithId: null, citedSignals: [], createdAt: '2026-12-26T00:00:00Z', ...(asked ? { proposed: true } : {}) }) as ApiPrinciple;
  server.rows = [row('held', false), row('a', true)];
  world = await mountWorld(FACTS); await settle();
  const told = looks(), feel = vi.spyOn(sim(), 'feel');
  await act(async () => world!.container.querySelector<HTMLButtonElement>(`.waka-under [data-answer="${answer}"]`)!.click());
  expect(feel.mock.calls.map(call => call[0])).toEqual([feeling]);
  await settle(100, 10); expect(feel).toHaveBeenCalledTimes(1); expect(told.filter(Boolean)).toEqual([]);
});

it('follows a picture held over home, and lets go of it when it leaves', async () => {
  world = await mountWorld(FACTS); await settle();
  const told = looks();
  const drag = (kind: string, x: number) => { const event = new Event(kind, { bubbles: true, cancelable: true });
    Object.assign(event, { clientX: x, clientY: 200 }); Object.defineProperty(event, 'relatedTarget', { value: null });
    Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files: [], getData: () => '' } }); document.body.dispatchEvent(event); };
  await act(async () => drag('dragover', 1200)); expect(told.at(-1)).toEqual({ x: 1200, y: 200 });
  await act(async () => drag('dragover', 200)); expect(told.at(-1)).toEqual({ x: 200, y: 200 });
  await act(async () => drag('dragleave', 0)); expect(told.at(-1)).toBeNull();
});
