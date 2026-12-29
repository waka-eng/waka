// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY: `lib/api` transport and timers only. The real
 * hook and localStorage prove immutable intent, resumption and account guards. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, createInspiration, fetchInspiration, fetchInspirationSaveRequest, type ApiInspiration } from '../src/lib/api';
import { useAuthoredSave, type AuthoredSaveInput } from '../src/lib/use-authored-save';

vi.mock('../src/lib/api', async (original) => ({ ...await original<typeof import('../src/lib/api')>(),
  createInspiration: vi.fn(), fetchInspiration: vi.fn(), fetchInspirationSaveRequest: vi.fn(),
}));
const scope = { accountId: 'account-A', profileId: 'profile-A' };
const source: ApiInspiration = { id: 'source-A', profileId: scope.profileId, text: 'One thought', kind: 'note', source: 'app',
  createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z', attachments: [], reflections: [] };
const input: AuthoredSaveInput = { operation: 'inspiration', input: { text: source.text, visibility: 'private' } };
const resolved = vi.fn(), removed = vi.fn();
let host: HTMLDivElement, root: Root, latest: ReturnType<typeof useAuthoredSave>;
const records = () => Object.keys(localStorage).filter((key) => key.includes(':pendingSave:'));
const missing = () => new ApiError({ status: 404, code: 'save_not_found', message: 'No committed save found' });
function Probe({ owner = scope, operation = 'inspiration' as const, enabled = true }) {
  latest = useAuthoredSave({ scope: owner, operation, enabled,
    onResolved: resolved, onRemoved: removed });
  return <span>{latest.phase}</span>;
}
beforeEach(() => {
  vi.useFakeTimers(); vi.resetAllMocks(); localStorage.clear(); sessionStorage.clear();
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  vi.mocked(fetchInspirationSaveRequest).mockRejectedValue(missing());
  vi.mocked(createInspiration).mockResolvedValue(source);
  vi.mocked(fetchInspiration).mockResolvedValue(source);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });

it('durably owns the input before the first network check, then settles once', async () => {
  vi.mocked(fetchInspirationSaveRequest).mockImplementation(async () => {
    expect(records()).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(records()[0]!)!)).toMatchObject({ ...scope, input: input.input });
    throw missing();
  });
  await act(async () => root.render(<Probe />));
  await act(async () => { expect(latest.start(input)).toBe(true); expect(latest.start(input)).toBe(false); });
  expect(createInspiration).toHaveBeenCalledOnce();
  expect(vi.mocked(createInspiration).mock.calls[0]?.[1]).toMatchObject({ profile: scope.profileId, requestId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
  expect(resolved).toHaveBeenCalledOnce(); expect(records()).toHaveLength(0);
});

it('reuses immutable words, visibility and identity after a lost response', async () => {
  vi.mocked(createInspiration).mockRejectedValueOnce(new Error('Lost response')).mockResolvedValue(source);
  await act(async () => root.render(<Probe />));
  const mutable = structuredClone(input);
  await act(async () => { latest.start(mutable); });
  const first = vi.mocked(createInspiration).mock.calls[0]!;
  mutable.input.text = 'Later draft'; mutable.input.visibility = 'public';
  expect(records()).toHaveLength(1);
  await act(async () => { expect(latest.start(mutable)).toBe(false); await latest.retry(); });
  const second = vi.mocked(createInspiration).mock.calls[1]!;
  expect(second[0]).toEqual(first[0]);
  expect(second[1]?.requestId).toBe(first[1]?.requestId);
  expect(resolved).toHaveBeenCalledOnce();
});

/* A FAKE OF THE SERVER'S IDEMPOTENCY (inspiration-save-requests.ts): one row
   per request id; a committed id replays. `rows` is what was created. */
function server() {
  const rows = new Map<string, ApiInspiration>();
  vi.mocked(createInspiration).mockImplementation(async (_body, options) => {
    const id = options!.requestId!, prior = rows.get(id);
    if (prior) return { ...prior, saveRequest: { requestId: id, replayed: true } };
    const row = { ...source, id: `source-${rows.size + 1}` }; rows.set(id, row); return row;
  });
  return rows;
}
const ids = () => new Set(vi.mocked(createInspiration).mock.calls.map((call) => call[1]?.requestId));

it('an offline save does not jam the composer: coming back online re-sends it under the same id', async () => {
  const rows = server();
  vi.mocked(createInspiration).mockRejectedValueOnce(new ApiError({ status: 0, message: 'Failed to fetch' }));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  expect(latest.phase).toBe('uncertain'); expect(latest.pending).not.toBeNull();
  await act(async () => { window.dispatchEvent(new Event('online')); });
  expect(latest.pending).toBeNull(); expect(latest.phase).toBe('idle'); expect(latest.busy).toBe(false);
  expect(createInspiration).toHaveBeenCalledTimes(2); expect(ids().size).toBe(1); expect(rows.size).toBe(1);
  expect(resolved).toHaveBeenCalledOnce(); expect(records()).toHaveLength(0);
});

it('reload re-sends a pending save from disk under its original id and words: one inspiration', async () => {
  const rows = server();
  vi.mocked(createInspiration).mockImplementationOnce(async (body, options) => { // commits, but the response is lost
    rows.set(options!.requestId!, { ...source, id: 'source-1', text: body.text }); throw new Error('Lost response');
  });
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  const key = records()[0]!, first = vi.mocked(createInspiration).mock.calls[0]!;
  await act(async () => root.unmount()); root = createRoot(host);
  await act(async () => root.render(<Probe />));
  const second = vi.mocked(createInspiration).mock.calls[1]!;
  expect(second[0]).toEqual(first[0]); expect(second[1]?.requestId).toBe(first[1]?.requestId);
  expect(rows.size).toBe(1); expect(resolved).toHaveBeenCalledOnce();
  expect(resolved.mock.calls[0]?.[1].recovered).toBe(true); expect(resolved.mock.calls[0]?.[2]).toBe(false);
  expect(localStorage.getItem(key)).toBeNull(); expect(latest.pending).toBeNull(); expect(latest.busy).toBe(false);
});

const hide = (hidden: boolean) => Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });

it('online while hidden: the resend is owed, and happens when the tab is visible again', async () => {
  const rows = server();
  vi.mocked(createInspiration).mockRejectedValueOnce(new ApiError({ status: 0, message: 'Failed to fetch' }));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  hide(true);
  await act(async () => { window.dispatchEvent(new Event('online')); });
  expect(createInspiration).toHaveBeenCalledOnce(); expect(latest.pending).not.toBeNull();
  hide(false);
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(createInspiration).toHaveBeenCalledTimes(2); expect(ids().size).toBe(1); expect(rows.size).toBe(1);
  expect(latest.pending).toBeNull(); expect(latest.busy).toBe(false); expect(records()).toHaveLength(0);
});

it('online while a POST is stalled: once it times out, the owed resend happens', async () => {
  const rows = server();
  vi.mocked(createInspiration).mockImplementationOnce(() => new Promise(() => {}));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  await act(async () => { window.dispatchEvent(new Event('online')); });
  expect(createInspiration).toHaveBeenCalledOnce();
  await act(async () => vi.advanceTimersByTimeAsync(15_000));
  expect(createInspiration).toHaveBeenCalledTimes(2); expect(ids().size).toBe(1); expect(rows.size).toBe(1);
  expect(latest.pending).toBeNull(); expect(latest.busy).toBe(false); expect(records()).toHaveLength(0);
});

it('a page loaded in a background tab re-sends on its first visible moment', async () => {
  const rows = server();
  vi.mocked(createInspiration).mockRejectedValueOnce(new Error('Lost response'));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  await act(async () => root.unmount()); root = createRoot(host);
  hide(true);
  await act(async () => root.render(<Probe />));
  expect(createInspiration).toHaveBeenCalledOnce();
  hide(false);
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(createInspiration).toHaveBeenCalledTimes(2); expect(ids().size).toBe(1); expect(rows.size).toBe(1);
  expect(latest.pending).toBeNull(); expect(records()).toHaveLength(0);
});

function otherTab() {
  const tab: { save?: ReturnType<typeof useAuthoredSave> } = {};
  const where = document.createElement('div'); document.body.append(where); const at = createRoot(where);
  function ProbeB() { tab.save = useAuthoredSave({ scope, operation: 'inspiration', onResolved: resolved, onRemoved: removed }); return null; }
  return { tab, open: () => act(async () => at.render(<ProbeB />)), close: async () => { await act(async () => at.unmount()); where.remove(); } };
}

it('two tabs + online: only the tab that created the save re-POSTs it', async () => {
  const rows = server();
  vi.mocked(createInspiration).mockRejectedValueOnce(new ApiError({ status: 0, message: 'Failed to fetch' }));
  const b = otherTab();
  try {
    await b.open(); // B mounted first: its snapshot of this tab's own ids is empty
    await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
    await act(async () => { window.dispatchEvent(new StorageEvent('storage', { key: null })); }); // B adopts the journal, reading only
    expect(b.tab.save?.pending).not.toBeNull(); expect(createInspiration).toHaveBeenCalledOnce();
    vi.mocked(fetchInspirationSaveRequest).mockImplementation(async (id) => {
      const row = rows.get(id); if (!row) throw missing();
      return { requestId: id, operation: 'inspiration', inspirationId: row.id, reflectionId: null, processing: { id: 'r', profileId: scope.profileId, inspirationId: row.id, materialRevision: '1', jobId: 'j', requestVersion: '1' }, createdAt: row.createdAt };
    });
    vi.mocked(fetchInspiration).mockImplementation(async (id) => [...rows.values()].find((row) => row.id === id)!);
    await act(async () => { window.dispatchEvent(new Event('online')); });
    expect(createInspiration).toHaveBeenCalledTimes(2); expect(ids().size).toBe(1); expect(rows.size).toBe(1);
    expect(latest.pending).toBeNull();
  } finally { await b.close(); }
});

it("a different tab loading never re-POSTs a journal it did not create", async () => {
  vi.mocked(createInspiration).mockRejectedValueOnce(new Error('Lost response'));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  await act(async () => root.unmount()); root = createRoot(host);
  sessionStorage.clear(); // a new tab: its own sessionStorage
  await act(async () => root.render(<Probe />));
  await act(async () => { window.dispatchEvent(new Event('online')); });
  expect(createInspiration).toHaveBeenCalledOnce(); expect(latest.phase).toBe('uncertain'); expect(records()).toHaveLength(1);
});

it("the owner's success refresh never POSTs another tab's journal", async () => {
  let finish!: (value: ApiInspiration) => void;
  vi.mocked(createInspiration).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  const mine = JSON.parse(localStorage.getItem(records()[0]!)!), theirs = { ...mine, requestId: crypto.randomUUID(), createdAt: mine.createdAt + 1 };
  localStorage.setItem(records()[0]!.replace(mine.requestId, theirs.requestId), JSON.stringify(theirs)); // another tab's journal
  await act(async () => { window.dispatchEvent(new Event('online')); }); // owed while A's POST is in flight
  await act(async () => { finish(source); });
  expect(createInspiration).toHaveBeenCalledOnce(); expect(ids()).toEqual(new Set([mine.requestId]));
  expect(latest.pending?.requestId).toBe(theirs.requestId); expect(latest.busy).toBe(false);
});

it('an enabled flip while a POST is in flight never sends a second POST', async () => {
  vi.mocked(createInspiration).mockImplementationOnce(() => new Promise(() => {}));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  await act(async () => { window.dispatchEvent(new Event('online')); }); // owed while the POST is in flight
  await act(async () => root.render(<Probe enabled={false} />));
  await act(async () => root.render(<Probe enabled />));
  await act(async () => vi.advanceTimersByTimeAsync(20_000));
  expect(createInspiration).toHaveBeenCalledOnce(); expect(records()).toHaveLength(1); expect(latest.busy).toBe(false);
});

it('only the first mount re-sends; a later effect re-run only reads', async () => {
  vi.mocked(createInspiration).mockRejectedValueOnce(new Error('Lost response'));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  expect(latest.phase).toBe('uncertain');
  await act(async () => root.render(<Probe enabled={false} />));
  await act(async () => root.render(<Probe enabled />));
  expect(createInspiration).toHaveBeenCalledOnce(); expect(latest.phase).toBe('uncertain');
});

it('a first mount whose resend was cut off before its POST still owes it to the re-run', async () => {
  vi.mocked(createInspiration).mockRejectedValueOnce(new Error('Lost response'));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  await act(async () => root.unmount()); root = createRoot(host);
  let answer!: () => void;
  vi.mocked(fetchInspirationSaveRequest).mockImplementationOnce(() => new Promise((_, reject) => { answer = () => reject(missing()); }));
  await act(async () => root.render(<Probe />)); // load: resend starts with its status read
  await act(async () => root.render(<Probe enabled={false} />)); // re-run before any POST (e.g. StrictMode)
  await act(async () => root.render(<Probe enabled />));
  await act(async () => { answer(); });
  expect(createInspiration).toHaveBeenCalledTimes(2); expect(ids().size).toBe(1);
  expect(latest.pending).toBeNull(); expect(records()).toHaveLength(0);
});

it('focus still only reads a pending save; it does not re-send', async () => {
  vi.mocked(createInspiration).mockRejectedValue(new Error('Lost response'));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(createInspiration).toHaveBeenCalledOnce(); expect(latest.phase).toBe('uncertain'); expect(records()).toHaveLength(1);
});

it('recovers a committed save by reading its current item, without another POST', async () => {
  vi.mocked(createInspiration).mockRejectedValue(new Error('Lost response'));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  const requestId = latest.pending!.requestId;
  vi.mocked(fetchInspirationSaveRequest).mockResolvedValue({ requestId, operation: 'inspiration', inspirationId: source.id, reflectionId: null,
    processing: { id: 'receipt', profileId: scope.profileId, inspirationId: source.id, materialRevision: '1', jobId: 'job', requestVersion: '1' }, createdAt: source.createdAt });
  await act(async () => root.unmount()); root = createRoot(host);
  await act(async () => root.render(<Probe />));
  expect(fetchInspiration).toHaveBeenCalledWith(source.id, { profile: scope.profileId }, expect.any(AbortSignal));
  expect(createInspiration).toHaveBeenCalledOnce(); expect(resolved).toHaveBeenCalledOnce();
  expect(resolved.mock.calls[0]?.[2]).toBe(false);
  expect(records()).toHaveLength(0);
});

/* REPLACES "cannot send before durable storage succeeds": it kept a full phone
   from saving anything at all, with the server right there (2026-12-29). The
   reason it was written holds: every try goes under one id. */
it('a phone that keeps nothing still sends, under one id for every try, and the page goes on sending it', async () => {
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage unavailable'); });
  try {
    vi.mocked(createInspiration).mockRejectedValueOnce(new ApiError({ status: 0, message: 'network unreachable' })).mockRejectedValueOnce(new Error('Lost response')).mockResolvedValue(source);
    await act(async () => root.render(<Probe />));
    expect(latest.phase).toBe('idle');
    await act(async () => { expect(latest.start(input)).toBe(true); });
    expect(latest.phase).toBe('uncertain'); expect(latest.waitsHere).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(4_100); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10_100); });
    const ids = vi.mocked(createInspiration).mock.calls.map(call => call[1]!.requestId);
    expect(ids).toHaveLength(3); expect(new Set(ids).size).toBe(1);
    expect(resolved).toHaveBeenCalledOnce(); expect(latest.phase).toBe('idle');
    await act(async () => { await vi.advanceTimersByTimeAsync(200_000); });
    expect(createInspiration).toHaveBeenCalledTimes(3);
  } finally { write.mockRestore(); }
});

it('retains the journal if matching-draft cleanup fails after a successful save', async () => {
  resolved.mockImplementation(() => { throw new Error('Could not clear matching draft'); });
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  expect(records()).toHaveLength(1); expect(latest.phase).toBe('uncertain');
  resolved.mockImplementation(() => {});
  await act(async () => { await latest.retry(); });
  expect(createInspiration).toHaveBeenCalledOnce(); expect(records()).toHaveLength(0);
});

it('stops at a bounded timeout and ignores a later response from the old account', async () => {
  let finish!: (value: ApiInspiration) => void;
  vi.mocked(createInspiration).mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  await act(async () => vi.advanceTimersByTimeAsync(15_000));
  expect(latest.phase).toBe('uncertain'); expect(records()).toHaveLength(1);
  await act(async () => root.render(<Probe owner={{ accountId: 'account-B', profileId: 'profile-B' }} />));
  await act(async () => finish(source));
  expect(latest.pending).toBeNull(); expect(resolved).not.toHaveBeenCalled(); expect(records()).toHaveLength(1);
});

it('does not resend into an older server that cannot honor save identities', async () => {
  vi.mocked(fetchInspirationSaveRequest).mockRejectedValue(new ApiError({ status: 404, message: 'Not Found' }));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  expect(latest.phase).toBe('unsupported'); expect(createInspiration).not.toHaveBeenCalled(); expect(records()).toHaveLength(1);
});

it('removes a deleted intent without recreating its words', async () => {
  vi.mocked(createInspiration).mockRejectedValue(new Error('Lost response'));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  vi.mocked(fetchInspirationSaveRequest).mockRejectedValue(new ApiError({ status: 410, code: 'saved_item_removed', message: 'Removed' }));
  await act(async () => { await latest.retry(); });
  expect(removed).toHaveBeenCalledOnce(); expect(resolved).not.toHaveBeenCalled(); expect(createInspiration).toHaveBeenCalledOnce();
  expect(records()).toHaveLength(0); expect(latest.phase).toBe('removed');
});

/* THE REFLECTION SUITE IS GONE, WITH THE OPERATION IT EXERCISED
   (2026-10-10). It asserted that a journalled answer POSTed exactly the words
   given and that the resolution carried the CURRENT answers — including one
   written on another device while this save was in flight. `useAuthoredSave`
   has one operation now; `components/ReflectionFlow.tsx`, its only caller,
   is folded into the claim queue's correction field.
   WHAT PROTECTED THE SAME INVARIANT IS STILL HERE, on the inspiration path:
   the suites above assert that the POST carries the immutable intent's own
   words, that a lost response is observed with a GET rather than re-POSTed,
   and that resolution reads the server's current row rather than the one this
   device remembers. Those were always the properties under test; the
   reflection operation was a second shape of the same protocol. */

it('allows editing only after a confirmed validation rejection, never after an ambiguous response', async () => {
  vi.mocked(createInspiration).mockRejectedValueOnce(new ApiError({ status: 400, message: 'Invalid inspiration', fieldErrors: { text: ['Inspiration text is too long'] } }));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  const original = latest.pending!.requestId;
  /* REPLACES the server's sentence carried to the screen: it was English under Korean (2026-12-29). */
  expect(latest.phase).toBe('rejected'); expect(JSON.stringify(latest.pending)).not.toContain('too long');
  await act(async () => { latest.editRejected(); });
  expect(records()).toHaveLength(0);
  vi.mocked(createInspiration).mockRejectedValue(new Error('Ambiguous response'));
  await act(async () => { latest.start(input); });
  expect(latest.pending?.requestId).not.toBe(original);
  const pending = latest.pending!.requestId;
  await act(async () => { latest.editRejected(); });
  expect(latest.pending?.requestId).toBe(pending); expect(records()).toHaveLength(1);
});

it('does not submit corrupt pending data; an explicit reset retains uninterpreted recovery bytes', async () => {
  vi.mocked(createInspiration).mockRejectedValue(new Error('Ambiguous response'));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  const key = records()[0]!, value = JSON.parse(localStorage.getItem(key)!);
  value.input.text = 'Damaged payload';
  localStorage.setItem(key, JSON.stringify(value));
  await act(async () => root.unmount()); root = createRoot(host);
  await act(async () => root.render(<Probe />));
  expect(latest.phase).toBe('invalid'); expect(createInspiration).toHaveBeenCalledOnce();
  await act(async () => { latest.resetInvalid(); });
  expect(records()).toHaveLength(0);
  const backup = Object.keys(localStorage).find((item) => item.includes(':unrecoveredSave:'))!;
  expect(localStorage.getItem(backup)).toContain('Damaged payload');
});

it('ignores an old timed-out response after a same-account retry has settled', async () => {
  let first!: (value: ApiInspiration) => void;
  vi.mocked(createInspiration).mockImplementationOnce(() => new Promise((resolve) => { first = resolve; })).mockResolvedValue(source);
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  await act(async () => vi.advanceTimersByTimeAsync(15_000));
  await act(async () => { await latest.retry(); });
  await act(async () => first({ ...source, id: 'an-old-response' }));
  expect(resolved).toHaveBeenCalledOnce(); expect(resolved.mock.calls[0]?.[1].inspiration.id).toBe(source.id);
  expect(records()).toHaveLength(0);
});

it('keeps in-flight saves bound to their agent through a same-account switch and return', async () => {
  let finish!: (value: ApiInspiration) => void;
  vi.mocked(createInspiration).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.start(input); });
  const requestId = latest.pending!.requestId;
  const another = { ...scope, profileId: 'another-agent' };
  const second = { ...source, id: 'source-B', profileId: another.profileId, text: 'Another agent capture' };
  await act(async () => root.render(<Probe owner={another} />));
  expect(latest.pending).toBeNull();
  await act(async () => finish(source));
  expect(resolved).not.toHaveBeenCalled(); expect(records()).toHaveLength(1);
  vi.mocked(createInspiration).mockResolvedValueOnce(second);
  await act(async () => { latest.start({operation:'inspiration',input:{text:second.text}}); });
  expect(resolved).toHaveBeenCalledOnce();
  expect(vi.mocked(createInspiration).mock.calls[1]?.[1]).toMatchObject({profile:another.profileId});
  vi.mocked(fetchInspirationSaveRequest).mockResolvedValue({requestId,operation:'inspiration',inspirationId:source.id,reflectionId:null,
    processing:{id:'receipt',profileId:scope.profileId,inspirationId:source.id,materialRevision:'1',jobId:'job',requestVersion:'1'},createdAt:source.createdAt});
  await act(async () => root.render(<Probe />));
  expect(resolved).toHaveBeenCalledTimes(2);
  expect(resolved.mock.calls[1]?.[1].inspiration.profileId).toBe(scope.profileId);
  expect(createInspiration).toHaveBeenCalledTimes(2); expect(records()).toHaveLength(0);
});

it('bounds stalled draft cleanup and rejects its late result after a successful retry', async () => {
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  const adopted:string[]=[];
  resolved.mockImplementationOnce(async(_intent,_result,_pressed,assertCurrent:()=>void)=>{
    await gate;assertCurrent();adopted.push('old');
  });
  await act(async()=>root.render(<Probe/>));await act(async()=>{latest.start(input);});
  expect(latest.busy).toBe(true);expect(records()).toHaveLength(1);
  await act(async()=>vi.advanceTimersByTimeAsync(15_000));
  expect(latest.busy).toBe(false);expect(latest.phase).toBe('uncertain');expect(records()).toHaveLength(1);
  resolved.mockImplementation(()=>{adopted.push('retry');});
  await act(async()=>latest.retry());await act(async()=>release());
  expect(adopted).toEqual(['retry']);expect(records()).toHaveLength(0);expect(createInspiration).toHaveBeenCalledOnce();
});

/* THE WORDS LEAVE AT THE PRESS (2026-12-28). Every save asked the server
   whether its brand new request was already there, and waited, before a word
   was sent. What that question proves is asked while the words are written. */
it('sends the words at the press, with nothing asked first, once the server is known to honor identities', async () => {
  vi.mocked(fetchInspirationSaveRequest).mockRejectedValue(new ApiError({ status: 404, code: 'save_not_found', message: 'Not found' }));
  vi.mocked(createInspiration).mockReturnValue(new Promise(() => undefined));
  await act(async () => root.render(<Probe />));
  await act(async () => { latest.prepare(); }); await act(async () => { latest.prepare(); });
  expect(fetchInspirationSaveRequest).toHaveBeenCalledOnce();
  vi.mocked(fetchInspirationSaveRequest).mockClear();
  await act(async () => { latest.start(input); });
  expect(createInspiration).toHaveBeenCalledOnce(); expect(fetchInspirationSaveRequest).not.toHaveBeenCalled();
});

it('still looks before a second send of the same request, however well the server is known', async () => {
  vi.mocked(fetchInspirationSaveRequest).mockRejectedValue(new ApiError({ status: 404, code: 'save_not_found', message: 'Not found' }));
  vi.mocked(createInspiration).mockRejectedValue(new Error('Lost response'));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.prepare(); });
  await act(async () => { latest.start(input); });
  vi.mocked(fetchInspirationSaveRequest).mockClear();
  await act(async () => { await latest.retry(); });
  expect(fetchInspirationSaveRequest).toHaveBeenCalledOnce();
  expect(vi.mocked(fetchInspirationSaveRequest).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(createInspiration).mock.invocationCallOrder[1]!);
});

it('an older server learned of ahead still gets no words', async () => {
  vi.mocked(fetchInspirationSaveRequest).mockRejectedValue(new ApiError({ status: 404, message: 'Not Found' }));
  await act(async () => root.render(<Probe />)); await act(async () => { latest.prepare(); });
  await act(async () => { latest.start(input); });
  expect(latest.phase).toBe('unsupported'); expect(createInspiration).not.toHaveBeenCalled();
});
