// @vitest-environment jsdom
/**
 * BEFORE IT ASKS FOR A FIRST SAVE WAKA OFFERS A SECRET, ONCE (2026-12-30).
 * Nobody has a press more to their first words than before unless they want it:
 * the bar writes over it, and Later is the first ask of today.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api`, `lib/api/principles` and
 * `lib/data` stand in for the server (nothing saved), `lib/auth-context` signs a
 * person in, `lib/cohort-membership` says whether they are in a program, and
 * `helpers/render-home` with `helpers/canvas-stub` mount the real home over a
 * stubbed canvas. The build's switch, `VITE_WAKA_SECRET`, is on for this file alone. Timers are
 * faked so the shape can be waited out.
 */
import { act } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';

const FACTS = vi.hoisted(() => {
  vi.stubEnv('VITE_WAKA_SECRET', '1');
  return { inspirations: [] as never[], groups: [] as never[], seats: [] as unknown[] };
});
vi.mock('../src/lib/api/principles', async original => ({
  ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: vi.fn(async () => ({ principles: [], status: { phase: 'ready', eligible: false } })),
}));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS) }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS), fetchPrinciples: vi.fn(async () => []) }));
vi.mock('../src/lib/cohort-membership', async original => ({
  ...await original<typeof import('../src/lib/cohort-membership')>(), cohortSeats: vi.fn(async () => FACTS.seats), seatsSeen: () => FACTS.seats,
}));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

let world: MountedWorld;
const hadAnimate = 'animate' in Element.prototype;
beforeAll(() => {
  installCanvasStub(); setViewport(390, 664);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (!hadAnimate) (Element.prototype as unknown as { animate: () => void }).animate = () => undefined;
});
afterAll(() => { if (!hadAnimate) delete (Element.prototype as unknown as { animate?: unknown }).animate; vi.unstubAllEnvs(); });
beforeEach(() => { localStorage.clear(); FACTS.seats = []; vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); vi.useRealTimers(); });

const ASK = 'Do not show this\nto anybody.', TODAY = 'A screenshot, something someone said: save just one?';
const bubble = () => world.container.querySelector<HTMLElement>('.jar-char-bubble:not(.jar-pick)')!;
const said = () => bubble()?.querySelector('.jar-char-bubble-reading')?.textContent?.trim() ?? null;
const acts = () => [...(bubble()?.querySelectorAll<HTMLButtonElement>('.jar-char-bubble-acts button') ?? [])];
const press = async (words: string) => {
  const found = [...world.container.querySelectorAll<HTMLButtonElement>('button')].find(one => one.textContent === words);
  expect(found, `no "${words}" to press`).toBeDefined(); await act(async () => { found!.click(); await vi.dynamicImportSettled(); });
};
async function wait(ms: number) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }
async function arrive() { world = await mountWorld(FACTS); for (let turn = 0; turn < 20; turn += 1) { await world.step(10); await wait(200); } }
const sim = () => (window as unknown as { wakaSim: () => { think(on: boolean): void; shape(kind: string | null): void } }).wakaSim();

it('offers it with its glasses off, does it, says what it did, comes back when told, and then asks for one of theirs', async () => {
  await arrive();
  expect(said()).toBe(ASK); expect(acts().map(one => one.textContent)).toEqual(['Let me see', 'Later']);
  const shape = vi.spyOn(sim(), 'shape'), think = vi.spyOn(sim(), 'think');
  await press('Let me see');
  expect(shape).toHaveBeenLastCalledWith(expect.stringMatching(/^(melt|grow|headstand|stretch|shrink|peek)$/));
  expect(bubble().querySelector('[data-secret-out]'), 'its bubble stands in front of it').not.toBeNull();
  await wait(3400);
  expect(world.container.querySelector('.waka-secret-foot [role="status"]')?.textContent).toMatch(/^WAKA /);
  expect(document.activeElement?.textContent).toBe('Come back');
  await wait(60_000); expect(shape, 'it ended by itself').toHaveBeenCalledTimes(1);
  await press('Come back'); expect(shape).toHaveBeenLastCalledWith(null); await wait(600);
  expect(said()).toBe('My secret, then yours.\nOne thing from today?');
  expect(bubble().querySelector('.waka-secret-who')?.textContent).toBe('This one really is only for you.');
  expect(think.mock.calls.some(([on]) => on), 'the glasses came on').toBe(false);
  await press('Write it'); await wait(400);
  expect(world.container.querySelector('textarea.jar-composer-text')).not.toBeNull();
});

it('put off, it is the first ask of today, and never comes again', async () => {
  await arrive(); await press('Later'); expect(said()).toBe(TODAY);
  world.unmount(); await arrive(); expect(said()).toBe(TODAY);
});

it('writing passes it by in one press, and it is over', async () => {
  await arrive(); expect(said()).toBe(ASK);
  await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-home-bar-door')!.click()); await wait(400);
  expect(world.container.querySelector('textarea.jar-composer-text'), 'a press more than today').not.toBeNull();
  world.unmount(); await arrive(); expect(said()).toBe(TODAY);
});

it('in a program, where what they write can be shown, it promises only what is true', async () => {
  FACTS.seats = [{ id: 'c1', name: 'A winter', moments: [] }];
  await arrive(); await press('Let me see'); await wait(3400); await press('Come back'); await wait(600);
  expect(bubble().querySelector('.waka-secret-who')?.textContent).toBe('Only you see this until you show it.');
});
