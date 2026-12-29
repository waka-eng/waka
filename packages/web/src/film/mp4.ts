/**
 * ONE SILENT FILM, WRITTEN AS AN MP4. The browser makes the pictures into
 * H.264 (`make-film.ts`); this only puts them in the box Instagram opens. No
 * package: a film with one track and an even clock needs a page of code, and
 * every byte of it is fixed by ISO/IEC 14496-12 and -15.
 *
 * It holds nothing but the pictures and their clock: no place, no name, no
 * device, and no date either (the file's own two dates are left at nought).
 */
export interface FilmPart { bytes: Uint8Array; /** When it is shown, in microseconds. */ at: number; key: boolean }
export interface FilmColour { primaries: number; transfer: number; matrix: number; full: boolean }
export interface FilmTrack { width: number; height: number; fps: number; /** `avcC`, as the encoder hands it over. */ setup: Uint8Array; colour?: FilmColour; /** In the order they were made, which is not always the order they are shown. */ parts: readonly FilmPart[] }

type Piece = Uint8Array | readonly number[];
const u16 = (n: number) => [(n >>> 8) & 255, n & 255], u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const ascii = (text: string) => [...text].map(letter => letter.charCodeAt(0));
const none = (count: number) => new Array<number>(count).fill(0);
function join(pieces: readonly Piece[]): Uint8Array {
  const out = new Uint8Array(pieces.reduce((sum, piece) => sum + piece.length, 0));
  let at = 0;
  for (const piece of pieces) { out.set(piece, at); at += piece.length; }
  return out;
}
const box = (name: string, ...inside: Piece[]) => { const body = join(inside); return join([u32(body.length + 8), ascii(name), body]); };
const full = (name: string, version: number, flags: number, ...inside: Piece[]) => box(name, [version, ...u32(flags).slice(1)], ...inside);
const table = (rows: readonly (readonly number[])[]) => join([u32(rows.length), ...rows]);
/** Straight up, neither turned nor scaled. */
const UPRIGHT = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);
/** One picture is this many ticks of the clock, so any number of them a second is exact. */
const TICKS = 1000;

export function writeMp4({ width, height, fps, setup, colour, parts }: FilmTrack): Blob {
  const scale = fps * TICKS, lasts = parts.length * TICKS, nth = (part: FilmPart) => Math.round((part.at * fps) / 1e6);
  /* An encoder may make a picture before one that is shown earlier. Then every
     picture says how far from its making it is shown, and the film starts at
     the first one shown. */
  const shown = parts.map((part, made) => nth(part) - made), late = Math.max(0, -Math.min(0, ...shown)), turned = shown.some(by => by !== 0);
  const sizes = parts.map(part => part.bytes.length);
  const film = (starts: number) => {
    const picture = box("avc1", none(6), u16(1), none(16), u16(width), u16(height), u32(0x480000), u32(0x480000), none(4), u16(1), none(32), u16(24), u16(0xffff), box("avcC", setup),
      ...(colour ? [box("colr", ascii("nclx"), u16(colour.primaries), u16(colour.transfer), u16(colour.matrix), [colour.full ? 128 : 0])] : []));
    const samples = box("stbl", full("stsd", 0, 0, u32(1), picture), full("stts", 0, 0, table([[...u32(parts.length), ...u32(TICKS)]])),
      ...(turned ? [full("ctts", 0, 0, table(shown.map(by => [...u32(1), ...u32((by + late) * TICKS)])))] : []),
      full("stss", 0, 0, table(parts.flatMap((part, i) => part.key ? [u32(i + 1)] : []))), full("stsc", 0, 0, table([[...u32(1), ...u32(parts.length), ...u32(1)]])),
      full("stsz", 0, 0, u32(0), table(sizes.map(u32))), full("stco", 0, 0, table([u32(starts)])));
    return box("moov", full("mvhd", 0, 0, none(8), u32(scale), u32(lasts), u32(0x10000), u16(0x100), none(10), UPRIGHT, none(24), u32(2)),
      box("trak", full("tkhd", 0, 3, none(8), u32(1), none(4), u32(lasts), none(16), UPRIGHT, u32(width * 65536), u32(height * 65536)),
        ...(late ? [box("edts", full("elst", 0, 0, table([[...u32(lasts), ...u32(late * TICKS), ...u32(0x10000)]])))] : []),
        box("mdia", full("mdhd", 0, 0, none(8), u32(scale), u32(lasts), u16(0x55c4), none(2)), full("hdlr", 0, 0, none(4), ascii("vide"), none(12), [0]),
          box("minf", full("vmhd", 0, 1, none(8)), box("dinf", full("dref", 0, 0, table([[...full("url ", 0, 1)]]))), samples))));
  };
  const head = box("ftyp", ascii("isom"), u32(512), ascii("isomiso2avc1mp41"));
  /* The table of contents goes first, so it opens before all of it has come. */
  const starts = head.length + film(0).length + 8;
  return new Blob([head, film(starts), join([u32(sizes.reduce((sum, size) => sum + size, 8)), ascii("mdat")]), ...parts.map(part => part.bytes)] as BlobPart[], { type: "video/mp4" });
}
