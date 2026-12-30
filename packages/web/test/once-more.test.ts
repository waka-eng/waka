/** A READ THE HOST HAD NO PLACE FOR IS ASKED ONCE MORE (2026-12-30, `lib/api/once-more.ts`).
 * A person's page is not told "no" by a full house a second before there is room; and nothing
 * that could leave a line, and nothing our own server answered, is ever asked twice.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). The network (`fetch`), so that each request can be turned
 * away or answered and is counted, the `window` the transport tells of a 401, and the clock, so that
 * the wait is not waited for. The transport, the client and the list of reads are the real ones. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fetchCurrentViewer } from '../src/lib/api/auth';
import { ApiError, apiPath, getJson, postJson } from '../src/lib/api/http';
import { mayAskOnceMore, ONCE_MORE_MS, ONCE_MORE_UNEVEN_MS } from '../src/lib/api/once-more';

/* What AWS itself says of a function with no place free. */
const full = (status = 429) => new Response('{"Reason":"ConcurrentInvocationLimitExceeded","Type":"User","message":"Rate Exceeded."}', { status });
const ok = () => new Response('{"rows":[]}', { status: 200 });
const sent = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const read = (path: string, signal?: AbortSignal) => getJson(apiPath(path), 'not read', signal);
const ID = '00000000-0000-4000-8000-000000000001';
beforeEach(() => { vi.useFakeTimers(); sent.mockReset(); vi.stubGlobal('fetch', sent); vi.stubGlobal('window', { location: { href: 'https://waka.example/' }, dispatchEvent: vi.fn() }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it.each([429, 503])('turned away (%i), it waits and is answered, and the page never hears of it', async (status) => {
  sent.mockResolvedValueOnce(full(status)).mockResolvedValueOnce(ok());
  const page = read('/introductions');
  await vi.advanceTimersByTimeAsync(ONCE_MORE_MS - 1); expect(sent).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(ONCE_MORE_UNEVEN_MS + 1);
  await expect(page).resolves.toEqual({ rows: [] }); expect(sent).toHaveBeenCalledTimes(2);
});
it('once, and no more: a house still full is said to be', async () => {
  sent.mockImplementation(async () => full());
  const page = read('/inspirations?limit=50'), told = expect(page).rejects.toMatchObject({ status: 429, unsaid: true });
  await vi.advanceTimersByTimeAsync(120_000); await told; expect(sent).toHaveBeenCalledTimes(2);
});
it('what the document asked for is asked again too', async () => {
  window.__wakaAsked = { at: performance.now(), sent: { [apiPath('/groups')]: Promise.resolve(full()) } };
  sent.mockResolvedValueOnce(ok());
  const page = read('/groups'); await vi.advanceTimersByTimeAsync(ONCE_MORE_MS + ONCE_MORE_UNEVEN_MS);
  await expect(page).resolves.toEqual({ rows: [] }); expect(sent).toHaveBeenCalledTimes(1);
});
it('the 401 of the second answer is still a 401: signed out, and no error', async () => {
  sent.mockResolvedValueOnce(full()).mockResolvedValueOnce(new Response('{}', { status: 401 }));
  const who = fetchCurrentViewer(); await vi.advanceTimersByTimeAsync(ONCE_MORE_MS + ONCE_MORE_UNEVEN_MS); await expect(who).resolves.toBeNull();
});
it('a write is sent once, whatever is said', async () => {
  sent.mockImplementation(async () => full());
  const press = postJson(apiPath('/inspirations'), {}, 'not kept'), told = expect(press).rejects.toMatchObject({ status: 429 });
  await vi.advanceTimersByTimeAsync(120_000); await told; expect(sent).toHaveBeenCalledTimes(1);
});
/* The two that write down that they were read, and that home needs. */
const LEAVE_A_LINE = ['/top-of-mind?profile=a', '/signals?limit=200'];
it('home’s own two that leave a line: once more where our code never ran, and never a third time', async () => {
  for (const path of LEAVE_A_LINE) {
    sent.mockReset(); sent.mockResolvedValueOnce(full()).mockResolvedValueOnce(ok());
    const page = read(path); await vi.advanceTimersByTimeAsync(ONCE_MORE_MS - 1); expect(sent, path).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(ONCE_MORE_UNEVEN_MS + 1); await expect(page).resolves.toEqual({ rows: [] }); expect(sent, path).toHaveBeenCalledTimes(2);
    sent.mockReset(); sent.mockImplementation(async () => full());
    const told = expect(read(path)).rejects.toMatchObject({ status: 429, unsaid: true });
    await vi.advanceTimersByTimeAsync(120_000); await told; expect(sent, path).toHaveBeenCalledTimes(2);
  }
});
it('and asked once after anything that may have reached our code: a 503, our own 429, no answer at all', async () => {
  const ours = () => new Response('{"error":"Too many tries. Wait a little.","code":"slow_down"}', { status: 429 });
  for (const path of LEAVE_A_LINE) for (const answer of [() => full(503), () => new Response('', { status: 503 }), ours, () => new Response('', { status: 500 }), () => { throw new TypeError('no answer'); }]) {
    sent.mockReset(); sent.mockImplementation(async () => answer());
    const told = expect(read(path)).rejects.toBeInstanceOf(ApiError);
    await vi.advanceTimersByTimeAsync(120_000); await told; expect(sent, path).toHaveBeenCalledTimes(1);
  }
});
it('a press, the sign-up check, and what nobody looked at are asked once', async () => {
  for (const path of ['/auth/signup-admission?flow=password', `/signals/${ID}`, '/principles', '/claims', '/harvest', '/recall?q=a', '/export', `/groups/${ID}/pod`, `/inspirations/${ID}/anything-new`, '/inspirations/deleted']) {
    sent.mockReset(); sent.mockImplementation(async () => full());
    const told = expect(read(path)).rejects.toMatchObject({ status: 429 });
    await vi.advanceTimersByTimeAsync(120_000); await told; expect(sent, path).toHaveBeenCalledTimes(1);
  }
});
it('our own server’s "no" is an answer, and so is any other trouble', async () => {
  for (const answer of [() => new Response('{"error":"Too many tries. Wait a little.","code":"slow_down"}', { status: 429 }), () => new Response('{"error":"Not now"}', { status: 503 }), () => new Response('', { status: 500 }), () => new Response('', { status: 404 })]) {
    sent.mockReset(); sent.mockImplementation(async () => answer());
    const told = expect(read('/groups')).rejects.toMatchObject({ status: answer().status });
    await vi.advanceTimersByTimeAsync(120_000); await told; expect(sent).toHaveBeenCalledTimes(1);
  }
});
it('a search is asked once after a 503, which may have asked a model, and once more after a 429', async () => {
  for (const [status, times] of [[503, 1], [429, 2]] as const) {
    sent.mockReset(); sent.mockImplementation(async () => full(status));
    const told = expect(read('/inspirations?profile=a&q=tide')).rejects.toMatchObject({ status });
    await vi.advanceTimersByTimeAsync(120_000); await told; expect(sent, String(status)).toHaveBeenCalledTimes(times);
  }
});
it.each([false, true])('somebody else signs in while it waits: never asked as them (the press begun before: %s)', async (before) => {
  let answered = () => {};
  sent.mockImplementation(async (url) => url.includes('/auth/login') ? (await new Promise<void>((done) => { answered = done; }), ok()) : full());
  const press = () => postJson(apiPath('/auth/login'), {}, 'not in');
  const early = before ? press() : null, told = expect(read('/groups')).rejects.toMatchObject({ status: 429 });
  await vi.advanceTimersByTimeAsync(ONCE_MORE_MS / 2); const late = early ?? press(); await vi.advanceTimersByTimeAsync(0); answered(); await late;
  await vi.advanceTimersByTimeAsync(120_000); await told;
  expect(sent.mock.calls.filter(([url]) => url.includes('/groups'))).toHaveLength(1);
});
it('they went to another page while it waited: it is not asked again', async () => {
  sent.mockImplementation(async () => full());
  const away = new AbortController(), told = expect(read('/hunch', away.signal)).rejects.toMatchObject({ status: 0 });
  await vi.advanceTimersByTimeAsync(ONCE_MORE_MS / 2); away.abort(); await told;
  await vi.advanceTimersByTimeAsync(120_000); expect(sent).toHaveBeenCalledTimes(1);
});
it('the address decides, wherever the API stands', () => {
  expect(mayAskOnceMore(`https://api.example.test/api/inspirations/${ID}/reaction?profile=a`)).toBe(true);
  expect(mayAskOnceMore('/api/groups/join/AB12?locale=ko-KR')).toBe(true);
  expect(mayAskOnceMore('/api/groups/join', 'POST')).toBe(false);
  expect(mayAskOnceMore('/api/top-of-mind', 'POST')).toBe(false); expect(mayAskOnceMore('/api/top-of-mind/today')).toBe(false);
  expect(mayAskOnceMore('https://elsewhere.example/a?b=/api/groups')).toBe(false);
});
