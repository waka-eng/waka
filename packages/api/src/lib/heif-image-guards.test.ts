/** WHAT THIS MOCKS, AND WHY (gate G6): `libheif-js/libheif-wasm/libheif-bundle.mjs`,
 * the decoder, is replaced by one that says any size it is told and takes a
 * moment, so what is asked of it, and how many at once, can be counted without
 * a 50 MP photo. The real one is read in `heif-image.test.ts`. */
import jpeg from 'jpeg-js';
import { beforeEach, expect, it, vi } from 'vitest';
import { heifPicture } from './heif-image.js';

const decoder = vi.hoisted(() => ({ size: [64, 48] as [number, number], opened: 0, now: 0, most: 0, order: [] as number[] }));
vi.mock('libheif-js/libheif-wasm/libheif-bundle.mjs', () => ({ default: async () => ({
  heif_colorspace: {}, heif_chroma: {}, heif_context_free() {}, heif_image_release() {},
  HeifDecoder: class { decoder = null; decode(bytes: Uint8Array) { return [{ handle: bytes[0], is_primary: () => true, get_width: () => decoder.size[0], get_height: () => decoder.size[1], free() {} }]; } },
  async heif_js_decode_image2(handle: number) {
    decoder.opened++; decoder.order.push(handle); decoder.most = Math.max(decoder.most, ++decoder.now);
    await new Promise(done => setTimeout(done, 15)); decoder.now--;
    const [width, height] = decoder.size;
    return { channels: [{ width, height, stride: width * 3, bits_per_pixel: 24, data: new Uint8Array(width * height > 10_000_000 ? 0 : width * height * 3) }] };
  },
}) }));
beforeEach(() => Object.assign(decoder, { size: [64, 48], opened: 0, now: 0, most: 0, order: [] }));
const photo = (n: number) => new Uint8Array([n, 1, 2]);

it('opens one at a time, in the order asked, with three behind it and no more', async () => {
  const all = await Promise.allSettled([1, 2, 3, 4, 5, 6].map(n => heifPicture(photo(n))));
  expect(all.map(one => one.status === 'fulfilled' || (one.reason as { transient: boolean }).transient && 'later')).toEqual([true, true, true, true, 'later', 'later']);
  expect([decoder.most, decoder.order]).toEqual([1, [1, 2, 3, 4]]);
  await heifPicture(photo(7)); expect(decoder.order.at(-1), 'the line is free again').toBe(7);
});
it.each([[8064, 6048, 1], [10_000, 5_000, 1], [10_000, 5_001, 0], [16_385, 100, 0], [100, 16_385, 0]])('%d by %d is opened %d times', async (width, height, times) => {
  decoder.size = [width, height]; await heifPicture(photo(1)).catch(() => undefined);
  expect(decoder.opened).toBe(times);
});
it('is made no larger than a screen can use, keeping its shape', async () => {
  decoder.size = [8192, 1000]; const seen = jpeg.decode(await heifPicture(photo(1)));
  expect([seen.width, seen.height]).toEqual([4096, 500]);
});
