/**
 * ═══ TRIM THE OTHER PHONE OFF THE PICTURE (founder, 2026-11-27, approving
 * "Trim the other phone off the picture" on the picture-saves board) ═══════
 *
 * A screenshot carries another phone's clock, its app's header and its tab
 * bar, and on a saved inspiration's page those push the words the person
 * saved it for below the fold. So the page SHOWS it trimmed. Display only:
 * the stored file is never touched, the full-screen view shows it whole, and
 * a download is the original.
 *
 * WHY HERE AND NOT ON THE SERVER. The brief preferred a crop box stored when
 * the server reads the image. The API has no PNG decoder (screenshots are
 * PNG or HEIC; only JPEG and HEIF decode there today), a stored box needs a
 * column and so a migration, and every picture saved before it would stay
 * untrimmed until re-read. The browser already holds the decoded picture, so
 * a 390px-wide sample of it (about one pixel per point) answers in a few
 * milliseconds, for every picture, old or new, with no model call. If the
 * server ever stores a box, `trimBox` is the rule to move there: it is pure
 * and reads only pixels.
 *
 * ONLY WHAT IS CERTAINLY NOT THEIRS (2026-12-30). Its header and its tab bar
 * went too, and a cut went through a face and a name, because the first row of
 * a post stood close under the clock. Never through what somebody saved:
 *
 *   STATUS BAR   a phone-tall picture whose top rows hold a clock at one side
 *                AND icons at the other with NOTHING between them, on one
 *                ground, and an empty band under them. It ends at that band.
 *   EMPTY FOOT   rows of one ground with no mark in them at all, down to the
 *                last (the home indicator is not a mark). Some of it stays.
 *
 * Every doubt keeps the picture whole.
 * REPLACES the header and tab bar cuts of 2026-11-27.
 */

/** Fractions of the picture's height hidden at its top and its bottom. */
export interface Trim { top: number; bottom: number }

export const NO_TRIM: Trim = Object.freeze({ top: 0, bottom: 0 });

/** Phones are at least 19.5:9 now; 1.9 keeps a 16:9 photo out. */
const PHONE_TALL = 1.9;
/** The analysis sample's width: about one pixel per point of a phone's
    screen, so a header's one-point hairline survives the downscale. */
const SAMPLE_WIDTH = 390;
/** Never more of the height than this off its empty foot. */
const MAX_FOOT = 0.45;
/** Channel distance under which two colours are the same ground. */
const SAME = 18;
/** And over which a row is no longer that ground. */
const LINE = 6;
/** A row with less than this share of it off its ground has nothing in it. */
const EMPTY = 0.004;

type Rgb = [number, number, number];
const far = (a: Rgb, b: Rgb, limit = SAME) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])) > limit;

interface Row { ground: Rgb; busy: (from: number, to: number) => number }

/** Rows read on demand and kept: only the bands the cuts look at are ever
    sorted (code review, 2026-11-28). */
function rowReader(data: ArrayLike<number>, width: number): (y: number) => Row {
  const cache = new Map<number, Row>();
  const pixel = (x: number, y: number): Rgb => { const i = (y * width + x) * 4; return [data[i]!, data[i + 1]!, data[i + 2]!]; };
  return (y: number) => {
    const hit = cache.get(y);
    if (hit) return hit;
    const chan = (c: number) => {
      const values = new Uint8Array(width);
      for (let x = 0; x < width; x++) values[x] = data[(y * width + x) * 4 + c]!;
      values.sort();
      return values[width >> 1]!;
    };
    const ground: Rgb = [chan(0), chan(1), chan(2)];
    const off = (x: number) => far(pixel(x, y), ground);
    const row: Row = {
      ground,
      busy: (from, to) => {
        const a = Math.floor(from * width), b = Math.ceil(to * width);
        let n = 0;
        for (let x = a; x < b; x++) if (off(x)) n++;
        return n / Math.max(1, b - a);
      },
    };
    cache.set(y, row);
    return row;
  };
}

/**
 * Where the status bar ends and the empty foot begins, as fractions of the
 * height. `data` is RGBA, row-major, `width` x `height`.
 */
export function trimBox(data: ArrayLike<number>, width: number, height: number): Trim {
  if (width < 8 || height < width * PHONE_TALL) return NO_TRIM;
  const rowAt = rowReader(data, width);
  return { top: statusBar(rowAt, width) / height, bottom: emptyFoot(rowAt, width, height) / height };
}

/** Measured off iPhone screenshots (2026-11-27): 44 to 62pt of 375 to 430pt wide, 0.11 to 0.16 of the width. */
function statusBar(rowAt: (y: number) => Row, width: number): number {
  const cap = Math.round(width * 0.17), band = Math.max(2, Math.round(width * 0.02)), paper = rowAt(0).ground;
  let last = -1, left = false, right = false, gap = 0;
  for (let y = 0; y < cap; y++) {
    const row = rowAt(y);
    if (far(row.ground, paper)) break;
    if (row.busy(0, 1) < EMPTY) { if (last >= 0) gap++; continue; }
    if (gap >= band) break;
    if (row.busy(0.36, 0.64) > 0.04) return 0;
    if (row.busy(0, 0.3) > 0.06) left = true;
    if (row.busy(0.7, 1) > 0.06) right = true;
    last = y; gap = 0;
  }
  if (!left || !right || gap < band || last < Math.round(width * 0.03)) return 0;
  /* Half the empty band under the clock stays, as the page's top margin. */
  return last + 1 + Math.floor(gap / 2);
}

function emptyFoot(rowAt: (y: number) => Row, width: number, height: number): number {
  const foot = rowAt(height - 1).ground, home = height - Math.round(width * 0.09), most = Math.floor(height * MAX_FOOT);
  let empty = 0;
  for (let y = height - 1; empty < most; y--, empty++) {
    const row = rowAt(y);
    if (far(row.ground, foot, LINE) || (y >= home ? Math.max(row.busy(0, 0.28), row.busy(0.72, 1)) : row.busy(0, 1)) >= EMPTY) break;
  }
  const kept = Math.round(width * 0.06);
  return empty > 2 * kept ? empty - kept : 0;
}

/**
 * The trim of a loaded picture, read off a small sample of it. A picture
 * whose pixels the page may not read (no CORS) is shown whole.
 */
export function readTrim(image: HTMLImageElement): Trim {
  const w = image.naturalWidth, h = image.naturalHeight;
  if (!w || !h || h < w * PHONE_TALL) return NO_TRIM;
  try {
    const width = Math.min(SAMPLE_WIDTH, w), height = Math.round(width * h / w);
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return NO_TRIM;
    context.drawImage(image, 0, 0, width, height);
    return trimBox(context.getImageData(0, 0, width, height).data, width, height);
  } catch {
    return NO_TRIM;
  }
}
