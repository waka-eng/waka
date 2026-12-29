// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `Image` is the browser asked whether it
 * draws HEIC (jsdom draws nothing), `fetch` is the wire, answering as the
 * attachments routes do (`navigator`'s beacon and `XMLHttpRequest` are watched
 * beside it), the clock is held where waiting is the question, `URL` has the blob half jsdom lacks, `Blob` and `File` are
 * Node's, whose bytes can be read, and
 * `IntersectionObserver` says everything is on screen. The client, the
 * thumbnail store, the pages, the composer and the download are real.
 * Every place was also walked in a real browser with real HEIC files, by hand. */
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { act, type ComponentProps, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { InspirationComposer } from '../src/components/InspirationComposer';
import { MessageAttachments } from '../src/components/MessageAttachments';
import { NotePicture } from '../src/components/NotePicture';
import { SavedPhoto } from '../src/components/SavedPhoto';
import { SharedPictures } from '../src/components/SharedPictures';
import { fetchAttachmentUrl, NOT_THE_ORIGINAL } from '../src/lib/api/attachments';
import { downloadOriginal, forgetPictureStore, freshPictureUrl } from '../src/lib/picture-download';
import { ThumbnailProvider } from '../src/lib/thumbnail-reads';

let limit = 99, making = 0;
let asked: string[], probes: number, draws = false, broken: boolean, host: HTMLElement, root: Root;
const RealURL = URL;
beforeEach(() => {
  limit = 99; making = 0; asked = []; probes = 0; draws = false; broken = false; forgetPictureStore(); localStorage.clear();
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('Image', class { onload?: () => void; onerror?: () => void; naturalWidth = 48;
    set src(value: string) { expect(value).toMatch(/^data:image\/heic;base64,/); probes++; queueMicrotask(() => draws ? this.onload?.() : this.onerror?.()); } });
  vi.stubGlobal('IntersectionObserver', class { constructor(private call: IntersectionObserverCallback) {} observe(target: Element) { queueMicrotask(() => this.call([{ target, isIntersecting: true, intersectionRatio: 1 } as IntersectionObserverEntry], null as never)); } unobserve() {} disconnect() {} });
  vi.stubGlobal('Blob', NodeBlob); vi.stubGlobal('File', NodeFile);
  vi.stubGlobal('URL', class extends RealURL { static createObjectURL(blob: Blob) { return `blob:${blob.type}`; } static revokeObjectURL() {} });
  vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit = {}) => {
    const url = String(input); asked.push(`${init.method ?? 'GET'} ${url.replace(/^.*\/api/, '')}`);
    if (url.startsWith('https://bucket.test')) return new Response(new Blob(['the photo'], { type: 'image/heic' }));
    const id = /attachments\/([^/]+)\/url/.exec(url)![1]!, jpeg = url.includes('as=jpeg');
    if (jpeg && broken) return new Response(JSON.stringify({ error: 'no', code: 'photo_only_original' }), { status: 422 });
    if (jpeg && making >= limit) return new Response(JSON.stringify({ error: 'no', code: 'photo_not_yet' }), { status: 503 });
    if (jpeg && limit < 99) { making++; await new Promise(done => setTimeout(done, 1_500)); making--; }
    return new Response(JSON.stringify({ attachmentId: id, url: `https://bucket.test/${id}${jpeg ? '.seen.jpg' : ''}`, ...(id.startsWith('plain') ? {} : { heic: true }) }));
  }));
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const show = async (what: ReactNode) => { await act(async () => root.render(<ThumbnailProvider owner="a:p">{what}</ThumbnailProvider>)); await act(async () => { await new Promise(done => setTimeout(done, 20)); }); };
const src = () => host.querySelector('img')?.getAttribute('src') ?? null;
const heic = () => new File(['a photo'], 'IMG_1.HEIC', { type: 'image/heic' });
const none = () => {};
const composer = { text: '', linkText: '', onLinkText: none, locale: 'ko-KR', public: false, ready: true, fileDraftsAvailable: true, busy: false, error: '', uploadingId: null, inputRef: null,
  save: { phase: 'idle', pending: null, busy: false, start: none, retry: none, check: none, dismiss: none, resetInvalid: none, editRejected: none },
  recording: { phase: 'idle', seconds: 0, error: '', notice: '', start: none, stop: none, cancel: none },
  onText: none, onFiles: none, onRetryFile: none, onChooseRecording: none, onRemove: none, onVisibility: none, onClose: none, onBack: none, onSubmit: none, onKeyDown: none, onForkDraft: none, draftConflict: false } as unknown as ComponentProps<typeof InspirationComposer>;
const message = { id: 'p-1', type: 'image', name: 'a.heic', size: 9, contentType: 'image/heic', conversationId: 'c', messageId: 'm', staged: false, createdAt: '2026-10-16T00:00:00.000Z' } as never;

it('a browser that draws HEIC is asked for nothing more than before', async () => {
  draws = true; vi.resetModules();
  const fresh = await import('../src/lib/api/attachments');
  expect(await fresh.fetchAttachmentUrl('p-1')).toBe('https://bucket.test/p-1');
  expect(await fresh.fetchSmallPicture('p-1')).toBe('https://bucket.test/p-1');
  expect(asked).toEqual(['GET /attachments/p-1/url', 'GET /attachments/p-1/url?size=small']); expect(probes).toBe(1);
});
it('any other picture is asked for as before, and the browser is never asked about HEIC', async () => {
  expect(await fetchAttachmentUrl('plain')).toBe('https://bucket.test/plain'); expect(asked).toHaveLength(1); expect(probes).toBe(0);
});
it('one that cannot shows the JPEG: a list, the opened page, a chat', async () => {
  await show(<SavedPhoto small id="p-1" />); expect(src()).toContain('p-1.seen.jpg');
  expect(asked.at(-1)).toBe('GET /attachments/p-1/url?size=small&as=jpeg');
  await show(<NotePicture id="p-1" label="a.heic" locale="en-US" />); expect(src()).toContain('p-1.seen.jpg');
  await show(<MessageAttachments attachments={[message]} locale="en-US" />); expect(src()).toContain('p-1.seen.jpg');
});
it('the download is the photo itself, never the JPEG on the screen', async () => {
  expect(await freshPictureUrl('p-1')).toBe(`https://bucket.test/p-1.seen.jpg${NOT_THE_ORIGINAL}`); asked = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  expect(await downloadOriginal('p-1', 'a.heic', { native: false })).toBe(true);
  expect(asked).toEqual(['GET /attachments/p-1/url', 'GET https://bucket.test/p-1']);
});
it('one that can be shown nowhere else says so, with the original in reach, and is not tried again', async () => {
  broken = true;
  await show(<NotePicture id="p-1" label="a.heic" locale="ko-KR" />);
  expect(host.textContent).toBe('이 사진은 여기서 볼 수 없어요. 원본은 그대로 있어요. 원본 다운로드'); asked = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  await act(async () => { host.querySelector('button')!.click(); await new Promise(done => setTimeout(done, 20)); });
  expect(asked).toEqual(['GET /attachments/p-1/url', 'GET https://bucket.test/p-1']);
  await show(<SavedPhoto small id="p-1" />); expect(host.querySelector('.waka-photo-mark')).not.toBeNull(); expect(src()).toBeNull();
  await show(<MessageAttachments attachments={[message]} locale="en-US" />);
  expect(host.querySelector<HTMLAnchorElement>('a.chat-attachment-file')?.href).toBe('https://bucket.test/p-1');
});
/* NOTHING A PERSON HOLDS LEAVES BEFORE THEY SAVE: no request of any kind, however it is carried. */
it.each(['the share bubble', 'the composer'])('a photo held and not saved yet goes nowhere: %s', async where => {
  const beacon = vi.fn(), opened = vi.fn();
  vi.stubGlobal('navigator', new Proxy(navigator, { get: (from, key) => key === 'sendBeacon' ? beacon : Reflect.get(from, key) as unknown }));
  vi.spyOn(XMLHttpRequest.prototype, 'open').mockImplementation(opened as never);
  const picture = { id: 'one', type: 'image' as const, name: 'IMG_1.HEIC', blob: heic() };
  await show(where === 'the share bubble' ? <SharedPictures pictures={[picture, { ...picture, id: 'two', blob: heic() }]} locale="ko-KR" />
    : <InspirationComposer {...composer} media={[picture]} />);
  for (const image of host.querySelectorAll('img')) { expect(image.getAttribute('src')).toBe('blob:image/heic'); await act(async () => image.dispatchEvent(new Event('error'))); }
  await act(async () => { await new Promise(done => setTimeout(done, 50)); });
  expect([asked, beacon.mock.calls, opened.mock.calls]).toEqual([[], [], []]);
  expect(host.querySelector('img')).toBeNull();
  expect(host.querySelectorAll(where === 'the share bubble' ? '.waka-share-undrawn svg' : '.jar-tile-undrawn svg')).toHaveLength(where === 'the share bubble' ? 2 : 1);
  expect(host.textContent!.split('원본은 그대로 저장할 수 있어요.')).toHaveLength(2); expect(host.textContent).not.toContain('HEIC');
});
it('eight at once past a server that takes a few: every one comes, by itself, and few are asked for', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  try {
    limit = 1; const ids = Array.from({ length: 8 }, (_, at) => `p-${at}`);
    await act(async () => root.render(<ThumbnailProvider owner="a:p">{ids.map(id => <SavedPhoto small key={id} id={id} />)}</ThumbnailProvider>));
    let most = 0, before = 0;
    for (let second = 0; second < 60; second++) { await act(async () => { await vi.advanceTimersByTimeAsync(1_000); }); most = Math.max(most, asked.length - before); before = asked.length; }
    expect([...host.querySelectorAll('img')].map(image => /p-\d/.exec(image.src)![0])).toEqual(ids);
    expect(most, 'three tiles at a time, two questions each').toBeLessThanOrEqual(8); expect(asked.length).toBeLessThanOrEqual(8 * 2 + 20);
    const settled = asked.length; await act(async () => { await vi.advanceTimersByTimeAsync(60_000); }); expect(asked).toHaveLength(settled);
  } finally { vi.useRealTimers(); }
});
it('a server that never gets to it is asked a few times and then left alone', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  try {
    limit = 0; const read = fetchAttachmentUrl('p-1').catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(120_000); expect(await read).toMatchObject({ code: 'photo_not_yet' }); expect(asked).toHaveLength(8);
    const leave = new AbortController(), left = fetchAttachmentUrl('p-2', leave.signal).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(100); leave.abort(); await left; const then = asked.length;
    await vi.advanceTimersByTimeAsync(60_000); expect(asked, 'nobody is there to see it').toHaveLength(then);
  } finally { vi.useRealTimers(); }
});
