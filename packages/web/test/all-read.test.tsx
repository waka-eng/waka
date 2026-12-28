// @vitest-environment jsdom
/**
 * ALL OF IT WAS READ (2026-12-29; docs/generation.md, "A new thought from old
 * inspirations").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, so what is sent can be read and made to
 * fail; the route has its own test on a real database. The hook and the rule are the
 * real ones, the clock is vitest's, and the storage is jsdom's own.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useAllRead } from '../src/lib/all-read';
import type { Entry } from '../src/lib/data';
import { homeLines } from '../src/lib/home-lines';
import { LINE_MET_MS } from '../src/lib/line-met';

const row = (body: string, over: Partial<Entry> = {}) => ({ id: body, type: 'pattern', body, citedSignals: [], pinned: false, sortOrder: 0, ...over } as unknown as Entry);
const readings = (...bodies: string[]) => (body: string) => bodies.includes(body) ? '2026-12-01' : null;

it('is all read only when nothing of this reading that can stand first is unread, and none is pinned', () => {
  const two = [row('You keep the last hour for yourself.'), row('You mend before you buy.', { sortOrder: 1 })];
  expect(homeLines(two, readings(two[0]!.body)).allRead).toBe(false);
  expect(homeLines(two, readings(two[0]!.body, two[1]!.body)).allRead).toBe(true);
  expect(homeLines([{ ...two[0]!, pinned: true } as Entry, two[1]!], readings(two[0]!.body, two[1]!.body)).allRead).toBe(false);
  /* Nobody's marks are read, or nothing is stated: never said. */
  expect(homeLines(two).allRead).not.toBe(true);
  expect(homeLines([]).allRead).not.toBe(true);
  expect(homeLines(null).allRead).not.toBe(true);
});

function Home({ scope = 'p1' as string | null, reading = 'r1' as string | null, all = true, day = '2026-12-02' }) { useAllRead(scope, reading, all, day); return null; }
let host: HTMLDivElement, root: Root, sent: ReturnType<typeof vi.fn>;
const show = (props: Parameters<typeof Home>[0] = {}) => act(async () => root.render(<Home {...props} />));
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); vi.useFakeTimers();
  sent = vi.fn(async () => new Response('{"asked":true}', { status: 200, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', sent);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('says so once a day, after home has stood there a moment, with when their next day begins and no words', async () => {
  await show();
  await pass(LINE_MET_MS - 1);
  expect(sent).not.toHaveBeenCalled();
  await pass(1);
  expect(sent).toHaveBeenCalledOnce();
  const [url, init] = sent.mock.calls[0] as [string, RequestInit], body = JSON.parse(init.body as string);
  expect(String(url)).toMatch(/\/top-of-mind\/all-read$/);
  expect(Object.keys(body).sort()).toEqual(['readingId', 'tomorrow']);
  const next = new Date(body.tomorrow);
  expect([next.getHours(), next.getMinutes(), next > new Date(), next.getTime() - Date.now() <= 25 * 3_600_000]).toEqual([0, 0, true, true]);
  await show({ all: false }); await show(); await pass(LINE_MET_MS * 2);
  expect(sent).toHaveBeenCalledOnce();
  await show({ day: '2026-12-03' }); await pass(LINE_MET_MS);
  expect(sent).toHaveBeenCalledTimes(2);
});

it('says nothing when something is unread, with no reading, or where the server did not ask', async () => {
  await show({ all: false }); await pass(LINE_MET_MS * 2);
  await show({ reading: null }); await pass(LINE_MET_MS * 2);
  await show({ scope: null }); await pass(LINE_MET_MS * 2);
  expect(sent).not.toHaveBeenCalled();
  /* Home gives a scope only while the reading carries the flag, on their own home. */
  const home = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/pages/Home.tsx'), 'utf8');
  expect(home).toMatch(/useAllRead\(offline \|\| standingAsAgent \|\| leadAway \|\| !topOfMind\?\.allReadReports \? null/);
});
