/**
 * A PICTURE WITHOUT WHERE AND WITH WHAT IT WAS TAKEN (compliance gap G12).
 *
 * A phone writes the place (GPS), the time, the device and often a small
 * second copy of the picture into the file. None of it is needed to show the
 * picture, and all of it would otherwise be stored and sent to the model
 * providers with the bytes. This removes it WITHOUT decoding the picture:
 * the pixels are copied as they are, so nothing is re-compressed and no image
 * library is needed.
 *
 * WHICH WAY UP is the one fact kept. JPEG, PNG and WebP say it in the same
 * block that holds the place, so that block is replaced by one that holds
 * the orientation and nothing else. HEIC and AVIF say it in the picture's own
 * structure (`irot`, `imir`), which is left alone.
 *
 * Bytes that are not one of these pictures, or cannot be read as one, are
 * returned as they came (the same array, so a caller can tell).
 *
 * THIS FILE HAS A TWIN: `packages/api/src/lib/picture-metadata.ts` and
 * `packages/web/src/lib/picture-metadata.ts` are the same bytes (the two
 * packages share no code); `picture-metadata.test.ts` in the API fails when
 * they differ.
 */

const text = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, Math.min(to, bytes.length)));
const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function joined(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

/** Which way up (2..8), read from a TIFF block; 0 when upright, absent or unreadable. */
function orientationOf(tiff: Uint8Array): number {
  if (tiff.length < 14) return 0;
  const data = view(tiff), order = text(tiff, 0, 2);
  if (order !== 'II' && order !== 'MM') return 0;
  const little = order === 'II';
  if (data.getUint16(2, little) !== 42) return 0;
  const first = data.getUint32(4, little);
  if (first + 2 > tiff.length) return 0;
  const count = data.getUint16(first, little);
  for (let i = 0; i < count; i += 1) {
    const entry = first + 2 + i * 12;
    if (entry + 12 > tiff.length) return 0;
    if (data.getUint16(entry, little) !== 0x0112) continue;
    const value = data.getUint16(entry + 8, little);
    return value >= 2 && value <= 8 ? value : 0;
  }
  return 0;
}

/** A TIFF block that says which way up and nothing else. */
function orientationOnly(orientation: number): Uint8Array {
  return Uint8Array.of(
    0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, // little-endian TIFF, first directory at 8
    1, 0, // one entry
    0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0, // Orientation, SHORT, one value
    0, 0, 0, 0, // no further directory
  );
}

const EXIF_HEADER = Uint8Array.of(0x45, 0x78, 0x69, 0x66, 0, 0); // "Exif\0\0"

function jpeg(bytes: Uint8Array): Uint8Array | null {
  const kept: Uint8Array[] = [];
  let at = 2, orientation = 0, ended = false;
  while (at + 1 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1]!;
    if (marker === 0xff) { at += 1; continue; }
    if (marker === 0xd9) { kept.push(bytes.subarray(at, at + 2)); ended = true; break; }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { kept.push(bytes.subarray(at, at + 2)); at += 2; continue; }
    if (at + 4 > bytes.length) return null;
    const end = at + 2 + ((bytes[at + 2]! << 8) | bytes[at + 3]!);
    if (end > bytes.length || end < at + 4) return null;
    if (marker === 0xda) {
      /* The picture itself: runs to the next marker that is not a restart. */
      let next = end;
      while (next + 1 < bytes.length && !(bytes[next] === 0xff && bytes[next + 1] !== 0 && bytes[next + 1] !== 0xff && !(bytes[next + 1]! >= 0xd0 && bytes[next + 1]! <= 0xd7))) next += 1;
      if (next + 1 >= bytes.length) next = bytes.length;
      kept.push(bytes.subarray(at, next));
      at = next;
      continue;
    }
    const label = text(bytes, at + 4, at + 18);
    if (marker === 0xe1 && label.startsWith('Exif\0\0') && !orientation) orientation = orientationOf(bytes.subarray(at + 10, end));
    /* Kept: what draws the picture and its colour (JFIF, the colour profile,
       Adobe's colour transform). Dropped: every other application block
       (place, device, XMP, IPTC, maker data, second pictures) and comments. */
    const application = marker >= 0xe0 && marker <= 0xef;
    const keep = !application ? marker !== 0xfe
      : marker === 0xe0 || (marker === 0xe2 && label.startsWith('ICC_PROFILE\0')) || (marker === 0xee && label.startsWith('Adobe'));
    if (keep) kept.push(bytes.subarray(at, end));
    at = end;
  }
  if (!ended && at < bytes.length) kept.push(bytes.subarray(at));
  const head: Uint8Array[] = [bytes.subarray(0, 2)];
  if (orientation) {
    const block = joined([Uint8Array.of(0xff, 0xe1, 0, 0), EXIF_HEADER, orientationOnly(orientation)]);
    block[3] = block.length - 2;
    /* After JFIF's own block when there is one, which must come first. */
    const first = kept[0];
    if (first && first[1] === 0xe0) head.push(kept.shift()!);
    head.push(block);
  }
  return joined([...head, ...kept]);
}

let crcTable: Uint32Array | null = null;
function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const PNG_DROPPED = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

function png(bytes: Uint8Array): Uint8Array | null {
  const data = view(bytes), kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let at = 8, orientation = 0, firstPixels = -1;
  while (at + 12 <= bytes.length) {
    const end = at + 12 + data.getUint32(at);
    if (end > bytes.length) return null;
    const type = text(bytes, at + 4, at + 8);
    if (type === 'eXIf' && !orientation) orientation = orientationOf(bytes.subarray(at + 8, end - 4));
    if (type === 'IDAT' && firstPixels < 0) firstPixels = kept.length;
    if (!PNG_DROPPED.has(type)) kept.push(bytes.subarray(at, end));
    at = end;
    if (type === 'IEND') break;
  }
  if (orientation && firstPixels > 0) {
    const tiff = orientationOnly(orientation), chunk = new Uint8Array(12 + tiff.length);
    view(chunk).setUint32(0, tiff.length);
    chunk.set([0x65, 0x58, 0x49, 0x66], 4); // "eXIf"
    chunk.set(tiff, 8);
    view(chunk).setUint32(8 + tiff.length, crc32(chunk.subarray(4, 8 + tiff.length)));
    kept.splice(firstPixels, 0, chunk);
  }
  return joined(kept);
}

function webp(bytes: Uint8Array): Uint8Array | null {
  const data = view(bytes), kept: Uint8Array[] = [];
  let at = 12, orientation = 0, extended: Uint8Array | null = null;
  const end = Math.min(bytes.length, 8 + data.getUint32(4, true));
  while (at + 8 <= end) {
    const size = data.getUint32(at + 4, true), next = at + 8 + size + (size & 1);
    if (at + 8 + size > end) return null;
    const type = text(bytes, at, at + 4);
    if (type === 'EXIF' && !orientation) {
      const body = bytes.subarray(at + 8, at + 8 + size);
      orientation = orientationOf(text(body, 0, 6) === 'Exif\0\0' ? body.subarray(6) : body);
    }
    if (type === 'VP8X') { extended = bytes.slice(at, Math.min(next, end)); kept.push(extended); }
    else if (type !== 'EXIF' && type !== 'XMP ') kept.push(bytes.subarray(at, Math.min(next, end)));
    at = next;
  }
  if (extended && extended.length > 8) {
    extended[8] = extended[8]! & ~0x0c; // no EXIF, no XMP
    if (orientation) {
      const tiff = orientationOnly(orientation), chunk = new Uint8Array(8 + tiff.length);
      chunk.set([0x45, 0x58, 0x49, 0x46], 0); // "EXIF"
      view(chunk).setUint32(4, tiff.length, true);
      chunk.set(tiff, 8);
      kept.push(chunk);
      extended[8] = extended[8]! | 0x08;
    }
  }
  const head = bytes.slice(0, 12);
  const out = joined([head, ...kept]);
  view(out).setUint32(4, out.length - 8, true);
  return out;
}

const GIF_KEPT_APPLICATIONS = new Set(['NETSCAPE2.0', 'ANIMEXTS1.0']);

function gif(bytes: Uint8Array): Uint8Array | null {
  const table = (flags: number) => (flags & 0x80 ? 3 * (1 << ((flags & 7) + 1)) : 0);
  /** Past a run of length-prefixed blocks and its closing zero. */
  const pastBlocks = (from: number) => {
    let at = from;
    while (at < bytes.length && bytes[at] !== 0) at += bytes[at]! + 1;
    return at + 1;
  };
  if (bytes.length < 13) return null;
  let at = 13 + table(bytes[10]!);
  const kept: Uint8Array[] = [bytes.subarray(0, at)];
  while (at < bytes.length) {
    const kind = bytes[at]!;
    if (kind === 0x3b) { kept.push(bytes.subarray(at, at + 1)); return joined(kept); }
    let end: number, keep = true;
    if (kind === 0x2c) {
      if (at + 10 > bytes.length) return null;
      end = pastBlocks(at + 10 + table(bytes[at + 9]!) + 1);
    } else if (kind === 0x21) {
      const label = bytes[at + 1];
      end = pastBlocks(at + 2);
      /* Comments go, and so does any application block that is not the loop count (XMP lives in one). */
      if (label === 0xfe || (label === 0xff && !GIF_KEPT_APPLICATIONS.has(text(bytes, at + 3, at + 14)))) keep = false;
    } else return null;
    if (end > bytes.length) return null;
    if (keep) kept.push(bytes.subarray(at, end));
    at = end;
  }
  return null;
}

type Box = { type: string; start: number; body: number; end: number };
function boxes(bytes: Uint8Array, from: number, to: number): Box[] {
  const data = view(bytes), found: Box[] = [];
  let at = from;
  while (at + 8 <= to) {
    let size = data.getUint32(at), body = at + 8;
    if (size === 1) {
      if (at + 16 > to || data.getUint32(at + 8) !== 0) break;
      size = data.getUint32(at + 12); body = at + 16;
    } else if (size === 0) size = to - at;
    if (size < body - at || at + size > to) break;
    found.push({ type: text(bytes, at + 4, at + 8), start: at, body, end: at + size });
    at += size;
  }
  return found;
}

/**
 * HEIC, HEIF, AVIF. The place and device sit in items of their own (`Exif`,
 * and XMP as a `mime` item), stored among the picture's bytes and found
 * through the item table. They are blanked WHERE THEY LIE, so no other
 * offset in the file moves. Which way up is a property of the picture
 * (`irot`), not of these items, and is untouched.
 */
function heif(bytes: Uint8Array): Uint8Array | null {
  const meta = boxes(bytes, 0, bytes.length).find((box) => box.type === 'meta');
  if (!meta) return null;
  const inside = boxes(bytes, meta.body + 4, meta.end), data = view(bytes);
  const list = inside.find((box) => box.type === 'iinf'), where = inside.find((box) => box.type === 'iloc'), held = inside.find((box) => box.type === 'idat');
  if (!list || !where) return null;

  const blanked = new Set<number>();
  const entriesFrom = list.body + (bytes[list.body] === 0 ? 6 : 8);
  for (const entry of boxes(bytes, entriesFrom, list.end)) {
    if (entry.type !== 'infe') continue;
    const version = bytes[entry.body]!;
    if (version < 2) continue;
    const idBytes = version === 2 ? 2 : 4;
    const id = idBytes === 2 ? data.getUint16(entry.body + 4) : data.getUint32(entry.body + 4);
    const type = text(bytes, entry.body + 4 + idBytes + 2, entry.body + 4 + idBytes + 6);
    /* Every `mime` item is descriptive (XMP); the picture's own items are coded pictures. */
    if (type === 'Exif' || type === 'mime') blanked.add(id);
  }
  if (!blanked.size) return bytes;

  const out = bytes.slice();
  const version = bytes[where.body]!;
  if (version > 2) return null;
  const offsetSize = bytes[where.body + 4]! >> 4, lengthSize = bytes[where.body + 4]! & 15;
  const baseSize = bytes[where.body + 5]! >> 4, indexSize = version ? bytes[where.body + 5]! & 15 : 0;
  let at = where.body + 6;
  const read = (size: number) => {
    if (at + size > where.end) throw new RangeError('item table runs past its box');
    let value = 0;
    for (let i = 0; i < size; i += 1) value = value * 256 + bytes[at + i]!;
    at += size;
    return value;
  };
  try {
    const items = read(version === 2 ? 4 : 2);
    for (let i = 0; i < items; i += 1) {
      const id = read(version === 2 ? 4 : 2);
      const method = version ? read(2) & 15 : 0;
      read(2);
      const base = read(baseSize), extents = read(2);
      for (let e = 0; e < extents; e += 1) {
        read(indexSize);
        const offset = read(offsetSize), length = read(lengthSize);
        if (!blanked.has(id)) continue;
        const origin = method === 0 ? 0 : method === 1 && held ? held.body : -1;
        const from = origin + base + offset, to = from + length;
        if (origin < 0 || to > out.length) return null;
        out.fill(0, from, to);
      }
    }
  } catch { return null; }
  return out;
}

/** The same picture with nothing in it but the picture (and which way up it goes). */
export function pictureWithoutMetadata(bytes: Uint8Array): Uint8Array {
  let cleaned: Uint8Array | null = null;
  try {
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) cleaned = jpeg(bytes);
    else if (bytes[0] === 0x89 && text(bytes, 1, 4) === 'PNG' && bytes.length >= 8) cleaned = png(bytes);
    else if (text(bytes, 0, 4) === 'RIFF' && text(bytes, 8, 12) === 'WEBP') cleaned = webp(bytes);
    else if (text(bytes, 0, 3) === 'GIF') cleaned = gif(bytes);
    else if (text(bytes, 4, 8) === 'ftyp') cleaned = heif(bytes);
  } catch { cleaned = null; }
  if (!cleaned) return bytes;
  if (cleaned.length === bytes.length && cleaned.every((byte, index) => byte === bytes[index])) return bytes;
  return cleaned;
}
