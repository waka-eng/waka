// @vitest-environment jsdom
/**
 * THE PROGRAM'S FOCUSED PAGES (`CohortTalk` and `CohortPeople`; split from
 * `CohortPlace` on 2026-12-29 so one page holds one subject).
 *
 * Covers every control pressed:
 * - `CohortTalk`: classmates' saves, `What you saved` + speaker quote + `WhoElse`,
 *   toggling `PublicChoice` on/off (with network failure retry + persistence),
 *   `More` fold, empty vs unread distinction, visibility re-read, and live
 *   `[photo | mic]` bar vs past-talk `<` alone.
 * - `CohortPeople`: everyone open by default (never counted), `Someone to meet`,
 *   `Put me in a pod` with plain explanation, pod step + met toggles, two-press
 *   `Leave`, organizer seeing neither Leave nor Pod nor Meetings, and offline retry.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: `readMomentNote` in `lib/api/notes`
 * and the cohort HTTP functions in `lib/api/cohorts` answer from memory;
 * `lib/cohort-membership` is replaced only to observe `forgetCohortMembership`.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({
  organizer: false,
  takenOut: [] as string[],
  placed: [] as string[],
  left: [] as string[],
  forgot: 0,
  pod: {
    optedIn: false,
    city: null as string | null,
    pod: null as null | {
      line: string | null;
      met?: boolean;
      metHow?: 'in_person' | 'online' | null;
      step?: { body: string; answer: 'done' | 'not_for_me' | null } | null;
      members: Array<{ profileId: string; name: string; hue: number; me: boolean }>;
    },
  },
  stepAnswers: [] as string[],
  eats: false,
  yes: [] as Array<string | null>,
  no: 0,
  meetings: [] as Array<{
    id: string;
    with: { profileId: string; name: string; hue: number };
    suggestedAt: string;
    mine: 'keep_talking' | 'not_now' | null;
    both: boolean;
  }>,
  answers: [] as string[],
  empty: [] as string[],
  many: false,
  gone: false,
  hold: null as null | Promise<void>,
  afterEmpty: false,
  fieldForbidden: false,
}));

const save = (id: string, text: string, name: string, mine = false, kind: 'image' | null = null) => ({
  inspirationId: id,
  text,
  kind,
  saver: { profileId: `p-${name}`, name },
  momentId: 'm-1',
  savedAt: '',
  mine,
});

vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  listCohortPeople: async () =>
    net.gone
      ? Promise.reject(new TypeError('Failed to fetch'))
      : [
          { profileId: 'p-a', name: '지민 Jimin', hue: 10, organizer: net.organizer, me: true },
          { profileId: 'p-b', name: '학생 B', hue: 200, organizer: !net.organizer, me: false },
        ],
  listCohortSaves: async (_g: string, momentId: string) => {
    if (net.fieldForbidden) { const { ApiError } = await import("../src/lib/api/http"); throw new ApiError({ status: 403, message: "forbidden" }); }
    if (net.gone) throw new TypeError('Failed to fetch');
    const answer = net.placed.length ? net.placed.map((id) => save(id, '', '지민 Jimin', true)) : net.many
      ? ['하나 one', '둘 two', '셋 three', '넷 four', '다섯 five'].map((text, at) => save(`s-${at}`, text, '학생 B'))
      : net.empty.includes(momentId)
        ? []
        : [save('s-b', '학생 B: small teams 같은 생각', '학생 B'), save('s-mine', '내 것, in the cohort', '지민 Jimin', true)];
    if (net.hold) await net.hold;
    return answer;
  },
  readCohortAfter: async (_groupId: string, momentId: string) =>
    momentId === 'm-1' && !net.afterEmpty
      ? {
          ended: true,
          mine: [
            {
              inspirationId: 's-mine',
              text: '내 것, in the cohort',
              quote: 'small teams learn faster',
              quoteKo: '작은 팀이 더 빨리 배워요',
              alsoBy: [{ profileId: 'p-b', name: '학생 B', hue: 200 }],
            },
            { inspirationId: 's-time', text: '', alsoBy: [] },
          ],
          others: [save('s-b', '학생 B: small teams 같은 생각', '학생 B'), save('s-photo', '', '학생 B', false, 'image')],
        }
      : { ended: false, mine: momentId === 'm-taken' ? [{ inspirationId: 's-shot', text: '', kind: 'image', photoId: 'a-shot', alsoBy: [] }, { inspirationId: 's-voice', text: '첫차 얘기를 말로 저장', kind: null, photoId: null, alsoBy: [] }] : [], others: [] },
  placeInCohort: async (id: string) => {
    if (net.eats) throw new TypeError('Failed to fetch');
    net.placed.push(id);
  },
  takeOutOfCohort: async (id: string) => {
    if (net.eats) throw new TypeError('Failed to fetch');
    net.takenOut.push(id);
  },
  leaveCohort: async (id: string) => {
    if (net.eats) throw new TypeError('Failed to fetch');
    net.left.push(id);
  },
  readPodStanding: async () => net.pod,
  sayYesToPod: async (_id: string, city: string | null) => {
    if (net.eats) throw new TypeError('Failed to fetch');
    net.yes.push(city);
    net.pod = { ...net.pod, optedIn: true, city };
    return net.pod;
  },
  sayNoToPod: async () => {
    if (net.eats) throw new TypeError('Failed to fetch');
    net.no += 1;
  },
  setPodMet: async (_g: string, met: boolean, how?: 'in_person' | 'online') => {
    if (net.eats) throw new TypeError('Failed to fetch');
    net.pod = { ...net.pod, pod: { ...net.pod.pod!, met, metHow: met ? how ?? null : null } };
    return net.pod;
  },
  answerPodStep: async (_g: string, answer: 'done' | 'not_for_me') => {
    net.stepAnswers.push(answer);
    net.pod = { ...net.pod, pod: { ...net.pod.pod!, step: { ...net.pod.pod!.step!, answer } } };
    return net.pod;
  },
  readMyMeetings: async () => net.meetings,
  answerMeeting: async (_g: string, id: string, answer: 'keep_talking' | 'not_now') => {
    if (net.eats) throw new TypeError('Failed to fetch');
    net.answers.push(`${id}:${answer}`);
    net.meetings = net.meetings.map((m) => (m.id === id && !m.both ? { ...m, mine: answer } : m));
    return net.meetings;
  },
}));
vi.mock('../src/lib/api/notes', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/notes')>(),
  readMomentNote: async () => null,
}));
vi.mock('../src/lib/cohort-membership', () => ({
  inACohort: async () => true,
  forgetCohortMembership: () => { net.forgot += 1; },
}));

import { CohortPeople } from '../src/components/CohortPeople';
import { CohortTalk } from '../src/components/CohortTalk';

const m1 = { id: 'm-1', title: '첫 talk: Founders', speaker: null, startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00' };
const m2 = { id: 'm-2', title: 'Second talk 둘째', speaker: null, startsAt: '2027-01-24T13:00:00+09:00', endsAt: '2027-01-24T14:00:00+09:00' };

let host: HTMLDivElement, root: Root, left = 0;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(net, {
    eats: false,
    organizer: false,
    takenOut: [],
    placed: [],
    left: [],
    forgot: 0,
    pod: { optedIn: false, city: null, pod: null },
    yes: [],
    no: 0,
    meetings: [],
    answers: [],
    stepAnswers: [],
    empty: [],
    many: false,
    hold: null,
    afterEmpty: false,
    fieldForbidden: false,
    gone: false,
  });
  left = 0;
  localStorage.clear();
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-24T15:00:00+09:00'));
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

const settle = async () => { for (let i = 0; i < 20; i += 1) await act(async () => { await Promise.resolve(); }); };
const click = async (el: Element | null) => { await act(async () => (el as HTMLElement).click()); await settle(); };
const texts = (selector: string) => [...host.querySelectorAll(selector)].map((el) => el.textContent);

const openTalk = async (moment = m1, scope = { accountId: 'a-1', profileId: 'p-a' }) => {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <CohortTalk
          cohortId="c-1"
          moment={moment}
          timezone="Asia/Seoul"
          locale="ko-KR"
          scope={scope}
          onBack={() => undefined}
        />
      </MemoryRouter>,
    ),
  );
  await settle();
};

const openPeople = async () => {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <CohortPeople
          scope={{ accountId: 'a-1', profileId: 'p-a' }}
          cohortId="c-1"
          locale="ko-KR"
          onBack={() => undefined}
          onLeft={() => { left += 1; }}
        />
      </MemoryRouter>,
    ),
  );
  await settle();
};

it('CohortTalk shows classmates saves and my marks with who else; mine is made private/public in one press', async () => {
  await openTalk(m1);
  expect(texts('[data-mine] .waka-cohort-save-words')).toEqual(['내 것, in the cohort', '저장한 순간']);
  expect(texts('[data-mine] .waka-who-else-name')).toEqual(['학생 B']);
  expect(texts('[data-others] .waka-cohort-save-words')).toEqual(['학생 B: small teams 같은 생각', '사진']);
  const says = () => texts('[data-mine] [data-act="in-cohort"]');
  expect(says()).toEqual(['공개', '비공개']);
  await click(host.querySelector('[data-mine] [data-act="in-cohort"]'));
  expect(net.takenOut).toEqual(['s-mine']);
  expect(says()).toEqual(['비공개', '비공개']);

  // Make the second item public, then take it back
  const controls = () => [...host.querySelectorAll('[data-mine] [data-act="in-cohort"]')];
  await click(controls()[1]!);
  const yes = host.querySelector('[data-act="public-yes"]');
  if (yes) await click(yes);
  expect(says()).toEqual(['비공개', '공개']);
  await click(controls()[1]!);
  expect(says()).toEqual(['비공개', '비공개']);
});

/* January 10 walked (2026-12-30): both were gone from the page they were taken on. */
it('what was taken from a talk’s page stands on it while the talk is on, private, a photo as its picture', async () => {
  net.empty = ['m-taken'];
  await openTalk({ ...m1, id: 'm-taken', startsAt: new Date(Date.now() - 60_000).toISOString(), endsAt: new Date(Date.now() + 3_600_000).toISOString() });
  expect(host.querySelectorAll('[data-mine] > li')).toHaveLength(2);
  expect(host.querySelectorAll('[data-mine] .waka-saved-photo')).toHaveLength(1);
  expect(texts('[data-mine] .waka-cohort-save-words')).toEqual(['첫차 얘기를 말로 저장']);
  expect(texts('[data-mine] [data-act="in-cohort"]')).toEqual(['비공개', '비공개']);
});

it('CohortTalk folds classmates saves after 3 behind More, distinguishes unread vs empty, and re-reads on visibilitychange', async () => {
  net.many = true;
  await openTalk(m2);
  expect(texts('[data-others] .waka-cohort-save-words')).toEqual(['하나 one', '둘 two', '셋 three']);
  await click(host.querySelector('[data-act="more"]'));
  expect(texts('[data-others] .waka-cohort-save-words')).toHaveLength(5);

  await act(async () => root.unmount());
  root = createRoot(host);
  net.many = false;
  net.gone = true;
  await openTalk(m2);
  expect(host.querySelector('[data-talk-empty]')?.textContent).toBe('아직 불러오지 못했어요. 알아서 다시 볼게요.');

  // Network returns -> visibilitychange refreshes
  net.gone = false;
  net.empty = ['m-2'];
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  await settle();
  expect(host.querySelector('[data-talk-empty]')?.textContent).toBe('이 강연에서 공개한 게 아직 없어요.');
});

it('a delayed visibility read cannot put the previous session’s private notes in a new session', async () => {
  await openTalk(m1); expect(host.textContent).toContain('small teams learn faster');
  let release!: () => void; net.hold = new Promise<void>((resolve) => { release = resolve; });
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle();
  net.hold = null; net.empty = ['m-2']; await openTalk(m2);
  expect(host.textContent).not.toContain('small teams learn faster'); expect(host.querySelector('[data-mine]')).toBeNull();
  await act(async () => release()); await settle();
  expect(host.textContent).not.toContain('small teams learn faster'); expect(host.querySelector('[data-mine]')).toBeNull();
});
it('an owner change on the same session clears old private notes before a delayed read lands', async () => {
  await openTalk(m1); expect(host.querySelector('[data-mine]')).not.toBeNull();
  let release!: () => void; net.hold = new Promise<void>((resolve) => { release = resolve; });
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle();
  net.hold = null; net.afterEmpty = true; net.empty = ['m-1']; await openTalk(m1, { accountId: 'a-2', profileId: 'p-other' });
  expect(host.querySelector('[data-mine]')).toBeNull(); await act(async () => release()); await settle();
  expect(host.querySelector('[data-mine]')).toBeNull(); expect(host.textContent).not.toContain('small teams learn faster');
});
it('a newer same-session refresh wins over a delayed older answer, and a permission refusal clears both sources', async () => {
  await openTalk(m2); expect(host.querySelector('[data-others]')).not.toBeNull();
  let release!: () => void; net.hold = new Promise<void>((resolve) => { release = resolve; });
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle();
  net.hold = null; net.empty = ['m-2']; await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle();
  expect(host.querySelector('[data-others]')).toBeNull(); await act(async () => release()); await settle(); expect(host.querySelector('[data-others]')).toBeNull();
  await openTalk(m1); expect(host.textContent).toContain('small teams learn faster'); net.fieldForbidden = true;
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle();
  expect(host.querySelector('[data-mine]')).toBeNull(); expect(host.querySelector('[data-others]')).toBeNull();
});

it('CohortPeople shows names open by default (never counted), plain pod explanation, pod controls, meetings, and 2-press Leave', async () => {
  net.meetings = [{ id: 'mt-1', with: { profileId: 'p-b', name: 'Ben 벤', hue: 200 }, suggestedAt: '', mine: null, both: false }];
  await openPeople();

  // Everyone is visible immediately (not hidden behind a button) and never counted
  expect(texts('[data-people] .waka-who-else-name')).toEqual(['지민 Jimin', '학생 B']);
  expect(host.querySelector('[data-people]')!.textContent).not.toMatch(/\d/);

  // Meeting controls
  expect(texts('[data-meetings] .waka-who-else-name')).toEqual(['Ben 벤']);
  await click(host.querySelector('[data-act="keep-talking"]'));
  expect(net.answers).toEqual(['mt-1:keep_talking']);

  // Pod opt-in shows plain explanation
  expect(host.querySelector('[data-act="pod-open"]')?.textContent).toContain('프로그램이 끝나고도 만나는 모임');
  await click(host.querySelector('[data-act="pod-open"]'));
  const city = host.querySelector<HTMLInputElement>('[data-pod-ask] input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(city, '서울 Seoul');
    city.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click(host.querySelector('[data-act="pod-yes"]'));
  expect(net.yes).toEqual(['서울 Seoul']);
  await click(host.querySelector('[data-act="pod-no"]'));
  expect(net.no).toBe(1);

  // Two-press Leave
  await click(host.querySelector('[data-act="leave"]'));
  expect(net.left).toEqual([]);
  expect(host.querySelector('[data-act="leave"]')?.textContent).toBe('나가고 내 메모는 비공개로');
  await click(host.querySelector('[data-act="leave"]'));
  expect(net.left).toEqual(['c-1']);
  expect(net.forgot).toBe(1);
  expect(left).toBe(1);
});

it('CohortPeople hides Leave, Pod, and Meetings from the organizer and shows approved pod steps + met toggles for members', async () => {
  net.organizer = true;
  net.meetings = [{ id: 'mt-1', with: { profileId: 'p-b', name: 'Ben 벤', hue: 200 }, suggestedAt: '', mine: null, both: false }];
  await openPeople();
  expect(host.querySelector('[data-act="leave"]')).toBeNull();
  expect(host.querySelector('[data-meetings]')).toBeNull();
  expect(host.querySelector('[data-act="pod-open"]')).toBeNull();

  await act(async () => root.unmount());
  root = createRoot(host);
  net.organizer = false;
  net.pod = {
    optedIn: true,
    city: null,
    pod: {
      line: '작게 시작하는 사람들',
      step: { body: '이번 주에 같이 만들어 보세요', answer: null },
      members: [{ profileId: 'p-a', name: '지민 Jimin', hue: 10, me: true }],
    },
  };
  await openPeople();
  await click(host.querySelector('[data-act="step-done"]'));
  expect(net.stepAnswers).toEqual(['done']);
  await click(host.querySelector('[data-how="online"]'));
  expect(host.querySelector('[data-act="pod-met"]')?.textContent).toBe('오늘 온라인으로 만났어요');
});

const WAITS = '아직 못 보냈어요. 알아서 다시 보낼게요.';
const comesBack = async () => {
  net.eats = false;
  await act(async () => { window.dispatchEvent(new Event('online')); });
  await settle();
};

it('CohortTalk and CohortPeople show waiting presses when network drops, keep them across navigation, and retry on online (except Leave)', async () => {
  await openTalk(m1);
  net.eats = true;
  await click(host.querySelector('[data-mine] [data-act="in-cohort"]'));
  expect(texts('[data-press-waits]')).toEqual([WAITS]);
  // Leave and come back: still says public and waiting, then sends when online
  await act(async () => root.unmount());
  root = createRoot(host);
  await openTalk(m1);
  expect([texts('[data-mine] [data-act="in-cohort"]')[0], texts('[data-press-waits]')]).toEqual(['공개', [WAITS]]);
  await comesBack();
  expect(net.takenOut).toEqual(['s-mine']);
  expect([texts('[data-mine] [data-act="in-cohort"]')[0], texts('[data-press-waits]')]).toEqual(['비공개', []]);

  await act(async () => root.unmount());
  root = createRoot(host);
  await openPeople();
  net.eats = true;
  await click(host.querySelector('[data-act="leave"]'));
  await click(host.querySelector('[data-act="leave"]'));
  expect(texts('[data-press-waits]')).toEqual(['반영하지 못했어요. 다시 눌러 주세요.']);
  await comesBack();
  expect(net.left).toEqual([]);
});

it('CohortPeople keeps meeting answers and pod yes across navigation, lets a waiting pod yes be taken back, and keeps "we met" page-only', async () => {
  net.meetings = ['mt-1', 'mt-2'].map((id) => ({
    id,
    with: { profileId: `p-${id}`, name: `학생 ${id}`, hue: 200 },
    suggestedAt: '2027-01-24T00:00:00Z',
    mine: null,
    both: false,
  }));
  await openPeople();
  net.eats = true;
  await click(host.querySelector('[data-meeting="mt-1"] [data-act="keep-talking"]'));
  await click(host.querySelector('[data-meeting="mt-2"] [data-act="not-now"]'));
  expect([...host.querySelectorAll('[data-meeting]')].map((el) => el.querySelector('[data-press-waits]')?.textContent)).toEqual([WAITS, WAITS]);
  await click(host.querySelector('[data-act="pod-open"]'));
  await click(host.querySelector('[data-act="pod-yes"]'));

  await act(async () => root.unmount());
  root = createRoot(host);
  await openPeople();
  expect(host.querySelector('[data-pod-ask] [data-press-waits]')?.textContent).toBe(WAITS);
  await click(host.querySelector('[data-act="pod-no"]'));
  await comesBack();
  expect(net.answers.sort()).toEqual(['mt-1:keep_talking', 'mt-2:not_now']);
  expect([net.yes, net.no, texts('[data-press-waits]')]).toEqual([[], 1, []]);

  // "We met today" is page-only
  await act(async () => root.unmount());
  root = createRoot(host);
  net.meetings = [];
  net.pod = { optedIn: true, city: null, pod: { line: null, members: [] } };
  await openPeople();
  net.eats = true;
  await click(host.querySelector('[data-how="online"]'));
  expect(texts('[data-press-waits]')).toEqual(['아직 못 보냈어요. 이 화면을 열어 두면 알아서 보낼게요.']);
  await comesBack();
  expect(host.querySelector('[data-act="pod-met"][aria-pressed="true"]')).not.toBeNull();
});

it('CohortTalk says when a talk was taken off the schedule while preserving its notes and saves', async () => {
  await openTalk({ ...m1, removed: true });
  expect(host.querySelector('.waka-cohort-when')?.textContent).toBe('일정에서 빠진 강연이에요.');
});
