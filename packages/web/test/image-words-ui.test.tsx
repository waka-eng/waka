// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/attachments`'s three words
 * calls — the seam `useImageWords` reads through — so each status and the
 * revision conflict can be chosen. Nothing else. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/lib/api/attachments', async original => ({ ...await original<typeof import('../src/lib/api/attachments')>(),
  fetchImageWords: vi.fn(), correctImageWords: vi.fn(), retryImageWords: vi.fn() }));
import { correctImageWords, fetchImageWords, retryImageWords, type ApiImageWords } from '../src/lib/api/attachments';
import { ApiError } from '../src/lib/api/http';
import { ReadWordsQuote } from '../src/components/ImageWords';
import { useImageWords } from '../src/lib/use-image-words';

const row = (over: Partial<ApiImageWords>): ApiImageWords => ({ attachmentId: 'a', inspirationId: 'i', profileId: 'p', status: 'ready',
  text: 'Nobody feels ready.', read: 'Nobody feels ready.', correction: null, revision: 'r1', correctedAt: null, canEdit: true, canRetry: false, retryAfter: null, ...over });
let host: HTMLDivElement, root: Root;
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.clearAllMocks(); vi.useRealTimers(); });
/* A PICTURE'S WORDS ARE FOR WAKA (founder, 2026-12-30): no page draws them, so what
   the hook does is asked of the hook, and the row that is left is a recording's. */
let hook: ReturnType<typeof useImageWords>;
type Inline = Parameters<typeof useImageWords>[1];
function Probe({ inline }: { inline?: Inline }) { hook = useImageWords('a', inline); return <output>{hook.words?.text ?? ''}</output>; }
const probe = (inline?: Inline) => act(async () => root.render(<Probe inline={inline} />));
const says = () => host.querySelector('output')?.textContent;
const press = (name: string) => act(async () => [...host.querySelectorAll('button')].find(b => b.textContent === name)!.click());
const type = (value: string) => act(async () => { const field = host.querySelector('textarea')!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, value); field.dispatchEvent(new Event('input', { bubbles: true })); });
const heard = (over: Partial<Parameters<typeof ReadWordsQuote>[0]> = {}) =>
  act(async () => root.render(<ReadWordsQuote words={{ status: 'ready', text: 'Nobody feels ready.' }} locale="en-US" disabled={false} {...over} />));
const unfold = () => act(async () => host.querySelector<HTMLButtonElement>('.waka-note-read-label[aria-expanded="false"]')!.click());

it('folds a recording’s words behind one row, and sends a corrected line', async () => {
  const onFix = vi.fn(async () => 'saved' as const);
  await heard({ onFix });
  expect(host.querySelector('.waka-note-read-text')).toBeNull();
  await unfold();
  expect(host.querySelector('.waka-note-read-text')?.textContent).toBe('Nobody feels ready.');
  await press('Edit'); await type('Nobody feels ready, ever.'); await press('Save');
  expect(onFix).toHaveBeenCalledWith('Nobody feels ready, ever.');
  expect(host.querySelector('textarea')).toBeNull();
});

it('keeps the typed line and says so plainly when the words changed meanwhile', async () => {
  await heard({ onFix: async () => 'changed' }); await unfold();
  await press('Edit'); await type('My line'); await press('Save');
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('These words changed while you were editing.');
  expect(host.querySelector('textarea')?.value, 'the typed line was lost').toBe('My line');
});

it('offers no Fix where the words may not be edited, and draws nothing where none were heard', async () => {
  await heard(); await unfold();
  expect([...host.querySelectorAll('button')].map(b => b.textContent)).not.toContain('Edit');
  for (const status of ['unreadable', 'failed', 'retrying', 'unknown'] as const) {
    await heard({ words: { status } });
    expect(host.textContent, status).toBe('');
  }
});

it('on a stale revision, reads the words again (hook)', async () => {
  vi.mocked(fetchImageWords).mockResolvedValueOnce(row({})).mockResolvedValueOnce(row({ text: 'Changed elsewhere.', revision: 'r9' }));
  vi.mocked(correctImageWords).mockRejectedValue(new ApiError({ status: 409, code: 'words_changed', message: 'changed' }));
  await probe();
  await act(async () => { expect(await hook.fix('My line')).toBe('changed'); });
  expect(correctImageWords).toHaveBeenCalledWith('a', { revision: 'r1', correction: 'My line' });
  expect(fetchImageWords).toHaveBeenCalledTimes(2);
  expect(says()).toBe('Changed elsewhere.');
});

it('follows a queued read until it lands (hook)', async () => {
  vi.useFakeTimers();
  vi.mocked(fetchImageWords).mockResolvedValueOnce(row({ status: 'retrying', text: null, read: null, canRetry: false, retryAfter: null }))
    .mockResolvedValue(row({}));
  await probe();
  await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
  expect(says()).toBe('Nobody feels ready.');
});

/* CODE REVIEW, 2026-11-08: the asking must end when asking cannot help. */
it('stops asking on a permanent refusal (hook)', async () => {
  vi.useFakeTimers();
  vi.mocked(fetchImageWords).mockRejectedValue(new ApiError({ status: 404, code: 'not_found', message: 'Not found' }));
  await probe();
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(fetchImageWords, 'a 404 was asked about again').toHaveBeenCalledTimes(1);
});

it('keeps asking through a timeout or a rate limit (hook)', async () => {
  vi.useFakeTimers();
  vi.mocked(fetchImageWords).mockRejectedValueOnce(new ApiError({ status: 429, code: 'rate_limited', message: 'Slow down' })).mockResolvedValue(row({}));
  await probe();
  await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
  expect(vi.mocked(fetchImageWords).mock.calls.length).toBe(2);
  expect(says()).toBe('Nobody feels ready.');
});

it('stops asking when the retry budget is spent, instead of polling an answer that cannot change (hook)', async () => {
  vi.useFakeTimers();
  const reopens = new Date(Date.now() + 60_000).toISOString();
  vi.mocked(fetchImageWords).mockResolvedValue(row({ status: 'failed', text: null, read: null, canRetry: false, retryAfter: reopens }));
  await probe();
  await act(async () => { await vi.advanceTimersByTimeAsync(180_000); });
  expect(fetchImageWords, 'it polled a read nothing could hurry').toHaveBeenCalledTimes(1);
});

/* CODE REVIEW, 2026-11-08: the detail already carries the words inline
   (`enrichment.words`); a settled reading is known from it without asking. */
it('asks while the inline read is still going (hook)', async () => {
  vi.mocked(fetchImageWords).mockResolvedValue(row({}));
  await probe({ status: 'reading', text: null, read: null, correction: null, revision: '0' });
  expect(fetchImageWords).toHaveBeenCalledTimes(1);
  expect(says()).toBe('Nobody feels ready.');
});

it('has the detail\'s words at once, and what may be done only once the read says so (hook)', async () => {
  let answer!: (value: ApiImageWords) => void;
  vi.mocked(fetchImageWords).mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
  await probe({ status: 'ready', text: 'Nobody feels ready.', read: 'Nobody feels ready.', correction: null, revision: '3' });
  expect([says(), hook.words?.canEdit]).toEqual(['Nobody feels ready.', false]);
  await act(async () => answer(row({ revision: '3', canEdit: false })));
  expect(hook.words?.canEdit).toBe(false);
  expect(fetchImageWords, 'a settled reading was polled').toHaveBeenCalledTimes(1);
});

it('keeps what this session may do across a new inline summary (hook)', async () => {
  vi.mocked(fetchImageWords).mockResolvedValueOnce(row({ canEdit: true }))
    .mockImplementation(() => new Promise(() => {}));
  await probe({ status: 'ready', text: 'Nobody feels ready.', read: 'Nobody feels ready.', correction: null, revision: '1' });
  expect(hook.words?.canEdit).toBe(true);
  await probe({ status: 'ready', text: 'My line.', read: 'Nobody feels ready.', correction: 'My line.', revision: '2' });
  expect([says(), hook.words?.canEdit]).toEqual(['My line.', true]);
});

/* THE RACES SHIP IN THE HOOK: what a fix does when a read that left before it
   answers after it (code review, 2026-11-12). */
it('keeps a fix when a read that left before it answers after it (hook)', async () => {
  vi.useFakeTimers();
  const queued = row({ status: 'retrying', text: null, read: null, canRetry: false, retryAfter: null });
  let late!: (value: ApiImageWords) => void;
  vi.mocked(fetchImageWords).mockResolvedValueOnce(queued)
    .mockImplementationOnce(() => new Promise(resolve => { late = resolve; }));
  vi.mocked(correctImageWords).mockResolvedValue(row({ text: 'My line.', correction: 'My line.', revision: '2' }));
  await probe();
  await act(async () => { await vi.advanceTimersByTimeAsync(1_600); });
  expect(late, 'the second read never left').toBeTypeOf('function');
  await act(async () => { await hook.fix('My line.'); });
  expect(host.querySelector('output')?.textContent).toBe('My line.');
  await act(async () => { late(queued); });
  expect(host.querySelector('output')?.textContent, 'an older read overwrote the fix').toBe('My line.');
});

it('keeps following a queued read when a write it raced with fails (hook)', async () => {
  vi.useFakeTimers();
  const queued = row({ status: 'retrying', text: null, read: null, canRetry: false, retryAfter: null });
  let late!: (value: ApiImageWords) => void;
  vi.mocked(fetchImageWords).mockResolvedValueOnce(queued)
    .mockImplementationOnce(() => new Promise(resolve => { late = resolve; }))
    .mockResolvedValue(queued);
  vi.mocked(correctImageWords).mockRejectedValue(new ApiError({ status: 500, code: 'server', message: 'Down' }));
  await probe();
  await act(async () => { await vi.advanceTimersByTimeAsync(1_600); });
  await act(async () => { await hook.fix('My line.'); });
  await act(async () => { late(queued); });
  const asked = vi.mocked(fetchImageWords).mock.calls.length;
  await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
  expect(vi.mocked(fetchImageWords).mock.calls.length, 'the asking stopped after a stale answer').toBeGreaterThan(asked);
});
