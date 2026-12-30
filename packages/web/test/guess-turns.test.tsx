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
import { useGuess } from '../src/lib/guess-turns';
import type { LineReaction, LineReactionKind } from '../src/lib/line-reactions';

const ME = '00000000-0000-4000-8000-000000000001';
const CALL = 'A call you ask about twice is one to write down.', VOICE = 'A voice goes first, so you hurry to keep it.', STALL = 'You wait at the stall that is slowest.';
const guess = (id: string, body: string, saves: string[], more: Partial<ApiHunch> = {}): ApiHunch => ({ id, body, inspirationIds: saves, status: 'pending', ...more });
const heard = (first: ApiHunch, ...others: ApiHunch[]): ApiHunch => ({ ...first, newest: first.id, others });
const felt = (kind: LineReactionKind, day: number): LineReaction => ({ kind, at: new Date(2026, 5, day, 9).toISOString(), days: [] });

let host: HTMLDivElement, root: Root, said: string | null;
function Home({ row, away = false, now = {} }: { row: ApiHunch | null; away?: boolean; now?: Record<string, LineReaction> }) {
  said = useGuess(row, { scope: ME, away, busy: false, refused: [], feltAt: one => now[one.body] ?? one.reaction ?? null })?.body ?? null;
  return null;
}
const at = (day: number, hour = 8) => vi.setSystemTime(new Date(2026, 5, day, hour));
const draw = async (props: Parameters<typeof Home>[0]) => { await act(async () => root.render(<Home {...props} />)); await act(async () => { await vi.advanceTimersByTimeAsync(3_000); }); return said; };
const open = async (day: number, row: ApiHunch | null) => { at(day); await act(async () => root.render(null)); return draw({ row }); };
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); vi.useFakeTimers(); host = document.createElement('div'); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); vi.useRealTimers(); });

it('a guess they are thinking over gives its place when home is come back to, never under the press, and comes back after its days', async () => {
  const row = heard(guess('g2', VOICE, ['a']), guess('g1', CALL, ['b'])), now = { [VOICE]: felt('think', 1) };
  at(1); expect(await draw({ row })).toBe(VOICE);
  expect(await draw({ row, now }), 'the sentence went under the press').toBe(VOICE);
  await draw({ row, now, away: true });
  expect(await draw({ row, now }), 'it stands there again').toBe(CALL);
  const later = heard(guess('g2', VOICE, ['a'], { reaction: felt('think', 1) }));
  expect(await open(2, later), 'the next morning').toBeNull();
  expect(await open(9, later), '"a few days", and it never came').toBe(VOICE);
});
