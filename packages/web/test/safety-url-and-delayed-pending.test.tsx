// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/admin-members`, `lib/api/lists`,
 * and `lib/api/admin-analytics` are mocked with minimal fixtures so we can test
 * URL search-param synchronization (`?filter=`, `?q=`, `?roster=`) in
 * `AdminProgramPeople` without a live database or API. Fake timers verify
 * `useDelayedPending` suppresses sub-200ms loading flashes and cleans up on
 * unmount. The real hook, router, and components run.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { GROUP_ID } = vi.hoisted(() => ({
  GROUP_ID: '00000000-0000-4000-8000-000000000077',
}));

vi.mock('../src/lib/api/admin-analytics', () => ({
  fetchAdminAnalyticsStatus: vi.fn().mockResolvedValue({
    asOf: '2027-01-02T00:00:00.000Z',
    cohorts: true,
    running: { state: 'failed' },
  }),
}));
vi.mock('../src/lib/api/lists', () => ({
  fetchAdminCohorts: vi.fn().mockResolvedValue([
    { id: GROUP_ID, name: 'Cohort A', people: 1, seated: true, joinCode: 'AAAA', joinOpen: true, timezone: 'UTC' },
  ]),
}));
vi.mock('../src/lib/api/admin-members', () => ({
  ADMIN_BULK_ADD_MAX_EMAILS: 100,
  addAdminCohortMembers: vi.fn(),
  addAdminCohortMembersByProfileIds: vi.fn(),
  removeAdminCohortMember: vi.fn(),
  parseBulkEmails: vi.fn(() => ({ valid: [], invalid: [], duplicatesRemoved: 0 })),
  fetchAdminUsersDirectory: vi.fn().mockResolvedValue({
    users: [],
    total: 0,
    nextCursor: null,
  }),
  fetchAdminCohortMembers: vi.fn().mockResolvedValue({
    cohort: { id: GROUP_ID, name: 'Cohort A', people: 1, seated: true, joinCode: 'AAAA', joinOpen: true, timezone: 'UTC' },
    members: [],
  }),
}));

import { AdminProgramPeople } from '../src/components/admin/AdminProgramPeople';
import { useDelayedPending } from '../src/lib/use-delayed-pending';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(async () => {
  vi.useRealTimers();
  await act(async () => root.unmount());
  host.remove();
  vi.clearAllMocks();
});

function Probe({ pending }: { pending: boolean }) {
  const show = useDelayedPending(pending, 200);
  return <div data-show={String(show)}>{show ? 'busy' : 'quiet'}</div>;
}

it('useDelayedPending suppresses flashes under 200ms and clears timer on unmount', async () => {
  vi.useFakeTimers();
  await act(async () => { root.render(<Probe pending={true} />); });
  expect(host.querySelector('[data-show]')?.getAttribute('data-show')).toBe('false');

  await act(async () => { await vi.advanceTimersByTimeAsync(150); });
  expect(host.querySelector('[data-show]')?.getAttribute('data-show')).toBe('false');

  await act(async () => { await vi.advanceTimersByTimeAsync(60); });
  expect(host.querySelector('[data-show]')?.getAttribute('data-show')).toBe('true');

  // Turning pending off immediately hides the indicator.
  await act(async () => { root.render(<Probe pending={false} />); });
  expect(host.querySelector('[data-show]')?.getAttribute('data-show')).toBe('false');

  // Unmounting while pending cancels any outstanding timer cleanly.
  await act(async () => { root.render(<Probe pending={true} />); });
  expect(vi.getTimerCount()).toBeGreaterThan(0);
  await act(async () => { root.unmount(); });
  expect(vi.getTimerCount()).toBe(0);
  root = createRoot(host);
});

it('syncs AdminProgramPeople directory filter and search inputs to URL query params', async () => {
  let latestSearch = '';
  function SearchSpy() {
    latestSearch = useLocation().search;
    return null;
  }

  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[`/admin/c/${GROUP_ID}/people?filter=unassigned&q=alice&roster=bob`]}>
        <AdminProgramPeople groupId={GROUP_ID} locale="en-US" />
        <SearchSpy />
      </MemoryRouter>,
    );
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

  const dirInput = host.querySelector<HTMLInputElement>('[data-directory-search]')!;
  const rosterInput = host.querySelector<HTMLInputElement>('.waka-adm-pane--roster input[type="search"]')!;
  expect(dirInput.value).toBe('alice');
  expect(rosterInput.value).toBe('bob');
  expect(latestSearch).toContain('filter=unassigned');

  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-dir-filter="all"]')!.click();
  });
  expect(latestSearch).toContain('filter=all');
  expect(latestSearch).toContain('q=alice');
  expect(latestSearch).toContain('roster=bob');
});
