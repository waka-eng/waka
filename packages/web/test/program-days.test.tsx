// @vitest-environment jsdom
/**
 * ═══ FROM THE PROGRAM, BY DAY AND BY SESSION (founder, 2026-12-30) ═══
 * "it's kind of important to group inspirations by dates and even within the
 * same date, the session names and stuff."
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the network alone: `fetchProgramLines`,
 * `markListOpened` (`lib/api/lists`), `saveListItem` (`lib/save-list-item`), `listItemsWaiting` (`lib/week-outbox`),
 * the archive's own reads (`lib/data`) and `IntersectionObserver` (jsdom has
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

const net = vi.hoisted(() => ({ lines: [] as unknown[], save: vi.fn(), opened: vi.fn(), reads: 0, emptied: [] as string[], waiting: new Set<string>() }));
vi.mock('../src/lib/api/lists', async (original) => ({
  ...(await original<typeof import('../src/lib/api/lists')>()),
  fetchProgramLines: async () => { net.reads += 1; return { lines: net.lines, emptied: net.emptied }; },
  markListOpened: async (id: string) => { net.opened(id); },
}));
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
  net.lines = [line('a', 'm1'), line('b', 'm2'), line('c', 'm2', { position: 1 })]; net.reads = 0; net.waiting = new Set(); net.save.mockReset(); net.opened.mockReset();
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
it('takes the press back when the server refuses it, and says so under that row', async () => {
  net.save.mockRejectedValue(new Error('no'));
  await show(); await press('[data-shelf="g1"]'); await press('[data-line="b"] button');
  expect(row('b')!.hasAttribute('data-added')).toBe(false);
  expect(row('b')!.querySelector('[role="alert"]')).not.toBeNull();
});
it('shows an older day as its sessions\' names, opens one where it stands, and leads on to the talk', async () => {
  await show(); await press('[data-shelf="g1"]');
  expect(row('a'), 'an older day stood open').toBeNull();
  await press('[data-session="m1"] [data-act="unfold-session"]');
  expect(row('a')).not.toBeNull();
  expect(host.querySelector('[data-session="m1"] [data-act="open-talk"]')?.getAttribute('href')).toBe('/together/c/g1/t/m1');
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
  await press('[data-session="m1"] [data-act="unfold-session"]');
  expect((document.activeElement as HTMLElement).dataset.act).toBe('open-talk');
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

it('a reload of a list\'s page keeps their own place once they chose it', async () => {
  const view = { query: '', category: null, scrollTop: 0, keep: vi.fn() };
  await show('list-m1', { viewState: view });
  expect(host.querySelector('[data-shelf="g1"]')?.getAttribute('aria-selected')).toBe('true');
  await press('[data-shelf="own"]');
  await act(async () => root.unmount()); root = createRoot(host);
  await show('list-m1', { viewState: view, returned: true });
  expect(host.querySelector('[data-shelf="own"]')?.getAttribute('aria-selected')).toBe('true');
});

/* Walked 2026-12-31: a line was taken down while it was read. Pressed, it said saved for a tenth of a second and was
   gone, and the session said that nothing had come yet. It was in their own. */
it('taken down as they pressed it: its words go, and where it stood says it is in their own and opens it', async () => {
  await show(); await press('[data-shelf="g1"]'); const opened = row('b')!.textContent!;
  net.save.mockImplementationOnce(async () => { net.lines = net.lines.filter((one) => (one as ApiProgramLine).id !== 'b'); net.emptied = ['m2']; return { kind: 'landed', inspiration: { id: 'mine-b' } }; });
  await press('[data-line="b"] [data-act="add-line"]');
  await act(async () => notifyBroadcastFeedChanged('p1')); await settle();
  expect(row('b')!.textContent).toBe("This line was taken down. It's saved in your inspirations."); expect(opened).toContain('Said b');
  expect(host.querySelector('[data-program-place]')!.textContent).not.toContain('Said b');
  expect(host.querySelector('[data-session="m2"] [data-act="open-added"]')).not.toBeNull();
  expect(host.querySelector('[data-program-place] [role="status"]')!.textContent).toContain('saved in your inspirations');
  /* The next press does not change what is said of this one. */
  await press('[data-line="c"] [data-act="add-line"]'); expect(row('b')!.textContent).toContain('saved in');
});
it('taken down and refused, it says that it was not saved, whatever is pressed next', async () => {
  await show(); await press('[data-shelf="g1"]');
  net.save.mockImplementationOnce(async () => { net.lines = net.lines.filter((one) => (one as ApiProgramLine).id !== 'b'); throw new Error('gone'); });
  await press('[data-line="b"] [data-act="add-line"]'); await settle();
  expect(row('b')!.textContent).toBe("This line was taken down. It wasn't saved.");
  await press('[data-line="c"] [data-act="add-line"]'); await settle(); expect(row('b')!.textContent).toContain("wasn't saved");
});
it('says that nothing has come yet only where nothing ever came', async () => {
  net.lines = [line('b', 'm2')]; net.emptied = ['m3'];
  await show(); await press('[data-shelf="g1"]');
  expect(host.querySelector('[data-session="m3"]')!.textContent).not.toContain('Nothing');
  expect(host.querySelector('[data-session="m3"] .waka-from-none')).toBeNull(); expect(host.querySelector('[data-session="m1"] .waka-from-none')).not.toBeNull();
});
