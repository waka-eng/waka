// @vitest-environment jsdom
/**
 * ═══ FROM THE PROGRAM, BY DAY AND BY SESSION (founder, 2026-12-30) ═══
 * "it's kind of important to group inspirations by dates and even within the
 * same date, the session names and stuff."
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the network alone: `fetchProgramLines`,
 * `markListOpened` (`lib/api/lists`), `saveListItem` (`lib/save-list-item`), `listItemsWaiting` (`lib/week-outbox`),
 * the archive's own reads (`lib/data`), owned detail/deletion API (`lib/api/inspirations`),
 * current-account lookup (`lib/whose-session`) and `IntersectionObserver` (jsdom has
 * none). It mounts through `helpers/archive`. The days, the place and the hook
 * are real.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Archive } from './helpers/archive';
import type { ApiProgramLine } from '../src/lib/api/lists';
import { atTheirOwn, type ListViewState } from '../src/lib/list-view-state';
import { firstOpen, programMonths } from '../src/lib/program-days';
import { notifyBroadcastFeedChanged } from '../src/lib/use-together-door';

const net = vi.hoisted(() => ({ lines: [] as unknown[], save: vi.fn(), copy: vi.fn(), erase: vi.fn(), opened: vi.fn(), reads: 0, waiting: new Set<string>() }));
vi.mock('../src/lib/api/lists', async (original) => ({
  ...(await original<typeof import('../src/lib/api/lists')>()),
  fetchProgramLines: async () => { net.reads += 1; return net.lines; },
  markListOpened: async (id: string) => { net.opened(id); },
}));
vi.mock('../src/lib/api/inspirations', async original => ({
  ...(await original<typeof import('../src/lib/api/inspirations')>()),
  fetchInspiration: net.copy,
  deleteInspiration: net.erase,
}));
vi.mock('../src/lib/whose-session', () => ({ anotherAccountHere: async () => false }));
vi.mock('../src/lib/save-list-item', async (original) => ({ ...(await original<typeof import('../src/lib/save-list-item')>()), saveListItem: net.save }));
vi.mock('../src/lib/week-outbox', async (original) => ({ ...(await original<typeof import('../src/lib/week-outbox')>()), listItemsWaiting: () => net.waiting }));
vi.mock('../src/lib/data', async (original) => ({
  ...(await original<typeof import('../src/lib/data')>()),
  loadInspirations: async () => ({ inspirations: [], total: 0, short: false }),
}));

/** What is watched for coming onto the screen, and who is told. */
const watched = new Map<Element, (entries: unknown[]) => void>();
const onScreen = async (id: string) => { await act(async () => { const node = row(id)!; watched.get(node)!([{ target: node, isIntersecting: true, intersectionRatio: 0.6 }]); }); };

const HOUR = 3_600_000, NOW = Date.parse('2027-01-20T12:00:00.000Z');
const talk = (id: string, title: string, startsAt: string, more = {}) => ({ id, title, speaker: null, startsAt, endsAt: new Date(Date.parse(startsAt) + HOUR).toISOString(), ...more });
const line = (id: string, momentId: string | null, more: Partial<ApiProgramLine> = {}): ApiProgramLine => ({
  id, listId: `list-${momentId ?? 'free'}`, listTitle: momentId ? 'A list' : 'Read before you come', groupId: 'g1', momentId, position: 0, kind: 'text', body: `Said ${id}`,
  secondaryText: null, attribution: null, url: null, revision: 1, saveTimes: 0, publishedAt: '2027-01-20T03:00:00.000Z', inspirationId: null, ...more });
/* 23:30 in Seoul on the 18th is 14:30 UTC: the program's own clock says which day. */
const seat = { id: 'g1', name: 'Winter school', timezone: 'Asia/Seoul', moments: [
  talk('m1', 'Opening', '2027-01-18T14:30:00.000Z'), talk('m2', 'Morning', '2027-01-20T01:00:00.000Z'),
  talk('m3', 'Afternoon', '2027-01-20T05:00:00.000Z'), talk('m4', 'Tomorrow', '2027-01-21T05:00:00.000Z'),
] } as never as Parameters<typeof programMonths>[0] & { name: string };
const shape = (lines: ApiProgramLine[], moments = seat.moments, now = NOW) => programMonths({ ...seat, moments }, lines, now)
  .flatMap((month) => month.days).map((day) => [day.key, ...day.sessions.map((one) => `${one.title}:${one.lines.map((row) => row.id).join(',')}`)]);

it('stands each line under its session, on the day of the program\'s own clock, newest first', () => {
  expect(shape([line('a', 'm1'), line('b', 'm2'), line('c', 'm3')])).toEqual([
    ['2027-01-20', 'Afternoon:c', 'Morning:b'], ['2027-01-18', 'Opening:a'],
  ]);
});
it('lists a session over with nothing yet, for a week, and never one to come or another group\'s', () => {
  expect(shape([line('a', 'm1')])[0]).toEqual(['2027-01-20', 'Afternoon:', 'Morning:']);
  expect(JSON.stringify(shape([]))).not.toContain('Tomorrow');
  expect(shape([], seat.moments, NOW + 9 * 24 * HOUR).flat().join()).not.toMatch(/Opening|Morning|Afternoon/);
  /* Past the week it says nothing, until the organizer adds a line to it by hand. */
  expect(shape([line('late', 'm1')], seat.moments, NOW + 9 * 24 * HOUR)).toEqual([['2027-01-18', 'Opening:late']]);
  const theirs = [talk('t', 'Tour', '2027-01-20T01:00:00.000Z', { groupingId: 'x', mine: false }), talk('u', 'Mine', '2027-01-20T02:00:00.000Z', { groupingId: 'x', mine: true })] as never;
  expect(shape([], theirs)).toEqual([['2027-01-20', 'Mine:']]);
});
/* January 10 walked again (2026-12-30): in the hall the place showed the talk before, with "아직 없어요"
   under it, and no way to the one they sat in. */
it('has the session going on now on top, from its first minute to its last', () => {
  const now = [talk('n', 'Now', '2027-01-20T05:00:00.000Z')] as never, begins = Date.parse('2027-01-20T05:00:00.000Z');
  const on = (at: number) => programMonths({ ...seat, moments: now }, [], at).flatMap((month) => month.days).flatMap((day) => day.sessions).map((one) => one.on ?? false);
  expect(on(begins - 1)).toEqual([]);
  expect(on(begins)).toEqual([true]);
  expect(on(begins + HOUR - 1)).toEqual([true]);
  expect(on(begins + HOUR)).toEqual([false]);
});
it('stands a list of no session, or of one taken off, on the day it was sent under its own title', () => {
  expect(shape([line('f', null)], [])).toEqual([['2027-01-20', 'Read before you come:f']]);
  const gone = [talk('m2', 'Morning', '2027-01-18T01:00:00.000Z', { removed: true })] as never;
  expect(shape([line('g', 'm2', { listTitle: 'Its list' })], gone)).toEqual([['2027-01-20', 'Its list:g']]);
});
it('puts what was sent later under what was already read', () => {
  const later = line('late', 'm2', { listId: 'aaa', publishedAt: '2027-01-20T09:00:00.000Z' });
  expect(shape([later, line('two', 'm2', { position: 1 }), line('one', 'm2')], [seat.moments[1]!])).toEqual([['2027-01-20', 'Morning:one,two,late']]);
});
it('opens the newest day that has a line, and the session it was opened for', () => {
  const months = programMonths(seat, [line('a', 'm1'), line('b', 'm2')], NOW);
  expect(firstOpen(months, null)).toEqual(['m3', 'm2']);
  expect(firstOpen(months, 'list-m1')).toEqual(['m3', 'm2', 'm1']);
});

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW);
  watched.clear();
  vi.stubGlobal('IntersectionObserver', class {
    mine = new Set<Element>(); constructor(private tell: (entries: unknown[]) => void) {}
    observe(node: Element) { this.mine.add(node); watched.set(node, this.tell); } unobserve() {}
    disconnect() { this.mine.forEach((node) => watched.delete(node)); } takeRecords() { return []; }
  });
  Element.prototype.scrollIntoView = vi.fn();
  net.lines = [line('a', 'm1'), line('b', 'm2'), line('c', 'm2', { position: 1 })]; net.reads = 0; net.waiting = new Set(); net.save.mockReset(); net.copy.mockReset(); net.erase.mockReset(); net.opened.mockReset();
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); localStorage.clear(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const settle = async () => { for (let turn = 0; turn < 12; turn += 1) await act(async () => { await Promise.resolve(); }); };
const onAdded = vi.fn();
async function show(list: string | null = null, more: object = {}) {
  await act(async () => root.render(<MemoryRouter><Archive locale="en-US" title="My inspirations" profileId="p1" scope={{ accountId: 'a1', profileId: 'p1' }} onBack={() => undefined}
    programs={{ seats: [seat as never], asked: true, list, onAdded }} {...more} /></MemoryRouter>));
  await settle();
}
const press = async (find: string) => { await act(async () => host.querySelector<HTMLElement>(find)!.click()); await settle(); };
const row = (id: string) => host.querySelector<HTMLElement>(`[data-line="${id}"]`);

it('adds a line with one press, says so where it stood, and tells no one before it is theirs', async () => {
  let land!: (value: unknown) => void;
  net.save.mockImplementation(() => new Promise((done) => { land = done; }));
  await show(); await press('[data-shelf="g1"]');
  const before = [...host.querySelectorAll('[data-line]')].map((node) => node.getAttribute('data-line'));
  await press('[data-line="b"] button');
  expect(row('b')!.hasAttribute('data-added'), 'it waits for the server to say it was pressed').toBe(true);
  await press('[data-line="b"] button');
  expect(net.save, 'a second press saved it again').toHaveBeenCalledTimes(1);
  await act(async () => land({ kind: 'landed', inspiration: { id: 'mine-1' } })); await settle();
  expect(onAdded).toHaveBeenCalledWith('b');
  expect([...host.querySelectorAll('[data-line]')].map((node) => node.getAttribute('data-line')), 'a row moved').toEqual(before);
});
it('a line added that home would answer with the way to somebody has it under it, with no network too; another has not', async () => {
  net.lines = [line('b', 'm2', { body: 'I do not want to wake up' }), line('c', 'm2', { position: 1 })];
  net.save.mockImplementation(async ({ item }: { item: { id: string } }) => { net.waiting = new Set([...net.waiting, item.id]); return { kind: 'waiting' }; });
  await show(); await press('[data-shelf="g1"]'); await press('[data-line="c"] button'); await press('[data-line="b"] button');
  expect(row('b')!.querySelector('[data-help-here]')?.textContent).toBe('See who you can call'); expect(row('c')!.querySelector('[data-help-here]')).toBeNull();
});
it('takes the press back when the server refuses it, and says so under that row', async () => {
  net.save.mockRejectedValue(new Error('no'));
  await show(); await press('[data-shelf="g1"]'); await press('[data-line="b"] button');
  expect(row('b')!.hasAttribute('data-added')).toBe(false);
  expect(row('b')!.querySelector('[role="alert"]')).not.toBeNull();
});
it('shows an older day as its sessions\' names, opens one where it stands, and leads on to the talk', async () => {
  await show(); await press('[data-shelf="g1"]');
  expect(row('a'), 'an older day stood open').toBeNull();
  await press('[data-session="m1"] [data-act="toggle-session"]');
  expect(row('a')).not.toBeNull();
  expect(host.querySelector('[data-session="m1"] [data-act="open-talk"]')?.getAttribute('href')).toBe('/together/c/g1/t/m1');
});
it('lets the person collapse a long session without navigating away, and reopens it at the same extent', async () => {
  net.lines = Array.from({ length: 9 }, (_, i) => line(`n${i}`, 'm1', { position: i })).concat(line('b', 'm2'));
  await show(); await press('[data-shelf="g1"]');
  const head = () => host.querySelector<HTMLButtonElement>('[data-session="m1"] [aria-expanded]');
  expect(head()?.getAttribute('aria-expanded')).toBe('false');
  await act(async () => { head()!.focus(); head()!.click(); }); await settle();
  expect(head()?.getAttribute('aria-expanded')).toBe('true');
  await press('[data-act="whole-session"]');
  expect(row('n8')).not.toBeNull();
  await act(async () => { head()!.focus(); head()!.click(); }); await settle();
  expect(head()?.getAttribute('aria-expanded')).toBe('false');
  expect(row('n0')).toBeNull();
  expect(document.activeElement).toBe(head());
  expect(host.querySelector('[data-session="m1"] [data-act="open-talk"]')?.getAttribute('href')).toBe('/together/c/g1/t/m1');
  await press('[data-session="m1"] [aria-expanded]');
  expect(row('n8'), 'the session reset to its first five cards').not.toBeNull();
  expect(net.save).not.toHaveBeenCalled();
});

it('collapses the whole date without forgetting open sessions or marking hidden cards read', async () => {
  await show(); await press('[data-shelf="g1"]');
  const day = () => host.querySelector<HTMLButtonElement>('[data-day="2027-01-20"] [data-act="toggle-day"]');
  expect(day()?.getAttribute('aria-expanded')).toBe('true');
  expect(row('b')).not.toBeNull();
  await act(async () => { day()!.click(); }); await settle();
  expect(day()?.getAttribute('aria-expanded')).toBe('false');
  expect(row('b')).toBeNull();
  expect(net.opened).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(day());
  await act(async () => { day()!.click(); }); await settle();
  expect(row('b')).not.toBeNull();
});
it('reveals a collapsed date when opened from a specific shared list', async () => {
  const view = { query: '', category: null, scrollTop: 0, place: 'g1', openSessions: ['day:g1:2027-01-18'], keep: vi.fn() };
  await show('list-m1', { viewState: view });
  expect(row('a')).not.toBeNull();
  expect(host.querySelector('[data-day="2027-01-18"] [aria-expanded="true"]')).not.toBeNull();
});

it('opens at the session a list was opened for, and marks as read only what was on the screen', async () => {
  await show('list-m1');
  expect(host.querySelector('[data-shelf="g1"]')?.getAttribute('aria-selected')).toBe('true');
  expect(row('a')).not.toBeNull();
  expect(net.opened, 'a list further down was read before it was seen').not.toHaveBeenCalled();
  await onScreen('a'); await onScreen('a');
  expect(net.opened.mock.calls.flat()).toEqual(['list-m1']);
});
const gone = () => host.querySelector('[role="status"].waka-over-status')?.textContent;
it('says so when the list it was opened for is gone, and to somebody in no program', async () => {
  await show('list-nothing');
  expect(gone()).toBe('This list isn’t open right now.');
  await show(null, { programs: { seats: [], asked: false, list: 'list-m1', onAdded } });
  expect(gone(), 'said before the server had').toBeUndefined();
  await show(null, { programs: { seats: [], asked: true, list: 'list-m1', onAdded } });
  expect(gone()).toBe('This list isn’t open right now.');
});
it('reads the lines once as it opens, and again after a refusal', async () => {
  await show(); expect(net.reads).toBe(1);
  net.save.mockRejectedValue(new Error('no'));
  await press('[data-shelf="g1"]'); await press('[data-line="b"] button');
  expect(net.reads).toBe(2);
});
it('says it waits while there is no connection, never that it is saved, in one voice', async () => {
  net.save.mockResolvedValue({ kind: 'waiting', requestId: 'r', times: 1, note: null });
  localStorage.clear(); await show(); await press('[data-shelf="g1"]');
  expect(host.querySelectorAll('[data-program-place] [role="status"]')).toHaveLength(1);
  net.waiting = new Set(['b']); await press('[data-line="b"] button');
  expect(row('b')!.textContent).toContain('It will be saved when you are connected'); expect(row('b')!.textContent).not.toContain('Saved');
  expect(host.querySelector('[data-program-place] [role="status"]')!.textContent).toBe('It will be saved when you are connected');
});
it('keeps the keyboard where it was when a session opens and when the rest of one does', async () => {
  net.lines = Array.from({ length: 9 }, (_, i) => line(`n${i}`, 'm1', { position: i })).concat(line('b', 'm2'));
  await show(); await press('[data-shelf="g1"]');
  await press('[data-session="m1"] [data-act="toggle-session"]');
  expect((document.activeElement as HTMLElement).dataset.act).toBe('toggle-session');
  await press('[data-act="whole-session"]');
  expect(document.activeElement!.closest('[data-line]')!.getAttribute('data-line')).toBe('n5');
});
it('stays on the place they chose when the page is loaded again', async () => {
  const view = { query: '', category: null, scrollTop: 0, place: 'g1', keep: vi.fn() };
  await show(null, { viewState: view, programs: { seats: [], asked: false, list: null, onAdded } });
  await show(null, { viewState: view });
  expect(host.querySelector('[data-shelf="g1"]')?.getAttribute('aria-selected')).toBe('true');
});
it('opens their own from the button that says 내 영감, though they left it on a program', () => {
  const view: ListViewState = { query: '', category: null, scrollTop: 240, place: 'g1' };
  atTheirOwn(view); expect(view).toMatchObject({ place: undefined, scrollTop: 0 });
  const own: ListViewState = { query: '', category: null, scrollTop: 240 };
  atTheirOwn(own); expect(own.scrollTop, 'their own list keeps where it was').toBe(240);
  const HOME = readFileSync(resolve(import.meta.dirname, '../src/pages/Home.tsx'), 'utf8');
  expect(HOME).toMatch(/const openSheet = useCallback\(\(\) => \{ atTheirOwn\(listViews\.inspirations\)/);
});
it('reads the lines again when they changed, and not by a timer', async () => {
  await show(); const once = net.reads;
  net.lines = [...net.lines, line('new', 'm3')];
  await act(async () => notifyBroadcastFeedChanged('p1')); await settle();
  expect(net.reads).toBe(once + 1);
});
it('comes back from a talk to the place and the sessions left open, though their programs are known a moment later', async () => {
  const view = { query: '', category: null, scrollTop: 0, place: 'g1', openSessions: ['m1'], keep: vi.fn() };
  await show(null, { viewState: view, returned: true, programs: undefined });
  expect(host.querySelector('.waka-tab')).toBeNull();
  await show(null, { viewState: view, returned: true });
  expect(host.querySelector('[data-shelf="g1"]')?.getAttribute('aria-selected')).toBe('true');
  expect(row('a')).not.toBeNull();
  expect(row('b'), 'a session they had not opened was opened').toBeNull();
  await press('[data-session="m1"] [data-act="open-talk"]');
  expect(view.keep, 'where it stood was not written down before leaving').toHaveBeenCalled();
});

it.each([
  { zone: 'Pacific/Honolulu', day: '2026-12-31', month: '2026-12', label: 'December' },
  { zone: 'Asia/Seoul', day: '2027-01-01', month: '2027-01', label: 'January' },
])('labels today and the current year by the program clock in $zone, even at New Year', async ({ zone, day, month, label }) => {
  vi.setSystemTime(Date.parse('2027-01-01T05:00:00Z'));
  const traveling = { ...seat, timezone: zone, moments: [
    talk('m1', 'Earlier', '2026-12-31T05:00:00Z'),
    talk('m2', 'Later', '2026-12-31T18:00:00Z'),
  ] } as typeof seat;
  net.lines = [line('a', 'm1'), line('b', 'm2')];
  await show(null, { programs: { seats: [traveling], asked: true, list: null, onAdded } });
  await press('[data-shelf="g1"]');
  const today = host.querySelector('.waka-days-light--today')?.closest('.waka-days-day');
  expect(today?.querySelector('[data-day]')?.getAttribute('data-day')).toBe(day);
  expect(host.querySelector(`[data-month="${month}"]`)?.getAttribute('aria-label')).toBe(label);
});

const savedLine = (more: Partial<ApiProgramLine> = {}) => line('b', 'm2', { inspirationId: 'mine', saveTimes: 1, ...more });
const personalCopy = (more = {}) => ({ id: 'mine', profileId: 'p1', text: 'Said b', visibility: 'private', materialRevision: '1', attachments: [], reflections: [], ...more });
const toggle = () => row('b')!.querySelector<HTMLButtonElement>('.waka-from-toggle')!;
it('removes only the owned saved copy, then can re-add at the next save count', async () => {
  net.lines = [savedLine(), line('c', 'm2', { inspirationId: 'mine', saveTimes: 1 })];
  net.copy.mockResolvedValue(personalCopy());
  net.erase.mockImplementation(async () => { net.lines = [savedLine({ inspirationId: null }), line('c', 'm2', { saveTimes: 1 })]; });
  await show(); await press('[data-shelf="g1"]');
  expect(toggle().getAttribute('aria-pressed')).toBe('true');
  expect(row('b')!.querySelector('[data-act="open-added"]')).not.toBeNull();
  await press('[data-line="b"] .waka-from-toggle');
  expect(net.erase).toHaveBeenCalledExactlyOnceWith('mine', { profile: 'p1', sourceRevision: '1', keepalive: true });
  expect(toggle().getAttribute('aria-pressed')).toBe('false');
  expect(row('c')!.querySelector('.waka-from-toggle')?.getAttribute('aria-pressed')).toBe('false');
  net.save.mockResolvedValue({ kind: 'landed', times: 2, inspiration: { id: 'mine-new' } });
  await press('[data-line="b"] .waka-from-toggle');
  expect(net.save.mock.calls[0]![0].item.saveTimes).toBe(1);
  expect(toggle().getAttribute('aria-pressed')).toBe('true');
});
it('requires confirmation for an edited copy and never removes a different profile copy', async () => {
  net.lines = [savedLine()];
  net.copy.mockResolvedValue(personalCopy({ profileId: 'someone-else' }));
  await show(); await press('[data-shelf="g1"]'); await press('[data-line="b"] .waka-from-toggle');
  expect(net.erase).not.toHaveBeenCalled();
  expect(toggle().getAttribute('aria-pressed')).toBe('true');
  net.copy.mockResolvedValue(personalCopy({ text: 'My own edits', materialRevision: '2' }));
  await press('[data-line="b"] .waka-from-toggle');
  expect(net.erase).not.toHaveBeenCalled();
  expect(row('b')!.querySelector('.waka-from-confirm')?.textContent).toContain('Your edited copy');
  await press('[data-line="b"] .waka-from-confirm button:last-child');
  expect(row('b')!.querySelector('.waka-from-confirm')).toBeNull();
  await press('[data-line="b"] .waka-from-toggle');
  net.copy.mockResolvedValue(personalCopy({ text: 'Newer edit', materialRevision: '3' }));
  await press('[data-line="b"] .waka-from-confirm button:first-of-type');
  expect(net.erase).not.toHaveBeenCalled();
  await press('[data-line="b"] .waka-from-confirm button:first-of-type');
  expect(net.erase).toHaveBeenCalledExactlyOnceWith('mine', { profile: 'p1', sourceRevision: '3', keepalive: true });
});
it('keeps the saved state on deletion refusal and locks repeated presses while in flight', async () => {
  net.lines = [savedLine()]; net.copy.mockResolvedValue(personalCopy());
  let reject!: (err: Error) => void;
  net.erase.mockImplementation(() => new Promise((_, fail) => { reject = fail; }));
  await show(); await press('[data-shelf="g1"]'); await press('[data-line="b"] .waka-from-toggle');
  expect(toggle().disabled).toBe(true);
  await press('[data-line="b"] .waka-from-toggle'); expect(net.erase).toHaveBeenCalledTimes(1);
  await act(async () => reject(new Error('revision conflict'))); await settle();
  expect(toggle().getAttribute('aria-pressed')).toBe('true');
  expect(row('b')!.querySelector('[role="alert"]')?.textContent).toBe("Your copy wasn’t removed. Try again.");
});
it('does not delete a stale association, missing revision or a different copy id', async () => {
  net.lines = [savedLine()]; net.copy.mockResolvedValue(personalCopy({ materialRevision: undefined }));
  await show(); await press('[data-shelf="g1"]'); await press('[data-line="b"] .waka-from-toggle');
  expect(net.erase).not.toHaveBeenCalled();
  net.copy.mockResolvedValue(personalCopy({ id: 'another-note' }));
  await press('[data-line="b"] .waka-from-toggle'); expect(net.erase).not.toHaveBeenCalled();
  net.lines = [savedLine({ inspirationId: 'other' })];
  await press('[data-line="b"] .waka-from-toggle'); expect(net.erase).not.toHaveBeenCalled();
});
