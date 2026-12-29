/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. The real decoder reads two tiny
 * synthetic files: `turned.heic` was stored on its side (red left, blue right),
 * and carries an invented place, an invented device and a colour profile. */
import { readFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { expect, it } from 'vitest';
import { heifPicture } from './heif-image.js';

const file = (name: string) => new Uint8Array(readFileSync(new URL(`../../test/fixtures/images/${name}`, import.meta.url)));
const at = (image: { width: number; data: Uint8Array }, x: number, y: number) => [...image.data.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 3)];

it('draws a photo stored on its side the right way up, and leaves the photo as it was', async () => {
  const photo = file('turned.heic'), was = Buffer.from(photo);
  const seen = jpeg.decode(await heifPicture(photo));
  expect([seen.width, seen.height]).toEqual([64, 96]);
  expect(at(seen, 32, 10)[0]).toBeGreaterThan(180); expect(at(seen, 32, 10)[2]).toBeLessThan(80);
  expect(at(seen, 32, 86)[2]).toBeGreaterThan(180); expect(at(seen, 32, 86)[0]).toBeLessThan(80);
  expect(Buffer.from(photo).equals(was)).toBe(true);
});
it('carries its colours and nothing about where, when or with what', async () => {
  const photo = Buffer.from(file('turned.heic')), seen = Buffer.from(await heifPicture(photo));
  expect(photo.includes('SYNTH-1') && photo.includes('Exif')).toBe(true);
  for (const said of ['SYNTH-1', 'Synthetic Phone', 'Exif', 'http://ns.adobe.com']) expect(seen.includes(said), said).toBe(false);
  expect(seen.includes('ICC_PROFILE')).toBe(true);
  expect(Buffer.from(await heifPicture(file('synthetic.heic'))).includes('ICC_PROFILE')).toBe(false);
});
it('is made no larger than asked, keeping its shape', async () => {
  const seen = jpeg.decode(await heifPicture(file('turned.heic'), 48));
  expect([seen.width, seen.height]).toEqual([32, 48]); expect(at(seen, 16, 5)[0]).toBeGreaterThan(180);
});
it('one at a time, a few in line, and a broken one does not stop the next', async () => {
  const photo = file('turned.heic');
  const all = await Promise.allSettled([heifPicture(photo.slice(0, 300)), heifPicture(photo), heifPicture(new Uint8Array(5000)), heifPicture(photo), heifPicture(photo)]);
  expect(all.map(one => one.status)).toEqual(['rejected', 'fulfilled', 'rejected', 'fulfilled', 'rejected']);
  const why = all.flatMap(one => one.status === 'rejected' ? [(one.reason as { transient: boolean }).transient] : []);
  expect(why, 'broken for good, broken for good, only too many at once').toEqual([false, false, true]);
  await expect(heifPicture(new Uint8Array())).rejects.toMatchObject({ transient: false });
  await heifPicture(photo);
});
it('a small file that says it is enormous is refused before it is opened', async () => {
  const photo = Buffer.from(file('synthetic.heic')), size = photo.indexOf('ispe');
  photo.writeUInt32BE(16_000, size + 8); photo.writeUInt32BE(16_000, size + 12);
  const before = process.memoryUsage().rss;
  await expect(heifPicture(photo)).rejects.toMatchObject({ transient: false });
  expect(process.memoryUsage().rss - before).toBeLessThan(100_000_000);
});
