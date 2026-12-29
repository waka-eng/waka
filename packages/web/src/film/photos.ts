/**
 * THEIR PHOTOS, SMALL ENOUGH FOR A PHONE TO HOLD while it makes a film: drawn
 * once onto a sheet no larger than the film needs, so nothing of the file itself
 * (where it was taken, on what) can reach what is sent. One that does not come is
 * done without.
 *
 * ASKED FOR BEFORE ANYTHING IS PICKED, and the same ones whatever is picked: a photo
 * asked for at a press would tell the server which line they pressed.
 */
import { cardPhotoFile } from "../lib/card-photo";
import type { FilmLine } from "../lib/report-parts";

const LONGEST = 1920;
const WAIT_MS = 15_000;
/** The first of what is offered, which stands best first. A line past them goes by without its photo. */
const READ_MOST = 12;

export type PhotoFiles = ReadonlyMap<string, Promise<Blob | null>>;
export function readPhotos(lines: readonly FilmLine[], signal: AbortSignal): PhotoFiles {
  const off = AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(WAIT_MS)]) : signal;
  return new Map([...new Set(lines.flatMap(line => line.photo ?? []))].slice(0, READ_MOST).map(id => [id, cardPhotoFile(id, off).catch(() => null)]));
}

async function drawn(file: Blob | null | undefined): Promise<HTMLCanvasElement[]> {
  if (!file) return [];
  try {
    const image = await createImageBitmap(file), by = Math.min(1, LONGEST / Math.max(image.width, image.height)), sheet = document.createElement("canvas");
    sheet.width = Math.max(1, Math.round(image.width * by)); sheet.height = Math.max(1, Math.round(image.height * by));
    sheet.getContext("2d")?.drawImage(image, 0, 0, sheet.width, sheet.height);
    image.close?.();
    return [sheet];
  } catch { return []; }
}
/** Those behind the lines that go by, in their order. One still on its way is waited for a little, and then done without. */
export const sheetsOf = async (ids: readonly string[], files: PhotoFiles, waitMs = 5000): Promise<HTMLCanvasElement[]> => {
  const late = new Promise<null>(done => setTimeout(done, waitMs, null));
  return (await Promise.all(ids.map(async id => drawn(await Promise.race([files.get(id), late]))))).flat();
};
