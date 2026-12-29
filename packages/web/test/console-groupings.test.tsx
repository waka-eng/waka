// @vitest-environment jsdom
/**
 * THE ORGANIZER'S TEAMS, BUSES AND TOURS (`ConsoleGroupings`,
 * `change-groupings`; Phase 9): a pasted column is a list in one press, a block
 * of several columns is refused (the students stand beside it), a name is
 * changed or removed with what is in the way said first, and a talk says whom
 * it is for.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: the list, its totals and the
 * schedule in `lib/api/cohorts` answer from memory; the server's side is proven
 * in `packages/api/src/routes/cohort-groupings.db.test.ts`.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Row = { id: string; kind: 'team' | 'bus' | 'tour'; label: string; people: number | null };
const net = vi.hoisted(() => ({ rows: [] as Row[], moments: [] as Array<Record<string, unknown>>, puts: [] as Array<Array<{ id?: string; kind: string; label: string }>>, schedule: [] as Array<Array<Record<string, unknown>>>, held: false, unread: false, open: true }));
vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  readGroupingTotals: async () => { if (net.unread) throw new TypeError('offline'); return net.rows; },
  readGroupingDesk: async () => { if (net.unread) throw new TypeError('offline'); return { groupings: net.rows, open: net.open }; },
  replaceGroupings: async (_group: string, asked: Array<{ id?: string; kind: Row['kind']; label: string }>) => {
    if (net.held) { const { ApiError } = await import('../src/lib/api/http'); throw new ApiError({ status: 409, message: 'held' }); }
    net.puts.push(asked);
    return net.rows = asked.map((row, n) => ({ people: 0, id: row.id ?? `new-${n}`, kind: row.kind, label: row.label }));
  },
  listCohortMoments: async () => net.moments,
  replaceCohortMoments: async (_group: string, moments: Array<Record<string, unknown>>) => { net.schedule.push(moments); return net.moments; },
}));

import { ConsoleGroupings } from '../src/components/console/ConsoleGroupings';
import { ConsoleTalk } from '../src/components/console/ConsoleTalk';
import { namesIn } from '../src/lib/change-groupings';

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(net, { puts: [], schedule: [], held: false, unread: false, open: true, rows: [{ id: 't1', kind: 'team', label: '1조', people: 9 }, { id: 'v1', kind: 'tour', label: '빵 공장', people: null }],
    moments: [{ id: 'm-1', title: '공장 tour', speaker: null, startsAt: '2027-01-20T04:00:00.000Z', endsAt: '2027-01-20T06:00:00.000Z', groupingId: 'v1' }] });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });
const open = async () => { await act(async () => root.render(<MemoryRouter><ConsoleGroupings cohortId="c" programName="캠프" locale="ko-KR" onBack={() => undefined} /></MemoryRouter>)); };
const press = async (selector: string) => { await act(async () => host.querySelector<HTMLElement>(selector)!.click()); };
const type = async (selector: string, value: string) => { const field = host.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(selector)!;
  await act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value); field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); }); };

it('reads a column: blank rows and repeats fall away, and a block of columns is not taken', () => {
  expect(namesIn('1조\r\n\r\n 2조 \n1조\nTeam  3\t\n')).toEqual(['1조', '2조', 'Team 3']);
  expect(namesIn('Bus A\tBus B')).toEqual(['Bus A', 'Bus B']);
  expect(namesIn('학생 하나\t1조\n학생 둘\t2조')).toBe('one-column');
});

it('a pasted column is the list in one press, beside what was there', async () => {
  await open();
  await type('[data-paste="team"]', '1조\n2조\n3조\n3조');
  await press('[data-act="add-team"]');
  expect(net.puts).toEqual([[{ id: 't1', kind: 'team', label: '1조' }, { id: 'v1', kind: 'tour', label: '빵 공장' }, { kind: 'team', label: '2조' }, { kind: 'team', label: '3조' }]]);
  expect(host.querySelectorAll('[data-groupings="team"] [data-grouping]')).toHaveLength(3);
  expect(host.querySelector<HTMLTextAreaElement>('[data-paste="team"]')!.value).toBe('');
  await type('[data-paste="bus"]', '학생 하나\t1호차\n학생 둘\t2호차');
  await press('[data-act="add-bus"]');
  expect(net.puts).toHaveLength(1);
  expect(host.querySelector('[data-groupings="bus"] [data-trouble]')?.textContent).toContain('한 열만');
  expect(host.querySelector<HTMLTextAreaElement>('[data-paste="bus"]')!.value).toContain('1호차');
});

it('before the notice names them: one plain line and no field; what is already there can still be opened', async () => {
  net.open = false; const rows = net.rows; net.rows = [];
  await open();
  expect(host.querySelector('[data-not-open]')?.textContent).toContain('안내에 조, 버스, 투어');
  expect(host.querySelectorAll('.waka-cohort-saver')).toHaveLength(1);
  expect(host.querySelector('input, textarea, form, [data-groupings]')).toBeNull();
  act(() => root.unmount()); root = createRoot(host); net.rows = rows;
  await open();
  expect(host.querySelector('input, textarea, form')).toBeNull();
  await press('[data-grouping="t1"]');
  expect(host.querySelector('[data-act="remove"]')).not.toBeNull();
});

it('the totals: a number, or why it is not shown; and what on the schedule is for it', async () => {
  await open();
  expect(host.querySelector('[data-grouping="t1"]')?.textContent).toBe('1조9명');
  expect(host.querySelector('[data-grouping="v1"]')?.textContent).toBe('빵 공장공장 tour');
  expect(host.querySelectorAll('[data-hidden-totals]')).toHaveLength(1);
});

it('renames in place, and removes in two presses unless something is in the way, which it names', async () => {
  await open();
  await press('[data-grouping="t1"]'); await type('[data-grouping-open] input', '첫 조'); await press('[data-act="rename"]');
  expect(net.puts[0]![0]).toEqual({ id: 't1', kind: 'team', label: '첫 조' });
  await press('[data-grouping="v1"]'); await press('[data-act="remove"]');
  expect(host.querySelector('[data-in-the-way] a')?.getAttribute('href')).toBe('/cohort-console/c/c/talks/m-1');
  expect(host.querySelector('[data-act="confirm-remove"]')).toBeNull();
  await press('[data-act="close"]');
  await press('[data-grouping="t1"]'); await press('[data-act="remove"]');
  expect(host.querySelector('[data-remove-confirm]')?.textContent).toContain('그 답도 지워져요');
  await press('[data-act="confirm-remove"]');
  expect(net.puts[1]).toEqual([{ id: 'v1', kind: 'tour', label: '빵 공장' }]);
});

it('given a moment on another device meanwhile: the refusal is said and what is in the way is named', async () => {
  net.moments = [];
  await open();
  await press('[data-grouping="v1"]'); await press('[data-act="remove"]');
  net.held = true;
  net.moments = [{ id: 'm-9', title: '새 tour', speaker: null, startsAt: '2027-01-20T04:00:00.000Z', endsAt: '2027-01-20T06:00:00.000Z', groupingId: 'v1' }];
  await press('[data-act="confirm-remove"]');
  expect(host.querySelector('[data-in-the-way] a')?.textContent).toBe('새 tour');
});

const talk = async () => { localStorage.clear(); await act(async () => root.render(<MemoryRouter><ConsoleTalk scope={{ accountId: 'a', profileId: 'p' }} cohortId="c" programName="캠프" timezone="Asia/Seoul" momentId="m-1" locale="ko-KR" onBack={() => undefined} onDone={() => undefined} /></MemoryRouter>)); };
it('a talk says whom it is for, and changes it; with the list unread it is left as it was', async () => {
  await talk();
  const field = host.querySelector<HTMLSelectElement>('[data-talk-for]')!;
  expect(field.value).toBe('v1');
  await type('[data-talk-for]', ''); await press('[data-act="save-talk"]');
  expect(net.schedule[0]![0]).toMatchObject({ id: 'm-1', groupingId: null });
  act(() => root.unmount()); root = createRoot(host); net.unread = true;
  await talk();
  expect(host.querySelector('[data-talk-for]')).toBeNull();
  await type('[data-talk-form] input', '다른 이름'); await press('[data-act="save-talk"]');
  expect(net.schedule[1]![0]).toMatchObject({ id: 'm-1', title: '다른 이름' }); expect(net.schedule[1]![0]).not.toHaveProperty('groupingId');
});
