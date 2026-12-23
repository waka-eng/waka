// @vitest-environment jsdom
/**
 * THE COHORT PLACE (goal `the-week-comes-home`, task E4), every control
 * pressed: a talk opens to the classmates' saves under it and, once ended,
 * to my marks with who else kept the same; a save of mine is taken out in
 * one press; the people are named, never counted; leaving takes two presses
 * and forgets the membership; the organizer is not offered Leave. A pod is
 * asked for with one press (a city if they like), waits for the organizer,
 * is taken back with one press, and once approved shows its line and its
 * members by name; the organizer is not offered one.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: in `lib/api/cohorts` the
 * people, the talk's saves, its "after", taking out, leaving and the pod's
 * standing, yes and no answer from memory, so what was sent can be checked. `lib/cohort-membership` is
 * replaced only to see that leaving forgets it. Words mix Korean and English.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ organizer: false, takenOut: [] as string[], left: [] as string[], forgot: 0,
  pod: { optedIn: false, city: null as string | null, pod: null as null | { line: string | null; members: Array<{ profileId: string; name: string; hue: number; me: boolean }> } },
  yes: [] as Array<string | null>, no: 0 }));
const save = (id: string, text: string, name: string, mine = false) => ({ inspirationId: id, text, saver: { profileId: `p-${name}`, name }, momentId: 'm-1', savedAt: '', mine });
vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  listCohortPeople: async () => [
    { profileId: 'p-a', name: '지민 Jimin', hue: 10, organizer: net.organizer, me: true },
    { profileId: 'p-b', name: '학생 B', hue: 200, organizer: !net.organizer, me: false },
  ],
  listCohortSaves: async () => [save('s-b', '학생 B: small teams 같은 생각', '학생 B'), save('s-mine', '내 것, in the cohort', '지민 Jimin', true)],
  readCohortAfter: async (_groupId: string, momentId: string) => momentId === 'm-1'
    ? { ended: true, mine: [{ inspirationId: 's-mine', text: '내 것, in the cohort', alsoBy: [{ profileId: 'p-b', name: '학생 B', hue: 200 }] }, { inspirationId: 's-time', text: '', alsoBy: [] }], others: [save('s-b', '학생 B: small teams 같은 생각', '학생 B')] }
    : { ended: false, mine: [], others: [] },
  takeOutOfCohort: async (id: string) => { net.takenOut.push(id); },
  leaveCohort: async (id: string) => { net.left.push(id); },
  readPodStanding: async () => net.pod,
  sayYesToPod: async (_id: string, city: string | null) => { net.yes.push(city); net.pod = { ...net.pod, optedIn: true, city }; return net.pod; },
  sayNoToPod: async () => { net.no += 1; },
}));
vi.mock('../src/lib/cohort-membership', () => ({ inACohort: async () => true, forgetCohortMembership: () => { net.forgot += 1; } }));

import { CohortPlace } from '../src/components/CohortPlace';

const moments = [
  { id: 'm-1', title: '첫 talk: Founders', speaker: null, startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00' },
  { id: 'm-2', title: 'Second talk 둘째', speaker: null, startsAt: '2027-01-24T13:00:00+09:00', endsAt: '2027-01-24T14:00:00+09:00' },
];
let host: HTMLDivElement, root: Root, left = 0;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(net, { organizer: false, takenOut: [], left: [], forgot: 0, pod: { optedIn: false, city: null, pod: null }, yes: [], no: 0 }); left = 0;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

const settle = async () => { for (let i = 0; i < 20; i += 1) await act(async () => { await Promise.resolve(); }); };
const open = async () => { await act(async () => root.render(<CohortPlace cohortId="c-1" moments={moments} timezone="Asia/Seoul" locale="ko-KR" onLeft={() => { left += 1; }} />)); await settle(); };
const click = async (el: Element | null) => { await act(async () => (el as HTMLElement).click()); await settle(); };
const texts = (selector: string) => [...host.querySelectorAll(selector)].map((el) => el.textContent);

it('a talk opens to what classmates saved and, once ended, my marks with who else; mine is taken out in one press', async () => {
  await open();
  expect(texts('.waka-cohort-moment')).toEqual(['첫 talk: Founders · 오전 10:00', 'Second talk 둘째 · 오후 1:00']);
  await click(host.querySelector('[data-moment="m-1"] button'));
  expect(texts('[data-after-mine] .waka-cohort-save-words')).toEqual(['내 것, in the cohort', '그 순간만']);
  expect(texts('[data-after-mine] .waka-who-else-name')).toEqual(['학생 B']);
  expect(texts('[data-others] .waka-cohort-save-words')).toEqual(['학생 B: small teams 같은 생각']);
  await click(host.querySelector('[data-act="take-out"]'));
  expect(net.takenOut).toEqual(['s-mine']);
  expect(host.querySelector('[data-mine-in]')).toBeNull();
  await click(host.querySelector('[data-moment="m-1"] button'));
  expect(host.querySelector('.waka-cohort-opened')).toBeNull();

  /* a talk not yet ended shows the classmates' saves, and no "after" */
  await click(host.querySelector('[data-moment="m-2"] button'));
  expect(host.querySelector('[data-after-mine]')).toBeNull();
  expect(texts('[data-others] .waka-cohort-save-words')).toEqual(['학생 B: small teams 같은 생각']);
});

it('the people by name, never counted; leaving takes two presses and forgets the membership', async () => {
  await open();
  expect(texts('[data-people] .waka-who-else-name')).toEqual(['지민 Jimin', '학생 B']);
  expect(host.querySelector('[data-people]')!.textContent).not.toMatch(/\d/);
  const leave = host.querySelector('[data-act="leave"]');
  expect(leave?.textContent).toBe('기수 나가기');
  await click(leave);
  expect(net.left).toEqual([]);
  expect(host.querySelector('[data-act="leave"]')?.textContent).toBe('나가고 내 저장도 빼기');
  await click(host.querySelector('[data-act="leave"]'));
  expect(net.left).toEqual(['c-1']);
  expect(net.forgot).toBe(1);
  expect(left).toBe(1);
});

it('the organizer is not offered Leave', async () => {
  net.organizer = true;
  await open();
  expect(host.querySelector('[data-act="leave"]')).toBeNull();
});

it('a pod is asked for in one press, with a city if they like, and taken back in one', async () => {
  await open();
  const city = host.querySelector<HTMLInputElement>('[data-pod-ask] input')!;
  expect(city.getAttribute('aria-label')).toBe('사는 도시 (선택)');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(city, '서울 Seoul');
    city.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click(host.querySelector('[data-act="pod-yes"]'));
  expect(net.yes).toEqual(['서울 Seoul']);
  expect(host.querySelector('[data-pod-waiting]')?.textContent).toBe('운영진이 소모임을 정해요');
  await click(host.querySelector('[data-act="pod-no"]'));
  expect(net.no).toBe(1);
  expect(host.querySelector('[data-act="pod-yes"]')).not.toBeNull();
});

it('once the organizer approved it, the pod shows its line and its members by name; the organizer is not offered one', async () => {
  net.pod = { optedIn: true, city: null, pod: { line: '작게 시작하는 사람들 start small', members: [
    { profileId: 'p-a', name: '지민 Jimin', hue: 10, me: true }, { profileId: 'p-b', name: '학생 B', hue: 200, me: false }] } };
  await open();
  expect(texts('[data-pod] .waka-cohort-save-words')).toEqual(['작게 시작하는 사람들 start small']);
  expect(texts('[data-pod] .waka-who-else-name')).toEqual(['지민 Jimin', '학생 B']);
  /* the yes was the consent: a no takes them out of the pod itself */
  await click(host.querySelector('[data-pod] [data-act="pod-no"]'));
  expect(net.no).toBe(1);
  expect(host.querySelector('[data-pod]')).toBeNull();
  expect(host.querySelector('[data-act="pod-yes"]')).not.toBeNull();
  await act(async () => root.unmount()); root = createRoot(host);
  net.organizer = true;
  await open();
  expect(host.querySelector('[data-pod]')).toBeNull();
  expect(host.querySelector('[data-pod-ask]')).toBeNull();
});
