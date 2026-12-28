// @vitest-environment jsdom
/**
 * "나중에" MEANS NOT TODAY (2026-12-29): the question it was said to is not asked again that
 * day, a reload included, on this device and by this person. The next day it may be.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`, `lib/data` (the saves
 * and the reading) and `lib/api` (what a mounted home asks for, the waiting questions
 * among it); `lib/auth-context` (whose home it is) and the canvas (`helpers/canvas-stub`).
 * The dots, the card and its answers are the shipped ones.
 */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { notPutOff, putOff } from '../src/lib/put-off';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'sign', text: '간판 글씨가 하나 떨어진 채로 십 년째인 세탁소', daysAgo: 150 }, { id: 'bench', text: 'A bench by the canal.', daysAgo: 30 }] }));
const STATE = vi.hoisted(() => ({ entries: [] as unknown[], claims: [] as unknown[], viewer: '' }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadTopOfMind: async () => ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), lineReports: false, entries: STATE.entries }) }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchHunch: vi.fn(async () => null), listClaims: vi.fn(async () => ({ claims: STATE.claims, more: false })), fetchUnsaidReaction: vi.fn(async () => null), fetchSaveReaction: vi.fn(async () => ({ phase: 'none' })) }));
vi.mock('../src/lib/auth-context', async original => {
  const session = () => ({ status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: STATE.viewer, name: 'You', type: 'human', preferredLocale: 'ko-KR' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined });
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: session, useAuth: session };
});


const claim = (id: string, statement: string) => ({ id, statement, status: 'active', confidence: 80, evidenceCount: 3, lastEvidenceAt: null, locked: false, unsupported: false, sharedGroupIds: [], createdAt: '2026-12-01T00:00:00Z' });
const FIRST = '비 오는 날에는 창가 자리를 먼저 찾아요.', SECOND = '새 연필보다 짧아진 연필을 아껴요.';
let world: MountedWorld | undefined;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); STATE.viewer = VIEWER_ID; STATE.claims = [claim('one', FIRST), claim('two', SECOND)]; vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  STATE.entries = [{ id: 'lead', type: 'pattern', body: '한 사람 목소리가 들릴 만큼 작은 자리를 찾고 있어요.', belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder: 0, citedSignals: [], groundSaves: [], asks: [], chatId: null, createdMs: 1 }]; });
afterEach(() => { world?.unmount(); world = undefined; vi.restoreAllMocks(); vi.useRealTimers(); });
async function settle(turns = 8) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(100); }); } }
const open = async () => { world?.unmount(); world = await mountWorld(FACTS); await settle(); };
const bubble = () => document.querySelector('.jar-char-bubble')?.textContent ?? '';
const lastDot = async () => { const dots = [...document.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')]; if (dots.length) await act(async () => dots.at(-1)!.click()); await settle(); };
const later = async () => { await act(async () => document.querySelector<HTMLButtonElement>('[data-answer="later"]')!.click()); await settle(); };

it('the question they put off is not asked again that day, a reload included; another one is', async () => {
  await open(); await lastDot(); expect(bubble()).toContain(FIRST); await later(); expect(bubble()).toContain('요즘 드는 생각');
  await lastDot(); expect(bubble()).toContain(SECOND); expect(bubble()).not.toContain(FIRST);
  await open(); await lastDot(); expect(bubble()).toContain(SECOND); await later();
  await open(); await lastDot(); expect(document.querySelector('[data-answer="later"]')).toBeNull();
});
it('it is theirs alone, holds no words, and is over the next day', () => {
  putOff('me', 'one'); const rows = [{ id: 'one' }, { id: 'two' }];
  expect(notPutOff('me', rows)).toEqual([{ id: 'two' }]); expect(notPutOff('someone else', rows)).toEqual(rows); expect(notPutOff(null, rows)).toEqual(rows);
  vi.useFakeTimers({ now: Date.now() + 86_400_000 }); expect(notPutOff('me', rows)).toEqual(rows);
  putOff('me', 'two'); expect(notPutOff('me', rows), 'yesterday is not carried on').toEqual([{ id: 'one' }]);
});
