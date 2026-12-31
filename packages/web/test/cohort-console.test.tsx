// @vitest-environment jsdom
/**
 * THE ADMIN PROGRAM CONSOLE (`/cohort-console*`, redesigned 2026-12-29):
 * one short hub page per program (JoinLink + 7 doors) and one focused page
 * behind each door (Talks, Talk editor + recording, Teams buses
 * and tours, Shared lists, Who joined, Meetings, Pods, Numbers), rendered through real React Router routes.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: in `lib/api/cohorts` and
 * `lib/api/lists` the cohort list, roster, schedule, pod review, meeting/reading
 * totals, and writers answer from memory so every route and press can be
 * exercised end to end; `lib/auth-context` gives an admin Korean profile.
 * Wall-time arithmetic (`lib/words`), `change-schedule`, `typed-answers`, and
 * React Router run intact.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type MockMoment = { id: string; title: string; speaker: string | null; startsAt: string; endsAt: string; recording?: boolean };

const net = vi.hoisted(() => ({
  isAdmin: true,
  standing: { proven: true, admin: true, organizer: true } as { proven: boolean; admin: boolean; organizer: boolean } | 'off',
  cohorts: [{ id: 'c-1', name: 'SNUTI 2027', timezone: 'Asia/Seoul', role: 'owner' as string }],
  moments: [] as MockMoment[],
  schedules: [] as Array<Array<{ id?: string; title: string; speaker?: string | null; startsAt: string; endsAt: string }>>,
  decisions: [] as Array<{ id: string; approve: boolean; line?: string | null; members?: string[] }>,
  proposed: 0,
  podReadCalls: 0,
  rounds: 0,
  few: false,
  stepRuns: 0,
  stepFails: false,
  keepers: 3,
  linkCloses: true as boolean | undefined,
  spent: null as 'half' | 'most' | 'all' | null,
  emptyPeople: false,
  olderConsent: false,
  offline: false,
  readingTotalsFail: false, monthOn: { state: 'early' } as Record<string, unknown>,
  reading: 0 as number | null,
  making: 0 as number | null,
  saving: 0 as number | null,
  waitingCount: 4,
  proposals: [] as Array<Record<string, unknown>>,
  rosterFails: 0,
}));

const person = (id: string, name: string) => ({ profileId: id, name, hue: 10, city: null });
const makeProposal = (status: string) => ({
  id: 'pp-1',
  status,
  line: status === 'approved' ? '작게 start small' : null,
  proposedAt: '',
  decidedAt: null,
  members: [person('a', '지원 Jiwon'), person('b', 'Sam 샘'), person('c', '민서 Minseo'), person('d', 'Alex 알렉스')],
  trace: {
    rule: 'pod-former/1',
    read: 'group_inspirations',
    meanAffinity: 0.5,
    unplaced: [],
    members: ['a', 'b', 'c', 'd'].map((id) => ({ profileId: id, cohortSaves: ['s1', 's2'], moments: ['m-1'], city: null })),
  },
  why: {
    words: ['당도계', 'brix'],
    saves: [
      { profileId: 'a', inspirationId: 's1', text: '당도계 brix meter on the farm' },
      { profileId: 'c', inspirationId: 's9', text: 'Brix meter 당도계로 수확량 예측' },
    ],
  },
});

const fails = async (how: number | null) => {
  if (how === 0) return;
  const { ApiError } = await import('../src/lib/api/http');
  throw new ApiError({ status: how ?? 0, message: 'refused' });
};

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => ({
    profile: { id: 'organizer', preferredLocale: 'ko-KR' },
    account: { id: 'acc', email: 'runner@example.test', isAdmin: net.isAdmin },
  }),
}));

vi.mock('../src/lib/api/lists', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/lists')>(),
  fetchCohortLists: async () => [],
  setAdminJoinLink: async (_id: string, open: boolean) => { await fails(net.saving); return open; },
  fetchAdminCohorts: async () => [{ id: 'c-1', name: 'SNUTI 2027', timezone: 'Asia/Seoul', joinCode: 'ABCD2345', people: 1, seated: true, runs: true, talks: [] }],
}));

vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  listMyCohorts: async () => {
    await fails(net.reading);
    return net.cohorts;
  },
  readConsoleStanding: async () => net.standing,
  createCohort: async (name: string, timezone: string) => {
    await fails(net.making);
    const created = { id: 'c-new', name, joinCode: 'NEW12345', timezone };
    net.cohorts = [...net.cohorts, { id: created.id, name, timezone, role: 'owner' }];
    return { cohort: created };
  },
  readCohortRoster: async () => { if (net.rosterFails) { net.rosterFails -= 1; throw new TypeError('offline'); } return ({
    joinCode: 'ABCD2345',
    linkCloses: net.linkCloses,
    spent: net.spent,
    name: 'SNUTI 2027 서울',
    timezone: 'Asia/Seoul',
    people: [
      { profileId: 'o', name: 'Organizer', organizer: true, joinedAt: null, consent: null, podYes: false, inPod: false },
      {
        profileId: 'a',
        name: '지원 Jiwon',
        organizer: false,
        joinedAt: null,
        consent: { version: net.olderConsent ? '2026-12-20-old' : '2026-12-29-draft-3', locale: 'ko-KR', acceptedAt: null },
        podYes: true,
        inPod: false,
      },
    ].filter((one) => one.organizer || !net.emptyPeople),
    counts: {
      students: net.emptyPeople ? 0 : 1,
      consented: net.emptyPeople || net.olderConsent ? 0 : 1,
      podYes: net.emptyPeople ? 0 : 1,
      inPods: 0,
      cohortSaves: 2,
      studentsWhoPlaced: 1,
    },
  }); },
  readGroupingTotals: async () => [], readGroupingDesk: async () => ({ groupings: [], open: false }),
  listCohortMoments: async () => net.moments,
  readPodReview: async () => {
    net.podReadCalls += 1;
    const allWaiting = [
      person('a', '지원 Jiwon'),
      person('b', 'Sam 샘'),
      person('c', '민서 Minseo'),
      person('d', 'Alex 알렉스'),
      person('e', 'Kim 김'),
    ];
    return {
      proposals: net.proposals,
      waiting: net.proposals.length ? [person('e', 'Kim 김')] : allWaiting.slice(0, net.waitingCount),
    };
  },
  readMeetingTotals: async () => ({ suggested: net.rounds * 2, answered: 0, mutual: 0, people: net.rounds * 4 }),
  readProgramMonthOn: async () => net.monthOn,
  readReadingTotals: async () => {
    if (net.readingTotalsFail) throw new TypeError('Failed to fetch');
    return {
      eveningsRead: 2,
      eveningsSaid: 1,
      eveningsTrue: 1,
      eveningsPartly: 0,
      eveningsNotTrue: 0,
      minSaves: 8,
      students: 5,
      saves: 21,
      readSaves: 20,
      days: 3,
      keepers: net.keepers,
      read: 2,
      answered: 2,
      true: 1,
      partly: 1,
      notTrue: 0,
      knew: 0,
      new: 1,
    };
  },
  writePodSteps: async () => {
    if (net.stepFails) throw new TypeError('offline');
    net.stepRuns += 1;
    return { asked: net.stepRuns === 1 ? 2 : 0 };
  },
  suggestMeetings: async () => {
    if (net.offline) throw new Error('offline');
    net.rounds += 1;
    if (net.few) return { suggested: null, totals: {} };
    return { suggested: net.rounds === 1 ? 2 : 0, totals: { suggested: 2, answered: 0, mutual: 0, people: 4 } };
  },
  proposePods: async () => {
    net.proposed += 1;
    net.proposals = [makeProposal('proposed')];
    return { proposals: net.proposals, waiting: [person('e', 'Kim 김')] };
  },
  decidePodProposal: async (_c: string, id: string, decision: { approve: boolean; line?: string | null; members?: string[] }) => {
    net.decisions.push({ id, ...decision });
    net.proposals = decision.approve ? [makeProposal('approved')] : [];
    return { proposals: net.proposals, waiting: [] };
  },
  replaceCohortMoments: async (_c: string, moments: Array<{ id?: string; title: string; speaker?: string | null; startsAt: string; endsAt: string }>) => {
    await fails(net.saving);
    net.schedules.push(moments);
    net.moments = moments.map((m, i) => ({
      id: m.id ?? `m-new-${i}`,
      title: m.title,
      speaker: m.speaker ?? null,
      startsAt: m.startsAt,
      endsAt: m.endsAt,
    }));
    return net.moments;
  },
}));

import { writeStoredLocale } from '../src/lib/i18n';
import CohortConsole from '../src/pages/CohortConsole';

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(net, {
    isAdmin: true,
    standing: { proven: true, admin: true, organizer: true },
    cohorts: [{ id: 'c-1', name: 'SNUTI 2027', timezone: 'Asia/Seoul', role: 'owner' }],
    moments: [{ id: 'm-1', title: '첫 talk: Founders', speaker: 'Host', startsAt: '2027-01-24T01:00:00.000Z', endsAt: '2027-01-24T02:00:00.000Z' }],
    schedules: [],
    decisions: [],
    proposed: 0,
    podReadCalls: 0,
    rounds: 0,
    few: false,
    stepRuns: 0,
    stepFails: false,
    keepers: 3,
    emptyPeople: false,
    olderConsent: false,
    offline: false,
    readingTotalsFail: false,
    reading: 0,
    making: 0,
    saving: 0,
    waitingCount: 4,
    proposals: [],
    rosterFails: 0,
  });
  localStorage.clear();
  writeStoredLocale('ko-KR');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const settle = async () => {
  for (let i = 0; i < 15; i += 1) await act(async () => { await Promise.resolve(); });
};
const open = async (path = '/cohort-console') => {
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<p data-home>home</p>} />
          <Route path="/cohort-console" element={<CohortConsole />} />
          <Route path="/cohort-console/new" element={<CohortConsole view="new" />} />
          <Route path="/cohort-console/c/:groupId" element={<CohortConsole view="home" />} />
          <Route path="/cohort-console/c/:groupId/talks" element={<CohortConsole view="talks" />} />
          <Route path="/cohort-console/c/:groupId/talks/new" element={<CohortConsole view="talk-new" />} />
          <Route path="/cohort-console/c/:groupId/talks/:momentId" element={<CohortConsole view="talk" />} />
          <Route path="/cohort-console/c/:groupId/lists" element={<CohortConsole view="lists" />} />
          <Route path="/cohort-console/c/:groupId/people" element={<CohortConsole view="people" />} />
          <Route path="/cohort-console/c/:groupId/meetings" element={<CohortConsole view="meetings" />} />
          <Route path="/cohort-console/c/:groupId/pods" element={<CohortConsole view="pods" />} />
          <Route path="/cohort-console/c/:groupId/numbers" element={<CohortConsole view="numbers" />} />
          <Route path="/admin/c/:groupId" element={<p data-program-page>program</p>} />
          <Route path="/admin/c/:groupId/talks" element={<CohortConsole view="talks" />} />
          <Route path="/admin/c/:groupId/talks/:momentId" element={<CohortConsole view="talk" />} />
        </Routes>
      </MemoryRouter>,
    ),
  );
  await settle();
};
const $ = <T extends Element>(selector: string) => host.querySelector<T>(selector);
const press = async (selector: string) => { await act(async () => $<HTMLElement>(selector)!.click()); await settle(); };
const fill = async (field: HTMLInputElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

it('handles 0, 1, and 2+ programs, redirects unowned deep links, and never calls readPodReview on the hub', async () => {
  // 1 program -> redirects straight to hub; JoinLink + 6 doors; zero readPodReview calls!
  await open('/cohort-console');
  expect($('[data-console-hub]')).not.toBeNull();
  expect($('[data-link-url]')?.textContent).toBe(`${window.location.origin}/join/ABCD2345`);
  expect(host.querySelectorAll('[data-console-hub] > li')).toHaveLength(7);
  expect(net.podReadCalls).toBe(0);

  // Copy link works and reports success / failure
  const copied: string[] = [];
  let refuse = false;
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text: string) => { if (refuse) throw new Error('denied'); copied.push(text); } },
  });
  await press('[data-act="copy-link"]');
  expect(copied).toEqual([`${window.location.origin}/join/ABCD2345`]);
  expect($('[data-copied]')?.textContent).toBe('링크를 복사했어요');
  refuse = true;
  await press('[data-act="copy-link"]');
  expect($('[data-copied]')?.textContent).toContain('복사하지 못했어요');
  delete (navigator as { clipboard?: unknown }).clipboard;

  // Deep link to unowned program redirects back to /cohort-console -> single owned hub
  await act(async () => root.unmount()); root = createRoot(host);
  await open('/cohort-console/c/not-mine/talks');
  expect($('[data-console-hub]')).not.toBeNull();

  // 2+ programs -> shows program list without <select>
  await act(async () => root.unmount()); root = createRoot(host);
  net.cohorts = [
    { id: 'c-1', name: 'SNUTI 2027', timezone: 'Asia/Seoul', role: 'owner' },
    { id: 'c-2', name: 'Founders Winter', timezone: 'America/Los_Angeles', role: 'owner' },
  ];
  await open('/cohort-console');
  expect(host.querySelectorAll('[data-console-program]')).toHaveLength(2);
  expect(host.querySelector('select')).toBeNull();

  // 0 programs -> Make a program form
  await act(async () => root.unmount()); root = createRoot(host);
  net.cohorts = [];
  await open('/cohort-console');
  expect($('[data-make-program]')).not.toBeNull();
});

it('Talks list has zero inputs; single talk auto-shifts end, validates, keeps drafts, preserves talks added elsewhere, and uses 2-press Remove', async () => {
  await open('/cohort-console/c/c-1/talks');
  expect(host.querySelectorAll('input')).toHaveLength(0);
  expect($('[data-talk="m-1"]')?.textContent).toContain('첫 talk: Founders');

  // Open talk m-1 -> edit start shifts end by 1h
  await press('[data-talk="m-1"]');
  const [titleInput, , startInput, endInput] = [...host.querySelectorAll<HTMLInputElement>('[data-talk-form] input')];
  expect([startInput!.value, endInput!.value]).toEqual(['2027-01-24T10:00', '2027-01-24T11:00']);
  await fill(startInput!, '2027-01-24T13:00');
  expect(endInput!.value).toBe('2027-01-24T14:00');

  // Invalid (blank title) is not sent
  await fill(titleInput!, '   ');
  await press('[data-act="save-talk"]');
  expect(net.schedules).toEqual([]);
  expect($('[data-talk-status]')?.textContent).toContain('저장되지 않았어요');

  // Unsaved draft survives unmount/remount, and saving keeps a talk added on another device
  await fill(titleInput!, '바뀐 talk');
  await act(async () => root.unmount()); root = createRoot(host);
  net.moments = [
    ...net.moments,
    { id: 'm-2', title: '둘째 talk', speaker: null, startsAt: '2027-01-24T06:00:00.000Z', endsAt: '2027-01-24T07:00:00.000Z' },
  ];
  await open('/cohort-console/c/c-1/talks/m-1');
  expect(host.querySelector<HTMLInputElement>('[data-talk-form] input')!.value).toBe('바뀐 talk');

  await press('[data-act="save-talk"]');
  expect(net.schedules[0]!.map((m) => m.title)).toEqual(['바뀐 talk', '둘째 talk']);

  // Two-press Remove: first press asks confirmation and sends nothing; second press removes
  await press('[data-act="remove-talk"]');
  expect($('[data-remove-confirm]')).not.toBeNull();
  expect(net.schedules).toHaveLength(1);
  await press('[data-act="confirm-remove-talk"]');
  expect(net.schedules).toHaveLength(2);
  expect(net.moments.map((m) => m.id)).toEqual(['m-2']);
});

it('Who joined shows single consent summary, flags older notice versions, and shows empty state with join link', async () => {
  await open('/cohort-console/c/c-1/people');
  expect($('[data-consent-summary="current"]')?.textContent).toBe('모두 안내를 읽고 동의했어요.');
  expect($('[data-person]')?.textContent).toContain('지원 Jiwon');
  expect($('[data-person]')?.textContent).toContain('소모임 희망');

  // Older consent version is flagged cleanly
  await act(async () => root.unmount()); root = createRoot(host);
  net.olderConsent = true;
  await open('/cohort-console/c/c-1/people');
  expect($('[data-consent-summary="older"]')?.textContent).toContain('1명은 이전 안내에 동의했어요');

  // Empty roster shows join link
  await act(async () => root.unmount()); root = createRoot(host);
  net.emptyPeople = true;
  await open('/cohort-console/c/c-1/people');
  expect($('[data-nobody]')?.textContent).toContain('아직 아무도 참여하지 않았어요');
  expect($('[data-link]')).not.toBeNull();
});

/* WHO CAN STILL DO SOMETHING IS TOLD BEFORE IT STOPS (2026-12-30): the team was warned at
   half and at four fifths of the month, the organizer in the hall never. A step and no
   amount; said under the doors, where nothing moves. */
it('says how far the month is, only once there is something to do about it', async () => {
  await open('/cohort-console/c/c-1');
  expect($('[data-program-spent]')).toBeNull();
  for (const [step, words] of [['half', '절반을 썼어요'], ['most', '멈추기 전에 WAKA 팀에 알려 주세요'], ['all', '저장한 건 모두 남아 있어요']] as const) {
    await act(async () => root.unmount()); root = createRoot(host);
    net.spent = step;
    await open('/cohort-console/c/c-1');
    const said = $('[data-program-spent]')!;
    expect(said.textContent).toContain(words);
    expect(said.textContent).not.toMatch(/\d|달러|비용|\$/);
    expect($('[data-console-hub]')!.compareDocumentPosition(said) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
  net.spent = null;
});

/* With one or two pairs the console said only that there were new ones, as if
   the class had been matched. The line says that some may be left out, and why.
   REPLACES "몇 명만" of the same day: the server now holds the number back too
   when only a few are left OUT, and the line has to be true of both. */
it('says why somebody may be left out when it is given no number', async () => {
  net.few = true;
  await open('/cohort-console/c/c-1/meetings');
  await press('[data-act="suggest-meetings"]');
  await press('[data-act="confirm-suggest-meetings"]');
  const said = $('[data-meet-said]')?.textContent ?? '';
  expect(said).toContain('새로 이어 줬어요.');
  expect(said).toContain('빠진 사람이 있을 수 있어요.');
  expect(said).not.toContain('몇 명');
  expect(said).not.toMatch(/\d/);
});

it('Meetings requires confirmation before suggesting, shows totals, nobody-new, and failure', async () => {
  await open('/cohort-console/c/c-1/meetings');
  await press('[data-act="suggest-meetings"]');
  expect(net.rounds).toBe(0);
  expect($('[data-meet-confirm]')).not.toBeNull();

  await press('[data-act="confirm-suggest-meetings"]');
  expect(net.rounds).toBe(1);
  expect($('[data-meet-said]')?.textContent).toContain('2쌍');
  expect([...host.querySelectorAll('[data-meeting-totals] dd')].map((el) => el.textContent)).toEqual(['2', '0', '0', '4']);

  await press('[data-act="suggest-meetings"]');
  await press('[data-act="confirm-suggest-meetings"]');
  expect($('[data-meet-said]')?.textContent).toBe('지금은 새로 만날 사람이 없어요. 공개한 메모가 더 모이면 다시 눌러 보세요.');

  net.offline = true;
  await press('[data-act="suggest-meetings"]');
  await press('[data-act="confirm-suggest-meetings"]');
  expect($('[data-meet-said]')?.textContent).toBe('만남을 제안하지 못했어요. 다시 해 보세요.');
});

it('Pods enforces 4-person floor, uses read-first cards with Change edit mode, and separates step failures', async () => {
  // Below 4 waiting -> Propose disabled
  net.waitingCount = 2;
  await open('/cohort-console/c/c-1/pods');
  expect($<HTMLButtonElement>('[data-act="propose"]')!.disabled).toBe(true);
  expect($('[data-pods-too-few]')?.textContent).toContain('4명');

  // 4+ waiting -> propose, read-first card -> Change -> edit members & line -> Approve -> Step 3 appears
  await act(async () => root.unmount()); root = createRoot(host);
  net.waitingCount = 4;
  await open('/cohort-console/c/c-1/pods');
  expect($<HTMLButtonElement>('[data-act="propose"]')!.disabled).toBe(false);
  await press('[data-act="propose"]');
  expect(net.proposed).toBe(1);
  expect($('[data-proposal-names]')?.textContent).toContain('지원 Jiwon');
  expect($('[data-why]')).not.toBeNull();
  expect($('[data-proposal-edit]')).toBeNull();

  await press('[data-act="edit-proposal"]');
  expect($('[data-proposal-edit]')).not.toBeNull();
  await press('[data-act="take-member-out"]');
  await fill($<HTMLInputElement>('[data-proposal] input')!, '작게 start small');
  await press('[data-act="approve"]');
  expect(net.decisions).toEqual([{ id: 'pp-1', approve: true, line: '작게 start small', members: ['b', 'c', 'd'] }]);

  // Step 3 now visible; network error shows failure message (not "No new step was written")
  expect($('[data-pod-step="3"]')).not.toBeNull();
  net.stepFails = true;
  await press('[data-act="write-steps"]');
  expect($('[data-steps-said]')?.textContent).toBe('요청하지 못했어요. 다시 해 보세요.');
  net.stepFails = false;
  await press('[data-act="write-steps"]');
  expect($('[data-steps-said]')?.textContent).toContain('같이 만들 것을 쓰고 있어요');
});

it('Numbers groups metrics cleanly, drops duplicate Students, handles 0 keepers/no talks, and flags failed groups', async () => {
  await open('/cohort-console/c/c-1/numbers');
  expect($('[data-number-group="people"]')).not.toBeNull();
  expect($('[data-number-group="public"]')).not.toBeNull();
  expect($('[data-number-group="saved"]')).not.toBeNull();
  expect($('[data-number-group="evenings"]')).not.toBeNull();
  expect($('[data-number-group="week"]')).not.toBeNull();
  expect($('[data-number-group="meetings"]')).not.toBeNull();
  expect($('[data-group-caption="week"]')?.textContent).toContain('8개 이상');
  // Duplicate "학생" row appears only once (in People)
  expect([...host.querySelectorAll('dt')].filter((el) => el.textContent === '학생')).toHaveLength(1);

  // What stayed of the program: not counted yet, then once, beside how many never opened WAKA
  expect($('[data-group-caption="month-on"]')?.textContent).toContain('두 달쯤 뒤에 한 번');
  expect($('[data-number-group="month-on"] dl')).toBeNull();
  await act(async () => root.unmount()); root = createRoot(host);
  net.monthOn = { state: 'counted', countedAt: '2027-04-01T00:00:00.000Z', asked: 25, answered: 20, did: null, still: null, quiet: null, neverOpened: 10 };
  await open('/cohort-console/c/c-1/numbers');
  expect([...host.querySelectorAll('[data-number-group="month-on"] dd')].map((el) => el.textContent)).toEqual(['10', '25', '20', '적어서 숨김', '적어서 숨김', '적어서 숨김']);
  net.monthOn = { state: 'early' };

  // Failed reading totals shows visible failure message rather than disappearing
  await act(async () => root.unmount()); root = createRoot(host);
  net.readingTotalsFail = true;
  await open('/cohort-console/c/c-1/numbers');
  expect($('[data-group-failed="saved"]')).not.toBeNull();
  expect($('[data-group-failed="week"]')).not.toBeNull();
});

it('reads again by itself what the hub could not read, instead of leaving the line and the join link blank', async () => {
  net.rosterFails = 1;
  await open('/cohort-console/c/c-1');
  expect($('[data-hub-status="talks"]')?.textContent).toBe('강연 1개');
  expect($('[data-hub-status="people"]')?.textContent?.trim()).toBe('');
  expect($('[data-link-url]')).toBeNull();
  await act(async () => { window.dispatchEvent(new Event('online')); });
  await settle();
  expect($('[data-hub-status="people"]')?.textContent).toBe('1명');
  expect($('[data-link-url]')?.textContent).toContain('/join/ABCD2345');
});

it('at /admin the same pages stand inside the admin menu, and Back never leaves it', async () => {
  await open('/admin/c/c-1/talks');
  expect($('[data-admin-shell] [data-admin-doors]')).not.toBeNull();
  expect($('[data-admin-shell] [data-rail-cohort="c-1"]')).not.toBeNull();
  expect($('[data-talk="m-1"]')?.getAttribute('href')).toBe('/admin/c/c-1/talks/m-1');
  await press('[data-talk="m-1"]');
  expect($('[data-talk-form]')).not.toBeNull();
  await press('[data-act="console-back"]');
  expect($('[data-schedule]')).not.toBeNull();
  await press('[data-act="console-back"]');
  expect($('[data-program-page]')).not.toBeNull();
  // Somebody else's program goes to its admin page, which says who runs it.
  await act(async () => root.unmount()); root = createRoot(host);
  await open('/admin/c/not-mine/talks');
  expect($('[data-program-page]')).not.toBeNull();
});

it('refuses non-admins / non-organizers, retries offline, and keeps typed name when createCohort fails', async () => {
  net.isAdmin = false; net.standing = { proven: true, admin: false, organizer: true };
  await open('/cohort-console');
  /* REPLACES "운영진만 볼 수 있어요" by itself: it says whose address, and which list */
  expect(host.textContent).toBe('운영진만 볼 수 있어요지금 로그인한 주소: runner@example.test이 주소가 관리자 목록에 없어요.이 화면을 WAKA를 설정하는 사람에게 보여 주세요.WAKA로 가기');
  expect($('[data-console]')).toBeNull();

  await act(async () => root.unmount()); root = createRoot(host);
  net.isAdmin = true; net.standing = { proven: true, admin: true, organizer: true };
  net.reading = null;
  await open('/cohort-console');
  expect(host.textContent).toContain('지금은 WAKA에 연결할 수 없어요.');
  net.reading = 0;
  await act(async () => { window.dispatchEvent(new Event('online')); });
  await settle();
  expect($('[data-console-hub]')).not.toBeNull();

  await act(async () => root.unmount()); root = createRoot(host);
  net.cohorts = [];
  net.making = null;
  await open('/cohort-console');
  await fill($<HTMLInputElement>('[data-make-program] input')!, '이음 Founders');
  await press('[data-act="make"]');
  expect($<HTMLInputElement>('[data-make-program] input')!.value).toBe('이음 Founders');
  expect(host.textContent).toContain('반영하지 못했어요. 다시 눌러 주세요.');
});

it('says which of the two lists is missing before anything is pressed, and lets nobody on both be turned away', async () => {
  const missing = () => $('[data-missing]')?.dataset.missing;
  const again = async (standing: typeof net.standing, cohorts: typeof net.cohorts = []) => {
    await act(async () => root.unmount()); root = createRoot(host);
    net.standing = standing; net.cohorts = cohorts; await open('/cohort-console');
  };
  await again({ proven: true, admin: true, organizer: false }); expect(missing()).toBe('consoleMissingOrganizer'); expect($('[data-make-program]')).toBeNull();
  await again({ proven: true, admin: false, organizer: false }); expect(missing()).toBe('consoleMissingAdmin consoleMissingOrganizer');
  await again({ proven: false, admin: false, organizer: false }); expect(missing()).toBe('consoleMissingProven'); expect(host.textContent).not.toContain('목록에 없어요');
  await again('off'); expect(missing()).toBe('consoleMissingOff');
  /* they joined somebody else's program: they may still make their own */
  await again({ proven: true, admin: true, organizer: true }, [{ id: 'c-9', name: '다른 프로그램', timezone: 'Asia/Seoul', role: 'member' }]);
  expect($('[data-make-program]')).not.toBeNull();
});

it('puts a pasted schedule on in one go, says what it could not read, and adds nothing twice', async () => {
  await open('/cohort-console/c/c-1/talks');
  const before = net.moments.length;
  await press('[data-act="paste-schedule"]');
  const area = $<HTMLTextAreaElement>('[data-paste-schedule] textarea')!;
  const paste = async (value: string) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, value);
      area.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle();
  };
  await paste('2027-01-26\n10:00-11:00 Small teams / Jane Kim\nlunch\n14:00 First ten customers');
  expect(host.querySelectorAll('[data-pasted-talk="new"]')).toHaveLength(2);
  expect($('[data-paste-unread]')!.textContent).toContain('lunch');
  expect(host.querySelectorAll('[data-paste-look]')).toHaveLength(1);
  expect(net.moments).toHaveLength(before);
  await press('[data-act="save-schedule"]');
  expect(net.moments).toHaveLength(before + 2);
  expect($('[data-schedule]')!.textContent).toContain('Small teams');

  // The same words again: they are there already, and there is nothing to add
  await press('[data-act="paste-schedule"]');
  const again = $<HTMLTextAreaElement>('[data-paste-schedule] textarea')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(again, '2027-01-26\n10:00-11:00 Small teams / Jane Kim');
    again.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
  expect($('[data-pasted-talk="there"]')).not.toBeNull();
  expect($<HTMLButtonElement>('[data-act="save-schedule"]')!.disabled).toBe(true);
});

it('closes the join link and opens it again, one press each, and says when it did not', async () => {
  await open('/cohort-console/c/c-1');
  net.saving = 503;
  await press('[data-act="close-link"]');
  expect($('[data-link="open"] [role="alert"]')).not.toBeNull();
  net.saving = 0;
  await press('[data-act="close-link"]');
  expect($('[data-link="closed"]')).not.toBeNull();
  expect($('[data-link-url]')).toBeNull();
  expect($('[data-act="copy-link"]')).toBeNull();
  await press('[data-act="open-link"]');
  expect($('[data-link-url]')!.textContent).toContain('/join/ABCD2345');
});

it('offers no closing of the link where the server would refuse it', async () => {
  for (const said of [false, undefined]) {
    net.linkCloses = said;
    for (const page of ['', '/people']) {
      net.emptyPeople = true;
      await open(`/cohort-console/c/c-1${page}`);
      expect($('[data-act="copy-link"]'), page).not.toBeNull();
      expect($('[data-act="close-link"]'), page).toBeNull();
    }
  }
  net.linkCloses = true;
  net.emptyPeople = false;
});
