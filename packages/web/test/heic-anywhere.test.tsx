// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `Image` is the browser asked whether it
 * draws HEIC (jsdom draws nothing), `fetch` is the wire, answering as the
 * attachments routes do, `URL` has the blob half jsdom lacks, `Blob` and `File` are
 * Node's, whose bytes can be read, and
 * `IntersectionObserver` says everything is on screen. The client, the
 * thumbnail store, the pages, the composer's picture and the download are real.
 * Every place was also walked in a real browser with real HEIC files, by hand. */
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MessageAttachments } from '../src/components/MessageAttachments';
import { NotePicture } from '../src/components/NotePicture';
import { SavedPhoto } from '../src/components/SavedPhoto';
import { SharedPictures } from '../src/components/SharedPictures';
import { fetchAttachmentUrl, NOT_THE_ORIGINAL } from '../src/lib/api/attachments';
import { drawnAs } from '../src/lib/heic';
import { downloadOriginal, forgetPictureStore, freshPictureUrl } from '../src/lib/picture-download';
import { ThumbnailProvider } from '../src/lib/thumbnail-reads';

let asked: string[], probes: number, draws = false, broken: boolean, host: HTMLElement, root: Root;
const RealURL = URL;
beforeEach(() => {
  asked = []; probes = 0; draws = false; broken = false; forgetPictureStore(); localStorage.clear();
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('Image', class { onload?: () => void; onerror?: () => void; naturalWidth = 48;
    set src(value: string) { expect(value).toMatch(/^data:image\/heic;base64,/); probes++; queueMicrotask(() => draws ? this.onload?.() : this.onerror?.()); } });
  vi.stubGlobal('IntersectionObserver', class { constructor(private call: IntersectionObserverCallback) {} observe(target: Element) { queueMicrotask(() => this.call([{ target, isIntersecting: true, intersectionRatio: 1 } as IntersectionObserverEntry], null as never)); } unobserve() {} disconnect() {} });
  vi.stubGlobal('Blob', NodeBlob); vi.stubGlobal('File', NodeFile);
  vi.stubGlobal('URL', class extends RealURL { static createObjectURL(blob: Blob) { return `blob:${blob.type}`; } static revokeObjectURL() {} });
  vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit = {}) => {
    const url = String(input); asked.push(`${init.method ?? 'GET'} ${url.replace(/^.*\/api/, '')}`);
    if (url.endsWith('/attachments/seen')) return broken ? new Response('{}', { status: 422 }) : new Response(new Blob(['small'], { type: 'image/jpeg' }));
    if (url.startsWith('https://bucket.test')) return new Response(new Blob(['the photo'], { type: 'image/heic' }));
    const id = /attachments\/([^/]+)\/url/.exec(url)![1]!, jpeg = url.includes('as=jpeg');
    if (jpeg && broken) return new Response(JSON.stringify({ error: 'no', code: 'photo_only_original' }), { status: 422 });
    return new Response(JSON.stringify({ attachmentId: id, url: `https://bucket.test/${id}${jpeg ? '.seen.jpg' : ''}`, ...(id.startsWith('plain') ? {} : { heic: true }) }));
  }));
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
const show = async (what: ReactNode) => { await act(async () => root.render(<ThumbnailProvider owner="a:p">{what}</ThumbnailProvider>)); await act(async () => { await new Promise(done => setTimeout(done, 20)); }); };
const src = () => host.querySelector('img')?.getAttribute('src') ?? null;
const heic = () => new File(['a photo'], 'IMG_1.HEIC', { type: 'image/heic' });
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
it('one not saved yet is shown too, asked for once, and what was shown is there for the list', async () => {
  const blob = heic(), picture = { id: 'one', type: 'image' as const, name: 'IMG_1.HEIC', blob };
  await show(<SharedPictures pictures={[picture]} locale="en-US" />); expect(src()).toBe('blob:image/jpeg');
  await show(<SharedPictures pictures={[{ ...picture, id: 'again' }]} locale="en-US" />); expect(src()).toBe('blob:image/jpeg');
  expect(asked).toEqual(['POST /attachments/seen']); expect(drawnAs(blob).type).toBe('image/jpeg'); expect(blob.type).toBe('image/heic');
});
it('one not saved yet that has no other form says it will still be saved', async () => {
  broken = true; await show(<SharedPictures pictures={[{ id: 'one', type: 'image', blob: heic() }]} locale="en-US" />);
  expect(src()).toBeNull(); expect(host.textContent).toContain('can still be saved');
});
