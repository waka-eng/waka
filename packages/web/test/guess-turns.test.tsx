// @vitest-environment jsdom
/**
 * WHICH EARLY GUESS HOME SAYS, AND FOR HOW LONG (found by walking twelve quiet days,
 * 2026-12-30: four things saved on day one, and one sentence on every day after it).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The hook home uses is mounted around
 * plain guesses; the clock is vitest's and the storage is jsdom's own `localStorage`.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ApiHunch } from '../src/lib/api';
import { asksForAnother, useGuess, useStood } from '../src/lib/guess-turns';
import type { LineReaction, LineReactionKind } from '../src/lib/line-reactions';

const ME = '00000000-0000-4000-8000-000000000001';
const CALL = 'A call you ask about twice is one to write down.', VOICE = 'A voice goes first, so you hurry to keep it.', STALL = 'You wait at the stall that is slowest.';
const guess = (id: string, body: string, saves: string[], more: Partial<ApiHunch> = {}): ApiHunch => ({ id, body, inspirationIds: saves, status: 'pending', ...more });
const heard = (first: ApiHunch, ...others: ApiHunch[]): ApiHunch => ({ ...first, newest: first.id, others });
const felt = (kind: LineReactionKind, day: number): LineReaction => ({ kind, at: new Date(2026, 5, day, 9).toISOString(), days: [] });

let host: HTMLDivElement, root: Root, said: string | null, drawn: ApiHunch | null;
function Home({ row, presses = 0, now = {} }: { row: ApiHunch | null; presses?: number; now?: Record<string, LineReaction> }) {
  drawn = useGuess(row, { scope: ME, presses, busy: false, refused: [], feltAt: one => now[one.body] ?? one.reaction ?? null });
  said = drawn?.body ?? null;
  useStood(ME, said);
  return null;
}
const at = (day: number, hour = 8) => vi.setSystemTime(new Date(2026, 5, day, hour));
const draw = async (props: Parameters<typeof Home>[0]) => { await act(async () => root.render(<Home {...props} />)); await act(async () => { await vi.advanceTimersByTimeAsync(3_000); }); return said; };
const open = async (day: number, row: ApiHunch | null) => { at(day); await act(async () => root.render(null)); return draw({ row }); };
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); vi.useFakeTimers(); host = document.createElement('div'); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); vi.useRealTimers(); });

it('a guess they are thinking over gives its place when home is opened anew, never while it is read, and comes back after its days', async () => {
  const row = heard(guess('g2', VOICE, ['a']), guess('g1', CALL, ['b'])), now = { [VOICE]: felt('think', 1) };
  at(1); expect(await draw({ row })).toBe(VOICE);
  expect(await draw({ row, now }), 'the sentence went under the press').toBe(VOICE);
  expect(await draw({ row, now, presses: 1 }), 'a press on the dots took it').toBe(VOICE);
  await act(async () => root.render(null));
  expect(await draw({ row, now }), 'it stands there again').toBe(CALL);
  const later = heard(guess('g2', VOICE, ['a'], { reaction: felt('think', 1) }));
  expect(await open(2, later), 'the next morning').toBeNull();
  expect(await open(9, later), '"a few days", and it never came').toBe(VOICE);
});
it('another day changes it when they come back to it or press on, and never while it is read', async () => {
  const row = heard(guess('g2', VOICE, ['a']), guess('g1', CALL, ['b']));
  for (const day of [1, 2, 3]) expect(await open(day, row)).toBe(VOICE);
  at(4); expect(await draw({ row }), 'the day turned under them').toBe(VOICE);
  expect(await draw({ row, presses: 1 })).toBe(CALL);
  localStorage.clear(); for (const day of [1, 2, 3]) await open(day, row);
  at(4); await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); expect(await draw({ row })).toBe(CALL);
});
it('a glance at another window changes nothing; coming back on another day does', async () => {
  const row = heard(guess('g2', VOICE, ['a']), guess('g1', CALL, ['b'])), now = { [VOICE]: felt('think', 1) }; let seen: DocumentVisibilityState = 'visible';
  const look = vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => seen), turn = async (to: typeof seen) => { seen = to; await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); };
  at(1); await draw({ row }); await draw({ row, now });
  await turn('hidden'); await turn('visible'); expect(await draw({ row, now })).toBe(VOICE);
  at(2); expect(await draw({ row, now }), 'midnight, under their eyes').toBe(VOICE);
  await turn('hidden'); await turn('visible'); expect(await draw({ row, now })).toBe(CALL); look.mockRestore();
});
/* January 10 walked again (2026-12-30): one face pressed on a guess, and no dot under WAKA did anything after it. */
it('a guess with a face on it is the same one from one drawing to the next, until the face changes', async () => {
  const row = heard(guess('g2', VOICE, ['a']), guess('g1', CALL, ['b']));
  at(1); await draw({ row, now: { [VOICE]: felt('me', 1) } }); const first = drawn;
  expect(first?.reaction?.kind).toBe('me');
  await draw({ row, now: { [VOICE]: felt('me', 1) } }); expect(drawn).toBe(first);
  await draw({ row }); expect(drawn).not.toBe(first); expect(drawn?.reaction ?? null).toBeNull();
});
it('nobody hears one guess on more than three days: they take turns, of other saves than the last where they can, and are not said again', async () => {
  const row = heard(guess('g3', VOICE, ['a']), guess('g2', 'She kept the message, so the voice stayed.', ['a']), guess('g1', CALL, ['b']), guess('g0', STALL, ['c']));
  const days: Array<string | null> = [];
  for (let day = 1; day <= 14; day += 1) days.push(await open(day, row));
  expect(days.slice(0, 3)).toEqual([VOICE, VOICE, VOICE]);
  expect(days.slice(3, 6), 'another about the same save').toEqual([CALL, CALL, CALL]);
  for (const body of new Set(days.filter(Boolean))) expect(days.filter(said => said === body), body!).toHaveLength(3);
  expect(days.slice(12), 'an old one came round again').toEqual([null, null]);
});
it('three days of the calendar end it too, once there is another; alone it has three of being opened', async () => {
  const both = heard(guess('g2', VOICE, ['a']), guess('g1', CALL, ['b'])), alone = heard(guess('g2', VOICE, ['a']));
  await open(1, both); expect(await open(3, both)).toBe(VOICE); expect(await open(12, both)).toBe(CALL);
  localStorage.clear();
  for (const day of [1, 5, 12]) expect(await open(day, alone)).toBe(VOICE);
  expect(await open(13, alone), 'the old sentence a fourth time').toBeNull();
});
it('a new guess goes first at once, and keeps its own days', async () => {
  await open(1, heard(guess('g1', CALL, ['b'])));
  const newer = heard(guess('g2', VOICE, ['a']), guess('g1', CALL, ['b']));
  for (const day of [2, 3, 4]) expect(await open(day, newer)).toBe(VOICE);
  expect(await open(5, newer), 'the one that had a single day').toBe(CALL);
});
it('asks for something else only when nothing comes after it, and once a day', async () => {
  const both = heard(guess('g2', VOICE, ['a']), guess('g1', CALL, ['b'])), alone = heard(guess('g2', VOICE, ['a']));
  await open(1, both); expect(asksForAnother(ME, both)).toBe(false); expect(asksForAnother(ME, alone)).toBe(false);
  await open(2, alone); at(3); expect(asksForAnother(ME, both), 'there is one').toBe(false);
  expect(asksForAnother(ME, alone), 'tomorrow would be empty').toBe(true); expect(asksForAnother(ME, alone)).toBe(false);
  at(4); expect(asksForAnother(ME, { ...alone, others: undefined }), 'a server from before').toBe(false);
});
/* 도윤's second day opened on the very words WAKA had answered the first save with. */
it('the reply to yesterday\'s save is not the first thing said today, if anything else is true', async () => {
  const reply = { said: new Date(2026, 5, 1, 20).toISOString() };
  const both = heard(guess('g2', VOICE, ['a'], reply), guess('g1', CALL, ['b'])), alone = heard(guess('g2', VOICE, ['a'], reply));
  at(1, 20); expect(await draw({ row: both }), 'on the day it was said').toBe(VOICE);
  expect(await open(2, both)).toBe(CALL);
  localStorage.clear(); at(1, 20); await draw({ row: alone });
  at(2); expect(asksForAnother(ME, alone), 'nothing else was looked for').toBe(true);
  expect(await open(2, alone), 'with nothing else it still stands').toBe(VOICE);
});
