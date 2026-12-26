// @vitest-environment jsdom
/**
 * INTRODUCTIONS ON HOME (design "Introductions: visit, preview, shared line,
 * chat, ended", 2026-11-29), on the founder's privacy rule: nothing of
 * either person's saves, readings or principles is ever shown.
 *
 * The board's states: the visit (their creature, the real one, in lavender
 * light, no words), the preview ("This is all they'll see"), sent, the
 * shared line, the anonymous chat, and ended ("Nothing was shared."). Plus
 * the first ask that turns introductions on.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`,
 * `lib/data`, `lib/api` (the boot verbs, and the introduction verbs), `lib/auth-context` (a signed-in owner) and
 * the canvas (`helpers/canvas-stub`). The page, the bubble and the visiting
 * creature (`Companion`) are the shipped ones.
 */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { answerIntroduction, dismissIntroduction, endIntroduction, fetchIntroductionMessages, fetchIntroductions, previewIntroduction, sayIntroductionHello, sendIntroductionMessage, setIntroductionConsent, type ApiIntroductionState } from '../src/lib/api';
import { INTRODUCTIONS_CHANGED } from '../src/lib/introductions';

const FACTS = vi.hoisted(() => ({ inspirations: [
  { id: 'river', text: 'Walked home the long way to hear the river.', daysAgo: 1 },
  { id: 'quit', text: 'I want to quit my job and build something of my own.', daysAgo: 2 },
] }));
const STATE = vi.hoisted(() => ({ now: null as unknown as ApiIntroductionState }));
const LINE = vi.hoisted(() => "You're both drawn to small daily rituals.");
vi.mock('../src/lib/data', async (original) => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS) }));
vi.mock('../src/lib/api', async (original) => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchHunch: vi.fn(async () => null),
  fetchIntroductions: vi.fn(async () => STATE.now),
  setIntroductionConsent: vi.fn(async () => undefined),
  sayIntroductionHello: vi.fn(async () => ({ id: 'i1', stage: 'waiting' })),
  previewIntroduction: vi.fn(async () => ({ line: LINE })),
  answerIntroduction: vi.fn(async () => ({ id: 'i1', stage: 'sent' })),
  endIntroduction: vi.fn(async () => ({ id: 'i1', stage: 'ended', by: 'you', off: false, shared: false })),
  dismissIntroduction: vi.fn(async () => undefined),
  fetchIntroductionMessages: vi.fn(async () => []),
  sendIntroductionMessage: vi.fn(async (_id: string, body: string) => ({ id: `m-${body}`, mine: true, body, at: new Date(0).toISOString() })) }));
vi.mock('../src/lib/auth-context', async (original) => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

const base = (over: Partial<ApiIntroductionState>): ApiIntroductionState =>
  ({ available: true, consent: { enabled: true, answered: true }, offerConsent: false, introduction: null, ...over });

let world: MountedWorld | undefined;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  localStorage.clear();
  for (const fn of [sayIntroductionHello, answerIntroduction, dismissIntroduction, endIntroduction, fetchIntroductionMessages, fetchIntroductions, previewIntroduction, sendIntroductionMessage, setIntroductionConsent]) vi.mocked(fn).mockClear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); });
async function settle(ms = 100) { for (let turn = 0; turn < 6; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } }
const bubble = () => world!.container.querySelector('.waka-intro-bubble')?.textContent ?? '';
const scene = () => world!.container.querySelector('.waka-intro-scene');
const page = () => document.body.textContent ?? '';
const press = async (label: string) => {
  const button = [...document.body.querySelectorAll<HTMLButtonElement>('.waka-intro-bubble .jar-char-bubble-act, .waka-intro-act, .waka-intro-end, .waka-surface-back')]
    .find(b => b.textContent === label || b.getAttribute('aria-label') === label);
  expect(button, `no "${label}" to press`).toBeTruthy();
  await act(async () => button!.click()); await settle();
};

it('asks first, says what is never shared under the question, and Turn on introductions turns them on', async () => {
  STATE.now = base({ consent: { enabled: false, answered: false }, offerConsent: true });
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).toContain('Want to meet someone whose inspirations feel close to yours?');
  expect(bubble()).toContain('Nothing you save is ever shown to them.');
  expect(scene(), 'no visit yet').toBeNull();
  STATE.now = base({});
  await press('Turn on introductions');
  expect(vi.mocked(setIntroductionConsent)).toHaveBeenCalledWith(true);
  expect(bubble()).toContain('Introductions are on.');
  await press('Done');
  expect(world.container.querySelector('.waka-intro-bubble')).toBeNull();
});

it('Not now on the first ask leaves introductions off and says nothing more', async () => {
  STATE.now = base({ consent: { enabled: false, answered: false }, offerConsent: true });
  world = await mountWorld(FACTS); await settle();
  await press('Not now');
  expect(vi.mocked(setIntroductionConsent)).toHaveBeenCalledWith(false);
  expect(world.container.querySelector('.waka-intro-bubble')).toBeNull();
});

it('the visit: their creature, the real one in lavender light, in one shared light, with no words about anyone', async () => {
  STATE.now = base({ introduction: { id: 'i1', stage: 'visit' } });
  world = await mountWorld(FACTS); await settle();
  const guest = world.container.querySelector('.waka-intro-guest');
  expect(guest?.querySelector('canvas.waka-companion-body'), 'the guest is not the real Companion').not.toBeNull();
  expect(guest?.querySelector('[role="img"]')?.getAttribute('aria-label'), 'the guest is named').toBe('Someone');
  expect(world.container.querySelector('.waka-intro-pool'), 'no shared light').not.toBeNull();
  expect(world.container.querySelector('.waka-intro-bubble'), 'the visit speaks no words').toBeNull();
  const words = [...scene()!.querySelectorAll('.waka-intro-act')].map(b => b.textContent);
  expect(words).toEqual(['Say hello', 'Not now']);
  expect(scene()!.textContent).toBe('Say helloNot now');
  expect(world.container.querySelector('.waka-principles-spark'), 'the spark steps aside for the guest').toBeNull();
});

it('Say hello on the visit reveals nothing: no preview is asked for and no line exists on this side', async () => {
  STATE.now = base({ introduction: { id: 'i1', stage: 'visit' } });
  world = await mountWorld(FACTS); await settle();
  STATE.now = base({ introduction: { id: 'i1', stage: 'waiting' } });
  await press('Say hello');
  expect(vi.mocked(sayIntroductionHello)).toHaveBeenCalledWith('i1');
  expect(vi.mocked(previewIntroduction), 'a preview was asked for on one hello').not.toHaveBeenCalled();
  expect(scene()!.textContent).toContain('Said hello. If they say hello too, you can see what they’ll see.');
  expect(page()).not.toContain(LINE);
  expect([...scene()!.querySelectorAll('.waka-intro-act')].map(b => b.textContent)).toEqual(['Not now']);
});

it('once both said hello, the preview shows exactly what they will see; Send approves that exact line', async () => {
  STATE.now = base({ introduction: { id: 'i1', stage: 'ready' } });
  world = await mountWorld(FACTS); await settle();
  expect(scene()!.textContent).toContain('They said hello too.');
  expect(page(), 'the line before the preview is opened').not.toContain(LINE);
  await press('See what they’ll see');
  expect(vi.mocked(previewIntroduction)).toHaveBeenCalledWith('i1');
  const sheet = document.body.querySelector('.waka-intro-sheet');
  expect(sheet?.textContent).toContain('This is all they’ll see');
  expect(sheet?.textContent).toContain(LINE);
  expect(sheet?.textContent).toContain('Your inspirations, readings and principles are never shown.');
  vi.mocked(answerIntroduction).mockResolvedValueOnce({ id: 'i1', stage: 'sent' });
  STATE.now = base({ introduction: { id: 'i1', stage: 'sent' } });
  await press('Send');
  expect(vi.mocked(answerIntroduction)).toHaveBeenCalledWith('i1', 'yes', LINE);
  expect(document.body.querySelector('.waka-intro-sheet')).toBeNull();
  expect(scene()!.textContent).toContain('Sent. If they send too, you will both see the line.');
  expect(scene()!.textContent, 'the line is not shown on one approval').not.toContain(LINE);
});

it('light only: the preview says they see your creature and nothing else, and approves no line', async () => {
  vi.mocked(previewIntroduction).mockResolvedValueOnce({ line: null });
  STATE.now = base({ introduction: { id: 'i1', stage: 'ready' } });
  world = await mountWorld(FACTS); await settle();
  await press('See what they’ll see');
  expect(document.body.querySelector('.waka-intro-sheet')?.textContent).toContain('They see your creature and its light, nothing else.');
  STATE.now = base({ introduction: { id: 'i1', stage: 'sent' } });
  await press('Send');
  expect(vi.mocked(answerIntroduction)).toHaveBeenCalledWith('i1', 'yes', null);
  expect(scene()!.textContent).toContain('Sent. If they send too, you can start a chat.');
});

it('both said hello: the line between the creatures, then the anonymous chat', async () => {
  STATE.now = base({ introduction: { id: 'i1', stage: 'shared', line: LINE } });
  vi.mocked(fetchIntroductionMessages).mockResolvedValue([{ id: 'm1', mine: false, body: 'Hi. That line made me smile.', at: new Date(0).toISOString() }]);
  world = await mountWorld(FACTS); await settle();
  expect(world.container.querySelector('.waka-intro-ribbon')?.textContent).toBe(LINE);
  await press('Start a chat');
  const chat = document.body.querySelector('.waka-intro-chat');
  expect(chat?.textContent).toContain('Introduction');
  expect(chat?.textContent).toContain('WAKA never shows your name or photo. You can tell them who you are if you want.');
  expect(chat?.querySelector('.waka-intro-message')?.textContent).toBe('Hi. That line made me smile.');
  expect(chat?.querySelector('.waka-intro-message')?.hasAttribute('data-mine')).toBe(false);
  const input = chat!.querySelector('input')!;
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    set.call(input, 'Same. Tea on the balcony.'); input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => { chat!.querySelector('form')!.requestSubmit(); }); await settle();
  expect(vi.mocked(sendIntroductionMessage)).toHaveBeenCalledWith('i1', 'Same. Tea on the balcony.');
  vi.mocked(fetchIntroductionMessages).mockResolvedValue([]);
});

it('End and turn off introductions: one press, and then it says plainly that it ended', async () => {
  STATE.now = base({ introduction: { id: 'i1', stage: 'shared', line: LINE } });
  world = await mountWorld(FACTS); await settle();
  await press('Start a chat');
  vi.mocked(endIntroduction).mockResolvedValueOnce({ id: 'i1', stage: 'ended', by: 'you', off: true, shared: true });
  STATE.now = base({ consent: { enabled: false, answered: true }, introduction: { id: 'i1', stage: 'ended', by: 'you', off: true, shared: true } });
  await press('End and turn off introductions');
  expect(vi.mocked(endIntroduction)).toHaveBeenCalledWith('i1', true);
  expect(document.body.querySelector('.waka-intro-chat')).toBeNull();
  expect(scene()!.textContent).toContain('This introduction ended.');
  expect(scene()!.textContent, 'a line and a chat were shared').not.toContain('Nothing was shared.');
  expect(scene()!.textContent).toContain('Introductions are off. You can turn them back on in Settings.');
  expect(world.container.querySelector('.waka-intro-guest'), 'their creature has gone').toBeNull();
  STATE.now = base({ consent: { enabled: false, answered: true } });
  await press('Done');
  expect(vi.mocked(dismissIntroduction)).toHaveBeenCalledWith('i1');
  expect(scene()).toBeNull();
});

it('Not now on the visit closes it for you; an ended introduction reads only that it ended', async () => {
  STATE.now = base({ introduction: { id: 'i1', stage: 'visit' } });
  world = await mountWorld(FACTS); await settle();
  vi.mocked(answerIntroduction).mockResolvedValueOnce({ id: 'i1', stage: 'ended', by: 'you', off: false, shared: false });
  await press('Not now');
  expect(vi.mocked(answerIntroduction)).toHaveBeenCalledWith('i1', 'no');
  expect(scene()!.textContent).toContain('This introduction is over.');
  expect(scene()!.textContent).toContain('Nothing was shared.');
  world.unmount();
  STATE.now = base({ introduction: { id: 'i2', stage: 'ended', by: 'them', off: false, shared: true } });
  world = await mountWorld(FACTS); await settle();
  expect(scene()!.textContent).toBe('This introduction ended.Done');
});

it('says nothing where introductions are not offered', async () => {
  STATE.now = base({ available: false, introduction: { id: 'i1', stage: 'visit' }, offerConsent: true });
  world = await mountWorld(FACTS); await settle();
  expect(world.container.querySelector('.waka-intro-bubble')).toBeNull();
  expect(scene()).toBeNull();
  expect(page()).not.toContain('Say hello');
});

it('after turning on, keeps asking for a minute, so the first visit arrives without a reload', async () => {
  STATE.now = base({ consent: { enabled: false, answered: false }, offerConsent: true });
  world = await mountWorld(FACTS); await settle();
  await press('Turn on introductions');
  const asked = vi.mocked(fetchIntroductions).mock.calls.length;
  STATE.now = base({ introduction: { id: 'i9', stage: 'visit' } });
  await settle(1000);
  expect(vi.mocked(fetchIntroductions).mock.calls.length, 'nothing asked again after turning on').toBeGreaterThan(asked);
  expect(world.container.querySelector('.waka-intro-guest'), 'the visit the server made did not arrive').not.toBeNull();
});

it('hears Settings turn introductions off, and drops what it was showing', async () => {
  STATE.now = base({ introduction: { id: 'i1', stage: 'visit' } });
  world = await mountWorld(FACTS); await settle();
  expect(scene()).not.toBeNull();
  STATE.now = base({ consent: { enabled: false, answered: true } });
  await act(async () => { window.dispatchEvent(new CustomEvent(INTRODUCTIONS_CHANGED, { detail: { enabled: false } })); });
  await settle();
  expect(scene()).toBeNull();
});

it('the chat draft belongs to one introduction and never carries into the next', async () => {
  STATE.now = base({ introduction: { id: 'i1', stage: 'shared', line: null } });
  world = await mountWorld(FACTS); await settle();
  await press('Start a chat');
  const type = async (text: string) => {
    const input = document.body.querySelector<HTMLInputElement>('.waka-intro-chat input')!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(input, text); input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  await type('Half a thought for the first person');
  expect(document.body.querySelector<HTMLInputElement>('.waka-intro-chat input')!.value).toBe('Half a thought for the first person');
  world.unmount();
  STATE.now = base({ introduction: { id: 'i2', stage: 'shared', line: null } });
  world = await mountWorld(FACTS); await settle();
  await press('Start a chat');
  expect(document.body.querySelector<HTMLInputElement>('.waka-intro-chat input')!.value).toBe('');
});
