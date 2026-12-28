// @vitest-environment jsdom
/**
 * THE COHORT PLACE (goal `the-week-comes-home`, task E4), every control
 * pressed: a talk opens to the classmates' saves under it and, once ended,
 * to my marks with who else kept the same; a save of mine is taken out in
 * one press; the people are named, never counted; leaving takes two presses
 * and forgets the membership; the organizer is not offered Leave. A pod is
 * asked for with one press (a city if they like), waits for the organizer,
 * is taken back with one press, and once approved shows its line and its
 * members by name; the organizer is not offered one. Someone to meet is
 * named; one press after meeting (keep talking or not now) lights only my
 * own press; "you both" shows only when the answer says both.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: in `lib/api/cohorts` the
 * people, the talk's saves, its "after", taking out, leaving, the pod's
 * standing, yes and no, and the meetings and their answer, answer from memory, so what was sent can be checked. `lib/cohort-membership` is
 * replaced only to see that leaving forgets it. Words mix Korean and English.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ organizer: false, takenOut: [] as string[], left: [] as string[], forgot: 0,
  pod: { optedIn: false, city: null as string | null, pod: null as null | { line: string | null; step?: { body: string; answer: 'done' | 'not_for_me' | null } | null; members: Array<{ profileId: string; name: string; hue: number; me: boolean }> } },
  stepAnswers: [] as string[],
  yes: [] as Array<string | null>, no: 0,
  meetings: [] as Array<{ id: string; with: { profileId: string; name: string; hue: number }; suggestedAt: string; mine: 'keep_talking' | 'not_now' | null; both: boolean }>,
  answers: [] as string[], empty: [] as string[] }));
const save = (id: string, text: string, name: string, mine = false, kind: 'image' | null = null) => ({ inspirationId: id, text, kind, saver: { profileId: `p-${name}`, name }, momentId: 'm-1', savedAt: '', mine });
vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  listCohortPeople: async () => [
    { profileId: 'p-a', name: '지민 Jimin', hue: 10, organizer: net.organizer, me: true },
    { profileId: 'p-b', name: '학생 B', hue: 200, organizer: !net.organizer, me: false },
  ],
  listCohortSaves: async (_g: string, momentId: string) => net.empty.includes(momentId) ? [] : [save('s-b', '학생 B: small teams 같은 생각', '학생 B'), save('s-mine', '내 것, in the cohort', '지민 Jimin', true)],
  readCohortAfter: async (_groupId: string, momentId: string) => momentId === 'm-1'
    ? { ended: true, mine: [{ inspirationId: 's-mine', text: '내 것, in the cohort', quote: 'small teams learn faster', quoteKo: '작은 팀이 더 빨리 배워요', alsoBy: [{ profileId: 'p-b', name: '학생 B', hue: 200 }] }, { inspirationId: 's-time', text: '', alsoBy: [] }], others: [save('s-b', '학생 B: small teams 같은 생각', '학생 B'), save('s-photo', '', '학생 B', false, 'image')] }
    : { ended: false, mine: [], others: [] },
  takeOutOfCohort: async (id: string) => { net.takenOut.push(id); },
  leaveCohort: async (id: string) => { net.left.push(id); },
  readPodStanding: async () => net.pod,
  sayYesToPod: async (_id: string, city: string | null) => { net.yes.push(city); net.pod = { ...net.pod, optedIn: true, city }; return net.pod; },
  sayNoToPod: async () => { net.no += 1; },
  setPodMet: async (_g: string, met: boolean, how?: 'in_person' | 'online') => { net.pod = { ...net.pod, pod: { ...net.pod.pod!, met, metHow: met ? how ?? null : null } }; return net.pod; },
  answerPodStep: async (_g: string, answer: 'done' | 'not_for_me') => {
    net.stepAnswers.push(answer);
    net.pod = { ...net.pod, pod: { ...net.pod.pod!, step: { ...net.pod.pod!.step!, answer } } };
    return net.pod;
  },
  readMyMeetings: async () => net.meetings,
  answerMeeting: async (_g: string, id: string, answer: 'keep_talking' | 'not_now') => {
    net.answers.push(`${id}:${answer}`);
    net.meetings = net.meetings.map((m) => (m.id === id ? { ...m, mine: answer } : m));
    return net.meetings;
  },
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
  Object.assign(net, { organizer: false, takenOut: [], left: [], forgot: 0, pod: { optedIn: false, city: null, pod: null }, yes: [], no: 0, meetings: [], answers: [], stepAnswers: [], empty: [] }); left = 0;
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-24T08:00:00+09:00'));
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });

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
  expect(texts('[data-others] .waka-cohort-save-words')).toEqual(['학생 B: small teams 같은 생각', '사진']);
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

it('opens on the talk just heard, under its day; before the first talk nothing is opened for them', async () => {
  await open();
  expect(texts('[data-day]')).toEqual(['일요일']);
  expect(host.querySelector('.waka-cohort-opened')).toBeNull();
  await act(async () => root.unmount());
  root = createRoot(host);
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-24T11:30:00+09:00'));
  await open();
  expect(host.querySelector('[data-moment="m-1"] button')?.getAttribute('aria-expanded')).toBe('true');
  expect(texts('[data-after-mine] .waka-who-else-name')).toEqual(['학생 B']);
  /* a press still closes it, and it stays closed */
  await click(host.querySelector('[data-moment="m-1"] button'));
  expect(host.querySelector('.waka-cohort-opened')).toBeNull();
});

/* 2026-12-28 (docs/six-laws.md, Law 5, "no tabs"): this read "a talk only
   just begun, with nothing kept yet, gives way to the last one that has
   something". The talk on the clock now holds the student's own note, which
   is what they open the page for during it, so it is the one opened, empty
   or not, and it is never called empty. Giving way still holds for a talk
   that has ended with nothing in it. */
it('the talk on the clock is the one opened, even with nothing in it yet; one that ended empty gives way to the last with something', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-24T13:05:00+09:00'));
  net.empty = ['m-2'];
  await open();
  expect(host.querySelector('[data-moment="m-2"] button')?.getAttribute('aria-expanded')).toBe('true');
  expect(host.querySelector('[data-talk-empty]')).toBeNull();
  await act(async () => root.unmount()); root = createRoot(host);
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-24T16:00:00+09:00'));
  await open();
  expect(host.querySelector('[data-moment="m-1"] button')?.getAttribute('aria-expanded')).toBe('true');
  expect(host.querySelector('[data-talk-empty]')).toBeNull();
  await act(async () => root.unmount()); root = createRoot(host);
  net.empty = [];
  await open();
  expect(host.querySelector('[data-moment="m-2"] button')?.getAttribute('aria-expanded')).toBe('true');
});

it('the people by name, never counted; leaving takes two presses and forgets the membership', async () => {
  await open();
  /* a hundred and fifty names wait behind their word */
  expect(host.querySelector<HTMLElement>('[data-people] ul')!.hidden).toBe(true);
  await click(host.querySelector('[data-act="people"]'));
  expect(host.querySelector<HTMLElement>('[data-people] ul')!.hidden).toBe(false);
  expect(texts('[data-people] .waka-who-else-name')).toEqual(['지민 Jimin', '학생 B']);
  expect(host.querySelector('[data-people]')!.textContent).not.toMatch(/\d/);
  const leave = host.querySelector('[data-act="leave"]');
  expect(leave?.textContent).toBe('기수 나가기');
  await click(leave);
  expect(net.left).toEqual([]);
  expect(host.querySelector('[data-act="leave"]')?.textContent).toBe('나가고 내 메모도 빼기');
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

it('a pod is asked for, with a city if they like, and taken back in one press', async () => {
  await open();
  /* no form until it is asked for, and opening it is not yet a yes */
  expect(host.querySelector('[data-pod-ask]')).toBeNull();
  await click(host.querySelector('[data-act="pod-open"]'));
  expect(net.yes).toEqual([]);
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
  expect(host.querySelector('[data-act="pod-open"]')).not.toBeNull();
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
  expect(host.querySelector('[data-act="pod-open"]')).not.toBeNull();
  await act(async () => root.unmount()); root = createRoot(host);
  net.organizer = true;
  await open();
  expect(host.querySelector('[data-pod]')).toBeNull();
  expect(host.querySelector('[data-pod-ask]')).toBeNull();
  expect(host.querySelector('[data-act="pod-open"]')).toBeNull();
});

it('the pod\'s step: one thing to make together, and the pod\'s Done / Not for us, lit by light', async () => {
  net.pod = { optedIn: true, city: null, pod: { line: null, step: { body: '이번 주에 당도계 숫자로 yield sheet 한 장을 같이 만들어 보세요', answer: null }, members: [
    { profileId: 'p-a', name: '지민 Jimin', hue: 10, me: true }, { profileId: 'p-b', name: '학생 B', hue: 200, me: false }] } };
  await open();
  expect(texts('[data-pod-step] .waka-cohort-save-words')).toEqual(['이번 주에 당도계 숫자로 yield sheet 한 장을 같이 만들어 보세요']);
  expect(host.querySelector('[data-pod-step] .waka-became-what')?.textContent).toBe('이번 주에 같이 만들어 볼 것');
  expect(host.querySelector('[data-act="step-done"]')?.getAttribute('aria-pressed')).toBe('false');
  await click(host.querySelector('[data-act="step-done"]'));
  expect(net.stepAnswers).toEqual(['done']);
  expect(host.querySelector('[data-act="step-done"]')?.getAttribute('aria-pressed')).toBe('true');
  await click(host.querySelector('[data-act="step-not-for-us"]'));
  expect(net.stepAnswers).toEqual(['done', 'not_for_me']);
  expect(host.querySelector('[data-act="step-done"]')?.getAttribute('aria-pressed')).toBe('false');
});

it('we met today: one press for the pod, lit; pressed again it is taken back', async () => {
  net.pod = { optedIn: true, city: null, pod: { line: null, step: null, members: [{ profileId: 'p-a', name: '지민 Jimin', hue: 10, me: true }] } };
  await open();
  const met = () => [...host.querySelectorAll('[data-act="pod-met"]')];
  /* in person or online: one press either way */
  expect(met().map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([['오늘 직접 만났어요', 'false'], ['오늘 온라인으로 만났어요', 'false']]);
  await click(met()[1]!);
  expect(met().map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([['오늘 온라인으로 만났어요', 'true']]);
  await click(met()[0]!);
  expect(met().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false']);
  await click(met()[0]!);
  expect(met().map((b) => b.textContent)).toEqual(['오늘 직접 만났어요']);
});

it('a pod without a step shows none', async () => {
  net.pod = { optedIn: true, city: null, pod: { line: null, step: null, members: [{ profileId: 'p-a', name: '지민 Jimin', hue: 10, me: true }] } };
  await open();
  expect(host.querySelector('[data-pod]')).not.toBeNull();
  expect(host.querySelector('[data-pod-step]')).toBeNull();
});

it('names someone to meet; one press lights only my own; "you both" only when both said keep talking', async () => {
  net.meetings = [{ id: 'mt-1', with: { profileId: 'p-b', name: 'Ben 벤', hue: 200 }, suggestedAt: '', mine: null, both: false }];
  await open();
  expect(texts('[data-meetings] .waka-who-else-name')).toEqual(['Ben 벤']);
  expect(host.querySelector('[data-both]')).toBeNull();
  expect(host.querySelector('[data-private]')?.textContent).toBe('누른 건 나만 봐요.');
  await click(host.querySelector('[data-act="not-now"]'));
  expect(net.answers).toEqual(['mt-1:not_now']);
  expect(host.querySelector('[data-act="not-now"]')?.getAttribute('aria-pressed')).toBe('true');
  expect(host.querySelector('[data-act="keep-talking"]')?.getAttribute('aria-pressed')).toBe('false');
  await click(host.querySelector('[data-act="keep-talking"]'));
  expect(net.answers).toEqual(['mt-1:not_now', 'mt-1:keep_talking']);
  await act(async () => root.unmount());
  root = createRoot(host);
  net.meetings = [{ ...net.meetings[0]!, both: true }];
  await open();
  expect(host.querySelector('[data-both]')?.textContent).toBe('둘 다 더 이야기하고 싶어 해요');
  expect(host.querySelector('[data-act="keep-talking"]')).toBeNull();
});

it('shows no meeting part with no suggestion, and none to the organizer', async () => {
  await open();
  expect(host.querySelector('[data-meetings]')).toBeNull();
  await act(async () => root.unmount());
  root = createRoot(host);
  net.organizer = true;
  net.meetings = [{ id: 'mt-1', with: { profileId: 'p-b', name: 'Ben 벤', hue: 200 }, suggestedAt: '', mine: null, both: false }];
  await open();
  expect(host.querySelector('[data-meetings]')).toBeNull();
});
