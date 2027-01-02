/**
 * WHAT THIS MOCKS, AND WHY (gate G6): global `fetch` is stubbed so write
 * invalidation and session-epoch isolation triggered through `apiFetch` can be
 * verified deterministically without network traffic; `window` stands in for
 * the event target receiving `waka:session-check`. The real `read-cache.ts`
 * and `transport.ts` run.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bumpReadCacheEpoch, cachedRead, invalidateReadCache } from '../src/lib/api/read-cache';
import { apiFetch } from '../src/lib/api/transport';

beforeEach(() => {
  vi.useFakeTimers();
  invalidateReadCache();
  bumpReadCacheEpoch();
  vi.stubGlobal('window', {
    location: { href: 'https://waka.example/' },
    dispatchEvent: vi.fn(),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('opt-in short-TTL stale-while-revalidate read cache', () => {
  it('deduplicates concurrent cache-miss refreshes and isolates one waiter aborting', async () => {
    let resolveFetch!: (value: { ok: boolean }) => void;
    const fetcher = vi.fn(() => new Promise<{ ok: boolean }>((resolve) => { resolveFetch = resolve; }));

    const abortA = new AbortController();
    const a = cachedRead('admin:status', fetcher, { signal: abortA.signal });
    const b = cachedRead('admin:status', fetcher);
    abortA.abort(new DOMException('Caller A cancelled', 'AbortError'));

    await expect(a).rejects.toMatchObject({ name: 'AbortError' });
    resolveFetch({ ok: true });
    await expect(b).resolves.toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('serves fresh hits, revalidates stale hits in background, and invalidates on non-GET writes', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 2 })
      .mockResolvedValueOnce({ count: 3 });

    expect(await cachedRead('k', fetcher, { ttlMs: 1000 })).toEqual({ count: 1 });
    expect(await cachedRead('k', fetcher, { ttlMs: 1000 })).toEqual({ count: 1 });
    expect(fetcher).toHaveBeenCalledTimes(1);

    // Past TTL (1s) but within stale window (4s): returns stale immediately, refreshes in background.
    await vi.advanceTimersByTimeAsync(1500);
    expect(await cachedRead('k', fetcher, { ttlMs: 1000 })).toEqual({ count: 1 });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(await cachedRead('k', fetcher, { ttlMs: 1000 })).toEqual({ count: 2 });

    // Non-GET write through apiFetch clears cached reads.
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true })));
    await apiFetch('/api/inspirations', { method: 'POST', body: '{}' });
    expect(await cachedRead('k', fetcher, { ttlMs: 1000 })).toEqual({ count: 3 });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('does not populate a new session epoch from a refresh started before a session change', async () => {
    let resolveOld!: (value: { viewer: string }) => void;
    const oldFetch = vi.fn(() => new Promise<{ viewer: string }>((resolve) => { resolveOld = resolve; }));
    const before = cachedRead('status', oldFetch, { ttlMs: 10_000 });

    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true })));
    await apiFetch('/api/auth/login', { method: 'POST', body: '{}' });

    resolveOld({ viewer: 'old' });
    await expect(before).resolves.toEqual({ viewer: 'old' });

    const newFetch = vi.fn(async () => ({ viewer: 'new' }));
    await expect(cachedRead('status', newFetch, { ttlMs: 10_000 })).resolves.toEqual({ viewer: 'new' });
    expect(newFetch).toHaveBeenCalledTimes(1);
  });
});
