// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `createImageBitmap` and the canvas,
 * which jsdom does not have: the canvas records what was asked of it and
 * answers with bytes of the size the case wants. `fetch` is the wire. The
 * rule, the client and the upload path are real; a real browser's picture was
 * looked at by hand. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fetchAttachmentUrl, fetchSmallPicture } from '../src/lib/api/attachments';
import { attachToNote } from '../src/lib/attach-to-note';
import { smallPicture } from '../src/lib/small-picture';

let sizes: string[], alpha: number, weigh: (quality: number, edge: number) => number, image: { width: number; height: number };
beforeEach(() => {
  sizes = []; alpha = 255; weigh = () => 9_000; image = { width: 3000, height: 4000 };
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ ...image, close() {} })));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray([1, 2, 3, 255, 1, 2, 3, alpha]) }) } as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (this: HTMLCanvasElement, type?: string, quality?: unknown) {
    sizes.push(`${this.width}x${this.height}@${quality as number}`);
    return `data:${type};base64,/9j/${'A'.repeat(weigh(quality as number, Math.max(this.width, this.height)))}`;
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const photo = (type = 'image/jpeg', size = 900_000) => new Blob([new Uint8Array(size)], { type });

it('is small, and smaller again when it is still heavy', async () => {
  expect(await smallPicture(photo())).toMatch(/^data:image\/jpeg;base64,/);
  expect(sizes).toEqual(['270x360@0.72']);
  sizes = []; weigh = (quality, edge) => (quality < 0.6 && edge < 300 ? 9_000 : 40_000);
  expect(await smallPicture(photo())).not.toBeNull();
  expect(sizes).toEqual(['270x360@0.72', '270x360@0.5', '180x240@0.5']);
  weigh = () => 40_000; expect(await smallPicture(photo())).toBeNull();
});
it('keeps the short side of a long strip', async () => { image = { width: 8000, height: 1000 }; await smallPicture(photo()); expect(sizes).toEqual(['1440x180@0.72']); });
it('is none for one that is small already, see-through, not a picture, or that will not open', async () => {
  expect(await smallPicture(photo('image/jpeg', 20_000))).toBeNull();
  expect(await smallPicture(photo('audio/webm'))).toBeNull();
  expect(await smallPicture(photo('image/svg+xml'))).toBeNull();
  alpha = 0; expect(await smallPicture(photo('image/png'))).toBeNull();
  alpha = 255; expect(await smallPicture(photo('image/png'))).not.toBeNull();
  vi.stubGlobal('createImageBitmap', async () => { throw new Error('heic'); });
  expect(await smallPicture(photo('image/heic'))).toBeNull();
});
it('goes with a photo added to an inspiration, and never with a file', async () => {
  const sent: Array<Record<string, unknown>> = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (init.method === 'PUT') return new Response(null);
    sent.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify(url.endsWith('/presign') ? { uploadUrl: 'https://bucket.test/put', key: 'k', headers: {} } : { attachment: { id: 'a' } }));
  }));
  const file = new File([photo()], 'a.jpg', { type: 'image/jpeg' }), to = { noteId: 'n', profileId: null };
  await attachToNote(file, { ...to, type: 'image' }); await attachToNote(file, { ...to, type: 'file' });
  expect(sent[1]!.small).toMatch(/^data:image\/jpeg/); expect(sent[3]).not.toHaveProperty('small');
});
it('is what a list reads, and only a list', async () => {
  const small = 'data:image/jpeg;base64,/9j/AAAA', fetched = vi.fn(async (_url: string) => new Response(JSON.stringify({ attachmentId: 'a', url: small })));
  vi.stubGlobal('fetch', fetched);
  expect(await fetchSmallPicture('a')).toBe(small);
  expect(fetched.mock.lastCall![0]).toContain('/attachments/a/url?size=small');
  await expect(fetchAttachmentUrl('a')).rejects.toThrow();
  fetched.mockResolvedValue(new Response(JSON.stringify({ attachmentId: 'a', url: 'https://bucket.test/a' })));
  expect(await fetchSmallPicture('a'), 'an older picture opens whole').toBe('https://bucket.test/a');
});
