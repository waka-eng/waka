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
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: `readMomentNote` in `lib/api/notes` (no note), and in `lib/api/cohorts` the
 * people, the talk's saves, its "after", taking out, leaving, the pod's
 * standing, yes and no, and the meetings and their answer, answer from memory, so what was sent can be checked. `lib/cohort-membership` is
 * replaced only to see that leaving forgets it. Words mix Korean and English.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ organizer: false, takenOut: [] as string[], placed: [] as string[], left: [] as string[], forgot: 0,
  pod: { optedIn: false, city: null as string | null, pod: null as null | { line: string | null; step?: { body: string; answer: 'done' | 'not_for_me' | null } | null; members: Array<{ profileId: string; name: string; hue: number; me: boolean }> } },
  stepAnswers: [] as string[], eats: false,
  yes: [] as Array<string | null>, no: 0,
  meetings: [] as Array<{ id: string; with: { profileId: string; name: string; hue: number }; suggestedAt: string; mine: 'keep_talking' | 'not_now' | null; both: boolean }>,
  answers: [] as string[], asked: [] as string[], meetHold: null as null | Promise<void>, empty: [] as string[], looked: [] as string[], many: false, gone: false, hold: null as null | Promise<void> }));
const save = (id: string, text: string, name: string, mine = false, kind: 'image' | null = null) => ({ inspirationId: id, text, kind, saver: { profileId: `p-${name}`, name }, momentId: 'm-1', savedAt: '', mine });
vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  listCohortPeople: async () => (net.asked.push('people'), net.gone) ? Promise.reject(new TypeError('Failed to fetch')) : [
    { profileId: 'p-a', name: '지민 Jimin', hue: 10, organizer: net.organizer, me: true },
    { profileId: 'p-b', name: '학생 B', hue: 200, organizer: !net.organizer, me: false },
  ],
  listCohortSaves: async (_g: string, momentId: string) => { net.looked.push(momentId); if (net.gone) throw new TypeError('Failed to fetch'); if (net.hold) await net.hold; if (net.placed.length) return net.placed.map((id) => save(id, '', '지민 Jimin', true)); return net.many ? ['하나 one', '둘 two', '셋 three', '넷 four', '다섯 five'].map((text, at) => save(`s-${at}`, text, '학생 B')) : net.empty.includes(momentId) ? [] : [save('s-b', '학생 B: small teams 같은 생각', '학생 B'), save('s-mine', '내 것, in the cohort', '지민 Jimin', true)]; },
  readCohortAfter: async (_groupId: string, momentId: string) => momentId === 'm-1'
    ? { ended: true, mine: [{ inspirationId: 's-mine', text: '내 것, in the cohort', quote: 'small teams learn faster', quoteKo: '작은 팀이 더 빨리 배워요', alsoBy: [{ profileId: 'p-b', name: '학생 B', hue: 200 }] }, { inspirationId: 's-time', text: '', alsoBy: [] }], others: [save('s-b', '학생 B: small teams 같은 생각', '학생 B'), save('s-photo', '', '학생 B', false, 'image')] }
    : { ended: false, mine: [], others: [] },
  placeInCohort: async (id: string) => { if (net.eats) throw new TypeError('Failed to fetch'); net.placed.push(id); },
  takeOutOfCohort: async (id: string) => { if (net.eats) throw new TypeError('Failed to fetch'); net.takenOut.push(id); },
  leaveCohort: async (id: string) => { if (net.eats) throw new TypeError('Failed to fetch'); net.left.push(id); },
  readPodStanding: async () => { net.asked.push('pod'); return net.pod; },
  sayYesToPod: async (_id: string, city: string | null) => { if (net.eats) throw new TypeError('Failed to fetch'); net.yes.push(city); net.pod = { ...net.pod, optedIn: true, city }; return net.pod; },
  sayNoToPod: async () => { if (net.eats) throw new TypeError('Failed to fetch'); net.no += 1; },
  setPodMet: async (_g: string, met: boolean, how?: 'in_person' | 'online') => { if (net.eats) throw new TypeError('Failed to fetch'); net.pod = { ...net.pod, pod: { ...net.pod.pod!, met, metHow: met ? how ?? null : null } }; return net.pod; },
  answerPodStep: async (_g: string, answer: 'done' | 'not_for_me') => {
    net.stepAnswers.push(answer);
    net.pod = { ...net.pod, pod: { ...net.pod.pod!, step: { ...net.pod.pod!.step!, answer } } };
    return net.pod;
  },
  readMyMeetings: async () => { net.asked.push('meetings'); if (net.meetHold) await net.meetHold; return net.meetings; },
  answerMeeting: async (_g: string, id: string, answer: 'keep_talking' | 'not_now') => {
    if (net.eats) throw new TypeError('Failed to fetch'); 
    net.answers.push(`${id}:${answer}`);
    net.meetings = net.meetings.map((m) => (m.id === id && !m.both ? { ...m, mine: answer } : m)); // once both said yes it stands (meetings.db.test)
    return net.meetings;
  },
}));
vi.mock('../src/lib/api/notes', async (importOriginal) => ({ ...await importOriginal<typeof import('../src/lib/api/notes')>(), readMomentNote: async () => null }));
vi.mock('../src/lib/cohort-membership', () => ({ inACohort: async () => true, forgetCohortMembership: () => { net.forgot += 1; } }));

import { CohortPlace } from '../src/components/CohortPlace';

const moments = [
  { id: 'm-1', title: '첫 talk: Founders', speaker: null, startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00' },
  { id: 'm-2', title: 'Second talk 둘째', speaker: null, startsAt: '2027-01-24T13:00:00+09:00', endsAt: '2027-01-24T14:00:00+09:00' },
];
let host: HTMLDivElement, root: Root, left = 0;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(net, { eats: false, organizer: false, takenOut: [], placed: [], left: [], forgot: 0, pod: { optedIn: false, city: null, pod: null }, yes: [], no: 0, meetings: [], answers: [], stepAnswers: [], empty: [], looked: [], many: false, hold: null, asked: [], meetHold: null }); left = 0;
  localStorage.clear();
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-24T08:00:00+09:00'));
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });

const settle = async () => { for (let i = 0; i < 20; i += 1) await act(async () => { await Promise.resolve(); }); };
const open = async () => { await act(async () => root.render(<CohortPlace cohortId="c-1" moments={moments} timezone="Asia/Seoul" locale="ko-KR" scope={{ accountId: 'a-1', profileId: 'p-a' }} said={<p data-said />} onLeft={() => { left += 1; }} />)); await settle(); };
const click = async (el: Element | null) => { await act(async () => (el as HTMLElement).click()); await settle(); };
const opened = () => host.querySelector<HTMLElement>('[data-opened]')?.dataset.moment;
const row = (id: string) => host.querySelector(`[data-talks] [data-moment="${id}"] button`);
const rows = () => [...host.querySelectorAll('[data-talks] .waka-cohort-moment')].map((el) => [...el.children].map((part) => part.textContent));
const texts = (selector: string) => [...host.querySelectorAll(selector)].map((el) => el.textContent);

it('a talk opens to what classmates saved and, once ended, my marks with who else; mine says it is public and is made private in one press', async () => {
  await open();
  /* before the first talk nothing is open: every talk is a row, its title over its day and time */
  expect(rows()).toEqual([['첫 talk: Founders', '일요일 오전 10:00'], ['Second talk 둘째', '일요일 오후 1:00']]);
  await click(row('m-1'));
  expect(texts('[data-mine] .waka-cohort-save-words')).toEqual(['내 것, in the cohort', '그 순간만']);
  expect(texts('[data-mine] .waka-who-else-name')).toEqual(['학생 B']);
  expect(texts('[data-others] .waka-cohort-save-words')).toEqual(['학생 B: small teams 같은 생각', '사진']);
  const says = () => texts('[data-mine] [data-act="in-cohort"]');
  expect(says()).toEqual(['공개', '비공개']);
  await click(host.querySelector('[data-mine] [data-act="in-cohort"]'));
  expect(net.takenOut).toEqual(['s-mine']);
  /* 2026-12-28: it was drawn twice, under "what you marked" and under
     "yours, in the cohort". It is one card; taken out, the card stays (it is
     still theirs) and says Private. */
  expect(says()).toEqual(['비공개', '비공개']);
  expect(texts('[data-mine] .waka-cohort-save-words')).toEqual(['내 것, in the cohort', '그 순간만']);

  /* a talk not yet ended shows the classmates' saves, and no "after" */
  await click(row('m-2'));
  expect(opened()).toBe('m-2');
  expect(host.querySelector('[data-quote]')).toBeNull();
  expect(texts('[data-others] .waka-cohort-save-words')).toEqual(['학생 B: small teams 같은 생각']);
});

it('one marked in the talk and never made public is made public from its card, says so, and can be taken back (security review, 2026-12-28)', async () => {
  await open();
  await click(row('m-1'));
  const controls = () => [...host.querySelectorAll('[data-mine] [data-act="in-cohort"]')];
  const says = () => controls().map((one) => one.textContent);
  expect(says()).toEqual(['공개', '비공개']);
  await click(controls()[1]!);
  const yes = host.querySelector('[data-act="public-yes"]'); if (yes) await click(yes);
  expect(says()).toEqual(['공개', '공개']);
  await click(controls()[1]!);
  expect(says()).toEqual(['공개', '비공개']);
  expect(net.takenOut).toHaveLength(1);
});

it('opens on the talk just heard, its day and time under its title; before the first talk nothing is opened for them', async () => {
  await open();
  expect(opened()).toBeUndefined();
  await act(async () => root.unmount());
  root = createRoot(host);
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-24T11:30:00+09:00'));
  await open();
  expect(opened()).toBe('m-1');
  expect(host.querySelector('[data-opened] .waka-week-title')?.textContent).toBe('첫 talk: Founders');
  expect(host.querySelector('[data-opened] .waka-cohort-when')?.textContent).toBe('일요일 오전 10:00');
  expect(texts('[data-mine] .waka-who-else-name')).toEqual(['학생 B']);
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
  expect(opened()).toBe('m-2');
  expect(host.querySelector('[data-talk-empty]')).toBeNull();
  await act(async () => root.unmount()); root = createRoot(host);
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-24T16:00:00+09:00'));
  await open();
  expect(opened()).toBe('m-1');
  expect(host.querySelector('[data-talk-empty]')).toBeNull();
  await act(async () => root.unmount()); root = createRoot(host);
  net.empty = [];
  await open();
  expect(opened()).toBe('m-2');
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
  expect(leave?.textContent).toBe('프로그램 나가기');
  await click(leave);
  expect(net.left).toEqual([]);
  expect(host.querySelector('[data-act="leave"]')?.textContent).toBe('나가고 내 메모는 비공개로');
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
  expect(host.querySelector('[data-pod-step] .waka-cohort-saver')?.textContent).toBe('이번 주에 같이 만들어 볼 것');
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
  expect(host.querySelector('[data-private]')?.textContent).toBe('만나고 나서 눌러요. 누른 건 나만 봐요.');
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

/* 2026-12-28 (docs/six-laws.md, Law 5, "ONE TALK IS THE PAGE"). It was one
   list by day: a day's name, a title with its time run on after a dot, then
   five small grey labels in a row, and the talk on now under every talk
   before it. */
it('one talk is the page: it stands open and once, every other talk is a row, and a press on a row puts that talk in its place', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-24T13:05:00+09:00'));
  await open();
  /* the talk on now is before the list, not under the talks that came first */
  const order = [...host.querySelectorAll('[data-opened], [data-talks]')].map((el) => el.hasAttribute('data-opened') ? 'open' : 'rows');
  expect(order).toEqual(['open', 'rows']);
  /* time, title, the field, then WAKA (founder, 2026-12-28, of WAKA and its cards standing over the talk) */
  expect([...host.querySelectorAll('[data-opened] > .waka-cohort-when, [data-opened] > .waka-week-title, [data-note], [data-said]')].map((el) => el.hasAttribute('data-said') ? 'said' : el.hasAttribute('data-note') ? 'note' : el.tagName)).toEqual(['P', 'H2', 'note', 'said']);
  expect(opened()).toBe('m-2');
  expect(rows()).toEqual([['첫 talk: Founders', '일요일 오전 10:00']]);
  expect(host.querySelectorAll('[data-moment="m-2"]').length).toBe(1);
  await click(row('m-1'));
  expect(opened()).toBe('m-1');
  expect(rows()).toEqual([['Second talk 둘째', '일요일 오후 1:00']]);
  /* a time never begins with a dot, wherever the title wraps */
  expect(texts('.waka-cohort-when').join(' ')).not.toContain('·');
  /* both parts are named: WAKA's line stands between my note and what is mine (2026-12-28) */
  expect(texts('[data-opened] .waka-week-head')).toEqual(['내가 저장한 줄', '다른 사람들이 공개한 것']);
});

it('a press on a talk is answered at once, before the network is', async () => {
  let release = () => {};
  await open();
  net.hold = new Promise<void>((done) => { release = done; });
  await click(row('m-1'));
  expect(opened()).toBe('m-1');
  expect(host.querySelector('[data-talk-waiting] .chat-thinking-dots')).not.toBeNull();
  expect(host.querySelector('[data-talk-empty]')).toBeNull();
  await act(async () => { release(); }); await settle();
  expect(host.querySelector('[data-talk-waiting]')).toBeNull();
  expect(texts('[data-mine] .waka-cohort-save-words')).toEqual(['내 것, in the cohort', '그 순간만']);
});

it('the first few of what classmates saved, then the rest behind one press, with no count', async () => {
  net.many = true;
  await open();
  await click(row('m-2'));
  expect(texts('[data-others] .waka-cohort-save-words')).toEqual(['하나 one', '둘 two', '셋 three']);
  expect(host.querySelector('[data-act="more"]')?.textContent).toBe('더 보기');
  await click(host.querySelector('[data-act="more"]'));
  expect(texts('[data-others] .waka-cohort-save-words').length).toBe(5);
  expect(host.querySelector('[data-act="more"]')).toBeNull();
});

it('with no talks set the page says so and gives the one thing to do; an ended talk with nothing in it does too', async () => {
  await act(async () => root.render(<CohortPlace scope={{ accountId: 'a-1', profileId: 'p-a' }} cohortId="c-1" moments={[]} timezone="Asia/Seoul" locale="ko-KR" onLeft={() => {}} />)); await settle();
  expect(host.querySelector('[data-no-talks]')?.textContent).toBe('강연이 정해지면 여기에 보여요. 떠오르는 건 먼저 저장해 두세요.');
  expect(host.querySelector('[data-talks]')).toBeNull();
  await act(async () => root.unmount()); root = createRoot(host);
  net.empty = ['m-2'];
  await open();
  await click(row('m-2'));
  expect(host.querySelector('[data-talk-empty]')?.textContent).toBe('이 강연에서 공개한 게 아직 없어요. 기억나는 한마디를 저장해 보세요.');
});

/* WAITED FOR ONCE (2026-12-28): the page looked at the latest talk, waited,
   then the one before it, waited, then the one before that. */
it('the talks it may open on are all asked for at once, and the latest with something in it is still the one opened', async () => {
  vi.mocked(Date.now).mockReturnValue(Date.parse('2027-01-24T20:00:00+09:00'));
  let release!: () => void; net.hold = new Promise<void>((done) => { release = done; }); net.empty = ['m-2'];
  await act(async () => root.render(<CohortPlace scope={{ accountId: 'a-1', profileId: 'p-a' }} cohortId="c" moments={moments} timezone="Asia/Seoul" locale="en-US" onLeft={() => undefined} />)); await settle();
  expect(net.looked).toEqual(['m-2', 'm-1']);
  expect(host.textContent).not.toContain('small teams');
  await act(async () => { release(); }); await settle();
  expect(host.textContent).toContain('small teams');
});

/* REHEARSED IN A HALL WITH NO NETWORK (2026-12-28). */
it('opened with no network it fills in what never arrived once the network is back, and asks again for nothing that did', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-24T13:05:00+09:00'));
  net.gone = true;
  try {
    await open();
    expect(host.querySelector('[data-people]')).toBeNull();
    expect(host.querySelector('[data-act="leave"]')).toBeNull();
    net.gone = false;
    await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
    expect(host.querySelector('[data-people]')).not.toBeNull();
    expect(host.querySelector('[data-others]')?.textContent).toContain('학생 B');
    const looked = net.looked.length;
    await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
    expect(net.looked.length, 'a page that had arrived was asked for again').toBe(looked);
  } finally { net.gone = false; }
});

/* A SLOW PHONE (2026-12-28): the meeting, the talk and the pod each arrived
   when it arrived and pushed what was being read nearly half a screen down. */
it('asks for all of it at once, and draws nothing under a part that is still being asked for', async () => {
  vi.mocked(Date.now).mockReturnValue(Date.parse('2027-01-24T20:00:00+09:00'));
  let release!: () => void; net.meetHold = new Promise<void>((done) => { release = done; });
  net.meetings = [{ id: 'meet-1', with: { profileId: 'p-b', name: '학생 B', hue: 200 }, suggestedAt: '', mine: null, both: false }];
  await act(async () => root.render(<CohortPlace scope={{ accountId: 'a-1', profileId: 'p-a' }} cohortId="c-1" moments={moments} timezone="Asia/Seoul" locale="ko-KR" said={<p data-said />} onLeft={() => undefined} />));
  expect([...net.asked].sort()).toEqual(['meetings', 'people', 'pod']); expect(net.looked).toEqual(['m-2', 'm-1']);
  await settle();
  const parts = () => [...host.querySelectorAll('[data-said], [data-meetings], [data-opened], [data-talks], [data-people]')].map((el) => Object.keys((el as HTMLElement).dataset).find((name) => name !== 'moment'));
  expect(parts()).toEqual(['said']);
  await act(async () => { release(); }); await settle();
  expect(parts()).toEqual(['said', 'meetings', 'opened', 'talks', 'people']);
});
it('a hall that answers nothing does not keep the page back', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    net.meetHold = new Promise<void>(() => undefined);
    await act(async () => root.render(<CohortPlace scope={{ accountId: 'a-1', profileId: 'p-a' }} cohortId="c-1" moments={moments} timezone="Asia/Seoul" locale="ko-KR" said={<p data-said />} onLeft={() => undefined} />)); await settle();
    expect(rows()).toEqual([]);
    await act(async () => { vi.advanceTimersByTime(2_000); }); await settle();
    expect(rows()).toHaveLength(2); expect(host.querySelector('[data-act="leave"]')).not.toBeNull();
  } finally { vi.useRealTimers(); }
});

/* EVERY PRESS HERE THAT THE NETWORK ATE DID NOTHING ON THE SCREEN (2026-12-29). */
const WAITS = '아직 못 보냈어요. 알아서 다시 보낼게요.';
const comesBack = async () => { net.eats = false; await act(async () => { window.dispatchEvent(new Event('online')); }); await settle(); };
it('made private with no network: it says it is waiting under its own card, and is private by itself; leaving is never sent again by itself', async () => {
  await open(); await click(row('m-1')); net.eats = true;
  await click(host.querySelector('[data-mine] [data-act="in-cohort"]'));
  expect(texts('[data-press-waits]')).toEqual([WAITS]);
  expect(host.querySelector('[data-mine] li [data-press-waits]')).not.toBeNull();
  await comesBack();
  expect(net.takenOut).toEqual(['s-mine']); expect(texts('[data-press-waits]')).toEqual([]);
  net.eats = true;
  await click(host.querySelector('[data-act="leave"]')); await click(host.querySelector('[data-act="leave"]'));
  expect(texts('[data-press-waits]')).toEqual(['반영하지 못했어요. 다시 눌러 주세요.']);
  await comesBack(); expect(net.left).toEqual([]);
});
it('a yes to a pod, "we met", and an answer about a meeting wait and go by themselves', async () => {
  net.meetings = [{ id: 'mt-1', with: { profileId: 'p-b', name: '학생 B', hue: 200 }, suggestedAt: '2027-01-24T00:00:00Z', mine: null, both: false }];
  await open(); net.eats = true;
  await click(host.querySelector('[data-act="keep-talking"]')); await click(host.querySelector('[data-act="pod-open"]')); await click(host.querySelector('[data-act="pod-yes"]'));
  expect(texts('[data-press-waits]')).toEqual([WAITS, WAITS]);
  await comesBack();
  expect(net.answers).toEqual(['mt-1:keep_talking']); expect(net.yes).toEqual([null]); expect(texts('[data-press-waits]')).toEqual([]);
});
/* Both said yes while this phone had no network: the server takes a late "not now" and changes nothing (2026-12-29). */
it('a "not now" kept until after both said yes lands, stops waiting, and the page says what is true', async () => {
  net.meetings = [{ id: 'mt-1', with: { profileId: 'p-b', name: '학생 B', hue: 200 }, suggestedAt: '2027-01-24T00:00:00Z', mine: 'keep_talking', both: false }];
  await open(); net.eats = true;
  await click(host.querySelector('[data-act="not-now"]'));
  expect(texts('[data-press-waits]')).toEqual([WAITS]);
  net.meetings = net.meetings.map((one) => ({ ...one, both: true }));
  await comesBack();
  expect(net.answers).toEqual(['mt-1:not_now']);
  expect([texts('[data-press-waits]'), texts('[data-both]')]).toEqual([[], ['둘 다 더 이야기하고 싶어 해요']]);
  expect(host.querySelector('[data-act="not-now"]')).toBeNull();
  await leaveAndComeBack(); expect([texts('[data-press-waits]'), texts('[data-both]').length]).toEqual([[], 1]);
});
/* IT SAID IT WOULD SEND ITSELF, AND DID NOT (2026-12-29): the page alone held it, and held one. */
const leaveAndComeBack = async () => { await act(async () => root.unmount()); root = createRoot(host); await open(); };
it('made private with no network, then the page left: on coming back it still says it is public and waiting, and it goes', async () => {
  await open(); await click(row('m-1')); net.eats = true;
  await click(host.querySelector('[data-mine] [data-act="in-cohort"]'));
  await leaveAndComeBack(); if (opened() !== 'm-1') await click(row('m-1'));
  expect([texts('[data-mine] [data-act="in-cohort"]')[0], texts('[data-press-waits]')]).toEqual(['공개', [WAITS]]);
  await comesBack();
  expect(net.takenOut).toEqual(['s-mine']);
  expect([texts('[data-mine] [data-act="in-cohort"]')[0], texts('[data-press-waits]')]).toEqual(['비공개', []]);
});
it('two saves pressed with no network each keep their own press and their own line', async () => {
  localStorage.setItem('waka.profile:a-1:p-a:publicExplained', '1');
  await open(); await click(row('m-1')); net.eats = true;
  const acts = () => host.querySelectorAll('[data-mine] [data-act="in-cohort"]');
  await click(acts()[0]!); await click(acts()[1]!);
  expect(texts('[data-press-waits]')).toEqual([WAITS, WAITS]);
  await comesBack();
  expect([net.takenOut, net.placed]).toEqual([['s-mine'], ['s-time']]);
  expect(texts('[data-mine] [data-act="in-cohort"]')).toEqual(['비공개', '공개']);
});
it('two meetings answered with no network each keep their answer; a pod\'s yes that waits can be taken back, and the last press is the one that goes, after the page was left', async () => {
  net.meetings = ['mt-1', 'mt-2'].map((id) => ({ id, with: { profileId: `p-${id}`, name: `학생 ${id}`, hue: 200 }, suggestedAt: '2027-01-24T00:00:00Z', mine: null, both: false }));
  await open(); net.eats = true;
  await click(host.querySelector('[data-meeting="mt-1"] [data-act="keep-talking"]')); await click(host.querySelector('[data-meeting="mt-2"] [data-act="not-now"]'));
  expect([...host.querySelectorAll('[data-meeting]')].map((el) => el.querySelector('[data-press-waits]')?.textContent)).toEqual([WAITS, WAITS]);
  await click(host.querySelector('[data-act="pod-open"]')); await click(host.querySelector('[data-act="pod-yes"]'));
  await leaveAndComeBack();
  expect(host.querySelector('[data-pod-ask] [data-press-waits]')?.textContent).toBe(WAITS);
  await click(host.querySelector('[data-act="pod-no"]'));
  await comesBack();
  expect(net.answers.sort()).toEqual(['mt-1:keep_talking', 'mt-2:not_now']);
  expect([net.yes, net.no, texts('[data-press-waits]')]).toEqual([[], 1, []]);
});
it('"we met" is about today and is not kept: it says it goes while the page is open', async () => {
  net.pod = { optedIn: true, city: null, pod: { line: null, members: [] } };
  await open(); net.eats = true;
  await click(host.querySelector('[data-how="online"]'));
  expect(texts('[data-press-waits]')).toEqual(['아직 못 보냈어요. 이 화면을 열어 두면 알아서 보낼게요.']);
  await comesBack(); expect(host.querySelector('[data-act="pod-met"][aria-pressed="true"]')).not.toBeNull();
});
it('a talk that could not be read is not called one nobody put anything in', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-24T20:05:00+09:00')); net.gone = true;
  try {
    await open(); if (opened() !== 'm-2') await click(row('m-2'));
    expect(host.querySelector('[data-talk-empty]')?.textContent).toBe('아직 불러오지 못했어요. 알아서 다시 볼게요.');
  } finally { net.gone = false; }
});
it('what somebody took back goes as the page is shown again; a read that fails takes nothing away', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-24T20:05:00+09:00'));
  const shownAgain = async () => { await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle(); };
  try {
    await open(); if (opened() !== 'm-2') await click(row('m-2'));
    const words = host.querySelector('[data-opened]')!.textContent; expect(host.querySelector('[data-talk-empty]')).toBeNull();
    net.gone = true; await shownAgain(); expect(host.querySelector('[data-opened]')!.textContent).toBe(words);
    net.gone = false; net.empty = ['m-2']; await shownAgain();
    expect(host.querySelector('[data-talk-empty]')).not.toBeNull();
  } finally { net.gone = false; }
});

/* THE PAGE LEFT OPEN FROM ONE TALK INTO THE NEXT (2026-12-29). */
const at = (time: string) => vi.mocked(Date.now).mockReturnValue(Date.parse(`2027-01-24T${time}:00+09:00`));
const cameBack = async () => { await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle(); };
const type = async (words: string) => {
  const field = host.querySelector<HTMLTextAreaElement>('[data-opened] textarea')!;
  await act(async () => { field.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, words); field.dispatchEvent(new Event('input', { bubbles: true })); });
};
it('left open in the first talk and come back to in the second, it stands on the second', async () => {
  at('10:30'); await open(); expect(opened()).toBe('m-1');
  await type('typed in the first'); /* the caret stays where it was when a phone is put away */
  at('13:10'); await cameBack();
  expect(opened()).toBe('m-2');
  expect(host.querySelector<HTMLTextAreaElement>('[data-opened] textarea')?.value).toBe('');
  await click(row('m-1')); expect(host.querySelector<HTMLTextAreaElement>('[data-opened] textarea')?.value).toBe('typed in the first');
});
it('it stays for somebody who is writing, and turns once they have stopped', async () => {
  at('12:55'); await open(); if (opened() !== 'm-1') await click(row('m-1')); at('10:50'); await cameBack();
  at('12:58'); await type('마지막 문장, still writing');
  at('13:01'); await cameBack(); expect(opened()).toBe('m-1');
  at('13:20'); await cameBack(); expect(opened()).toBe('m-2');
});
it('it stays on a talk they opened themselves, and the talk on now is a row below', async () => {
  at('13:05'); await open(); expect(opened()).toBe('m-2');
  await click(row('m-1')); await cameBack();
  expect(opened()).toBe('m-1'); expect(row('m-2')).not.toBeNull();
  /* the one on now, opened again, is no choice of another: the next talk takes its place */
  await click(row('m-2')); await cameBack(); expect(opened()).toBe('m-2');
});
it('between talks it stays where it is, and a talk come off the schedule is not taken from under them', async () => {
  at('10:30'); await open(); at('12:45'); await cameBack(); expect(opened()).toBe('m-1');
  await act(async () => root.render(<CohortPlace cohortId="c-1" moments={moments.slice(1)} timezone="Asia/Seoul" locale="ko-KR" scope={{ accountId: 'a-1', profileId: 'p-a' }} said={<p data-said />} onLeft={() => undefined} />)); await settle();
  expect(opened()).toBe('m-1'); expect(texts('[data-off]')).toEqual(['일정에서 빠진 강연이에요.']);
  at('13:10'); await cameBack(); expect(opened()).toBe('m-2'); expect(row('m-1')).toBeNull();
});
