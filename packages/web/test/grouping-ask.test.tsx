// @vitest-environment jsdom
/**
 * WHICH TEAM, WHICH TOUR, WHICH BUS (`GroupingAsk`, `my-groupings`; Phase 9).
 *
 * One question at a time and one press each; "아직 몰라요" is an answer and is
 * not asked again; what it is for and who sees it stands with the first; the
 * program's page asks the same, says what was picked, and lets it be changed;
 * a tour that is on now is asked about while it is on.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: the two grouping calls in
 * `lib/api/cohorts` answer from memory with the server's own rule. Their server
 * side is proven in `packages/api/src/routes/cohort-groupings.db.test.ts`.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ groupings: [] as Array<{ id: string; kind: 'team' | 'bus' | 'tour'; label: string; mine: boolean }>, sent: [] as string[][], refuse: false }));
vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  readGroupings: async () => net.groupings,
  saveMyGroupings: async (_group: string, ids: string[]) => {
    if (net.refuse) { const { ApiError } = await import('../src/lib/api/http'); throw new ApiError({ status: 409, message: 'no' }); }
    net.sent.push(ids);
    return net.groupings = net.groupings.map((one) => ({ ...one, mine: ids.includes(one.id) }));
  },
}));

import { GroupingCard, GroupingDoor } from '../src/components/GroupingAsk';
import type { ApiCohortMoment } from '../src/lib/api/cohorts';

const scope = { accountId: 'a', profileId: 'p' };
const one = (id: string, kind: 'team' | 'bus' | 'tour', label: string) => ({ id, kind, label, mine: false });
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  Object.assign(net, { sent: [], refuse: false, groupings: [one('t3', 'team', '3조'), one('t4', 'team', 'Team 4'), one('b1', 'bus', '1호차'), one('b2', 'bus', 'Bus 2'), one('v1', 'tour', '빵 공장'), one('v2', 'tour', 'Kiln')] });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });
const press = async (selector: string) => { await act(async () => host.querySelector<HTMLElement>(selector)!.click()); };
const again = async (view: JSX.Element) => { act(() => root.unmount()); root = createRoot(host); await act(async () => root.render(view)); };
const door = <GroupingDoor scope={scope} groupId="c" locale="ko-KR" goOn={(words) => <a href="/">{words}</a>}
  before={(start) => <button type="button" data-start={start ? 'asks' : 'goes'} onClick={() => start?.()}>next</button>} />;
const told = vi.fn();
const card = (moments: ApiCohortMoment[] = []) => <GroupingCard scope={scope} groupId="c" moments={moments} locale="ko-KR" told={told} />;

it('after joining: one press each, said back, and WAKA gets on the bus with them', async () => {
  await act(async () => root.render(door));
  await press('[data-start="asks"]');
  expect(host.querySelector('h1')?.textContent).toBe('어느 조예요?');
  /* what for, and who sees it */
  for (const words of ['만나볼 사람', '어느 투어에서 저장했는지', '아무에게도 안 보여 줘요', '거기서 공개한 걸 본 사람은 짐작할 수 있어요', '몇 명인지만']) expect(host.textContent).toContain(words);
  await press('[data-pick="t3"]');
  expect(host.querySelector('h1')?.textContent).toBe('3조! 어느 투어를 가요?');
  await press('[data-pick="v2"]'); await press('[data-pick="b2"]');
  expect(net.sent).toEqual([['t3'], ['t3', 'v2'], ['t3', 'v2', 'b2']].map((ids) => expect.arrayContaining(ids)));
  expect(host.querySelector('h1')?.textContent).toBe('Bus 2 창가 자리는 제가 찜했어요!');
  expect(host.querySelector('.waka-bus-seat')?.textContent).toBe('Bus 2');
  expect(host.querySelector('a')?.textContent).toBe('WAKA로 가기');
});

it('"아직 몰라요" three times is a full answer: nothing is sent, and nothing is asked again here or on the program\'s page', async () => {
  await act(async () => root.render(door));
  await press('[data-start="asks"]');
  for (let n = 0; n < 3; n += 1) await press('[data-act="dont-know"]');
  expect(host.querySelector('h1')?.textContent).toBe('괜찮아요. 알게 되면 알려 주세요.');
  expect(net.sent).toEqual([]);
  await again(card());
  expect(host.querySelector('[data-grouping-ask]')).toBeNull();
  expect(host.querySelector('[data-act="my-groupings"]')?.textContent).toBe('내 조 · 투어 · 버스아직 안 골랐어요');
});

it('a program with none of them asks nothing, and one with teams alone says nothing of tours', async () => {
  net.groupings = [];
  await act(async () => root.render(door));
  expect(host.querySelector('[data-start]')?.getAttribute('data-start')).toBe('goes');
  await again(card());
  expect(host.innerHTML).toBe('');
  net.groupings = [one('t3', 'team', '3조')];
  await again(card());
  expect(host.textContent).toContain('만나볼 사람을 찾으려고'); expect(host.textContent).not.toContain('투어');
});

it('on the program\'s page it can be changed: another team takes the first one\'s place, tours add up, a second press takes one back', async () => {
  net.groupings = net.groupings.map((row) => ({ ...row, mine: ['t3', 'v1', 'b1'].includes(row.id) }));
  await act(async () => root.render(card()));
  expect(host.querySelector('[data-act="my-groupings"]')?.textContent).toContain('3조 · 빵 공장 · 1호차');
  await press('[data-act="my-groupings"]');
  const mine = () => net.groupings.filter((row) => row.mine).map((row) => row.id);
  await press('[data-pick="t4"]'); expect(mine()).toEqual(['t4', 'b1', 'v1']);
  await press('[data-pick="v2"]'); expect(mine()).toEqual(['t4', 'b1', 'v1', 'v2']);
  await press('[data-pick="b2"]'); expect(host.querySelector('[data-bus-seat]')?.textContent).toContain('Bus 2 창가 자리');
  await press('[data-pick="b2"]'); expect(mine()).toEqual(['t4', 'v1', 'v2']); expect(host.querySelector('[data-bus-seat]')).toBeNull();
  expect(host.querySelector('[data-pick="b2"]')?.matches('[aria-pressed="true"], [data-pressed]')).toBe(false);
  /* the schedule is read again after each, for whose each moment is */
  expect(told).toHaveBeenCalledTimes(4);
});

it('two tours are on and they said neither: which one is asked first, passed once, and not after their own is said', async () => {
  const on = (id: string, groupingId: string, mine: boolean | null): ApiCohortMoment => ({ id, title: id, speaker: null, startsAt: new Date(Date.now() - 6e5).toISOString(), endsAt: new Date(Date.now() + 6e5).toISOString(), groupingId, mine });
  await act(async () => root.render(card([on('m1', 'v1', null), on('m2', 'v2', null)])));
  expect(host.querySelector('h2')?.textContent).toBe('지금 어느 투어예요?');
  await press('[data-act="dont-know"]');
  expect(host.querySelector('h2')?.textContent).toBe('어느 조예요?');
  localStorage.clear();
  await again(card([on('m1', 'v1', true), on('m2', 'v2', null)]));
  expect(host.querySelector('h2')?.textContent).toBe('어느 조예요?');
});

it('a press that is refused says so and the question stays', async () => {
  net.refuse = true;
  await act(async () => root.render(card()));
  await press('[data-pick="t3"]');
  expect(host.querySelector('[data-press-waits]')?.textContent).toBe('반영하지 못했어요. 다시 눌러 주세요.');
  expect(host.querySelector('h2')?.textContent).toBe('어느 조예요?');
});
