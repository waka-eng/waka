// @vitest-environment jsdom
/**
 * THE ORGANIZER'S CONSOLE (goal `the-week-comes-home`, task G1), pressed:
 * the organizer copies the join link, adds a talk on the cohort's clock and
 * saves the schedule (the instant sent is the wall time in Seoul), reads who
 * joined and said yes by name with the gates' counts, asks for pods, takes
 * one member out and approves with a line; a reject goes too. Anyone not
 * holding the organizer's seat is told so and shown nothing. The pod part
 * of the student's Cohort place is pressed in `cohort-place.test.tsx`.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: in `lib/api/cohorts` the
 * cohort list, roster, schedule, pod review, meeting totals and the four writers answer
 * from memory so each press can be read back; `lib/auth-context` gives a
 * Korean profile. The wall-time arithmetic in `lib/words` is real. Names
 * mix Korean and English.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

const net = vi.hoisted(() => ({
  role: 'owner',
  stepRuns: 0,
  schedules: [] as Array<Array<{ id?: string; title: string; startsAt: string; endsAt: string }>>,
  decisions: [] as Array<{ id: string; approve: boolean; line?: string | null; members?: string[] }>,
  proposed: 0,
  rounds: 0,
  keepers: 3,
  empty: false,
  offline: false, reading: 0 as number | null, making: 0 as number | null, saving: 0 as number | null, talks: null as null | unknown[],
}));
const person = (id: string, name: string) => ({ profileId: id, name, hue: 10, city: null });
const proposal = (status: string) => ({ id: 'pp-1', status, line: status === 'approved' ? '작게 start small' : null, proposedAt: '', decidedAt: null,
  members: [person('a', '지원 Jiwon'), person('b', 'Sam 샘'), person('c', '민서 Minseo'), person('d', 'Alex 알렉스')],
  trace: { rule: 'pod-former/1', read: 'group_inspirations', meanAffinity: 0.5, unplaced: [],
    members: ['a', 'b', 'c', 'd'].map((id) => ({ profileId: id, cohortSaves: ['s1', 's2'], moments: ['m-1'], city: null })) },
  why: { words: ['당도계', 'brix'], saves: [{ profileId: 'a', inspirationId: 's1', text: '당도계 brix meter on the farm' }, { profileId: 'c', inspirationId: 's9', text: 'Brix meter 당도계로 수확량 예측' }] } });
/** null: no network; a number: the server's answer. */
const fails = async (how: number | null) => { if (how === 0) return; const { ApiError } = await import('../src/lib/api/http'); throw new ApiError({ status: how ?? 0, message: 'refused' }); };
vi.mock('../src/lib/auth-context', () => ({ useAuth: () => ({ profile: { id: 'organizer', preferredLocale: 'ko-KR' }, account: { id: 'acc' } }) }));
vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  listMyCohorts: async () => { await fails(net.reading); return net.role === 'nobody' ? [] : [{ id: 'c-1', name: 'SNUTI 2027', timezone: 'Asia/Seoul', role: net.role }]; },
  createCohort: async () => { await fails(net.making); throw new Error('not asked here'); },
  readCohortRoster: async () => ({ joinCode: 'ABCD2345', name: 'SNUTI 2027 서울', timezone: 'Asia/Seoul',
    people: [{ profileId: 'o', name: 'Organizer', organizer: true, joinedAt: null, consent: null, podYes: false, inPod: false },
      { profileId: 'a', name: '지원 Jiwon', organizer: false, joinedAt: null, consent: { version: 'cohort-notice/1', locale: 'ko-KR', acceptedAt: null }, podYes: true, inPod: false }].filter((one) => one.organizer || !net.empty),
    counts: { students: 1, consented: 1, podYes: 1, inPods: 0, cohortSaves: 2, studentsWhoPlaced: 1 } }),
  listCohortMoments: async () => net.talks as never ?? [{ id: 'm-1', title: '첫 talk: Founders', speaker: 'Host', startsAt: '2027-01-24T01:00:00.000Z', endsAt: '2027-01-24T02:00:00.000Z' }],
  readPodReview: async () => ({ proposals: [], waiting: [person('a', '지원 Jiwon')] }),
  readMeetingTotals: async () => ({ suggested: net.rounds * 2, answered: 0, mutual: 0, people: net.rounds * 4 }),
  readReadingTotals: async () => ({ eveningsRead: 0, eveningsSaid: 0, eveningsTrue: 0, eveningsPartly: 0, eveningsNotTrue: 0, minSaves: 8, students: 5, saves: 21, keepers: net.keepers, read: 2, answered: 2, true: 1, partly: 1, notTrue: 0, knew: 0, new: 1 }),
  writePodSteps: async () => { net.stepRuns += 1; return { asked: net.stepRuns === 1 ? 2 : 0 }; },
  suggestMeetings: async () => { if (net.offline) throw new Error('offline'); net.rounds += 1; return { suggested: net.rounds === 1 ? 2 : 0, totals: { suggested: 2, answered: 0, mutual: 0, people: 4 } }; },
  proposePods: async () => { net.proposed += 1; return { proposals: [proposal('proposed')], waiting: [person('e', 'Kim 김')] }; },
  decidePodProposal: async (_c: string, id: string, decision: { approve: boolean; members?: string[] }) => { if (decision.members?.length === 1) throw new Error('409'); net.decisions.push({ id, ...decision }); return { proposals: [proposal(decision.approve ? 'approved' : 'rejected')], waiting: [] }; },
  replaceCohortMoments: async (_c: string, moments: Array<{ title: string; startsAt: string; endsAt: string }>) => { await fails(net.saving); net.schedules.push(moments); return []; },
}));

import { writeStoredLocale } from '../src/lib/i18n';
import CohortConsole from '../src/pages/CohortConsole';

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(net, { role: 'owner', schedules: [], decisions: [], proposed: 0, rounds: 0, keepers: 3, stepRuns: 0, empty: false, offline: false, reading: 0, making: 0, saving: 0, talks: null }); localStorage.clear(); writeStoredLocale('ko-KR');
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const settle = async () => { for (let i = 0; i < 10; i += 1) await act(async () => { await Promise.resolve(); }); };
/* in a router since 2026-12-27 (audit COH-03): the page has a way back now */
const open = async () => { await act(async () => root.render(<MemoryRouter><CohortConsole /></MemoryRouter>)); await settle(); };
const $ = <T extends Element>(selector: string) => host.querySelector<T>(selector);
const press = async (selector: string) => { await act(async () => $<HTMLElement>(selector)!.click()); await settle(); };
const fill = async (field: HTMLInputElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

it('the link, the schedule on Seoul time, who said yes, and the counts', async () => {
  await open();
  expect($<HTMLInputElement>('[data-link] input')!.value).toBe(`${window.location.origin}/join/ABCD2345`);
  const talks = () => [...host.querySelectorAll<HTMLInputElement>('[data-talk] input[type="datetime-local"]')];
  expect(talks()[0]!.value).toBe('2027-01-24T10:00');
  await press('[data-act="add-talk"]');
  const second = host.querySelectorAll('[data-talk]')[1]!;
  await fill(second.querySelector<HTMLInputElement>('input[aria-label="강연"]')!, 'Second talk: 두 번째');
  await fill(second.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')[0]!, '2027-01-24T13:00');
  await fill(second.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')[1]!, '2027-01-24T14:00');
  await press('[data-act="keep-schedule"]');
  expect(net.schedules[0]!.map((m) => [m.title, m.startsAt, m.endsAt])).toEqual([
    ['첫 talk: Founders', '2027-01-24T01:00:00.000Z', '2027-01-24T02:00:00.000Z'],
    ['Second talk: 두 번째', '2027-01-24T04:00:00.000Z', '2027-01-24T05:00:00.000Z'],
  ]);
  expect($('[data-schedule-said]')?.textContent).toBe('일정을 저장했어요');
  /* read back from the server after saving; removing a talk is a press */
  expect(host.querySelectorAll('[data-talk]')).toHaveLength(1);
  await press('[data-act="remove-talk"]');
  expect(host.querySelectorAll('[data-talk]')).toHaveLength(0);

  expect([...host.querySelectorAll('[data-person]')].map((li) => li.textContent)).toEqual(['지원 Jiwon안내에 동의함소모임 희망']);
  expect($('[data-counts]')?.textContent).toContain('소모임 희망1');
});

it('keeps a talk\'s two acts on one line, the recording first so the word pressed stays put', async () => {
  await open();
  const acts = $('[data-talk] .waka-console-talk-acts')!;
  expect([...acts.children].map(act => act.getAttribute('data-act') ?? act.tagName)).toEqual(['DETAILS', 'remove-talk']);
});

it('pods: propose, take one out, write the line, approve; a reject is a press', async () => {
  await open();
  expect($('[data-waiting]')?.textContent).toBe('지원 Jiwon');
  await press('[data-act="propose"]');
  expect(net.proposed).toBe(1);
  expect([...host.querySelectorAll('[data-read]')].map((n) => n.textContent)).toEqual(Array(4).fill('공개한 메모 2'));
  /* why these people: the words they share and the saves holding them, by name */
  expect($('[data-why] .waka-became-what')?.textContent).toBe('같이 쓴 말');
  expect([...host.querySelectorAll('[data-why-words] span')].map((n) => n.textContent)).toEqual(['당도계', 'brix']);
  expect([...host.querySelectorAll('[data-why-save]')].map((n) => n.textContent)).toEqual(['당도계 brix meter on the farm · 지원 Jiwon', 'Brix meter 당도계로 수확량 예측 · 민서 Minseo']);
  await press('[data-act="take-member-out"]');
  await fill($<HTMLInputElement>('[data-proposal] input')!, '작게 start small');
  await press('[data-act="approve"]');
  expect(net.decisions).toEqual([{ id: 'pp-1', approve: true, line: '작게 start small', members: ['b', 'c', 'd'] }]);
  expect($('[data-decided]')?.textContent).toBe('승인됨 · 작게 start small');

  await act(async () => root.unmount()); root = createRoot(host);
  await open();
  await press('[data-act="propose"]');
  await press('[data-act="add-member"]');
  expect([...host.querySelectorAll('[data-proposal] [data-read]')]).toHaveLength(5);
  await press('[data-act="reject"]');
  expect(net.decisions.at(-1)).toEqual({ id: 'pp-1', approve: false });
});

it('anyone not holding the organizer\'s seat is shown nothing', async () => {
  net.role = 'member';
  await open();
  /* 2026-12-27 (audit COH-03): the page says so on the one skeleton and has
     the way to WAKA under it; it was the one line and no way out. Still
     nothing of the cohort: these two phrases are everything on the page. */
  expect(host.textContent).toBe('운영진만 볼 수 있어요WAKA로 가기');
  expect($('[data-console]')).toBeNull();
  expect($('[data-roster]')).toBeNull();
});

it('a talk with no title, or an end before its start, is not sent; the schedule says it was not saved', async () => {
  await open();
  await fill(host.querySelector<HTMLInputElement>('[data-talk] input[aria-label="강연"]')!, '  ');
  await press('[data-act="keep-schedule"]');
  expect(net.schedules).toEqual([]);
  expect($('[data-schedule-said]')?.textContent).toContain('저장되지 않았어요');
  await fill(host.querySelector<HTMLInputElement>('[data-talk] input[aria-label="강연"]')!, '첫 talk');
  await fill(host.querySelectorAll<HTMLInputElement>('[data-talk] input[type="datetime-local"]')[1]!, '2027-01-24T09:00');
  await press('[data-act="keep-schedule"]');
  expect(net.schedules).toEqual([]);
  /* a new talk starts where the last ended and lasts an hour, so it saves as added */
  await fill(host.querySelectorAll<HTMLInputElement>('[data-talk] input[type="datetime-local"]')[1]!, '2027-01-24T11:00');
  await press('[data-act="add-talk"]');
  const added = host.querySelectorAll('[data-talk]')[1]!.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]');
  expect([added[0]!.value, added[1]!.value]).toEqual(['2027-01-24T11:00', '2027-01-24T12:00']);
});

it('a decision the server refuses leaves the proposal as it was, and says so', async () => {
  await open();
  await press('[data-act="propose"]');
  for (let i = 0; i < 3; i += 1) await press('[data-act="take-member-out"]');
  await press('[data-act="approve"]');
  expect(net.decisions).toEqual([]);
  expect($('[data-pod-said]')?.textContent).toContain('바뀌지 않았어요');
  expect($('[data-decided]')).toBeNull();
});

it('meetings: a round is one press; the totals show, never a person; a round with none says so', async () => {
  await open();
  await press('[data-act="suggest-meetings"]');
  expect(net.rounds).toBe(1);
  expect([...host.querySelectorAll('[data-meeting-totals] dd')].map((el) => el.textContent)).toEqual(['2', '0', '0', '4']);
  expect($('[data-meet-said]')).toBeNull();
  await press('[data-act="suggest-meetings"]');
  /* nobody new is not a failure, and is not told to try again now (rehearsal, 2026-12-28) */
  expect($('[data-meet-said]')?.textContent).toBe('지금은 새로 만날 사람이 없어요. 공개한 메모가 더 모이면 다시 눌러 보세요.');
  net.offline = true;
  await press('[data-act="suggest-meetings"]');
  expect($('[data-meet-said]')?.textContent).toBe('만남을 제안하지 못했어요. 다시 해 보세요.');
});

it('before anyone joins it says so, and the link is one press to copy, which says whether it was', async () => {
  net.empty = true;
  const copied: string[] = [];
  let refuse = false;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { if (refuse) throw new Error('denied'); copied.push(text); } } });
  await open();
  expect($('[data-nobody]')?.textContent).toBe('아직 아무도 참여하지 않았어요. 위의 링크를 보내 주세요.');
  await press('[data-act="copy-link"]');
  expect(copied).toEqual([`${window.location.origin}/join/ABCD2345`]);
  expect($('[data-copied]')?.textContent).toBe('링크를 복사했어요');
  refuse = true;
  await press('[data-act="copy-link"]');
  expect($('[data-copied]')?.textContent).toContain('복사하지 못했어요');
  delete (navigator as { clipboard?: unknown }).clipboard;
});

it('every act on the page is drawn as one, never as a grey word (rehearsal, 2026-12-28)', async () => {
  await open();
  await press('[data-act="propose"]');
  const acts = [...host.querySelectorAll('main button')].filter((button) => !button.closest('header, .waka-surface-head'));
  expect(acts.length).toBeGreaterThan(8);
  expect(acts.filter((button) => button.className !== 'waka-console-button').map((button) => button.textContent)).toEqual([]);
  /* and no word for the group that nobody in it uses */
  expect(host.textContent).not.toContain('기수');
});

it('while nobody has saved enough to be counted, it says so in words and keeps the counts that are real', async () => {
  net.keepers = 0;
  await open();
  const part = $('[data-reading-totals]')!;
  expect(part.querySelector('[data-uncounted]')?.textContent).toBe('정리에 한 답은 8개 이상 저장한 사람 것만 세요. 누구 이야기인지 알 만큼 적은 수는 보여 주지 않아요.');
  /* no row of zeros that reads as "nobody answered" */
  expect([...part.querySelectorAll('dt')].map((el) => el.textContent)).toEqual(['읽은 저녁', '한 줄이 있던 저녁', '저녁 한 줄: 맞음', '저녁 한 줄: 어느 정도', '저녁 한 줄: 아님', '학생', '메모']);
});

it('the pods\' steps: one press writes them; a press with none new says so; the week\'s readings show as counts', async () => {
  await open();
  expect([...host.querySelectorAll('[data-reading-totals] dd')].map((el) => el.textContent)).toEqual(['0', '0', '0', '0', '0', '8', '5', '21', '3', '2', '2', '1', '1', '0', '0', '1']);
  await press('[data-act="write-steps"]');
  expect($('[data-steps-said]')?.textContent).toBe('새 소모임마다 같이 만들 것을 쓰고 있어요. 다 되면 소모임 화면에 보여요.');
  await press('[data-act="write-steps"]');
  expect($('[data-steps-said]')?.textContent).toBe('새로 쓴 건 없어요. 이미 있는 소모임은 그대로예요.');
});

/* REVIEWED (2026-12-29): any network failure told the organizer they were not the organizer. */
it('says who may see it only when the server says it; with no network it asks again by itself', async () => {
  net.reading = null;
  await open();
  expect(host.textContent).not.toContain('운영진만');
  expect(host.textContent).toContain('지금은 WAKA에 연결할 수 없어요.');
  net.reading = 0;
  await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
  expect($('[data-schedule]')).not.toBeNull();
  await act(async () => root.unmount()); root = createRoot(host);
  net.reading = 403; await open();
  expect(host.textContent).toContain('운영진만 볼 수 있어요');
});
it('a cohort that could not be made keeps what was typed and says to press again', async () => {
  net.role = 'nobody'; net.making = null;
  await open();
  await fill($<HTMLInputElement>('input')!, '이음 Founders');
  await press('[data-act="make"]');
  expect($<HTMLInputElement>('input')!.value).toBe('이음 Founders');
  expect(host.textContent).toContain('반영하지 못했어요. 다시 눌러 주세요.');
  net.making = 403; await press('[data-act="make"]');
  expect(host.textContent).toContain('운영진만 볼 수 있어요');
});
it('a schedule left unsaved is there on coming back, says so, and a talk added elsewhere stands beside it', async () => {
  await open();
  expect($('[data-schedule-said]')).toBeNull();
  await fill($<HTMLInputElement>('[data-talk] input')!, '바뀐 talk');
  expect($('[data-schedule-said]')!.textContent).toBe('아직 저장하지 않았어요');
  await act(async () => root.unmount()); root = createRoot(host);
  const talk = { id: 'm-1', title: '첫 talk: Founders', speaker: 'Host', startsAt: '2027-01-24T01:00:00.000Z', endsAt: '2027-01-24T02:00:00.000Z' };
  net.talks = [talk, { ...talk, id: 'm-2', title: '둘째 talk' }];
  await open();
  expect([...host.querySelectorAll<HTMLInputElement>('[data-talk] > input:first-child')].map((one) => one.value)).toEqual(['바뀐 talk', '둘째 talk']);
  net.saving = null; await press('[data-act="keep-schedule"]');
  expect($('[data-schedule-said]')!.textContent).toBe('반영하지 못했어요. 다시 눌러 주세요.');
  net.saving = 0; await press('[data-act="keep-schedule"]');
  expect(net.schedules[0]!.map((one) => one.title)).toEqual(['바뀐 talk', '둘째 talk']);
  expect($('[data-schedule-said]')!.textContent).not.toBe('아직 저장하지 않았어요');
  await act(async () => root.unmount()); root = createRoot(host);
  await open();
  expect($('[data-schedule-said]')).toBeNull();
});
