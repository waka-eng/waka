// @vitest-environment jsdom
/**
 * BACK TO YOU (goal `the-week-comes-home`, task E3): the last save's line
 * and who else; one reading with Yes / Partly / Not me, then, after a Yes or
 * a Partly, known or new; an answered reading gives way to the next and is
 * not asked again on reopening. A Not me asks nothing more.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: `fetchTopOfMind` in
 * `lib/api/top-of-mind`, `createFeedback` and `answerNovelty` in
 * `lib/api/feedback`, and what `SaveBecame` reads (`fetchSaveReaction`,
 * `fetchSaveThemes`, `fetchInspiration` in `lib/api`, `getWhoElse` in
 * `lib/api/cohorts`); `lib/cohort-membership` says this profile is in a
 * cohort. Storage and the stream are real. Words mix Korean and English.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ verdicts: [] as Array<[string, string]>, novelty: [] as Array<[string, string]> }));
const entry = (id: string, body: string) => ({ id, type: 'theme', body, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder: 0, citedSignals: [] });
vi.mock('../src/lib/api/top-of-mind', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/top-of-mind')>(),
  fetchTopOfMind: async () => ({ id: 't', version: 1, reason: 'synthesis', createdAt: '', entries: [
    entry('e-1', '작은 팀에서 빨리 배우는 걸 고르고 있어요 — small over big'),
    entry('e-2', 'You keep saving founders who left Seoul and came back'),
  ] }),
}));
vi.mock('../src/lib/api/feedback', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/feedback')>(),
  createFeedback: async (input: { targetId: string; value: string }) => { api.verdicts.push([input.targetId, input.value]); return { id: `fb-${api.verdicts.length}` }; },
  answerNovelty: async (id: string, novelty: string) => { api.novelty.push([id, novelty]); },
}));
vi.mock('../src/lib/api', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api')>(),
  fetchSaveReaction: async () => ({ phase: 'ready', line: '이건 작은 팀 얘기와 이어져요, again', connectsTo: [] }),
  fetchSaveThemes: async () => [],
  fetchInspiration: async () => { throw new Error('unused'); },
}));
vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  getWhoElse: async () => [{ profileId: 'p-b', name: '학생 B', hue: 120 }],
}));
vi.mock('../src/lib/cohort-membership', () => ({ inACohort: async () => true, forgetCohortMembership: () => {} }));

import { BackToYou } from '../src/components/BackToYou';

const scope = { accountId: 'account-a', profileId: 'profile-a' };
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); api.verdicts = []; api.novelty = [];
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

const settle = async () => { for (let i = 0; i < 20; i += 1) await act(async () => { await Promise.resolve(); }); };
const open = async (lastSaveId: string | null = 'save-1') => { await act(async () => root.render(<BackToYou scope={scope} locale="ko-KR" lastSaveId={lastSaveId} />)); await settle(); };
const press = async (name: string) => { await act(async () => host.querySelector<HTMLButtonElement>(`[data-act="${name}"]`)!.click()); await settle(); };
const line = () => host.querySelector('[data-reading] p')?.textContent;

it('the last save\'s line and who else, then a reading: Yes, then known or new, then the next', async () => {
  await open();
  expect(host.textContent).toContain('이건 작은 팀 얘기와 이어져요, again');
  expect([...host.querySelectorAll('.waka-who-else-name')].map((li) => li.textContent)).toEqual(['학생 B']);
  expect(line()).toBe('작은 팀에서 빨리 배우는 걸 고르고 있어요 — small over big');
  await press('yes');
  expect(api.verdicts).toEqual([['e-1', 'true']]);
  expect(host.querySelector('[data-act="knew"]')?.textContent).toBe('알던 거예요');
  await press('new');
  expect(api.novelty).toEqual([['fb-1', 'new']]);
  await press('next');
  expect(line()).toBe('You keep saving founders who left Seoul and came back');

  /* reopening does not ask the answered one again */
  await act(async () => root.unmount());
  root = createRoot(host);
  await open(null);
  expect(line()).toBe('You keep saving founders who left Seoul and came back');
});

it('Partly asks known or new too; Not me asks nothing more', async () => {
  await open(null);
  await press('partly');
  expect(api.verdicts).toEqual([['e-1', 'partly']]);
  await press('knew');
  expect(api.novelty).toEqual([['fb-1', 'knew']]);
  await press('next');
  await press('not-me');
  expect(api.verdicts).toEqual([['e-1', 'partly'], ['e-2', 'not_true']]);
  expect(host.querySelector('[data-act="knew"]')).toBeNull();
  expect(api.novelty).toHaveLength(1);
});
