// @vitest-environment jsdom
/**
 * THE ACTIVITY LINE IS SAID ONCE, IN ITS FINAL WORDS (2026-12-26).
 *
 * Founder law: "the world never moves unless the user moved it". The
 * creature's second line takes its words from a request (`/weather`). It
 * used to draw its resting question the moment it was pressed for, and swap
 * to what the request found when that came back: one press, two sentences,
 * the second without a press. Now the line is held until its words are
 * known (the answer, or the creature's own line once the grace is up) and
 * wells up once.
 *
 * Every test here records EVERY text the bubble shows after the press, by a
 * MutationObserver on the home, and fails if a second text follows the
 * first without another interaction.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api`, `lib/api/principles` and
 * `lib/data` stand in for the server (one save, no principles), and
 * `fetchTheWeather` is a promise the test answers when it chooses, because
 * the fault is what is on screen BETWEEN the press and the answer.
 * `lib/auth-context` signs a person in; `helpers/render-home` with
 * `helpers/canvas-stub` mount the real home over a stubbed canvas, as every
 * home suite does. `Element.prototype.animate` is given to jsdom so the
 * dissolve a press starts really waits. Timers are faked to step it.
 */
import { act } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { fetchTheWeather, type ApiWeather } from '../src/lib/api';
import { DUR } from '../src/lib/motion';
import { t } from '../src/lib/locales';

const FACTS = vi.hoisted(() => ({
  inspirations: [{ id: 'kept', text: 'Something I kept', daysAgo: 1 }],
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
  fetchTheWeather: vi.fn(),
}));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

const WEATHER: ApiWeather = { told: null, antechamber: [],
  days: [{ daysAgo: 0, label: 'today', sentences: [{ text: 'you kept one memory', backing: 'inspirations' }] }] };
const RESTING = t('en-US', 'worldCompanionChatPrompt');

let world: MountedWorld;
const hadAnimate = 'animate' in Element.prototype;
beforeAll(() => {
  installCanvasStub(); setViewport(1280, 900);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (!hadAnimate) (Element.prototype as unknown as { animate: () => void }).animate = () => undefined;
});
afterAll(() => { if (!hadAnimate) delete (Element.prototype as unknown as { animate?: unknown }).animate; });
beforeEach(() => { localStorage.clear(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); vi.mocked(fetchTheWeather).mockReset(); });
afterEach(() => { watcher?.disconnect(); world?.unmount(); vi.useRealTimers(); });

async function wait(ms: number) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }
async function arrive() { for (let turn = 0; turn < 20; turn += 1) { await world.step(10); await wait(200); } }
const said = () => world.container.querySelector('.jar-char-bubble:not(.jar-char-bubble--review) .jar-char-bubble-reading')?.textContent?.trim() || null;
const dots = () => [...world.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')];
const litDot = () => dots().findIndex(dot => dot.getAttribute('aria-current') === 'true');

/** Every distinct text the bubble showed, in order, from `watch()` on. A
    bubble that is not drawn is recorded as null. */
let watcher: MutationObserver | null = null;
function watch(): Array<string | null> {
  const seen: Array<string | null> = [said()];
  const note = () => { const now = said(); if (seen[seen.length - 1] !== now) seen.push(now); };
  watcher = new MutationObserver(note);
  watcher.observe(world.container, { subtree: true, childList: true, characterData: true });
  return seen;
}
/** Presses the second line's dot and returns what the bubble showed from
    the moment the old line was gone. */
async function pressSecondLine(): Promise<Array<string | null>> {
  expect(dots().length, 'there is no second line to press').toBeGreaterThan(1);
  const before = said();
  await act(async () => { dots()[1]!.click(); });
  const seen = watch();
  expect(seen).toEqual([before]); /* the old line, dissolving */
  return seen;
}
/** What the activity line showed: everything after the old line and the gap. */
const lineShowed = (seen: Array<string | null>) => seen.slice(1).filter(text => text !== null);

it('says what the day found once, and never its resting question first', async () => {
  let answer!: (weather: ApiWeather) => void;
  vi.mocked(fetchTheWeather).mockImplementation(() => new Promise(resolve => { answer = resolve; }));
  world = await mountWorld(FACTS); await arrive();
  const seen = await pressSecondLine();
  /* the old line has dissolved; the answer is still out */
  await wait(DUR.dissolve);
  expect(litDot(), 'the dot the person pressed is lit').toBe(1);
  expect(said(), 'the line was drawn before its words were known').toBeNull();
  await wait(100);
  expect(said()).toBeNull();
  await act(async () => { answer(WEATHER); });
  expect(said()).toBe('You kept one memory today.');
  await wait(1500);
  expect(lineShowed(seen), 'the line changed its words with no press').toEqual(['You kept one memory today.']);
});

it('an answer that is back before the old line has gone is simply there: no gap, no second text', async () => {
  vi.mocked(fetchTheWeather).mockResolvedValue(WEATHER);
  world = await mountWorld(FACTS); await arrive();
  const seen = await pressSecondLine();
  /* asked for at the press, not after the dissolve */
  expect(fetchTheWeather).toHaveBeenCalledTimes(1);
  await wait(DUR.dissolve);
  expect(said()).toBe('You kept one memory today.');
  await wait(1500);
  expect(seen.slice(1), 'a gap or a second text').toEqual(['You kept one memory today.']);
  expect(fetchTheWeather, 'the press asked twice').toHaveBeenCalledTimes(1);
});

it('with nothing new to report it says its resting question, once', async () => {
  vi.mocked(fetchTheWeather).mockResolvedValue({ told: null, antechamber: [], days: [] });
  world = await mountWorld(FACTS); await arrive();
  const seen = await pressSecondLine();
  await wait(DUR.dissolve + 1500);
  expect(lineShowed(seen)).toHaveLength(1);
  expect(lineShowed(seen)[0]).toBeTruthy();
});

it('a request that never answers is given the grace and no longer; a late answer does not replace what was said', async () => {
  let answer!: (weather: ApiWeather) => void;
  vi.mocked(fetchTheWeather).mockImplementation(() => new Promise(resolve => { answer = resolve; }));
  world = await mountWorld(FACTS); await arrive();
  const seen = await pressSecondLine();
  await wait(DUR.dissolve + 400);
  const own = said();
  expect(own, 'the press went unanswered').toBeTruthy();
  await act(async () => { answer(WEATHER); });
  await wait(1500);
  expect(lineShowed(seen), 'a late answer replaced the line').toEqual([own]);
});

it('a request that fails says the creature\'s own line once', async () => {
  vi.mocked(fetchTheWeather).mockRejectedValue(new Error('offline'));
  world = await mountWorld(FACTS); await arrive();
  const seen = await pressSecondLine();
  await wait(DUR.dissolve + 1500);
  expect(lineShowed(seen)).toHaveLength(1);
  expect(lineShowed(seen)[0]).not.toBe(RESTING);
});
