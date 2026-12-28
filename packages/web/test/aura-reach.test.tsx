// @vitest-environment jsdom
/**
 * THE AURA'S REACH IS THE WALL OWNER'S SAVING — ON AN AGENT'S WALL TOO.
 *
 * Founder, 2026-10-21: "the brightness should reflect how much inspirations
 * the person has been saving." `savingLight` is pinned in
 * `saving-light.test.ts`; this suite pins that the running world actually
 * feeds it, on both walls. The agent's case is the regression it exists for:
 * the agent wall's reading was kept on its RESIDENT, `residents` is empty at
 * the start of every run, and the agent's bundle landing on approach IS a
 * rebuild — so on the agent's wall, with its saves loaded, the light went
 * dark until something woke the wall again.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` supplies the three layers
 * (the same five recent saves for whichever profile asks, so the agent has a
 * busy week of its own); `lib/api` the boot reads and an agent in the roster,
 * so its bundle is a real first load on approach; `lib/api/principles` the
 * principle reads; `lib/auth-context` the session. `helpers/render-home` and
 * `helpers/canvas-stub` replace canvas/viewport/clock/randomness; the real
 * world, the real form switch and the real agent bundle loader all run.
 * Appearance is not claimed — `aura` is read off the audit as the numbers the
 * loop drew with, never as pixels.
 */
import { t } from '../src/lib/locales';
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';

/* five saves across the last four days: "a busy week" by the rule */
const FACTS = vi.hoisted(() => ({
  inspirations: [0, 1, 2, 3, 4].map((daysAgo) => ({ id: `kept-${daysAgo}`, text: `Something I kept ${daysAgo}`, daysAgo })),
  groups: [] as never[],
}));

vi.mock('../src/lib/api/principles', async original => ({
  ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: vi.fn(async () => ({ principles: [], status: { phase: 'ready', eligible: false } })),
}));
/* when set, the agent has kept nothing — a dim wall to walk onto */
const AGENT = vi.hoisted(() => ({ empty: false }));
vi.mock('../src/lib/data', async original => {
  const facts = dataMockFrom(FACTS);
  return {
    ...await original<typeof import('../src/lib/data')>(), ...facts,
    loadInspirations: async (profile?: string) =>
      AGENT.empty && profile === 'agent-busy' ? { inspirations: [], total: 0, short: false } : facts.loadInspirations(),
  };
});
vi.mock('../src/lib/api', async original => ({
  ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchPrinciples: vi.fn(async () => []),
  fetchTheWeather: vi.fn(async () => ({ told: null, antechamber: [], days: [] })),
  fetchProfiles: vi.fn(async () => [{ id: 'agent-busy', name: 'Busy agent', type: 'agent', createdAt: '2026-08-01T00:00:00.000Z' }]),
}));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human', preferredLocale: 'en-US' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

let world: MountedWorld;
beforeAll(() => { installCanvasStub(); setViewport(1280, 900); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { localStorage.clear(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
const BUSY_WEEK = FACTS.inspirations.slice();
afterEach(() => { world?.unmount(); vi.useRealTimers(); FACTS.inspirations = BUSY_WEEK.slice(); AGENT.empty = false; });

async function settle(turns = 12) {
  for (let turn = 0; turn < turns; turn += 1) { await world.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(100); }); }
}
/* the creature's own sentence, as `speech-on-switch` reads it */
const speech = () => world.container
  .querySelector('.jar-char-bubble:not(.jar-char-bubble--review) .jar-char-bubble-reading[role="status"]')?.textContent?.trim() ?? null;
const press = () => world.container.querySelector<HTMLButtonElement>('.jar-char-press');
const QUIET = (['worldSayQuiet1', 'worldSayQuiet2', 'worldSayQuiet3'] as const).map(key => t('en-US', key));
const WARM = ['Last week is still on your mind.', 'Something from last week keeps coming back.'];
const FRONTIER = ['Some of what you saved isn’t part of a pattern yet.', 'A few things you saved don’t fit a pattern yet.'];
async function ask(): Promise<string | null> {
  expect(press(), 'the creature has nothing to press').toBeTruthy();
  await act(async () => { press()!.click(); });
  await settle(4);
  return speech();
}

const face = (label: string) =>
  [...world.container.querySelectorAll<HTMLButtonElement>('.jar-char-face')]
    .find(button => button.textContent?.trim() === label);

it('throws the aura wide on your wall after a busy week of saving', async () => {
  world = await mountWorld(FACTS); await settle();
  const { aura, wallKind } = world.audit();
  expect(wallKind).toBe('self');
  expect(aura.reading, 'five saves this week should read as clearly bright').toBeGreaterThanOrEqual(0.6);
  expect(aura.lit, 'the drawn reach never eased up to the reading').toBeGreaterThanOrEqual(0.55);
});

it('sends motes up off a bright aura, on the same reach that draws them', async () => {
  /* Emission read the field's aliveness while drawing read the saving reach,
     so a busy saver whose notes are not yet "alive" emitted nothing at all. */
  world = await mountWorld(FACTS); await settle();
  expect(world.audit().aura.lit).toBeGreaterThan(0.55);
  let rising = 0;
  for (let turn = 0; turn < 20 && rising === 0; turn += 1) {
    await world.step(30);
    rising = world.audit().aura.rising;
  }
  expect(rising, 'a bright aura sent nothing up').toBeGreaterThan(0);
});



it('never calls a bright companion quiet: its words read the same light as its glow', async () => {
  world = await mountWorld(FACTS); await settle();
  expect(world.audit().aura.lit).toBeGreaterThan(0.55);
  const said = await ask();//DBG
  expect(QUIET, `a bright aura said "${said}"`).not.toContain(said);
  expect(WARM, `a bright aura said "${said}"`).not.toContain(said);
});

it('says nothing it cannot know on a dim wall: no guess about last week, no "quiet" on the day of a save (founder, 2026-12-28)', async () => {
  FACTS.inspirations = [30, 31, 32, 33, 34].map((daysAgo) => ({ id: `old-${daysAgo}`, text: `Something old ${daysAgo}`, daysAgo }));
  /* "now" is the newest save, so the quiet stretch is the time since it:
     one save today keeps the dial on today while the rest are weeks old */
  FACTS.inspirations.push({ id: 'today-but-alone', text: 'One today', daysAgo: 0 });
  world = await mountWorld(FACTS); await settle();
  expect(world.audit().aura.lit).toBeLessThanOrEqual(0.55);
  const said = await ask();//DBG
  expect([...QUIET, ...WARM, ...FRONTIER], `a dim aura said "${said}"`).not.toContain(said);
});





/* ═══ A PRESS ON THE CREATURE LIGHTS THE CREATURE ═══════════════════════════
   Founder: "debug why no light when clicking on the character." The canvas
   tap raised the loop's flare, but `.jar-char-press` sits over the creature on
   your own wall and takes the click first, so the body never brightened —
   only a faint CSS gradient faded in over it. These read the loop's own
   numbers: the reach it drew with, before and after the press. */
const OLD_WEEKS = () => {
  FACTS.inspirations = [30, 31, 32, 33, 34].map((daysAgo) => ({ id: `old-${daysAgo}`, text: `Something old ${daysAgo}`, daysAgo }));
  FACTS.inspirations.push({ id: 'today-but-alone', text: 'One today', daysAgo: 0 });
};

it('brightens the creature itself when its press button is clicked, then lets it settle', async () => {
  OLD_WEEKS();
  world = await mountWorld(FACTS); await settle();
  const before = world.audit().aura.lit;
  expect(before, 'the wall should start dim enough for a flare to show').toBeLessThanOrEqual(0.55);
  expect(press(), 'the creature has nothing to press').toBeTruthy();
  await act(async () => { press()!.click(); });
  await world.step(1);
  const lit = world.audit().aura.lit;
  expect(lit - before, `a press moved the reach from ${before} to ${lit}`).toBeGreaterThanOrEqual(0.4);
  /* the flare is an event: 0.7s later it is gone and the reading is back */
  await world.step(60);
  expect(Math.abs(world.audit().aura.lit - before), 'the press left the creature lit').toBeLessThan(0.05);
});

it('a drag to Principles does not light the creature on the swallowed click', async () => {
  OLD_WEEKS();
  world = await mountWorld(FACTS); await settle();
  const before = world.audit().aura.lit;
  const button = press()!;
  await act(async () => {
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7, clientX: 100, clientY: 100 }));
    button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, clientX: 400, clientY: 102 }));
    button.click();
  });
  await world.step(1);
  expect(world.audit().aura.lit - before, 'the click a drag swallows still flared').toBeLessThan(0.1);
});

it("reads the saving, not the press's own flare, when it chooses what to say", async () => {
  /* `sayLine` read the drawn reach, flare included — so the press that asked
     for a sentence pushed a quiet wall over the silence line and came out
     mute. Timers only, no frames: the flare is still at full when the grace
     timer reaches for the loop's line. */
  OLD_WEEKS();
  world = await mountWorld(FACTS); await settle();
  await act(async () => { press()!.click(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(400); });
  expect(world.audit().aura.lit, 'the flare had already decayed; this test is not testing it').toBeGreaterThan(0.55);
  /* The dim band's sentences went on 2026-12-28 (stock guesses), so what is
     said no longer shows which light was read: the source does. */
  expect(readFileSync('src/canvas/simulation.ts', 'utf8')).toMatch(/const shine = savingLit\(\);/);
});

it('with little new, asks something a save can answer, never a status, in both languages (Law 12, 2026-12-28)', () => {
  for (const locale of ['en-US', 'ko-KR'] as const) for (const key of ['worldSayQuiet1', 'worldSayQuiet2', 'worldSayQuiet3', 'worldSayYoung1', 'worldSayYoung2'] as const) {
    const line = t(locale, key);
    expect(line, `${locale} ${key} asks nothing`).toMatch(/\?$/);
    expect(line).not.toMatch(/quiet|nothing new|only a few|not enough|pattern|조용|뜸하|없었네요/i);
  }
});
it('a young wall says its question with the save as the way to answer', async () => {
  FACTS.inspirations = [{ id: 'one', text: 'One thing', daysAgo: 0 }];
  world = await mountWorld(FACTS); await settle();
  const said = await ask();
  expect([t('en-US', 'worldSayYoung1'), t('en-US', 'worldSayYoung2')]).toContain(said);
  expect(world.container.querySelector('.jar-char-bubble [data-invites="save"]')?.textContent).toBe(t('en-US', 'worldBubbleActAdd'));
});
