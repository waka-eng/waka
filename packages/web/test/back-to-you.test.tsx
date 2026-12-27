// @vitest-environment jsdom
/**
 * BACK TO YOU (goal `the-week-comes-home`, task E3; plan F2, audit
 * 2026-12-23 finding 4): the last save's earlier save with the one line why
 * (2026-12-26; the reaction's own line is no longer said) and who else; then the week's
 * reading, asked for by the student ("Read my week"), shown with the saves it
 * rests on, answered Yes / Partly / Not me and, after a Yes or a Partly,
 * known or new. The answer is kept on the server (one per reading): reopening
 * shows what was pressed, and a second press replaces it. Not me asks nothing
 * more. Too few saves says so; a newer reading can be asked for after new saves.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: `readWeekReading`,
 * `askWeekReading`, `answerWeekReading`, `readTonightLine`,
 * `answerTonightLine` and `getWhoElse` in
 * `lib/api/cohorts` (a small in-memory server), and what `SaveBecame` reads
 * (`fetchSaveReaction`, `fetchSaveThemes`, `fetchCloseSaves` in `lib/api`);
 * `lib/cohort-membership` says this profile is in a cohort. Words mix Korean
 * and English.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Reading = { id: string; body: string; writtenAt: string; saves: Array<{ id: string; text: string }>; verdict: string | null; novelty: string | null; newer: boolean };
const server = vi.hoisted(() => ({ reading: null as Reading | null, tonight: null as (Omit<Reading, 'writtenAt' | 'newer'> & { evening: string }) | null, outcome: 'asked', queued: false, asks: 0, answers: [] as Array<[string, string, string | null]> }));
const written = (): Reading => ({ id: 'w-1', body: '이번 주 저장은 당도계와 yield forecast 쪽으로 돌아와요', writtenAt: '2027-01-25T12:00:00Z',
  saves: [{ id: 's-1', text: '밭마다 센서를 달아 당도계 숫자를 모으고 싶다', talk: '작은 팀 small teams' }, { id: 's-2', text: 'a yield forecast must be simple enough for a farmer', talk: null }],
  verdict: null, novelty: null, newer: false });
vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  getWhoElse: async () => [{ profileId: 'p-b', name: '학생 B', hue: 120 }],
  /* The queue's job: the reading lands on the first read after the ask. */
  readWeekReading: async () => { if (server.queued) { server.queued = false; server.reading = written(); } return server.reading; },
  askWeekReading: async () => {
    server.asks += 1;
    if (server.outcome === 'asked') server.queued = true;
    return { outcome: server.outcome, reading: server.reading };
  },
  readTonightLine: async () => server.tonight,
  answerTonightLine: async (_cohort: string, id: string, verdict: string, novelty: string | null) => {
    server.answers.push([id, verdict, novelty]);
    server.tonight = { ...server.tonight!, verdict, novelty };
    return server.tonight;
  },
  answerWeekReading: async (_cohort: string, id: string, verdict: string, novelty: string | null) => {
    server.answers.push([id, verdict, novelty]);
    server.reading = { ...server.reading!, verdict, novelty: verdict === 'not_true' ? null : novelty };
    return server.reading;
  },
}));
vi.mock('../src/lib/api', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api')>(),
  fetchSaveReaction: async () => ({ phase: 'ready', outcome: 'link_with_why', ask: null,
    link: { save: { id: 's-0', words: '작은 팀이 더 빨리 배운다', photoId: null, savedAt: '2027-01-20T12:00:00Z' }, why: '이건 작은 팀 얘기와 이어져요, again' } }),
  fetchSaveThemes: async () => [],
  fetchCloseSaves: async () => [],
}));
vi.mock('../src/lib/cohort-membership', () => ({ inACohort: async () => true, forgetCohortMembership: () => {} }));

import { BackToYou } from '../src/components/BackToYou';

const scope = { accountId: 'account-a', profileId: 'profile-a' };
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); server.reading = null; server.tonight = null; server.outcome = 'asked'; server.queued = false; server.asks = 0; server.answers = [];
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

const settle = async () => { for (let i = 0; i < 20; i += 1) await act(async () => { await Promise.resolve(); }); };
const open = async (lastSaveId: string | null = 'save-1') => { await act(async () => root.render(<BackToYou scope={scope} locale="ko-KR" lastSaveId={lastSaveId} cohortId="c-1" />)); await settle(); };
const press = async (name: string) => { await act(async () => host.querySelector<HTMLButtonElement>(`[data-act="${name}"]`)!.click()); await settle(); await wait(3_100); await settle(); };
/* The week reading is written by the queue: Back to you looks again after a pause. */
const wait = (ms: number) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });
const line = () => host.querySelector('[data-reading] .waka-back-reading-line')?.textContent;

it('the last save\'s line and who else, then the week read on request, with its saves; Yes, then known or new', async () => {
  await open();
  expect(host.textContent).toContain('이건 작은 팀 얘기와 이어져요, again');
  expect(host.querySelector('[data-linked-save="s-0"] .waka-list-lead')?.textContent, 'the earlier save was not shown as that save').toBe('작은 팀이 더 빨리 배운다');
  expect([...host.querySelectorAll('.waka-who-else-name')].map((li) => li.textContent)).toEqual(['학생 B']);
  /* nothing is written until the student asks */
  expect(line()).toBeUndefined();
  expect(server.asks).toBe(0);
  expect(host.querySelector('[data-act="read-week"]')?.textContent).toBe('이번 주 정리해 보기');
  await act(async () => host.querySelector<HTMLButtonElement>('[data-act="read-week"]')!.click()); await settle();
  /* while it reads, it says so, and there is nothing to press twice */
  expect(host.querySelector('[data-reading-now]')?.textContent).toBe('이번 주를 정리하고 있어요…');
  expect(host.querySelector('[data-act="read-week"]')).toBeNull();
  await wait(3_100); await settle();
  expect(host.querySelector('[data-reading-now]')).toBeNull();
  expect(host.querySelector('.waka-back-reading-line--arriving')).not.toBeNull();
  expect(server.asks).toBe(1);
  expect(line()).toBe('이번 주 저장은 당도계와 yield forecast 쪽으로 돌아와요');
  /* each under the talk it was saved in; one kept in their own time says nothing more */
  expect([...host.querySelectorAll('.waka-back-reading-talk')].map((one) => one.textContent)).toEqual(['작은 팀 small teams']);
  expect([...host.querySelectorAll('[data-reading-saves] li > span:first-child')].map((li) => li.textContent)).toEqual([
    '밭마다 센서를 달아 당도계 숫자를 모으고 싶다', 'a yield forecast must be simple enough for a farmer']);
  expect(host.querySelector('[data-act="knew"]')).toBeNull();
  await press('yes');
  expect(server.answers).toEqual([['w-1', 'true', null]]);
  expect(host.querySelector('[data-act="yes"]')?.getAttribute('aria-pressed')).toBe('true');
  expect(host.querySelector('[data-act="knew"]')?.textContent).toBe('알던 거예요');
  await press('new');
  expect(server.answers.at(-1)).toEqual(['w-1', 'true', 'new']);

  /* reopening shows what was pressed: the answer lives on the server */
  await act(async () => root.unmount());
  root = createRoot(host);
  await open(null);
  expect(host.querySelector('.waka-back-reading-line--arriving')).toBeNull();
  expect(line()).toBe('이번 주 저장은 당도계와 yield forecast 쪽으로 돌아와요');
  expect(host.querySelector('[data-act="new"]')?.getAttribute('aria-pressed')).toBe('true');
  expect(server.asks).toBe(1);
});

it('Not me asks nothing more, and replaces an earlier answer; newer saves offer another reading', async () => {
  server.reading = { ...written(), verdict: 'partly', novelty: 'knew', newer: true };
  await open(null);
  expect(host.querySelector('[data-act="partly"]')?.getAttribute('aria-pressed')).toBe('true');
  await press('not-me');
  expect(server.answers).toEqual([['w-1', 'not_true', null]]);
  expect(host.querySelector('[data-act="knew"]')).toBeNull();
  expect(host.querySelector('[data-act="read-again"]')?.textContent).toBe('새로 저장한 것까지 다시 정리하기');
});

it('too few saves this week says so, and draws no reading', async () => {
  server.outcome = 'too_few';
  await open(null);
  await press('read-week');
  expect(line()).toBeUndefined();
  expect(host.querySelector('[data-reading-wait]')?.textContent).toBe('이번 주는 아직 정리할 만큼 쌓이지 않았어요.');
});

it("tonight's line stands above the week with its saves and is answered on its own; none, and nothing is drawn", async () => {
  await open(null);
  expect(host.querySelector('[data-tonight]')).toBeNull();
  await act(async () => root.unmount()); root = createRoot(host);
  server.tonight = { id: 't-1', evening: '2027-01-20', body: '오늘 두 번이나 작은 팀 쪽에 멈췄어요', saves: [{ id: 's-1', text: '작은 팀으로 시작한다', talk: null }], verdict: null, novelty: null };
  await open(null);
  const tonight = () => host.querySelector('[data-tonight]')!;
  expect(tonight().querySelector('.waka-back-reading-line')?.textContent).toBe('오늘 두 번이나 작은 팀 쪽에 멈췄어요');
  expect(tonight().textContent).toContain('작은 팀으로 시작한다');
  await act(async () => tonight().querySelector<HTMLButtonElement>('[data-act="yes"]')!.click()); await settle();
  await act(async () => tonight().querySelector<HTMLButtonElement>('[data-act="new"]')!.click()); await settle();
  expect(server.answers).toEqual([['t-1', 'true', null], ['t-1', 'true', 'new']]);
  expect(line()).toBeUndefined();
});
