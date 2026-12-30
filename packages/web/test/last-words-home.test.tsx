// @vitest-environment jsdom
/**
 * A PERSON'S FIRST MINUTES ON HOME (2026-12-29): their own words lit
 * at once on the first three, a thought still taking the bubble when it comes,
 * the list named once as the first one goes in, and their line of the day before
 * on the day they come back.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` (the layers, the seam
 * `helpers/render-home` names), `lib/api`'s save, the read of one, the question
 * asked about it and the verbs a mounted world asks for on boot,
 * `lib/api/principles` and `lib/api/conversations` (reads of a mounted world),
 * `lib/auth-context` (a signed-in owner), `indexedDB` (fake-indexeddb) and the
 * canvas (`helpers/canvas-stub`): the world outside the page. The page, the rule and its timers are the
 * shipped ones.
 */
import { BodyPlayer } from '../src/character/gesture';
import { act } from 'react';
import { useLocation } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, pressHomeBar, type MountedWorld } from './helpers/render-home';
import { fetchInspiration, fetchSaveReaction, fetchUnsaidReaction, type SaveReaction } from '../src/lib/api';

const FACTS = vi.hoisted(() => ({ inspirations: [] as Array<{ id: string; text: string; daysAgo: number }> }));
const OF = vi.hoisted(() => ({ attachments: [] as unknown[], saves: 0, /** Read by a reader, and nothing to leave alone. */ judged: true }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS) }));
vi.mock('../src/lib/api', async original => ({
  ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  createInspiration: vi.fn(async (input: { text: string }) => ({ id: `new-${OF.saves += 1}`, profileId: 'profile-viewer', text: input.text, kind: 'note', source: 'app', visibility: 'private',
    attachments: OF.attachments, reflections: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })),
  fetchInspirationSaveRequest: vi.fn(async () => { const { ApiError: E } = await import('../src/lib/api/http'); throw new E({ status: 404, code: 'save_not_found', message: 'Not saved yet' }); }),
  fetchInspiration: vi.fn(async (id: string) => ({ id, text: FACTS.inspirations.find(one => one.id === id)?.text ?? '', mayRecall: OF.judged })),
  fetchPrinciples: vi.fn(async () => []), listInspirationReviews: vi.fn(async () => []),
  fetchSaveReaction: vi.fn(), fetchUnsaidReaction: vi.fn(async () => null), markReactionSaid: vi.fn(async () => {}),
  listClaims: vi.fn(async () => ({ claims: [], more: false })), fetchHunch: vi.fn(async () => null),
}));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'first-owner', email: 'first@example.test' },
    profile: { id: 'profile-viewer', name: 'Owner', type: 'human' }, profiles: [], refresh: async () => {}, signOut: async () => {} };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: vi.fn(async () => ({ principles: [], status: { phase: 'ready', eligible: false } })) }));
vi.mock('../src/lib/api/conversations', async original => ({ ...await original<typeof import('../src/lib/api/conversations')>(),
  listConversations: vi.fn(async (profileId: string) => ({ profileId, conversations: [], generationEnabled: false })) }));

let world: MountedWorld | undefined, address = '';
function Address() { address = useLocation().search; return null; }
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory()); localStorage.clear(); sessionStorage.clear(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  FACTS.inspirations = []; OF.attachments = []; OF.judged = true;
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'none' });
});
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });
async function settle(ms = 100, turns = 8) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(4); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } }
async function start() { world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle(); }
async function save(words: string) {
  await pressHomeBar(world!.container, 'New inspiration'); await settle();
  const field = world!.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, words); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await settle();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-dock-save')!.click());
  await settle(50, 6);
}
const $ = (selector: string) => world!.container.querySelector<HTMLElement>(selector);
const said = () => [...world!.container.querySelectorAll('.jar-char-bubble :is(.jar-char-bubble-of, .jar-char-bubble-reading)')].map(one => one.textContent?.trim());
const HEARD = 'I heard that.\nI’ll put it in here.';
const name = () => $('.waka-home-bar-name')?.textContent ?? null;
const LONG = '비가 오는 저녁이면 할머니가 물려준 의자에 앉아서 라디오를 켜 놓고 아무 생각 없이 창밖을 오래 본다';

it('lights a first line over WAKA once, says only that it heard, and a thought still takes the bubble', async () => {
  let answer: SaveReaction = { phase: 'pending', candidates: [] };
  vi.mocked(fetchSaveReaction).mockImplementation(async () => answer);
  await start(); await save(LONG);
  expect(said()).toEqual([HEARD]);
  expect($('.waka-said-whole')?.textContent).toBe(LONG); expect($('.waka-said-whole')!.getAttribute('lang')).toBe('ko');
  expect($('.jar-char-bubble-body')!.textContent, 'the bubble says their words again').not.toMatch(/[가-힣]/u);
  await settle(500, 4); expect($('.jar-char-bubble .chat-thinking-dots'), 'lights as well as the chewing').toBeNull();
  expect($('.waka-under .jar-char-bubble-act, .jar-char-bubble-door'), 'something to press under it').toBeNull();
  answer = { phase: 'ready', outcome: null, link: null, ask: null, thought: 'What is mended is kept.' } as SaveReaction;
  await settle(500, 14);
  expect(said()).toEqual(['From what you saved', 'What is mended is kept.']); expect($('.waka-said-whole')).toBeNull();
});

it('says no more once nothing more is coming', async () => {
  await start(); await save('The chair is mended'); await settle(500, 6);
  expect(said()).toEqual([HEARD]);
});

it('says what it is doing on the second, and never what was written', async () => {
  FACTS.inspirations = [{ id: 'b1', text: 'One from before', daysAgo: 0 }];
  vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'pending', comparing: true } as SaveReaction);
  await start(); await save('The chair is mended'); await settle(500, 6);
  expect(said()).toEqual(['Let me see if it connects to anything.']); expect($('.waka-said-whole')!.textContent).toBe('The chair is mended');
});

it('is for the first three, and pain is only ever "Saved", whichever it is', async () => {
  FACTS.inspirations = [1, 2, 3].map(at => ({ id: `b${at}`, text: `One from before, ${at}`, daysAgo: at }));
  await start(); await save('The chair is mended');
  expect($('.waka-said-whole'), 'the fourth was read back').toBeNull();
  world!.unmount(); FACTS.inspirations = [];
  vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'none', outcome: 'first_of_kind', link: null } as SaveReaction);
  for (const words of ['I want to kill myself', '다 끝내고 싶어']) {
    await start(); await save(words); await settle(500, 6);
    expect(said(), words).toEqual(['Saved']); expect($('.waka-kept-doing, .waka-said-whole'), words).toBeNull();
    world!.unmount(); vi.stubGlobal('indexedDB', new IDBFactory()); localStorage.clear(); sessionStorage.clear();
  }
});

it('stops saying their words back once the server asks for quiet over them, and says only "Saved"', async () => {
  let answer: SaveReaction = { phase: 'pending', candidates: [] };
  vi.mocked(fetchSaveReaction).mockImplementation(async () => answer);
  await start(); await save('할머니 방 시계가 멈춰 있었다'); await settle(250, 2);
  expect($('.waka-said-whole')?.textContent).toBe('할머니 방 시계가 멈춰 있었다');
  answer = { phase: 'none', still: true }; await settle(500, 12);
  expect(said()).toEqual(['Saved']); expect($('.waka-said-whole')).toBeNull();
});

/* 2026-12-30: chewing and swallowing are glad. Words of pain are held, and that is all. */
it('chews on an ordinary line while it is read, and never on one of pain', async () => {
  const read = vi.spyOn(BodyPlayer.prototype, 'read'), play = vi.spyOn(BodyPlayer.prototype, 'play');
  vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'pending', candidates: [] } as SaveReaction);
  try {
    await start(); await save('The chair is mended'); await settle(500, 4);
    expect(read.mock.calls.some(([on]) => on), 'it was not chewing').toBe(true);
    world!.unmount(); vi.stubGlobal('indexedDB', new IDBFactory()); localStorage.clear(); sessionStorage.clear(); read.mockClear(); play.mockClear();
    await start(); await save('I miss her so much I cried all night'); await settle(500, 4);
    expect(said()).toEqual(['Saved']);
    expect(read.mock.calls.filter(([on]) => on)).toEqual([]);
    expect(play.mock.calls.map(([kind]) => kind).filter(kind => ['catch', 'chew', 'gulp'].includes(kind))).toEqual([]);
  } finally { read.mockRestore(); play.mockRestore(); }
});

it('says of a link that it goes to read it only while it does, with nothing over it', async () => {
  OF.attachments = [{ id: '77777777-7777-4777-8777-777777777777', inspirationId: 'x', type: 'link', url: 'https://example.test/a', name: null, contentType: null, size: null, createdAt: new Date().toISOString(), enrichment: null }];
  await start(); await save('https://example.test/a');
  await settle(500, 6);
  expect(said(), 'nothing is reading it').toEqual(['I’ll put the link in here.']); expect($('.waka-said-whole')).toBeNull();
});

it('names the list as the first line goes in, until they do the next thing, once', async () => {
  await start(); expect(name()).toBeNull();
  await save('The chair is mended'); await settle(500, 6);
  expect(name()).toBe('Inspirations'); expect($('.waka-home-bar-name')!.getAttribute('aria-hidden'), 'said twice: the button has its name').toBe('true');
  await settle(500, 40); expect(name(), 'a clock took it').toBe('Inspirations');
  await save('And the table too, then'); await settle(500, 6);
  expect(name(), 'named again').toBeNull();
});

it('says their line of the day before when nothing better is written, once, with the way to it', async () => {
  FACTS.inspirations = [{ id: 'mine', text: 'I keep the mended chair by the window', daysAgo: 1 }];
  await start(); await settle(500, 4);
  expect(said()[1]).toBe('“I keep the mended chair by the window”');
  expect(said()[0]).toBeTruthy();
  /* Its label is the way there, as every kind's is (2026-12-30). */
  const open = $('.jar-char-bubble-door')!; expect(open.title).toBe('Open it');
  await settle(500, 20); expect(said()[1], 'it went by itself').toContain('mended');
  await act(async () => open.click()); await settle();
  expect(new URLSearchParams(address).get('note')).toBe('mine');
  world!.unmount(); await start(); await settle(500, 4);
  expect(said().join(), 'said a second time').not.toContain('mended');
});

it('says nothing of a day with pain in it, and a press of WAKA goes on from the line', async () => {
  FACTS.inspirations = [{ id: 'mine', text: 'I keep the mended chair by the window', daysAgo: 1 }, { id: 'hard', text: 'We broke up today', daysAgo: 1 }];
  await start(); await settle(500, 8);
  expect(said().join()).not.toMatch(/mended|broke/);
  world!.unmount(); FACTS.inspirations = FACTS.inspirations.slice(0, 1);
  OF.judged = false; await start(); await settle(500, 8);
  expect(said().join(), 'nobody has judged it, and it was said back').not.toContain('mended');
  world!.unmount(); vi.mocked(fetchInspiration).mockClear();
  OF.judged = true; await start(); await settle(500, 4);
  expect(said().join()).toContain('mended');
  await act(async () => $('.jar-char-press')!.click()); await settle(500, 2);
  expect(said().join()).not.toContain('mended');
});

it('opens on a thought that landed overnight, not on their line, which waits for a day without one', async () => {
  FACTS.inspirations = [{ id: 'mine', text: 'I keep the mended chair by the window', daysAgo: 1 }];
  let answer: (late: unknown) => void = () => {};
  vi.mocked(fetchUnsaidReaction).mockReturnValueOnce(new Promise(done => { answer = done as never; }));
  await start();
  expect(said(), 'home spoke before it knew').toEqual([]);
  await act(async () => answer({ inspirationId: 'mine', text: 'I keep the mended chair by the window', link: null, thought: 'What is mended is kept.', ask: null, before: true })); await settle();
  expect(said()).toEqual(['From what you saved', 'What is mended is kept.']);
  await settle(500, 20); expect(said(), 'it went by itself').toEqual(['From what you saved', 'What is mended is kept.']);
  world!.unmount(); await start(); await settle(500, 4);
  expect(said().join(), 'their line was lost to it').toContain('mended chair');
});

it('does not wait longer than three seconds to know', async () => {
  FACTS.inspirations = [{ id: 'mine', text: 'I keep the mended chair by the window', daysAgo: 1 }];
  vi.mocked(fetchUnsaidReaction).mockReturnValueOnce(new Promise(() => {}));
  await start(); await settle(500, 7);
  expect(said().join()).toContain('mended chair');
});
