/**
 * THEIR PHOTOS, SMALL ENOUGH FOR A PHONE TO HOLD while it makes a film: drawn
 * once onto a sheet no larger than the film needs, so nothing of the file itself
 * (where it was taken, on what) can reach what is sent. One that does not come is
 * done without.
 */
import { cardPhoto } from "../lib/card-photo";

const LONGEST = 1920;
const WAIT_MS = 5000;

async function one(id: string, off: AbortSignal): Promise<HTMLCanvasElement | null> {
  try {
    const image = await cardPhoto(id, off), by = Math.min(1, LONGEST / Math.max(image.width, image.height)), sheet = document.createElement("canvas");
    sheet.width = Math.max(1, Math.round(image.width * by)); sheet.height = Math.max(1, Math.round(image.height * by));
    sheet.getContext("2d")?.drawImage(image, 0, 0, sheet.width, sheet.height);
    image.close?.();
    return sheet;
  } catch { return null; }
}

export async function filmPhotosOf(ids: readonly string[]): Promise<Map<string, HTMLCanvasElement>> {
  const off = new AbortController(), timer = setTimeout(() => off.abort(), WAIT_MS);
  try {
    const come = await Promise.all(ids.map(id => one(id, off.signal)));
    return new Map(ids.flatMap((id, i) => come[i] ? [[id, come[i]!] as const] : []));
  } finally { clearTimeout(timer); }
}
