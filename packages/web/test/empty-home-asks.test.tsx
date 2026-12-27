// @vitest-environment jsdom
/**
 * NOTHING SAVED YET: HOME ASKS FOR THE FIRST SAVE, GLASSES ON (founder,
 * 2026-12-15). Onboarding no longer asks questions; the person lands here,
 * on the import ask, and a tap on the creature moves past it to "What's
 * something that recently inspired you?" with the reading glasses on and
 * the bar lit as the place to answer. The import ask is set aside for the
 * visit only, never answered.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api`, `lib/api/principles` and
 * `lib/data` stand in for the server (no saves, no principles, no weather),
 * `lib/auth-context` signs a person in, and `helpers/render-home` with
 * `helpers/canvas-stub` mount the real home over a stubbed canvas, as every
 * home suite does. `Element.prototype.animate` is given to jsdom, which has
 * no animation engine, because the dissolve only waits where one exists.
 * Timers are faked so the dissolve can be stepped.
 */
import { act } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { DUR } from '../src/lib/motion';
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
  fetchTheWeather: vi.fn(async () => ({ told: null, antechamber: [], days: [] })),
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
afterEach(() => { world?.unmount(); vi.useRealTimers(); forgetChatStands(); });

const jar = () => world.container.querySelector<HTMLElement>('.jar')!;
const bubbles = () => [...world.container.querySelectorAll<HTMLElement>('.jar .jar-char-bubble')];
const press = () => world.container.querySelector<HTMLButtonElement>('.jar-char-press')!;
async function wait(ms: number) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }
async function arrive() { for (let turn = 0; turn < 20; turn += 1) { await world.step(10); await wait(200); } }

const said = () => world.container.querySelector('.jar-char-bubble:not(.jar-char-bubble--review) .jar-char-bubble-reading')?.textContent?.trim() ?? null;
const sim = () => (window as unknown as { wakaSim: () => { think(on: boolean): void } }).wakaSim();

it('a tap past the import ask asks for the first save, glasses on, and lights the bar', async () => {
  world = await mountWorld(FACTS);
  await arrive();
  expect(said(), 'the first screen is not the import ask').toBe('Saved things in other apps? Bring them here and I’ll read them today.');
  const think = vi.spyOn(sim(), 'think');
  await act(async () => { press().click(); });
  await wait(DUR.dissolve + 400);
  expect(said()).toBe('What’s something that recently inspired you?');
  expect(think, 'the glasses did not go on for the ask').toHaveBeenLastCalledWith(true);
  expect(jar().querySelector('.jar-char-bubble[data-invites="save"]'), 'the ask does not point at the bar').not.toBeNull();
  /* set aside for this visit, not answered: nothing was remembered */
  expect(Object.keys(localStorage).some(key => /import/i.test(key)), 'the import ask was answered by a tap').toBe(false);
});

it('has one thing to say at none, so no dots: the second line asked for the first save again (third walk, 2026-12-26)', async () => {
  world = await mountWorld(FACTS);
  await arrive();
  expect(world.container.querySelectorAll('.jar-char-line-go'), 'dots for a single line').toHaveLength(0);
  await act(async () => { press().click(); });
  await wait(DUR.dissolve + 400);
  expect(said()).toBe('What’s something that recently inspired you?');
  /* a second tap has nowhere else to go: the same ask, never "Save your first one" */
  await act(async () => { press().click(); });
  await wait(DUR.dissolve + 400);
  expect(said()).toBe('What’s something that recently inspired you?');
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
