// @vitest-environment jsdom
/**
 * "NOT QUITE" REWRITES A READING IN FRONT OF YOU (insight goal, phase 4,
 * 2026-11-26; canvas board "Not quite").
 *
 * A long press on the reading offers Not quite; the creature asks "What's
 * closer?", the answer is typed in the home bar, the server hears it as
 * "partly" with those words, the old line stands struck through while it
 * rethinks, and the new reading takes its place when it lands.
 *
 * 2026-12-31: a line of this reading has Edit alone. The line here is one of an
 * earlier reading, said in the place of a question, which only this corrects.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`,
 * `lib/data` (the reading the world reads, which changes once the answer is
 * in), `lib/api` (the verbs a mounted world asks for on boot, and
 * `createFeedback`, the answer's one write), `lib/auth-context` (a signed-in
 * owner) and the canvas (`helpers/canvas-stub`). The page, the bar and the
 * bubble are the shipped ones.
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA.
 */
import { wayOn } from './helpers/under-waka';
import { lineMark } from '../src/lib/line-mark';
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { createFeedback } from '../src/lib/api';

const FACTS = vi.hoisted(() => ({ inspirations: [
  { id: 'river', text: 'Walked home the long way to hear the river.', daysAgo: 1 },
  { id: 'quit', text: 'I want to quit my job and build something of my own.', daysAgo: 2 },
] }));
const SAVE = vi.hoisted(() => ({ inspirationId: 'river', preview: 'Walked home the long way to hear the river.', quote: null, attachments: [], savedAt: '2026-08-15T10:00:00.000Z', lit: [], litFrom: null }));
const READING = vi.hoisted(() => ({ body: 'You keep saving ways out.', version: 1, old: undefined as string | undefined, second: null as string | null }));
vi.mock('../src/lib/data', async (original) => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadSignals: async () => [{ id: 'sig', inspirationIds: ['river', 'quit'], statement: 'Choosing your own path', status: 'active',
    confidence: 60, evidenceCount: 2, lastEvidenceMs: Date.now(), createdMs: Date.now(), locked: false, unsupported: false }],
  loadTopOfMind: async () => ({ id: `reading-${READING.version}`, version: READING.version, reason: 'initial', createdMs: Date.now(), entries: [{
    id: 'ask', type: 'pattern', body: 'What would you leave first?', notBehind: true, states: { entryId: 'entry', text: READING.body, old: READING.old, groundSaves: [SAVE] },
    belief: null, prompt: null, locked: false, pinned: false,
    dismissed: false, sortOrder: 0, citedSignals: [{ id: 'sig', statement: 'Choosing your own path' }], createdMs: Date.now() },
    ...(READING.second ? [{ id: 'second', type: 'pattern', body: READING.second, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder: 1, citedSignals: [], createdMs: Date.now() }] : [])] }),
}));
vi.mock('../src/lib/api', async (original) => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  createFeedback: vi.fn(async () => ({ id: 'f', profileId: 'p', targetType: 'top_of_mind_entry', targetId: 'entry', value: 'partly', correctionText: 'x', createdAt: '' })) }));
vi.mock('../src/lib/auth-context', async (original) => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

let world: MountedWorld | undefined;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { localStorage.clear(); READING.body = 'You keep saving ways out.'; READING.version = 1; READING.old = undefined; READING.second = null; vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); });
async function settle(ms = 100) { for (let turn = 0; turn < 8; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } }
const bubble = () => world!.container.querySelector('.jar-char-bubble')?.textContent ?? '';

it('asks what is closer, takes the answer in the bar, and shows the new reading when it lands', async () => {
  world = await mountWorld(FACTS); await settle();
  /* 2026-12-28: every answer to the line is behind the ⋯ of the page its row opens */
  await act(async () => wayOn(world!.container)!.click()); await settle();
  await act(async () => document.querySelector<HTMLButtonElement>('.waka-line-more > button')!.click());
  const notQuite = [...document.querySelectorAll<HTMLButtonElement>('.waka-line-more [role="menuitem"]')].find(b => b.textContent === 'Not quite');
  expect(notQuite, 'the ⋯ does not offer Not quite').toBeTruthy();
  await act(async () => notQuite!.click()); await settle();
  /* 2026-12-28: asked once, by the field; the line being corrected stays to be looked at */
  expect(bubble()).toContain('You keep saving ways out.'); expect(bubble()).not.toContain('What fits better?');
  expect(world.container.querySelector('.waka-reading-old')).toBeNull();
  const field = world.container.querySelector<HTMLInputElement>('.waka-home-bar-answer-field');
  expect(field, 'the bar did not become the answer box').not.toBeNull();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'Room to grow, not a way out.');
    field!.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => world!.container.querySelector<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit());
  await settle();
  expect(vi.mocked(createFeedback)).toHaveBeenCalledWith({ targetType: 'top_of_mind_entry', targetId: 'entry', value: 'partly', correctionText: 'Room to grow, not a way out.' });
  expect(world.container.querySelector('.waka-reading-old')?.textContent, 'the answered line is not shown struck').toBe('You keep saving ways out.');
  expect(bubble()).toContain('Rethinking');
  READING.body = 'You keep saving places to grow, not ways out.'; READING.version = 2;
  await settle(1000);
  expect(bubble(), 'the new reading did not take its place').toContain('You keep saving places to grow, not ways out.');
  expect(world.container.querySelector('.waka-reading-old')).toBeNull();
});

/** Read on an earlier day, so the one not read yet stands before it. */
const readBefore = (line: string) => localStorage.setItem(`waka:lines-read:${VIEWER_ID}`, JSON.stringify([[lineMark(line), '2026-05-20']]));
/** Presses Not quite on the line's page and sends what is closer. */
async function correct(words: string) {
  await act(async () => wayOn(world!.container)!.click()); await settle();
  await act(async () => document.querySelector<HTMLButtonElement>('.waka-line-more > button')!.click());
  await act(async () => [...document.querySelectorAll<HTMLButtonElement>('.waka-line-more [role="menuitem"]')].find(b => b.textContent === 'Not quite')!.click()); await settle();
  const field = world!.container.querySelector<HTMLInputElement>('.waka-home-bar-answer-field')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, words); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await act(async () => world!.container.querySelector<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit()); await settle();
}

it('when nothing closer comes of it, their own words stand where the line was, and the line stays crossed out', async () => {
  world = await mountWorld(FACTS); await settle();
  await correct('Room to grow, not a way out.');
  expect(bubble()).toContain('Rethinking');
  /* The next version still has the line; the server says what they put there. */
  READING.old = READING.body; READING.body = 'Room to grow, not a way out.'; READING.version = 2;
  await settle(1000);
  expect(bubble()).not.toContain('Rethinking');
  expect(world.container.querySelector('.jar-char-bubble del')?.textContent).toBe('You keep saving ways out.');
  expect(world.container.querySelector('.jar-char-bubble-reading')?.textContent).toBe('Room to grow, not a way out.');
  /* Its page says the same, and offers no question written for the crossed line, nor a second Not quite. */
  await act(async () => wayOn(world!.container)!.click()); await settle();
  expect(document.querySelector('.waka-over--line del')?.textContent).toBe('You keep saving ways out.');
  expect(document.querySelector('.waka-line-said')?.textContent).toBe('Room to grow, not a way out.');
  expect(document.querySelector('.waka-line-ask')).toBeNull();
  await act(async () => document.querySelector<HTMLButtonElement>('.waka-line-more > button')?.click());
  expect([...document.querySelectorAll('.waka-line-more [role="menuitem"]')].map(b => b.textContent)).not.toContain('Not quite');
});

/* 2026-12-30: "Rethinking…" stood up to a minute and a half, with no dots and a WAKA that did nothing when pressed. */
it('while it thinks again they can go on, what they read then stays, and the new sentence waits behind its dot', async () => {
  READING.second = 'You keep the early train for yourself.'; readBefore(READING.second);
  world = await mountWorld(FACTS); await settle();
  const dots = () => [...world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')], at = () => dots().findIndex(dot => dot.getAttribute('aria-current') === 'true');
  expect(dots()).toHaveLength(2);
  await correct('Room to grow, not a way out.');
  expect(bubble()).toContain('Rethinking'); expect([dots().length, at()], 'nowhere to go on to').toEqual([2, 0]);
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle();
  expect(bubble()).toContain(READING.second); expect(world.container.querySelectorAll('.waka-feel-one').length, 'nothing can be felt at it').toBeGreaterThan(0);
  /* back to the one it thinks about, and on again */
  await act(async () => dots()[0]!.click()); await settle(); expect(bubble()).toContain('Rethinking');
  await act(async () => dots()[1]!.click()); await settle();
  READING.body = 'You keep saving places to grow, not ways out.'; READING.version = 2; await settle(1000);
  expect(bubble(), 'what they were reading was taken from under them').toContain(READING.second); expect(at()).toBe(1);
  await act(async () => dots()[0]!.click()); await settle();
  expect(bubble()).toContain('You keep saving places to grow, not ways out.'); expect(bubble()).not.toContain('Rethinking');
});

it('a correction that did not go after they went on: what they read stays, and the bar brings the words back', async () => {
  READING.second = 'You keep the early train for yourself.'; readBefore(READING.second); let fail!: () => void;
  vi.mocked(createFeedback).mockImplementationOnce(() => new Promise((_, no) => { fail = () => no(new Error('down')); }));
  world = await mountWorld(FACTS); await settle();
  await correct('Room to grow, not a way out.');
  await act(async () => world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')[1]!.click()); await settle();
  await act(async () => fail()); await settle();
  expect(bubble()).toContain(READING.second); expect(world.container.querySelector('.waka-home-bar-answer-field')).toBeNull();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-home-bar-notice-open')!.click()); await settle();
  expect(bubble()).toContain('You keep saving ways out.');
  expect(world.container.querySelector<HTMLInputElement>('.waka-home-bar-answer-field')!.value).toBe('Room to grow, not a way out.');
});

/* HELP NEVER WAITS (2026-12-31): what they typed under "Not quite" was read for this by nobody. */
it('the way to somebody: from the press, over what they read next once it did not go, and gone when it is put away', async () => {
  READING.second = 'You keep the early train for yourself.'; readBefore(READING.second); let fail!: () => void;
  vi.mocked(createFeedback).mockImplementationOnce(() => new Promise((_, no) => { fail = () => no(new Error('down')); }));
  const ways = () => world!.container.querySelectorAll('.waka-here-way button');
  world = await mountWorld(FACTS); await settle(); await correct('I want to die'); expect(ways(), 'it waited for the answer').toHaveLength(1);
  await act(async () => world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')[1]!.click()); await settle(); expect(ways(), 'it stood past their next press').toHaveLength(0);
  await act(async () => fail()); await settle(); expect(bubble(), 'what they read was moved').toContain(READING.second); expect(ways()).toHaveLength(1);
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-home-bar-notice-open')!.click()); await settle(); expect(ways()).toHaveLength(1);
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-home-bar-answer-back')!.click()); await settle(); expect(ways()).toHaveLength(0);
});
