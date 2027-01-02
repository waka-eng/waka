// @vitest-environment jsdom
/**
 * PROGRAM NAVIGATION & ONE-SUBJECT PAGES (`/week` redirect + `Together` routes:
 * program list, `CohortHome`, `CohortTalk`, `CohortPeople`, `CohortYourWeek`).
 *
 * 2026-12-29: replaces the single-scroll cohort page (`docs/six-laws.md` Law 5):
 *   - `/week` redirects cleanly into `/together/c/:id` (1 program), `/together`
 *     (2+ programs), or `/` (0 programs).
 *   - Program page (`/together/c/:id`) is a calm list of doors: live `Now` card,
 *     `Your week` when ready, `Shared lists`, `Talks`, `People` at top right, and
 *     `<` alone at the foot (no tabs, no full save bar).
 *   - Live talk page (`/together/c/:id/t/:momentId`) holds `MomentNote` and only
 *     `[photo | mic]` in the bottom bar (handing `groupId` cleanly to Home).
 *   - `Your week` (`/together/c/:id/week`) holds `WeekSaid` alone.
 *   - `People` (`/together/c/:id/people`) holds meetings, pod, names, and Leave.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: `lib/api/cohorts`, `lib/api/lists`,
 * `lib/api/notes`, and `getJson` in `lib/api/http` for the one address that says whether the days are still. `useAuth` in `lib/auth-context` injects the session. Membership, seats, bar
 * handoff, and strict `momentNow` run intact.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const NOW = Date.parse('2027-01-24T10:30:00+09:00');
const net = vi.hoisted(() => ({
  cohorts: [] as Array<{ id: string; name: string; timezone: string }>,
  cohortsSlow: false,
  cohortsDown: false,
  lists: [] as Array<Record<string, unknown>>,
  listsHold: null as Promise<void> | null,
  left: [] as string[],
  tonight: null as null | { id: string; evening: string; body: string; saves: never[]; verdict: null; novelty: null },
  weekOffer: false,
  still: { still: false } as null | { still: boolean; calm?: boolean },
}));

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => ({
    account: { id: 'account-a' },
    profile: { id: `profile-${(globalThis as { run?: number }).run ?? 0}`, name: '지민 Jimin', preferredLocale: 'ko-KR' },
  }),
}));

vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  listMyCohorts: async () => {
    if (net.cohortsSlow) return new Promise<never>(() => {});
    if (net.cohortsDown) throw new TypeError('Failed to fetch');
    return net.cohorts;
  },
  listCohortMoments: async () => [
    { id: 'm-1', title: '첫 talk: Founders', speaker: null, startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00' },
    { id: 'm-2', title: 'Second talk: 두 번째', speaker: null, startsAt: '2027-01-24T13:00:00+09:00', endsAt: '2027-01-24T14:00:00+09:00' },
  ],
  readWeekReading: async () => null, readAskedWeek: async () => ({ reading: null, writing: false }),
  readWeekOffer: async () => net.weekOffer,
  readTonightLine: async () => net.tonight,
  listCohortPeople: async () => [
    { profileId: 'p-a', name: '지민 Jimin', hue: 10, organizer: false, me: true },
    { profileId: 'p-b', name: '학생 B', hue: 200, organizer: true, me: false },
  ],
  readMyMeetings: async () => [],
  readPodStanding: async () => ({ optedIn: false, city: null, pod: null }),
  leaveCohort: async (id: string) => { net.left.push(id); },
  listCohortSaves: async () => [],
  readCohortAfter: async () => ({ ended: false, mine: [], others: [] }),
}));

vi.mock('../src/lib/api/http', async (importOriginal) => { const real = await importOriginal<typeof import('../src/lib/api/http')>();
  return { ...real, getJson: async (path: string, ...rest: unknown[]) => { if (!path.includes('/inspirations/still')) return (real.getJson as (...all: unknown[]) => unknown)(path, ...rest);
    if (!net.still) throw new TypeError('Failed to fetch'); return net.still; } }; });

vi.mock('../src/lib/api/lists', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/lists')>(),
  fetchReadableLists: async () => { const rows = net.lists, hold = net.listsHold; if (hold) await hold; return rows; },
}));

vi.mock('../src/lib/api/notes', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/notes')>(),
  readMomentNote: async () => null,
  writeMomentNote: async (_momentId: string, { text }: { text: string }) => ({ id: 'note-1', momentId: 'm-1', text, updatedAt: '', marks: [] }),
}));

import { takeHandedToHome } from '../src/lib/bar-handoff';
import { seatSeen } from '../src/lib/cohort-membership';
import Together from '../src/pages/Together';
import Week from '../src/pages/Week';

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as { run?: number }).run = ((globalThis as { run?: number }).run ?? 0) + 1;
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  localStorage.clear();
  takeHandedToHome();
  Object.assign(net, {
    cohorts: [{ id: 'cohort-1', name: 'SNUTI 2027', timezone: 'Asia/Seoul' }],
    cohortsSlow: false,
    cohortsDown: false,
    listsHold: null,
    lists: [
      {
        id: 'list-1',
        audience: 'cohort',
        groupId: 'cohort-1',
        groupName: 'SNUTI 2027',
        groupMomentId: 'm-1',
        momentTitle: '첫 talk: Founders',
        title: 'Opening highlights',
        intro: null,
        revision: 1,
        publishedAt: '2027-01-24T01:00:00.000Z',
        preview: 'Start small.',
        itemCount: 2,
        isNew: true,
        cueEligible: true,
        openedAt: null,
      },
    ],
    left: [],
    tonight: null,
    weekOffer: false,
    still: { still: false },
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

const settle = async (n = 25) => { for (let i = 0; i < n; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const mountAt = async (path: string) => {
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<p>home</p>} />
          <Route path="/week" element={<Week />} />
          <Route path="/together" element={<Together />} />
          <Route path="/together/c/:groupId" element={<Together view="home" />} />
          <Route path="/together/c/:groupId/t/:momentId" element={<Together view="talk" />} />
          <Route path="/together/c/:groupId/people" element={<Together view="people" />} />
          <Route path="/together/c/:groupId/week" element={<Together view="week" />} />
          <Route path="/lists/:id" element={<p>list-detail</p>} />
        </Routes>
      </MemoryRouter>,
    ),
  );
  await settle();
};
const scope = () => ({ accountId: 'account-a', profileId: `profile-${(globalThis as { run?: number }).run}` });

it('/week redirects straight into the program page (no tabs, no save bar, no creature crowding the doors)', async () => {
  await mountAt('/week');
  expect(host.querySelector('[role="tab"], [role="tablist"], .waka-home-bar, [data-week-said]')).toBeNull();
  expect(host.querySelector('[data-cohort-home="cohort-1"]')).not.toBeNull();
  expect(host.querySelector('h1')?.textContent).toBe('SNUTI 2027');
  expect(host.querySelector('[data-now-talk="m-1"]')?.textContent).toContain('첫 talk: Founders');
  expect(host.querySelector('[data-your-week-door]')).toBeNull(); // hidden when nothing to show yet
  /* The same lines are in one place only: the row leads there, at its session. */
  expect(host.querySelector('[data-list-summary="list-1"]')?.getAttribute('href')).toBe('/?open=saves&list=list-1');
  expect(host.querySelector('[data-talks] [data-moment="m-2"]')).not.toBeNull();
  expect(host.querySelector('[data-act="open-people"]')?.textContent).toBe('사람들');
});

it('switching profiles in the same program hides previous private list summaries while the new read waits', async () => {
  await mountAt('/together/c/cohort-1'); expect(host.querySelector('[data-list-summary="list-1"]')).not.toBeNull();
  let release!: () => void; net.listsHold = new Promise<void>((resolve) => { release = resolve; }); net.lists = [];
  (globalThis as { run?: number }).run! += 1; await mountAt('/together/c/cohort-1');
  expect(host.querySelector('[data-cohort-home="cohort-1"]')).not.toBeNull(); expect(host.querySelector('[data-list-summary="list-1"]')).toBeNull();
  await act(async () => release()); await settle(); expect(host.querySelector('[data-list-summary="list-1"]')).toBeNull();
});

it('with 2+ programs, /together shows a plain list of programs with no pills or merged feed', async () => {
  net.cohorts = [
    { id: 'cohort-1', name: 'SNUTI 2027', timezone: 'Asia/Seoul' },
    { id: 'cohort-2', name: 'Founders Winter', timezone: 'Asia/Seoul' },
  ];
  await mountAt('/together');
  expect(host.querySelector('[data-program-list]')).not.toBeNull();
  expect(host.querySelectorAll('[data-program]').length).toBe(2);
  expect(host.querySelector('[data-program="cohort-1"]')?.textContent).toContain('지금 · 첫 talk: Founders');
  expect(host.querySelector('[data-program="cohort-1"] .waka-door-dot')).not.toBeNull();
});

it('tapping the live Now card opens CohortTalk with MomentNote and photo+mic-only bar carrying groupId to Home', async () => {
  await mountAt('/together/c/cohort-1');
  await act(async () => {
    host.querySelector<HTMLAnchorElement>('[data-now-talk="m-1"]')!.click();
  });
  await settle();

  expect(host.querySelector('[data-cohort-talk="m-1"]')).not.toBeNull();
  expect(host.querySelector('[data-note] textarea')).not.toBeNull();
  expect(host.querySelector('[data-talk-lists] [data-list-summary="list-1"]')).not.toBeNull();
  /* Bar has photo + mic only — NO New/write button (words go in the talk note) */
  expect(host.querySelector('.waka-home-bar .waka-home-bar-field')).toBeNull();
  const fileInput = host.querySelector<HTMLInputElement>('.waka-home-bar input[type="file"]')!;
  const file = new File([new Uint8Array([1, 2, 3])], 'board.png', { type: 'image/png' });
  Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
  await act(async () => { fileInput.dispatchEvent(new Event('change', { bubbles: true })); });
  await settle(6);

  expect(host.textContent).toBe('home');
  const handed = takeHandedToHome(scope());
  expect(handed?.kind).toBe('photos');
  expect(handed?.groupId).toBe('cohort-1');
  expect(handed, 'the talk it was pressed on was lost').toMatchObject({ momentId: 'm-1' });
});

it('Your week row appears only when ready and opens WeekSaid alone on /together/c/:id/week', async () => {
  net.tonight = { id: 't-1', evening: '2027-01-24', body: '오늘은 small teams 쪽에 두 번 멈췄어요', saves: [], verdict: null, novelty: null };
  await mountAt('/together/c/cohort-1');
  const door = host.querySelector<HTMLAnchorElement>('[data-your-week-door] a')!;
  expect(door).not.toBeNull();
  expect(door.querySelector('.waka-door-dot')).not.toBeNull();

  await act(async () => { door.click(); });
  await settle();
  expect(host.querySelector('[data-cohort-week-page]')).not.toBeNull();
  expect(host.querySelector('[data-tonight] [data-said-line]')?.textContent).toBe('오늘은 small teams 쪽에 두 번 멈췄어요');
});

it.each([['danger was said', { still: true }], ['it is not known', null]] as const)('Your week has no light while %s, and opens as ever', async (_, still) => {
  net.tonight = { id: 't-1', evening: '2027-01-24', body: '오늘은 small teams 쪽에 두 번 멈췄어요', saves: [], verdict: null, novelty: null };
  net.still = still;
  await mountAt('/together/c/cohort-1');
  const door = host.querySelector<HTMLAnchorElement>('[data-your-week-door] a')!;
  expect(door).not.toBeNull(); expect(door.querySelector('.waka-door-dot')).toBeNull();
  await act(async () => { door.click(); }); await settle();
  expect(host.querySelector('[data-tonight] [data-said-line]')?.textContent).toBe('오늘은 small teams 쪽에 두 번 멈췄어요');
});

it('People page opens from the top right, supports 2-press Leave, and returns Home once left', async () => {
  await mountAt('/together/c/cohort-1');
  expect(seatSeen(scope())?.id).toBe('cohort-1');
  await act(async () => { host.querySelector<HTMLAnchorElement>('[data-act="open-people"]')!.click(); });
  await settle();

  expect(host.querySelector('[data-cohort-people]')).not.toBeNull();
  await act(async () => { host.querySelector<HTMLButtonElement>('[data-act="leave"]')!.click(); });
  await settle(4);
  expect(net.left).toEqual([]);
  await act(async () => { host.querySelector<HTMLButtonElement>('[data-act="leave"]')!.click(); });
  await settle(6);
  expect(net.left).toEqual(['cohort-1']);
  expect(host.textContent).toBe('home');
});

it('opened offline or on hanging wifi, a previously seen program seat opens immediately without going Home', async () => {
  await mountAt('/together/c/cohort-1');
  expect(host.querySelector('[data-cohort-home="cohort-1"]')).not.toBeNull();

  await act(async () => root.unmount());
  root = createRoot(host);
  net.cohortsDown = true;
  await mountAt('/together/c/cohort-1');
  expect(host.querySelector('[data-cohort-home="cohort-1"]')).not.toBeNull();

  await act(async () => root.unmount());
  root = createRoot(host);
  net.cohortsDown = false;
  net.cohortsSlow = true;
  await mountAt('/together/c/cohort-1');
  expect(host.querySelector('[data-cohort-home="cohort-1"]')).not.toBeNull();
});
