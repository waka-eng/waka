// @vitest-environment jsdom
/**
 * ONE OF THEIR OWN, BROUGHT BACK, AS HOME SHOWS IT: the dot it stands on, the one time
 * home opens on it, what a press does and how it is taken back.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/brought-back` is the server's word, kept in
 * memory so a press and its failure can be played (which one, when and for whom is the
 * server's: `brought-back.db.test.ts`). `lib/api`, `lib/data` and `lib/auth-context` give
 * the synthetic person of `helpers/render-home`, and `helpers/canvas-stub` stands in for
 * drawing. `navigator.share` and the clipboard are the phone's. Home, the bubble and the
 * rules are the shipped ones.
 */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';

const WISH = '우리 동네에도 이런 저녁이 있으면 좋겠다', PAPER = '밤새 종이로 앱 화면을 그렸다', FIRST = '못 만든 첫 작품을 보여 주는 쪽이 부러웠네요.';
const item = (id: string, words: string) => ({ id, words, savedAt: '2027-01-28T12:00:00.000Z', answer: null });
const SERVER = vi.hoisted(() => ({ back: null as unknown, said: [] as unknown[], shown: [] as unknown[], fails: false }));
vi.mock('../src/lib/api/brought-back', async original => ({ ...await original<typeof import('../src/lib/api/brought-back')>(),
  fetchBroughtBack: async () => SERVER.back,
  reportBroughtShown: async (kind: string, id: string) => { SERVER.shown.push([kind, id]); },
  answerBroughtBack: async (kind: string, id: string, answer: string | null) => { if (SERVER.fails) throw new Error('offline'); SERVER.said.push([kind, id, answer]); } }));
const facts = { inspirations: Array.from({ length: 4 }, (_, i) => ({ id: `source-${i}`, text: `Synthetic source ${i}`, daysAgo: i })) };
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(facts) }));
vi.mock('../src/lib/auth-context', async original => ({ ...await original<typeof import('../src/lib/auth-context')>(),
  useOptionalAuth: () => ({ status: 'authenticated', account: { id: 'owner', email: 'owner@example.test' }, profile: { id: VIEWER_ID, type: 'human', name: 'Owner', preferredLocale: 'ko-KR' } }) }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(facts),
  loadTopOfMind: async () => ({ id: 'reading-1', version: 1, entries: [{ id: 'entry-1', body: FIRST, type: 'pattern', sortOrder: 0, belief: null, prompt: null, pinned: false, locked: false, citedSignals: [], asks: [], chatId: null, groundSaves: [] }] }) }));

let world: MountedWorld;
const wait = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const bubble = () => world.container.querySelector<HTMLElement>('[data-back]');
const press = async (answer: string) => { await act(async () => { bubble()!.querySelector<HTMLButtonElement>(`[data-answer="${answer}"]`)!.click(); }); await wait(700); };
const open = async (back: unknown) => { SERVER.back = back; world = await mountWorld(facts); await wait(4_000); };
beforeAll(() => { installCanvasStub(); setViewport(390, 664); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] }); localStorage.clear(); localStorage.setItem('waka.ui.locale', 'ko-KR'); Object.assign(SERVER, { back: null, said: [], shown: [], fails: false }); });
afterEach(async () => { await world?.unmount(); vi.useRealTimers(); delete (navigator as { share?: unknown }).share; });

describe('one of theirs, on home', () => {
  it('is what home opens on once, behind the first dot, and it is told that it was seen', async () => {
    await open({ kind: 'evening', groupId: 'g', opens: true, items: [item('a', WISH), item('b', PAPER)] });
    expect(bubble()?.textContent).toContain(WISH);
    const dots = [...world.container.querySelectorAll('.jar-char-line-go')];
    expect(dots.findIndex(dot => dot.getAttribute('aria-current') === 'true')).toBe(1);
    expect(SERVER.shown).toEqual([['evening', 'a']]);
  });
  it('seen before, it waits on its dot and home opens on what is on their mind', async () => {
    await open({ kind: 'quiet', groupId: 'g', opens: false, items: [item('a', WISH)] });
    expect(bubble()).toBeNull();
    expect(world.container.querySelectorAll('.jar-char-line-go').length).toBeGreaterThan(1);
    expect(SERVER.shown).toEqual([]);
  });
  it('another can be asked for, one is picked, and the pick is taken back', async () => {
    await open({ kind: 'evening', groupId: 'g', opens: true, items: [item('a', WISH), item('b', PAPER)] });
    await press('passed'); expect(bubble()?.textContent).toContain(PAPER);
    await press('picked'); expect(bubble()?.textContent).toContain('기억해 둘게요');
    await press('change'); expect(bubble()?.querySelector('[data-answer="picked"]')).not.toBeNull();
    expect(SERVER.said).toEqual([['evening', 'a', 'passed'], ['evening', 'b', 'picked'], ['evening', 'b', null]]);
  });
  it('sends one person their own words and nothing else, and a closed sheet is no answer', async () => {
    const share = vi.fn(async (_: { text: string }) => undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    await open({ kind: 'quiet', groupId: 'g', opens: true, items: [item('a', WISH)] });
    share.mockRejectedValueOnce(new DOMException('closed', 'AbortError'));
    await press('sent'); expect(SERVER.said).toEqual([]);
    await press('sent'); expect(share).toHaveBeenLastCalledWith({ text: WISH });
    expect(SERVER.said).toEqual([['quiet', 'a', 'sent']]);
    expect(bubble()?.textContent).toContain('혼자만 아는 얘기가 아니네요');
  });
  it('not now: it is gone, with its dot, and home says its first line', async () => {
    await open({ kind: 'quiet', groupId: 'g', opens: true, items: [item('a', WISH)] });
    await press('passed'); await wait(1_500);
    expect(bubble()).toBeNull();
    expect(world.container.textContent).not.toContain(WISH);
  });
  it('a press that did not arrive is taken off and said, and can be made again', async () => {
    await open({ kind: 'evening', groupId: 'g', opens: true, items: [item('a', WISH)] });
    SERVER.fails = true; await press('picked');
    expect(bubble()?.querySelector('[role="alert"]')).not.toBeNull();
    expect(bubble()?.querySelector('[data-answer="picked"]')).not.toBeNull();
    SERVER.fails = false; await press('picked');
    expect(SERVER.said).toEqual([['evening', 'a', 'picked']]);
  });
});
