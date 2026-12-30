// @vitest-environment jsdom
/**
 * LAST NIGHT'S LINE IS BEHIND THE THOUGHT, THE DAY AFTER AND NO OTHER DAY
 * (January 10 walked, 2026-12-30: it stood on a page nothing on home led to).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `lib/data` and the verbs of `lib/api` a
 * mounted home asks for (`helpers/render-home`), `lib/auth-context` (a signed-in
 * owner), `lib/api/principles` and `lib/api/conversations` (the reads of a
 * mounted home), `lib/api/cohorts`' three reads (the seats, their talks and the
 * line), `indexedDB` and the canvas (`helpers/canvas-stub`): the server and the browser. Home, its dots
 * and the hook are the shipped ones, and the day is the real clock's.
 */
import { act } from 'react';
import { useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, type MountedWorld } from './helpers/render-home';

const LEAD = 'You trust people who show the unfinished version.';
const FACTS = vi.hoisted(() => ({ inspirations: [1, 2, 3, 4].map(daysAgo => ({ id: `before-${daysAgo}`, text: `One from before, ${daysAgo}`, daysAgo }))}));
const NET = vi.hoisted(() => ({ seats: [] as Array<{ id: string; name: string; timezone: string; role: string }>, daysAgo: 1, verdict: null as string | null, asked: 0 }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadTopOfMind: async () => ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), lineReports: false, entries: [{ id: 'entry', type: 'tension', body: 'You trust people who show the unfinished version.', belief: null, prompt: null, locked: false, pinned: false,
    dismissed: false, sortOrder: 0, citedSignals: [], createdMs: Date.now(), asks: [], groundSaves: [] }] }) }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchPrinciples: vi.fn(async () => []), listClaims: vi.fn(async () => ({ claims: [], more: false })), fetchHunch: vi.fn(async () => null), fetchUnsaidReaction: vi.fn(async () => null) }));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'night-owner', email: 'night@example.test' }, profile: { id: 'profile-viewer', name: 'Owner', type: 'human' }, profiles: [], refresh: async () => {}, signOut: async () => {} };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(), fetchPrincipleRead: vi.fn(async () => ({ principles: [], status: { phase: 'ready', eligible: false } })) }));
vi.mock('../src/lib/api/conversations', async original => ({ ...await original<typeof import('../src/lib/api/conversations')>(), prepareConversationOpening: vi.fn(), listConversations: vi.fn(async (profileId: string) => ({ profileId, conversations: [], generationEnabled: false })) }));
vi.mock('../src/lib/api/cohorts', async original => ({ ...await original<typeof import('../src/lib/api/cohorts')>(),
  listMyCohorts: async () => NET.seats, listCohortMoments: async () => [], 
  /* dated when it is asked, by the clock the mounted home runs on */
  readTonightLine: vi.fn(async () => { NET.asked += 1; const { yesterdayIn: day } = await import('../src/lib/last-night');
    return { id: 'n1', body: 'The quiet lake came back twice today.', evening: day('Asia/Seoul', Date.now() + (1 - NET.daysAgo) * 86_400_000), saves: [], verdict: NET.verdict, novelty: null }; }) }));
import { forgetCohortMembership } from '../src/lib/cohort-membership';
import { yesterdayIn } from '../src/lib/last-night';

let world: MountedWorld | undefined, address = '';
function Address() { address = useLocation().pathname; return null; }
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { vi.stubGlobal('indexedDB', new IDBFactory()); localStorage.clear(); sessionStorage.clear(); localStorage.setItem('waka.profile:night-owner:profile-viewer:line:said', '1');
  forgetCohortMembership(); NET.seats = [{ id: 'c1', name: 'January', timezone: 'Asia/Seoul', role: 'member' }]; NET.asked = 0;
  NET.daysAgo = 1; NET.verdict = null;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });
const settle = async (ms = 100, turns = 10) => { for (let turn = 0; turn < turns; turn += 1) { await world!.step(4); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } };
const open = async () => { world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle(); };
const bubble = () => world!.container.querySelector('.jar-char-bubble')?.textContent ?? '';
const dots = () => [...world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')];

it('the thought stands first, one dot behind it is last night, and it leads to where it is answered', async () => {
  await open();
  expect(bubble()).toContain(LEAD);
  expect(dots()).toHaveLength(2);
  await act(async () => dots()[1]!.click()); await settle();
  expect(bubble()).toContain('Last night');
  expect(bubble()).toContain('The quiet lake came back twice today.');
  await act(async () => world!.container.querySelector<HTMLButtonElement>('[data-last-night]')!.click());
  expect(address).toBe('/together/c/c1/week');
});

it('not on the evening itself, not two days after, not once it is answered', async () => {
  for (const [daysAgo, verdict] of [[0, null], [2, null], [1, 'true']] as const) {
    Object.assign(NET, { daysAgo, verdict, asked: 0 });
    await open();
    expect(NET.asked).toBe(1); expect(bubble()).toContain(LEAD); expect(dots(), `${daysAgo} ${verdict}`).toHaveLength(0);
    world!.unmount(); world = undefined; forgetCohortMembership();
  }
});

it('somebody in no program is never asked about', async () => {
  NET.seats = [];
  await open();
  expect(NET.asked).toBe(0); expect(dots()).toHaveLength(0);
});

it('the day is the program\'s own', () => {
  const lateAtNight = Date.parse('2027-01-10T15:30:00Z'); // half past midnight on the 11th in Seoul
  expect(yesterdayIn('Asia/Seoul', lateAtNight)).toBe('2027-01-10');
  expect(yesterdayIn('America/Los_Angeles', lateAtNight)).toBe('2027-01-09');
});
