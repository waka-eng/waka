/**
 * THE DAY ONE QUEUE, BELOW THE PAGE (`lib/day-one-import`).
 *
 * The page test pins one save per photo and the quiet retry. These pin what
 * the page cannot see: the account's hourly upload budget (20 uploads, see
 * `ATTACHMENT_UPLOAD_HOUR_LIMITS` in the API) is never asked to sign more
 * than it can, a refusal for capacity stops the queue rather than being
 * retried, a save retried after an ambiguous failure keeps its request id
 * (so the server replays instead of saving twice), and a file of a kind no
 * save takes is left out before anything is uploaded. A note to self (a .txt
 * or .md) comes in as its words, uploading nothing.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api`'s three upload verbs, and
 * `lib/inspiration-photo`'s sniffer (it passes a file through).
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../src/lib/api/http';
import { createInspiration, presignAttachment, uploadToPresignedUrl } from '../src/lib/api';
import { IMPORT_MAX_ITEMS, bringInImports, siftNotes } from '../src/lib/day-one-import';

vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(),
  presignAttachment: vi.fn(async (input: { filename: string }) => ({ uploadUrl: `https://bucket.test/${input.filename}`, key: `uploads/${input.filename}`,
    expiresAt: '', headers: { 'Content-Type': 'image/png', 'Content-Length': '8' } })),
  uploadToPresignedUrl: vi.fn(async () => undefined),
  createInspiration: vi.fn(async (input: { attachments: Array<{ key: string }> }) => ({ id: `saved-${input.attachments[0]!.key}` })),
}));
vi.mock('../src/lib/inspiration-photo', async original => ({ ...await original<typeof import('../src/lib/inspiration-photo')>(),
  inspectInspirationPhoto: async (file: File) => file }));

const photo = (name: string) => new File([new Uint8Array(8)], name, { type: 'image/png' });
const signs = async (input: { filename: string }) => ({ uploadUrl: `https://bucket.test/${input.filename}`, key: `uploads/${input.filename}`,
  expiresAt: '', headers: { 'Content-Type': 'image/png', 'Content-Length': '8' } });
beforeEach(() => {
  vi.mocked(presignAttachment).mockReset().mockImplementation(signs);
  vi.mocked(uploadToPresignedUrl).mockReset().mockImplementation(async () => undefined);
  vi.mocked(createInspiration).mockReset().mockImplementation(async (input) =>
    ({ id: `saved-${input.attachments![0]!.type !== 'link' && input.attachments![0]!.key}` }) as Awaited<ReturnType<typeof createInspiration>>);
});
const run = (files: File[], door: 'photos' | 'files' = 'photos') =>
  bringInImports({ files, door, profileId: 'p1', signal: new AbortController().signal, onLanded: () => undefined });

it('never asks to sign more than the hourly budget', async () => {
  const result = await run(Array.from({ length: IMPORT_MAX_ITEMS + 5 }, (_, i) => photo(`${i}.png`)));
  expect(vi.mocked(presignAttachment)).toHaveBeenCalledTimes(IMPORT_MAX_ITEMS);
  expect(result).toEqual({ landed: IMPORT_MAX_ITEMS, leftOut: 5, capacity: false });
});

it('stops the queue when the budget runs out, without retrying', async () => {
  let signed = 0;
  vi.mocked(presignAttachment).mockImplementation(async (input) => {
    if (++signed > 2) throw new ApiError({ status: 429, code: 'attachment_upload_capacity', message: 'This account reached its hourly upload limit.' });
    return { uploadUrl: `https://bucket.test/${input.filename}`, key: `uploads/${input.filename}`, expiresAt: '', headers: { 'Content-Type': 'image/png', 'Content-Length': '8' } };
  });
  const result = await run(Array.from({ length: 8 }, (_, i) => photo(`${i}.png`)));
  expect(result.landed).toBe(2);
  expect(result.leftOut).toBe(6);
  expect(result.capacity, 'the run did not say the budget ran out').toBe(true);
  expect(signed, 'the queue kept asking after the budget ran out').toBeLessThanOrEqual(2 + 3);
});

it('ten chosen on a talk’s page are each saved with that talk, and one the network would not take waits with it', async () => {
  const kept: unknown[] = [];
  vi.mocked(createInspiration).mockImplementation(async (input) => { if (input.attachments![0]!.name === '3.png') throw new ApiError({ status: 503, message: 'Busy' }); return { id: 'one' } as Awaited<ReturnType<typeof createInspiration>>; });
  await bringInImports({ files: Array.from({ length: 10 }, (_, n) => photo(`${n}.png`)), door: 'photos', profileId: 'p1', signal: new AbortController().signal, onLanded: () => undefined, onUnsent: async (save) => { kept.push(save.fromMoment); }, fromMoment: 'm-1' });
  expect(new Set(vi.mocked(createInspiration).mock.calls.map(([input]) => input.fromMoment))).toEqual(new Set(['m-1']));
  expect(kept).toEqual(['m-1']);
});

it('retries a failed save under the same request id, without uploading again', async () => {
  let saves = 0;
  vi.mocked(createInspiration).mockImplementation(async (_input, options) => {
    saves += 1;
    if (saves === 1) throw new ApiError({ status: 503, message: 'Busy' });
    return { id: `saved-${options?.requestId}` } as Awaited<ReturnType<typeof createInspiration>>;
  });
  const result = await run([photo('one.png')]);
  expect(result).toEqual({ landed: 1, leftOut: 0, capacity: false });
  const [first, second] = vi.mocked(createInspiration).mock.calls;
  expect(first![1]!.requestId).toBeTruthy();
  expect(second![1]!.requestId, 'the retry made a second save identity').toBe(first![1]!.requestId);
  expect(vi.mocked(uploadToPresignedUrl), 'the bytes were sent twice').toHaveBeenCalledTimes(1);
});

it('leaves out a file no save takes before uploading it, and saves a PDF as a note', async () => {
  const pdf = new File([new Uint8Array(8)], 'letter.pdf', { type: 'application/pdf' });
  const program = new File([new Uint8Array(8)], 'setup.exe', { type: 'application/x-msdownload' });
  const result = await run([pdf, program], 'files');
  expect(result).toEqual({ landed: 1, leftOut: 1, capacity: false });
  expect(vi.mocked(presignAttachment)).toHaveBeenCalledTimes(1);
  expect(vi.mocked(createInspiration).mock.calls[0]![0]).toMatchObject({ kind: 'note', attachments: [{ type: 'file', contentType: 'application/pdf' }] });
});

/* CODE REVIEW, 2026-11-27: the same status means different things at the API
   and at the bucket. */
it('tries a bucket 403 again with a fresh ticket, and goes on with the queue', async () => {
  let puts = 0;
  vi.mocked(uploadToPresignedUrl).mockImplementation(async () => {
    if (++puts === 1) throw new ApiError({ status: 403, message: 'Upload failed (HTTP 403). Please try again.' });
  });
  const result = await run([photo('a.png'), photo('b.png')]);
  expect(result).toEqual({ landed: 2, leftOut: 0, capacity: false });
  expect(vi.mocked(presignAttachment), 'the retry did not ask for a fresh ticket').toHaveBeenCalledTimes(3);
});

it('stops the queue when the API refuses the session', async () => {
  vi.mocked(presignAttachment).mockImplementation(async () => { throw new ApiError({ status: 403, message: 'Forbidden' }); });
  const result = await run(Array.from({ length: 6 }, (_, i) => photo(`${i}.png`)));
  expect(result).toEqual({ landed: 0, leftOut: 6, capacity: false });
  expect(vi.mocked(presignAttachment).mock.calls.length, 'the queue went on after a refused session').toBeLessThanOrEqual(3);
});

it('does not try again what would only be refused again', async () => {
  vi.mocked(createInspiration)
    .mockImplementationOnce(async () => { throw new ApiError({ status: 400, message: 'Add text or an attachment' }); })
    .mockImplementationOnce(async () => { throw new ApiError({ status: 409, code: 'save_request_conflict', message: 'Used' }); });
  const result = await run([photo('a.png')]);
  expect(result.landed).toBe(0);
  expect(vi.mocked(createInspiration), 'a 400 was tried again').toHaveBeenCalledTimes(1);
  const conflict = await run([photo('b.png')]);
  expect(conflict.landed).toBe(0);
  expect(vi.mocked(createInspiration), 'a 409 was tried again').toHaveBeenCalledTimes(2);
});

afterEach(() => { vi.useRealTimers(); });
it('gives a stalled upload a deadline, so the run always finishes', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.mocked(uploadToPresignedUrl).mockImplementation((_url, _file, _headers, signal) => new Promise((_, reject) => {
    signal?.addEventListener('abort', () => reject(new ApiError({ status: 0, message: 'Network unreachable while uploading attachment' })));
  }));
  let done = false;
  const running = run([photo('stuck.png')]).then(result => { done = true; return result; });
  await vi.advanceTimersByTimeAsync(119_000);
  expect(done, 'the run gave up before the deadline').toBe(false);
  await vi.advanceTimersByTimeAsync(2 * 120_000);
  expect(await running).toEqual({ landed: 0, leftOut: 1, capacity: false });
  expect(vi.mocked(uploadToPresignedUrl), 'the stalled upload was not tried once more').toHaveBeenCalledTimes(2);
});

it('waits a moment before trying a dropped upload again', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  let puts = 0;
  vi.mocked(uploadToPresignedUrl).mockImplementation(async () => {
    if (++puts === 1) throw new ApiError({ status: 0, message: 'Network unreachable while uploading attachment' });
  });
  const running = run([photo('a.png')]);
  await vi.advanceTimersByTimeAsync(1_400);
  expect(puts, 'the retry did not wait').toBe(1);
  await vi.advanceTimersByTimeAsync(1_200);
  expect(puts).toBe(2);
  expect(await running).toEqual({ landed: 1, leftOut: 0, capacity: false });
});

it('brings a note to self in as its words, one save per file, with nothing uploaded', async () => {
  vi.mocked(createInspiration).mockImplementation(async (input) => ({ id: `saved-${input.text}` }) as Awaited<ReturnType<typeof createInspiration>>);
  const note = (name: string, text: string, type = 'text/plain') => new File([text], name, { type });
  const landed: string[] = [];
  const result = await bringInImports({ files: [note('a.txt', '﻿Call Mom back.\r\nShe asked twice.'), note('b.md', '# Idea\nA shop that only sells one thing.', 'text/markdown'),
    note('empty.txt', '   ')], door: 'files', profileId: 'p1', signal: new AbortController().signal, onLanded: saved => landed.push(saved.id) });
  expect(vi.mocked(presignAttachment), 'a note was uploaded as a file').not.toHaveBeenCalledWith(expect.objectContaining({ filename: 'a.txt' }));
  const texts = vi.mocked(createInspiration).mock.calls.map(([input]) => input.text);
  expect(texts).toContain('Call Mom back.\nShe asked twice.');
  expect(texts).toContain('# Idea\nA shop that only sells one thing.');
  expect(vi.mocked(createInspiration).mock.calls.find(([input]) => input.text === 'Call Mom back.\nShe asked twice.')![0]).toMatchObject({ kind: 'note', source: 'app', arrivedVia: 'import' });
  expect(result.landed).toBe(3); // the empty one still comes in, as a file
  expect(landed).toHaveLength(3);
});

/* Security audit (2026-12-10): an exported AI chat picked as a note came in
   whole, so the AI's paragraphs counted as the person's own words. */
it('quotes the AI lines of an exported chat brought in as a note', async () => {
  vi.mocked(createInspiration).mockImplementation(async (input) => ({ id: `saved-${input.text}` }) as Awaited<ReturnType<typeof createInspiration>>);
  const chat = new File(['You said: should I take the job?\nChatGPT said: Take it, the pay is better.'], 'chat.txt', { type: 'text/plain' });
  await run([chat], 'files');
  const text = vi.mocked(createInspiration).mock.calls.map(([input]) => input.text).find(t => t?.includes('job'));
  expect(text).toContain('should I take the job?');
  expect(text).toContain('> Take it, the pay is better.');
  expect(text).not.toContain('ChatGPT said');
});

it('lets notes past the upload budget, since they upload nothing', async () => {
  vi.mocked(createInspiration).mockImplementation(async (input) => ({ id: `saved-${input.text ?? ''}` }) as Awaited<ReturnType<typeof createInspiration>>);
  const notes = Array.from({ length: IMPORT_MAX_ITEMS + 5 }, (_, i) => new File([`note ${i}`], `${i}.txt`, { type: 'text/plain' }));
  const result = await run(notes, 'files');
  expect(result).toEqual({ landed: IMPORT_MAX_ITEMS + 5, leftOut: 0, capacity: false });
  expect(vi.mocked(presignAttachment)).not.toHaveBeenCalled();
});

/* ═══ OPENED HERE BEFORE ANYTHING IS SENT (2026-12-29) ═══ */
const written = (name: string, text: string | Uint8Array, at = 0, type = 'text/plain') => new File([text as BlobPart], name, { type, lastModified: at });
it('one selected text file gives its words to the composer; two or more are shown together, oldest first', async () => {
  const one = written('a.txt', '우산은 빌려줄 때 제일 우산 같다'), pdf = written('b.pdf', 'x', 0, 'application/pdf');
  expect(await siftNotes([one])).toMatchObject({ rest: [one], notes: [], singleText: '우산은 빌려줄 때 제일 우산 같다' });
  expect(await siftNotes([one, pdf])).toMatchObject({ rest: [one, pdf], notes: [] });
  expect((await siftNotes([one, pdf])).singleText).toBeUndefined();
  const later = written('c.md', '창가 자리는 비어 있다', 9, 'text/markdown'), sooner = written('d.txt', '국은 눈을 감고 간을 본다', 3);
  expect(await siftNotes([later, pdf, sooner])).toMatchObject({ rest: [pdf], sure: true, notes: [{ text: '국은 눈을 감고 간을 본다' }, { text: '창가 자리는 비어 있다' }] });
});
it('a chat with somebody never goes on as a file either, in any of its shapes', async () => {
  const phone = written('talk.txt', '2026년 3월 1일 오후 3:05, 한봄 : 국이 맑더라\n2026년 3월 1일 오후 3:06, 도윤 : 잠이 안 와');
  const table = written('talk.csv', 'Date,User,Message\n2026-03-01 15:05:11,"한봄","국이 맑더라"\n2026-03-01 15:06:11,"도윤","잠이 안 와"', 0, 'text/csv');
  const long = written('long.txt', `2026년 3월 1일 오후 3:05, 한봄 : 국이 맑더라\n${'2026년 3월 1일 오후 3:06, 도윤 : 잠이 안 와\n'.repeat(2_000)}`);
  for (const file of [phone, table, long]) expect(await siftNotes([file], '한봄')).toMatchObject({ rest: [], notes: [], others: true });
});
it('a table that is not a chat, and a text too long to be one note, go on as files', async () => {
  const table = written('marks.csv', 'week,book\n1,부엌', 0, 'text/csv'), essay = written('essay.txt', '창가 자리는 비어 있어도 누가 있는 것 같다. '.repeat(500));
  expect(await siftNotes([table, essay])).toMatchObject({ rest: [table, essay], notes: [], others: false });
});
it('an old Korean text file is read as Korean', async () => {
  /* "국은 간을 본다" twice over, as a Windows notepad once saved it (cp949). */
  const line = [0xb1, 0xb9, 0xc0, 0xba, 0x20, 0xb0, 0xa3, 0xc0, 0xbb, 0x20, 0xba, 0xbb, 0xb4, 0xd9];
  const found = await siftNotes([written('old.txt', new Uint8Array(line)), written('new.txt', '창가 자리는 비어 있다', 5)]);
  expect(found.notes.map(note => note.text)).toEqual(['국은 간을 본다', '창가 자리는 비어 있다']);
});
