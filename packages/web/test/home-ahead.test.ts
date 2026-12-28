/** HOME ASKED FOR AHEAD (2026-12-28, `lib/home-ahead.ts`): the reading asked
 * for while the session is still being checked reaches the page once, only for
 * the profile it was asked for, and only while it is fresh; anything else is
 * asked for as before.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). Only `fetchTopOfMind` in `lib/api/top-of-mind`,
 * the one request, so what is asked, and how often, can be counted. The hand-over is real. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('../src/lib/api/top-of-mind', () => ({ fetchTopOfMind: vi.fn() }));
import { fetchTopOfMind } from '../src/lib/api/top-of-mind';
import { readHomeAhead, takeHomeReading } from '../src/lib/home-ahead';

const reading = { id: 'ahead' } as never, own = { id: 'own' } as never, ask = vi.fn();
beforeEach(() => { vi.useFakeTimers(); ask.mockReset().mockResolvedValue(own); vi.mocked(fetchTopOfMind).mockReset().mockResolvedValue(reading); });
afterEach(() => { vi.useRealTimers(); });

it('is handed over once, then the page asks for itself', async () => {
  readHomeAhead('p-1'); expect(fetchTopOfMind).toHaveBeenCalledExactlyOnceWith({ profile: 'p-1' });
  expect(await takeHomeReading('p-1', ask)).toBe(reading); expect(ask).not.toHaveBeenCalled();
  expect(await takeHomeReading('p-1', ask)).toBe(own);
});
it('never reaches another profile, and is gone once refused', async () => {
  readHomeAhead('p-1');
  expect(await takeHomeReading('p-2', ask)).toBe(own); expect(await takeHomeReading('p-1', ask)).toBe(own);
  readHomeAhead('p-1'); expect(await takeHomeReading(undefined, ask)).toBe(own);
});
it('is dropped when the page opens later', async () => {
  readHomeAhead('p-1'); vi.advanceTimersByTime(10_001);
  expect(await takeHomeReading('p-1', ask)).toBe(own);
});
it('a failure is the page’s own ask, not an error on home', async () => {
  vi.mocked(fetchTopOfMind).mockRejectedValue(new Error('offline')); readHomeAhead('p-1');
  expect(await takeHomeReading('p-1', ask)).toBe(own); expect(ask).toHaveBeenCalledOnce();
});
