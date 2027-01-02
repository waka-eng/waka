// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/admin-members`, `lib/api/lists`,
 * and `lib/api/admin-analytics` are mocked with 250-row synthetic fixtures so we
 * can prove `AdminProgramPeople` virtualizes both the directory and cohort
 * roster lists via `@tanstack/react-virtual` in jsdom without hitting a live
 * database or API. `HTMLElement.prototype.clientHeight`, `clientWidth`, and
 * `offsetHeight` are stubbed because jsdom has no layout engine (it reports
 * 0 to `@tanstack/virtual-core`'s `getRect` and `measureElement`). The real
 * `AdminProgramPeople`, `AdminShell`, and virtualizer run.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { GROUP_ID, makeUsers, makeMembers } = vi.hoisted(() => ({
  GROUP_ID: '00000000-0000-4000-8000-000000000099',
  makeUsers: (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      profileId: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      accountId: `10000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      name: `User ${i + 1}`,
      email: `user${i + 1}@example.test`,
      verified: true,
      cohorts: [],
    })),
  makeMembers: (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      profileId: `20000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      name: `Member ${i + 1}`,
      email: `member${i + 1}@example.test`,
      role: i === 0 ? ('owner' as const) : ('member' as const),
      verified: true,
      consented: true,
      joinedAt: '2026-12-01T00:00:00.000Z',
    })),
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
    { id: GROUP_ID, name: 'Large Cohort', people: 250, seated: true, joinCode: 'BIG250', joinOpen: true, timezone: 'UTC' },
  ]),
}));
vi.mock('../src/lib/api/admin-members', () => ({
  ADMIN_BULK_ADD_MAX_EMAILS: 100,
  addAdminCohortMembers: vi.fn(),
  addAdminCohortMembersByProfileIds: vi.fn(),
  removeAdminCohortMember: vi.fn(),
  parseBulkEmails: vi.fn(() => ({ valid: [], invalid: [], duplicatesRemoved: 0 })),
  fetchAdminUsersDirectory: vi.fn().mockResolvedValue({
    users: makeUsers(250),
    total: 250,
    nextCursor: null,
  }),
  fetchAdminCohortMembers: vi.fn().mockResolvedValue({
    cohort: { id: GROUP_ID, name: 'Large Cohort', people: 250, seated: true, joinCode: 'BIG250', joinOpen: true, timezone: 'UTC' },
    members: makeMembers(250),
  }),
}));

import { AdminProgramPeople } from '../src/components/admin/AdminProgramPeople';

let host: HTMLDivElement;
let root: Root;
const origClientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
const origClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
const origOffsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get() {
      return (this as HTMLElement).classList?.contains('waka-adm-scroll') ? 600 : 62;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get() {
      return 800;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get() {
      return (this as HTMLElement).classList?.contains('waka-adm-scroll') ? 600 : 62;
    },
  });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  if (origClientHeight) Object.defineProperty(HTMLElement.prototype, 'clientHeight', origClientHeight);
  if (origClientWidth) Object.defineProperty(HTMLElement.prototype, 'clientWidth', origClientWidth);
  if (origOffsetHeight) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', origOffsetHeight);
  vi.clearAllMocks();
});

it('virtualizes 250 directory users and 250 roster members while keeping row selection working', async () => {
  await act(async () => {
    root.render(
      <MemoryRouter>
        <AdminProgramPeople groupId={GROUP_ID} locale="en-US" />
      </MemoryRouter>,
    );
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });

  const dirRows = host.querySelectorAll('[data-directory-user]');
  const memberRows = host.querySelectorAll('[data-member-row]');
  expect(host.querySelector('[data-directory-virtual]')).not.toBeNull();
  expect(host.querySelector('[data-member-virtual]')).not.toBeNull();
  expect(dirRows.length).toBeGreaterThan(0);
  expect(dirRows.length).toBeLessThan(40);
  expect(memberRows.length).toBeGreaterThan(0);
  expect(memberRows.length).toBeLessThan(40);

  // Selection still works on virtualized directory rows.
  const firstCheckbox = dirRows[0]!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  await act(async () => firstCheckbox.click());
  expect(firstCheckbox.checked).toBe(true);
  expect(host.querySelector('[data-selection-bar]')).not.toBeNull();
});
