// @vitest-environment jsdom
/** WHAT THE CREATURE GOES BETWEEN (founder, 2026-12-28: "1번이랑 2번 똑같은데?").
 * Its lines are things it has to say: the reading, and a principle held. The
 * day's activity ("you kept one memory today") was the second for months; it
 * came from a request that could be slow, empty or about another wall, and
 * three races were fixed around it here. It went, and they went with it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` supplies the three layers,
 * `lib/api` the group reads, `lib/api/principles` the one principle held,
 * `lib/auth-context` the session. `helpers/render-home` and
 * `helpers/canvas-stub` replace canvas/viewport/clock/randomness; the real
 * world and the real speech state run. */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';

const FACTS = vi.hoisted(() => ({
  inspirations: [{ id: 'kept', text: 'Something I kept', daysAgo: 1 }],
  groups: [] as never[],
}));
/* One principle held: the principles line is offered only to a person who
   holds one (journeys audit, item 9), and these presses cycle through it.
   Hoisted because `vi.mock` factories run before module-level consts. */
const { HELD } = vi.hoisted(() => ({ HELD: { id: '44444444-4444-4444-8444-444444444444', statement: 'Choose what you can undo.', type: 'maxim', state: 'held',
  origin: 'minted', rank: 1, locked: false, heldSince: null, conflictsWithId: null, createdAt: '2026-10-01T00:00:00Z', citedSignals: [] } as never }));
vi.mock('../src/lib/api/principles', async original => ({
  ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: vi.fn(async () => ({ principles: [HELD], status: { phase: 'ready', eligible: false } })),
}));
vi.mock('../src/lib/data', async original => ({
  ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
}));
vi.mock('../src/lib/api', async original => ({
  ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchProfiles: vi.fn(async () => [{ id: 'ouroboros-maintainer', type: 'agent', name: 'Ouroboros maintainer', createdAt: '2026-08-01T00:00:00Z' }]),
  fetchPrinciples: vi.fn(async () => [HELD]),
}));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

let world: MountedWorld;
beforeAll(() => { installCanvasStub(); setViewport(1280, 900); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { localStorage.clear(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); vi.useRealTimers(); });
async function settle() {
  for (let turn = 0; turn < 8; turn += 1) { await world.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(100); }); }
}
const speech = () => world.container.querySelector('.jar-char-bubble:not(.jar-char-bubble--review) .jar-char-bubble-reading')?.textContent?.trim() ?? null;
const dots = () => world.container.querySelectorAll('.jar-char-line-go').length;

it('goes from the first line to the principle and back, a different sentence behind every dot', async () => {
  world = await mountWorld(FACTS); await settle();
  const first = speech(), said = [first];
  expect(dots()).toBe(2);
  for (let i = 1; i < dots(); i += 1) { await act(async () => { world.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click(); }); await settle(); said.push(speech()); }
  expect(said).toContain('Choose what you can undo.');
  expect(new Set(said).size, `the same sentence twice: ${said.join(' | ')}`).toBe(said.length);
  await act(async () => { world.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click(); }); await settle();
  expect(speech()).toBe(first);
});

/* IT SHOWS THAT IT OPENS, STAYS WHILE IT IS READ, AND IS WHERE ITS SAVE COMES
   BACK TO (2026-12-28). It was a sentence with nothing to press; opened by a
   finger it was taken away after six seconds; a save closed onto the first line. */
it('the principle line opens on its saves, is not taken away while open, and a save opened from it closes back to it', async () => {
  const save = 'kept', held = HELD as { citedSignals: unknown[] };
  held.citedSignals = [{ id: 's-1', statement: 'x', examples: [{ text: 'I left the job I could go back to.', createdAt: '2026-10-01T00:00:00Z', inspirationId: save }] }];
  try {
    world = await mountWorld(FACTS); await settle();
    const $ = (selector: string) => world.container.querySelector<HTMLElement>(selector);
    const press = async (selector: string) => { await act(async () => { $(selector)!.click(); }); await settle(); };
    const lines = world.container.querySelectorAll<HTMLElement>('.jar-char-line-go');
    await act(async () => { lines[lines.length - 1]!.click(); }); await settle();
    expect(speech()).toBe('Choose what you can undo.');
    expect($('[data-ground-save]'), 'a save was drawn before a press').toBeNull();
    await press('.jar-char-bubble-more');
    expect($(`.jar-char-bubble [data-ground-save="${save}"]`)).not.toBeNull();
    (document.activeElement as HTMLElement | null)?.blur();
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); }); await settle();
    expect(speech(), 'the opened line was taken away').toBe('Choose what you can undo.');
    await press(`.jar-char-bubble [data-ground-save="${save}"]`);
    await press('.waka-compose-back');
    expect(speech(), 'the save closed onto another line').toBe('Choose what you can undo.');
  } finally { held.citedSignals = []; }
});
