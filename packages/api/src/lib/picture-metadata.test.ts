/**
 * A STORED PICTURE DOES NOT SAY WHERE IT WAS TAKEN (compliance gap G12).
 *
 * Real pictures that carry a GPS position, a camera name, XMP and a comment
 * (`test/fixtures/pictures`) go through the remover. What comes out has no
 * GPS directory and none of those words, still says which way up it goes,
 * and holds the very same picture bytes.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The fixtures are read from
 * disk; the HEIC is put together here byte by byte, because no tool in this
 * checkout writes one.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

import { pictureWithoutMetadata } from './picture-metadata.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => new Uint8Array(readFileSync(resolve(here, '../../test/fixtures/pictures', name)));
const latin = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');

/** A reader of its own, not the remover's: every tag of every directory of a TIFF block. */
function tiffTags(tiff: Uint8Array): number[] {
  const data = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const little = latin(tiff.subarray(0, 2)) === 'II';
  const tags: number[] = [];
  for (let at = data.getUint32(4, little); at; ) {
    const count = data.getUint16(at, little);
    for (let i = 0; i < count; i += 1) tags.push(data.getUint16(at + 2 + i * 12, little));
    at = data.getUint32(at + 2 + count * 12, little);
  }
  return tags;
}
const orientationIn = (tiff: Uint8Array) => {
  const data = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength), little = latin(tiff.subarray(0, 2)) === 'II';
  return data.getUint16(data.getUint32(4, little) + 2 + 8, little);
};
/** Where the TIFF block starts in each kind of file: after the first "Exif\0\0", "eXIf" or "EXIF<size>". */
function tiffOf(bytes: Uint8Array): Uint8Array | null {
  const all = latin(bytes);
  const at = Math.max(all.indexOf('II*\0'), all.indexOf('MM\0*'));
  return at < 0 ? null : bytes.subarray(at);
}
const GPS_DIRECTORY = 0x8825, ORIENTATION = 0x0112;
const PLACES = ['WAKA-TEST-CAMERA', 'WakaPhone', 'GPSLatitude', 'xmpmeta', 'Seoul'];

it.each(['gps.jpg', 'gps.png', 'gps.webp'])('%s: the fixture really carries a place, and what is kept does not', (name) => {
  const original = fixture(name);
  expect(tiffTags(tiffOf(original)!), 'the fixture must carry GPS, or this proves nothing').toContain(GPS_DIRECTORY);
  expect(latin(original)).toContain('WAKA-TEST-CAMERA');

  const kept = pictureWithoutMetadata(original);
  expect(kept.length).toBeLessThan(original.length);
  for (const word of PLACES) expect(latin(kept), `${word} is still in ${name}`).not.toContain(word);
  /* Which way up is the one thing kept, in a block that holds nothing else. */
  const tiff = tiffOf(kept)!;
  expect(tiffTags(tiff)).toEqual([ORIENTATION]);
  expect(orientationIn(tiff)).toBe(6);
  /* Twice is once: what is already clean is handed back as it is. */
  expect(pictureWithoutMetadata(kept)).toBe(kept);
});

it('the JPEG keeps its picture bytes and its JFIF block, and loses its comment', () => {
  const original = fixture('gps.jpg'), kept = pictureWithoutMetadata(original);
  /* From the first quantisation table to the end: the picture, bit for bit. */
  const tables = (bytes: Uint8Array) => latin(bytes).slice(latin(bytes).indexOf('\xff\xdb'));
  expect(tables(kept)).toBe(tables(original));
  expect(latin(kept).slice(0, 11)).toBe('\xff\xd8\xff\xe0\x00\x10JFIF\0');
  expect([kept.at(-2), kept.at(-1)]).toEqual([0xff, 0xd9]);
});

it('the PNG keeps its pixels and still checks out', () => {
  const original = fixture('gps.png'), kept = pictureWithoutMetadata(original);
  const chunk = (bytes: Uint8Array, type: string) => { const at = latin(bytes).indexOf(type); return latin(bytes).slice(at, latin(bytes).indexOf('IEND')); };
  expect(chunk(kept, 'IDAT')).toBe(chunk(original, 'IDAT'));
  expect(latin(kept).indexOf('eXIf')).toBeLessThan(latin(kept).indexOf('IDAT'));
});

it('the WebP says its real length and no longer claims XMP', () => {
  const kept = pictureWithoutMetadata(fixture('gps.webp'));
  expect(new DataView(kept.buffer).getUint32(4, true)).toBe(kept.length - 8);
  const flags = kept[latin(kept).indexOf('VP8X') + 8]!;
  expect(flags & 0x04, 'the XMP flag').toBe(0);
  expect(flags & 0x08, 'the EXIF flag stays: which way up is in it').toBe(0x08);
});

it('an upright picture is left with no EXIF block at all', () => {
  /* The fixture turned upright: orientation 1 in place of 6. */
  const upright = fixture('gps.jpg');
  const tiff = tiffOf(upright)!, data = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const first = data.getUint32(4, latin(tiff.subarray(0, 2)) === 'II');
  for (let i = 0; i < data.getUint16(first, latin(tiff.subarray(0, 2)) === 'II'); i += 1) {
    const entry = first + 2 + i * 12, little = latin(tiff.subarray(0, 2)) === 'II';
    if (data.getUint16(entry, little) === ORIENTATION) data.setUint16(entry + 8, 1, little);
  }
  const kept = pictureWithoutMetadata(upright);
  expect(latin(kept)).not.toContain('Exif');
  expect(tiffOf(kept)).toBeNull();
});

it('a GIF loses its comment and stays a GIF', () => {
  const original = fixture('comment.gif'), kept = pictureWithoutMetadata(original);
  expect(latin(original)).toContain('Seoul');
  expect(latin(kept)).not.toContain('Seoul');
  expect(latin(kept).slice(0, 6)).toBe(latin(original).slice(0, 6));
  expect(kept.at(-1)).toBe(0x3b);
});

it('a HEIC has its place blanked where it lies: nothing else in the file moves', () => {
  const u16 = (n: number) => [n >> 8, n & 255], u32 = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  const chars = (s: string) => [...s].map((c) => c.charCodeAt(0));
  const box = (type: string, ...body: number[][]) => { const inner = body.flat(); return [...u32(inner.length + 8), ...chars(type), ...inner]; };
  const exif = chars('\0\0\0\x06Exif\0\0II*\0 GPS 37.5665N 126.9780E WAKA-TEST-CAMERA');
  const xmp = chars('<x:xmpmeta GPSLatitude="37,33.985N"/>');
  const pixels = chars('THE-CODED-PICTURE-ITSELF');
  const ftyp = box('ftyp', chars('heic'), u32(0), chars('mif1heic'));
  const infe = (id: number, type: string, more = '') => box('infe', [2, 0, 0, 0], u16(id), u16(0), chars(type), chars(`${more}\0`));
  const iinf = box('iinf', [0, 0, 0, 0], u16(3), infe(1, 'hvc1'), infe(2, 'Exif'), infe(3, 'mime', '\0application/rdf+xml'));
  /* Item 3 lives in `idat` (construction method 1); items 1 and 2 at file offsets, which are filled in below. */
  const idat = box('idat', xmp);
  const iloc = (pixelsAt: number, exifAt: number) => box('iloc', [1, 0, 0, 0], [0x44, 0x00], u16(3),
    u16(1), u16(0), u16(0), u16(1), u32(pixelsAt), u32(pixels.length),
    u16(2), u16(0), u16(0), u16(1), u32(exifAt), u32(exif.length),
    u16(3), u16(1), u16(0), u16(1), u32(0), u32(xmp.length));
  const meta = (pixelsAt: number, exifAt: number) => box('meta', [0, 0, 0, 0], iinf, iloc(pixelsAt, exifAt), idat);
  const before = ftyp.length + meta(0, 0).length + 8;
  const file = new Uint8Array([...ftyp, ...meta(before, before + pixels.length), ...box('mdat', pixels, exif)]);
  expect(latin(file)).toContain('37.5665N');

  const kept = pictureWithoutMetadata(file);
  expect(kept.length).toBe(file.length);
  for (const word of ['37.5665N', '126.9780E', 'WAKA-TEST-CAMERA', 'GPSLatitude', 'xmpmeta']) expect(latin(kept)).not.toContain(word);
  expect(latin(kept)).toContain('THE-CODED-PICTURE-ITSELF');
  /* Only the two items' own bytes changed. */
  const changed = [...kept].flatMap((byte, at) => (byte === file[at] ? [] : [at]));
  expect(changed.length).toBeLessThanOrEqual(exif.length + xmp.length);
  expect(changed.every((at) => (at >= before + pixels.length) || latin(file).indexOf('<x:xmpmeta') <= at)).toBe(true);
});

it('what is not a picture, and what cannot be read as one, comes back as it came', () => {
  const words = new TextEncoder().encode('오늘 본 것 https://example.com');
  expect(pictureWithoutMetadata(words)).toBe(words);
  const cut = fixture('gps.jpg').subarray(0, 40);
  expect(pictureWithoutMetadata(cut)).toBe(cut);
  const empty = new Uint8Array(0);
  expect(pictureWithoutMetadata(empty)).toBe(empty);
});

it('the browser removes it with the very same code', () => {
  const twin = readFileSync(resolve(here, '../../../web/src/lib/picture-metadata.ts'), 'utf8');
  expect(twin).toBe(readFileSync(resolve(here, 'picture-metadata.ts'), 'utf8'));
});
