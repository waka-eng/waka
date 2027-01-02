// @vitest-environment jsdom
/**
 * NOTHING SAVED YET: HOME ASKS FOR THE FIRST SAVE, GLASSES ON (founder,
 * 2026-12-15). Onboarding no longer asks questions; the person lands here.
 *
 * REPLACED 2026-12-27 ("onboarding도 더 공감되고 이쁘고 좋게 만들 수 있으면
 * 고쳐봐"; "saving inspirations is easy and fun"): the person used to land
 * on the import ask and reach the question by a tap on the creature. Now
 * the question is the first and only thing said: one sentence that names
 * what a first-year already has (a screenshot, something someone said), with
 * the bar's ordinary photo button lit as the same capture door. The import ask
 * waits for the first save.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api`, `lib/api/principles` and
 * `lib/data` stand in for the server (no saves, no principles, no weather),
 * `lib/auth-context` signs a person in, and `helpers/render-home` with
 * `helpers/canvas-stub` mount the real home over a stubbed canvas, as every
 * home suite does. `Element.prototype.animate` is given to jsdom, which has
 * no animation engine, because the dissolve only waits where one exists.
 * Timers are faked so the dissolve can be stepped. fake-indexeddb supplies
 * `indexedDB` for the shared capture picker to exercise the real draft store.
 */
import { act } from 'react';
import { IDBFactory } from 'fake-indexeddb';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { DUR } from '../src/lib/motion';
import { writeProfileText } from '../src/lib/profile-storage';
import { forgetChatStands, noteChatStands } from '../src/lib/chat-stands';

const FACTS = vi.hoisted(() => ({
  inspirations: [] as never[],
  groups: [] as never[],
}));
vi.mock('../src/lib/api/principles', async original => ({
  ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: vi.fn(async () => ({ principles: [], status: { phase: 'ready', eligible: false } })),
}));
vi.mock('../src/lib/data', async original => ({
  ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
}));
vi.mock('../src/lib/api', async original => ({
  ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchPrinciples: vi.fn(async () => []),
}));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

let world: MountedWorld;
const hadAnimate = 'animate' in Element.prototype;
beforeAll(() => {
  installCanvasStub(); setViewport(1280, 900);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (!hadAnimate) (Element.prototype as unknown as { animate: () => void }).animate = () => undefined;
});
afterAll(() => { if (!hadAnimate) delete (Element.prototype as unknown as { animate?: unknown }).animate; });
beforeEach(() => { localStorage.clear(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); vi.useRealTimers(); vi.unstubAllGlobals(); forgetChatStands(); });

const jar = () => world.container.querySelector<HTMLElement>('.jar')!;
const bubbles = () => [...world.container.querySelectorAll<HTMLElement>('.jar .jar-char-bubble')];
const press = () => world.container.querySelector<HTMLButtonElement>('.jar-char-press')!;
async function wait(ms: number) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }
async function arrive() { for (let turn = 0; turn < 20; turn += 1) { await world.step(10); await wait(200); } }

const said = () => world.container.querySelector('.jar-char-bubble:not(.jar-pick) .jar-char-bubble-reading')?.textContent?.trim() ?? null;
const sim = () => (window as unknown as { wakaSim: () => { think(on: boolean): void } }).wakaSim();

it('asks for the first save first, glasses on, in one sentence, with the bar and its photo button lit', async () => {
  world = await mountWorld(FACTS);
  await arrive();
  expect(said(), 'the first thing said is not the ask for a first save').toBe('A screenshot, something someone said: save just one?');
  /* one thing to read, and one act that answers it. REPLACES, in part,
     2026-12-27 "no acts in the bubble" (2026-12-28, `FirstAsk`): someone with
     nothing in mind was asked to choose, so the act chooses for them. */
  /* Every bubble says what kind it is, and holds only what is said (founder, 2026-12-30). */
  expect(jar().querySelector('.jar-char-bubble .jar-char-bubble-of')?.textContent).toBe('WAKA asks');
  expect(jar().querySelector('.jar-char-bubble button')).toBeNull();
  expect([...jar().querySelectorAll('.waka-under .jar-char-bubble-acts button')].map(act => act.textContent)).toEqual(['Choose a screenshot']);
  expect(jar().querySelector('.jar-char-bubble[data-invites="save"]'), 'the ask does not point at the bar').not.toBeNull();
  expect(world.container.querySelector('.waka-home-bar-glyph--lit'), 'the sentence names a screenshot and the photo button is not lit').not.toBeNull();
  const think = vi.spyOn(sim(), 'think');
  await act(async () => { press().click(); });
  await wait(DUR.dissolve + 400);
  expect(said()).toBe('A screenshot, something someone said: save just one?');
  if (think.mock.calls.length) expect(think, 'the glasses came off the ask').toHaveBeenLastCalledWith(true);
  /* the bring-in ask was neither shown nor answered */
  expect(Object.keys(localStorage).some(key => /import/i.test(key)), 'the import ask was answered').toBe(false);
});

it('opens their photos in the press, asks for one heard word when the picker is closed empty, and then opens the page to write on', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  world = await mountWorld(FACTS);
  await arrive();
  const picker = document.querySelector<HTMLInputElement>('input[data-capture-door="photos"]')!;
  const opened = vi.spyOn(picker, 'click').mockImplementation(() => undefined);
  const theAct = () => jar().querySelector<HTMLButtonElement>('.waka-under .jar-char-bubble-acts button')!;
  await act(async () => theAct().click());
  expect(opened, 'the act led to a page instead of their photos').toHaveBeenCalledTimes(1);
  const importPicker = document.querySelector<HTMLInputElement>('input[data-import-door="photos"]')!;
  const importOpened = vi.spyOn(importPicker, 'click').mockImplementation(() => undefined);
  await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-home-bar-glyph--lit')!.click());
  expect(opened, 'the dock must open exactly the same picker').toHaveBeenCalledTimes(2);
  expect(importOpened, 'ordinary capture must not enter bulk import').not.toHaveBeenCalled();
  await act(async () => { picker.dispatchEvent(new Event('cancel')); });
  await wait(DUR.dissolve + 400);
  expect(said()).toBe('Then something you heard today.\nOne word is enough.');
  expect(Object.keys(localStorage).some(key => /import/i.test(key)), 'a closed picker was taken for an answer').toBe(false);
  await act(async () => theAct().click()); await wait(400);
  expect(opened).toHaveBeenCalledTimes(2);
  expect(world.container.querySelector('textarea.jar-composer-text'), 'the act did not open the page to write on').not.toBeNull();
});

it('has one thing to say at none, so no dots: the second line asked for the first save again (third walk, 2026-12-26)', async () => {
  world = await mountWorld(FACTS);
  await arrive();
  expect(world.container.querySelectorAll('.jar-char-line-go'), 'dots for a single line').toHaveLength(0);
  await act(async () => { press().click(); });
  await wait(DUR.dissolve + 400);
  expect(said()).toBe('A screenshot, something someone said: save just one?');
  /* a second tap has nowhere else to go: the same ask, never "Save your first one" */
  await act(async () => { press().click(); });
  await wait(DUR.dissolve + 400);
  expect(said()).toBe('A screenshot, something someone said: save just one?');
  expect(world.container.querySelectorAll('.jar-char-line-go')).toHaveLength(0);
});

it('centres the bar at none: the Saves circle gives up its place', async () => {
  world = await mountWorld(FACTS);
  await arrive();
  expect(world.container.querySelector('.waka-home-bar-saves[data-none]')).not.toBeNull();
  const { readFileSync } = await import('node:fs'); const { dirname, resolve } = await import('node:path'); const { fileURLToPath } = await import('node:url');
  const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/claims.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  expect(css, 'the empty circle still holds its place').toMatch(/\.waka-home-bar-saves\[data-none\] \{ display: none; \}/);
});

/* NOTHING SAVED, NOTHING TO CHAT ABOUT (founder, 2026-12-26: "Every single
   text and design component must earn its place"). This REPLACES, in part,
   the 2026-12-15 ruling pinned above ("make … the bottom bar centered with
   what's already there": the pill and Chat centred as one group): the pill
   is now what is there, alone, on the creature's line, where it stands in
   every other state. */
it('draws no round Chat at none either: the pill stands alone on the centre line', async () => {
  world = await mountWorld(FACTS);
  await arrive();
  const chat = world.container.querySelector<HTMLButtonElement>('.waka-home-bar-chat')!;
  expect(chat.hasAttribute('data-nothing'), 'Chat is drawn with nothing to chat about').toBe(true);
  expect(chat.disabled).toBe(true);
  expect(chat.getAttribute('aria-hidden')).toBe('true');
  /* 2026-12-27 (founder: "이거 커지기 보다 그냥 노트 화면 열던게 나았던거
     같음"): the pill is the door to the notepad and never a field, so no
     question is typed here. A brand-new person saves first; the round Chat
     arrives with the first save. */
  expect(world.container.querySelector('.waka-home-bar-pill textarea, .waka-home-bar-pill input:not([type="file"])')).toBeNull();
  expect(world.container.querySelector('.waka-home-bar-pill button.waka-home-bar-field'), 'the pill offers no way to save').not.toBeNull();
});

/* BUT AN EARLIER CHAT KEEPS ITS DOOR (2026-12-26). With nothing saved the
   circle was the one way from home back to a chat that already exists;
   without it that chat could not be reached from home at all. What
   says a chat stands is `chat-stands`, fed by reads and writes the page
   already makes (`chat-stands.test.tsx`); here it is told directly. The
   pill does not move for it: Saves holds its place unseen while Chat is
   drawn, and gives it up when Chat goes. */
it('draws the round Chat at none when an earlier chat stands, and takes it away with the last chat', async () => {
  world = await mountWorld(FACTS);
  await arrive();
  /* as when `/auth/me` answers (the fixture's own answer names nobody) */
  await act(async () => { noteChatStands(VIEWER_ID, true); });
  const chat = () => world.container.querySelector<HTMLButtonElement>('.waka-home-bar-chat')!;
  const saves = () => world.container.querySelector<HTMLButtonElement>('.waka-home-bar-saves')!;
  expect(chat().hasAttribute('data-nothing'), 'an earlier chat cannot be reached from home').toBe(false);
  expect(chat().disabled).toBe(false);
  expect(chat().getAttribute('aria-hidden')).toBeNull();
  expect(saves().hasAttribute('data-none')).toBe(true);
  expect(saves().hasAttribute('data-held'), 'the pill is off the centre line beside a lone Chat').toBe(true);
  await act(async () => { chat().click(); }); await wait(400);
  expect(world.container.querySelector('.waka-over--talk'), 'the circle did not open a chat').not.toBeNull();
  /* the last chat is deleted: the circle goes, and Saves gives up its place again */
  await act(async () => { noteChatStands(VIEWER_ID, false); });
  expect(chat().hasAttribute('data-nothing')).toBe(true);
  expect(saves().hasAttribute('data-held')).toBe(false);
  /* a chat is begun: it is back */
  await act(async () => { noteChatStands(VIEWER_ID, true); });
  expect(chat().hasAttribute('data-nothing')).toBe(false);
});

it("is not drawn for another profile's chat", async () => {
  world = await mountWorld(FACTS);
  await arrive();
  await act(async () => { noteChatStands('profile-someone-else', true); });
  expect(world.container.querySelector('.waka-home-bar-chat')!.hasAttribute('data-nothing')).toBe(true);
});

/* 2026-12-30: somebody who came by a program's invitation has its lines beside their own, so 내 영감 stands before they
   have saved anything, and with no Chat across from it the bar leaned to the left until the first save. */
it('has its three places from the first landing after an invitation', async () => {
  writeProfileText({ accountId: 'account-1', profileId: VIEWER_ID }, 'weekSeats', JSON.stringify([{ id: 'c-1', name: 'Winter workshop', timezone: 'Asia/Seoul', moments: [] }]));
  world = await mountWorld(FACTS); await arrive();
  const place = (name: string) => world.container.querySelector<HTMLButtonElement>(`.waka-home-bar-${name}`)!;
  expect([place('saves').disabled, place('chat').disabled, place('chat').hasAttribute('data-nothing')], 'one side of the bar is empty').toEqual([false, false, false]);
  await act(async () => { place('chat').click(); }); await wait(400);
  expect(world.container.querySelector('.waka-over--talk')).not.toBeNull();
});
