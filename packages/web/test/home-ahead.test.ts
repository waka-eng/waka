/** HOME ASKED FOR AHEAD (2026-12-28, `lib/home-ahead.ts`): the reading, the
 * first page of inspirations and the patterns, asked for while the session is
 * still being checked, reach the page once, only for the profile they were
 * asked for, and only while they are fresh; anything else is asked for as
 * before. So home opens on three requests in one trip and never on three more.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). Only the three requests (`lib/api/top-of-mind`,
 * `lib/api/inspirations`, `lib/api/signals`), so what is asked, and how often, can be counted. The hand-over and `lib/data`,
 * which home reads through, are real. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('../src/lib/api/top-of-mind', async (real) => ({ ...await real<object>(), fetchTopOfMind: vi.fn() }));
vi.mock('../src/lib/api/inspirations', async (real) => ({ ...await real<object>(), fetchInspirationPage: vi.fn() }));
vi.mock('../src/lib/api/signals', async (real) => ({ ...await real<object>(), fetchSignals: vi.fn() }));
import { fetchInspirationPage } from '../src/lib/api/inspirations';
import { fetchSignals } from '../src/lib/api/signals';
import { fetchTopOfMind } from '../src/lib/api/top-of-mind';
import { loadInspirations, loadSignals, loadTopOfMind } from '../src/lib/data';
import { readHomeAhead, takeAhead } from '../src/lib/home-ahead';

const reading = { id: 'ahead', entries: [] } as never, own = { id: 'own', entries: [] } as never, ask = vi.fn();
const page = (id: string) => ({ inspirations: [{ id, textPreview: id, text: id, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', attachments: [], visibility: 'private' }], total: 1 }) as never;
const homeReads = (profileId: string) => Promise.all([loadTopOfMind(profileId),
  loadInspirations(undefined, { scope: { accountId: 'a', profileId }, page: { limit: 50 } }), loadSignals(undefined, true, profileId)]);
beforeEach(() => {
  vi.useFakeTimers(); ask.mockReset().mockResolvedValue(own);
  vi.mocked(fetchTopOfMind).mockReset().mockResolvedValue(reading);
  vi.mocked(fetchInspirationPage).mockReset().mockImplementation(async (o) => page(o?.profile ? 'ahead' : 'own'));
  vi.mocked(fetchSignals).mockReset().mockResolvedValue([]);
});
afterEach(() => { vi.useRealTimers(); });

it('home opening asks for nothing that is already on its way, and its next look is its own', async () => {
  readHomeAhead('p-1');
  const [tom, field] = await homeReads('p-1');
  expect(tom?.id).toBe('ahead'); expect(field.inspirations.map((row) => row.id)).toEqual(['ahead']);
  for (const one of [fetchTopOfMind, fetchInspirationPage, fetchSignals]) expect(one).toHaveBeenCalledTimes(1);
  expect(fetchInspirationPage).toHaveBeenCalledWith({ profile: 'p-1', limit: 50, includeCategories: true });
  await homeReads('p-1');
  for (const one of [fetchTopOfMind, fetchInspirationPage, fetchSignals]) expect(one).toHaveBeenCalledTimes(2);
});
it('home itself asks in the words that find what is on its way', () => {
  const home = readFileSync(resolve(__dirname, '../src/pages/Home.tsx'), 'utf8');
  expect(home).toMatch(/loadSignals\(undefined, ?true, ?storageScope\?\.profileId\)/);
  expect(home).toMatch(/limit: ?HOME_FIRST_PAGE/);
});
it('nobody else is given what was asked for one profile, not even by its other parts', async () => {
  readHomeAhead('p-1');
  const [, field] = await homeReads('p-2');
  expect(field.inspirations.map((row) => row.id)).toEqual(['own']);
  for (const one of [fetchTopOfMind, fetchInspirationPage, fetchSignals]) expect(one).toHaveBeenCalledTimes(2);
});
it('the archive page, an older page and a list of another size are never the early one', async () => {
  readHomeAhead('p-1');
  await loadInspirations('p-1', { page: { limit: 50 } });
  await loadInspirations(undefined, { scope: { accountId: 'a', profileId: 'p-1' }, page: { limit: 50, cursor: 'c' } });
  expect(fetchInspirationPage).toHaveBeenCalledTimes(3);
});
it('is handed over once, then the page asks for itself', async () => {
  readHomeAhead('p-1'); expect(fetchTopOfMind).toHaveBeenCalledExactlyOnceWith({ profile: 'p-1' });
  expect(await takeAhead('reading', 'p-1', ask)).toBe(reading); expect(ask).not.toHaveBeenCalled();
  expect(await takeAhead('reading', 'p-1', ask)).toBe(own);
});
it('never reaches another profile, and is gone once refused', async () => {
  readHomeAhead('p-1');
  expect(await takeAhead('reading', 'p-2', ask)).toBe(own); expect(await takeAhead('reading', 'p-1', ask)).toBe(own);
  readHomeAhead('p-1'); expect(await takeAhead('reading', undefined, ask)).toBe(own);
});
it('is dropped when the page opens later', async () => {
  readHomeAhead('p-1'); vi.advanceTimersByTime(10_001);
  expect(await takeAhead('reading', 'p-1', ask)).toBe(own);
});
it('a failure is the page’s own ask, not an error on home', async () => {
  vi.mocked(fetchTopOfMind).mockRejectedValue(new Error('offline')); readHomeAhead('p-1');
  expect(await takeAhead('reading', 'p-1', ask)).toBe(own); expect(ask).toHaveBeenCalledOnce();
});
