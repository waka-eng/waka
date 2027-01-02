/**
 * Lightweight, bounded stale-while-revalidate read cache for safe GET helpers.
 *
 * Invalidated whenever a non-GET request is issued or the browser session epoch
 * advances (`transport.ts`), so mutations and sign-in/sign-out changes never
 * surface stale data.
 */

const DEFAULT_READ_CACHE_TTL_MS = 15_000;
const STALE_MULTIPLIER = 4;
const MAX_READ_CACHE_ENTRIES = 64;

interface CacheEntry<T = unknown> {
  value: T;
  storedAt: number;
  epoch: number;
}

let epoch = 0;
const entries = new Map<string, CacheEntry>();
const pending = new Map<string, Promise<unknown>>();

export function invalidateReadCache(): void {
  entries.clear();
  pending.clear();
}

export function bumpReadCacheEpoch(): void {
  epoch += 1;
  entries.clear();
  pending.clear();
}

function writeEntry<T>(key: string, value: T, entryEpoch: number): void {
  if (entryEpoch !== epoch) return;
  if (entries.has(key)) entries.delete(key);
  entries.set(key, { value, storedAt: Date.now(), epoch: entryEpoch });
  while (entries.size > MAX_READ_CACHE_ENTRIES) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    entries.delete(oldest);
  }
}

function withCallerSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

function refreshEntry<T>(key: string, fetcher: () => Promise<T>, entryEpoch: number): Promise<T> {
  const existing = pending.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const run = Promise.resolve()
    .then(fetcher)
    .then((value) => {
      writeEntry(key, value, entryEpoch);
      return value;
    })
    .finally(() => {
      if (pending.get(key) === run) pending.delete(key);
    });
  pending.set(key, run);
  return run;
}

export interface CachedReadOptions {
  ttlMs?: number;
  signal?: AbortSignal;
}

export async function cachedRead<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: CachedReadOptions = {},
): Promise<T> {
  const ttlMs = options.ttlMs ?? DEFAULT_READ_CACHE_TTL_MS;
  const signal = options.signal;
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }
  const currentEpoch = epoch;
  const entryKey = `${currentEpoch}:${key}`;
  const hit = entries.get(entryKey) as CacheEntry<T> | undefined;
  const age = hit ? Date.now() - hit.storedAt : Number.POSITIVE_INFINITY;

  if (hit && hit.epoch === currentEpoch) {
    if (age < ttlMs) return hit.value;
    if (age < ttlMs * STALE_MULTIPLIER) {
      void refreshEntry(entryKey, fetcher, currentEpoch).catch(() => undefined);
      return hit.value;
    }
  }

  return withCallerSignal(refreshEntry(entryKey, fetcher, currentEpoch), signal);
}
