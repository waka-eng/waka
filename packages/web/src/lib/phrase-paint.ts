/**
 * ═══ THE PERSON'S PHOTO, AT NIGHT, WITH WAKA IN IT ════════════════════════
 *
 * WAKA comes up inside the photo holding their line, and the photo turns to
 * night round its light. A photo is never paper to write on: whatever it was,
 * a white beach or a dark street, it comes down to the same dark, and WAKA is
 * the light in it. Drawn from the shipped WAKA (`turnedPose`), so it is not a
 * likeness.
 *
 * Units: 360 wide.
 */
import { rampFromCss, rasterGrain } from '../canvas/palette';
import { OWNER_BEING } from '../character/body';
import { NUB_LIT, turnedPose } from '../character/raster';
import type { Phrase } from './phrase-of';
import { wordsLength } from './phrase-of';
import { LINE, linesOf, type Measure, type Placed } from './phrase-places';

export const WIDE = 360, TALL = 640;
const WAKA = 124, FEET = 0.904, LIP = 24, MARK = 'waka.im';
type Pen = CanvasRenderingContext2D;

export const font = (pen: Pen, face: string, size: number, weight: number) => { pen.font = `${weight} ${size}px ${face}`; };
export function measureWith(face: string): Measure {
  const pen = document.createElement('canvas').getContext('2d');
  return (text, size) => { if (!pen) return text.length * size; font(pen, face, 100, 400); return pen.measureText(text).width * size / 100; };
}

/** What WAKA holds: the paper's size round the line, and where its feet stand from the paper's top. */
export interface Card { lines: string[]; size: number; w: number; h: number; source?: string; sourceSize: number }
export function cardOf(phrase: Phrase, measure: Measure): Card {
  const long = wordsLength(phrase.text), fullest = 246;
  for (let size = long > 34 ? 17 : long > 22 ? 20 : long > 14 ? 23 : long > 7 ? 26 : 31; ; size -= 1) {
    /* A weight heavier than it was measured at runs a little wider. */
    const ways = linesOf(phrase.text, size, (text, at) => measure(text, at) * 1.05), way = ways.find(({ w }, at) => w <= fullest && (at > 0 || w <= 210 || size <= 20)) ?? ways.find(({ w }) => w <= fullest);
    if (!way && size > 12) continue;
    const { lines, w } = way ?? ways.at(-1)!, sourceSize = phrase.source ? Math.max(12, size * 0.62) : 0;
    return { lines, size, sourceSize, source: phrase.source, w: Math.max(132, Math.max(w, phrase.source ? measure(phrase.source, sourceSize) : 0) + 44), h: lines.length * size * 1.36 + (sourceSize ? sourceSize * 1.6 : 0) + 28 };
  }
}
/** The box of WAKA and what it holds, its middle at x and the paper's top at y. */
export const heldBox = (card: Card, x: number, y: number) => ({ x: x - card.w / 2, y: y - WAKA * 0.68, w: card.w, h: WAKA * 0.68 + card.h });
/** Anywhere in the picture, whole, and off the small name at the foot. */
export const heldWithin = (card: Card, x: number, y: number) => ({
  x: Math.min(Math.max(x, card.w / 2 + 12), WIDE - card.w / 2 - 12),
  y: Math.min(Math.max(y, WAKA * 0.68 + 14), TALL - 42 - card.h),
});
/** Where it comes up: the middle of the foot, or a corner of it where that covers plainly less (a face low in the photo). */
export function heldFirst(card: Card, ground?: Ground): { x: number; y: number } {
  const y = TALL - 42 - card.h, edge = card.w / 2 + 14, [middle, ...corners] = [WIDE / 2, edge, WIDE - edge].map(x => ({ x, y, busy: ground?.busy(heldBox(card, x, y)) ?? 0 }));
  const calm = corners.sort((a, b) => a.busy - b.busy)[0]!, to = middle!.busy > 0.08 && calm.busy < middle!.busy * 0.7 ? calm : middle!;
  return { x: to.x, y };
}

/** What the photo is like, read once from a small copy: how light it is, 0 to 1, and how much goes on in a part of it. */
export interface Ground { light: number; busy: (box: { x: number; y: number; w: number; h: number }) => number }
const SMALL = 36, SMALL_TALL = 64;
export function groundOf(sheet: CanvasImageSource): Ground {
  const small = document.createElement('canvas'); small.width = SMALL; small.height = SMALL_TALL;
  const pen = small.getContext('2d', { willReadFrequently: true });
  if (!pen) return { light: 0.5, busy: () => 0 };
  pen.drawImage(sheet, 0, 0, SMALL, SMALL_TALL);
  const { data } = pen.getImageData(0, 0, SMALL, SMALL_TALL), lit = Array.from({ length: SMALL * SMALL_TALL }, (_, at) => (0.3 * data[at * 4]! + 0.59 * data[at * 4 + 1]! + 0.11 * data[at * 4 + 2]!) / 255);
  return { light: lit.reduce((sum, one) => sum + one, 0) / lit.length, busy: box => busyIn(lit, box) };
}
/** How far apart light and dark lie in one part, 0 for an even wall. */
export function busyIn(lit: readonly number[], { x, y, w, h }: { x: number; y: number; w: number; h: number }): number {
  const k = SMALL / WIDE, inside = lit.filter((_, at) => { const cx = (at % SMALL + 0.5) / k, cy = (Math.floor(at / SMALL) + 0.5) / k; return cx >= x && cx <= x + w && cy >= y && cy <= y + h; });
  const mean = inside.reduce((sum, one) => sum + one, 0) / Math.max(1, inside.length);
  return Math.sqrt(inside.reduce((sum, one) => sum + (one - mean) ** 2, 0) / Math.max(1, inside.length));
}

/** The photo, filling the picture, once. */
export function photoSheet(photo: HTMLImageElement, scale: number): HTMLCanvasElement {
  const sheet = document.createElement('canvas'); sheet.width = Math.round(WIDE * scale); sheet.height = Math.round(TALL * scale);
  const w = photo.naturalWidth || 1, h = photo.naturalHeight || 1, k = Math.max(sheet.width / w, sheet.height / h);
  sheet.getContext('2d')?.drawImage(photo, (sheet.width - w * k) / 2, (sheet.height - h * k) / 2, w * k, h * k);
  return sheet;
}

const glow = (pen: Pen, x: number, y: number, reach: number, most: number) => {
  const light = pen.createRadialGradient(x, y, reach * 0.05, x, y, reach);
  for (const [at, alpha] of [[0, 0.6], [0.17, 0.44], [0.36, 0.19], [0.6, 0.065], [0.82, 0.015], [1, 0]] as const) light.addColorStop(at, `rgba(255, 237, 208, ${alpha * most})`);
  pen.fillStyle = light;
  pen.fillRect(x - reach, y - reach, reach * 2, reach * 2);
};

let grain: { tile: HTMLCanvasElement | null; made: CanvasPattern | null } | null = null;
function waka(pen: Pen, x: number, feet: number, scale: number, look: number) {
  const ramp = lamp ??= rampFromCss(document.documentElement);
  if (!grain) { const tile = rasterGrain(ramp.dorm); grain = { tile, made: tile ? pen.createPattern(tile, 'repeat') : null }; }
  pen.save();
  pen.translate(x - WAKA / 2, feet - WAKA * FEET);
  turnedPose(pen, WAKA, ramp, OWNER_BEING, 1, scale, 0, 0, look, grain.made);
  pen.restore();
}
let lamp: ReturnType<typeof rampFromCss> | null = null;

const hand = (pen: Pen, x: number, y: number, scale: number) => {
  const r = WAKA * 0.104, [red, green, blue] = NUB_LIT, light = pen.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  light.addColorStop(0, 'rgb(239, 233, 220)'); light.addColorStop(0.72, `rgb(${red}, ${green}, ${blue})`); light.addColorStop(1, 'rgb(179, 170, 155)');
  pen.save();
  pen.shadowColor = 'rgba(40, 32, 22, 0.5)'; pen.shadowBlur = 6 * scale; pen.shadowOffsetY = 2 * scale;
  pen.fillStyle = light; pen.beginPath(); pen.arc(x, y, r, 0, Math.PI * 2); pen.fill();
  pen.restore();
};

export interface PhotoScene { sheet: HTMLCanvasElement; ground: Ground; card: Card; face: string; x: number; y: number; /** 0 not yet, 1 night. */ night: number; /** 0 below the edge, 1 up. */ up: number }
export function paintPhoto(pen: Pen, { sheet, ground: { light }, card, face, x, y, night, up }: PhotoScene, scale: number) {
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.drawImage(sheet, 0, 0);
  pen.setTransform(scale, 0, 0, scale, 0, 0);
  const top = y + (1 - up) * (TALL + WAKA - y), feet = top + 16, middle = y - WAKA * 0.3;
  /* However pale it was, the far of it is as dark, and what is near WAKA has its light. */
  const dim = (to: number) => { const v = 1 - night + night * Math.min(1, to / Math.max(0.04, light)); return `rgb(${Math.round(247 * v)}, ${Math.round(251 * v)}, ${Math.min(255, Math.round(263 * v))})`; };
  pen.save();
  pen.globalCompositeOperation = 'multiply';
  const dark = pen.createRadialGradient(x, middle, 20, x, middle - 20, 500);
  for (const [at, to] of [[0, 0.42], [0.22, 0.34], [0.5, 0.21], [1, 0.1]] as const) dark.addColorStop(at, dim(to));
  pen.fillStyle = dark; pen.fillRect(0, 0, WIDE, TALL);
  pen.globalCompositeOperation = 'screen';
  glow(pen, x, middle, 280, 0.62 * night);
  pen.restore();
  if (up > 0) {
    waka(pen, x, feet, scale, up < 1 ? -0.4 : 0);
    pen.save();
    pen.shadowColor = 'rgba(255, 236, 204, 0.4)'; pen.shadowBlur = 46 * scale;
    const paper = pen.createLinearGradient(0, top, 0, top + card.h); paper.addColorStop(0, '#f3ead8'); paper.addColorStop(1, '#ddd0b8');
    pen.fillStyle = paper; pen.beginPath(); pen.roundRect(x - card.w / 2, top, card.w, card.h, LIP); pen.fill();
    pen.restore();
    pen.fillStyle = '#11131a'; pen.textAlign = 'center'; pen.textBaseline = 'middle';
    font(pen, face, card.size, 600);
    card.lines.forEach((line, at) => pen.fillText(line, x, top + 14 + card.size * 1.36 * (at + 0.5)));
    if (card.source) { font(pen, face, card.sourceSize, 400); pen.globalAlpha = 0.66; pen.fillText(card.source, x, top + card.h - 13 - card.sourceSize * 0.6); pen.globalAlpha = 1; }
    for (const side of [-1, 1]) hand(pen, x + side * WAKA * 0.4, top - 1, scale);
  }
  mark(pen, face, WIDE, TALL, scale, night);
}

/** The words on home's own picture: warm, and as bright as they are near WAKA. */
export function paintHome(pen: Pen, home: HTMLImageElement, placed: readonly Placed[], being: { x: number; y: number }, face: string, H: number, scale: number, shown = 1) {
  pen.setTransform(scale, 0, 0, scale, 0, 0);
  pen.drawImage(home, 0, 0, WIDE, H);
  for (const { lines, x, y, w, h, size, side, source, sourceSize } of placed) {
    const away = Math.hypot(x + w / 2 - being.x, y + h / 2 - being.y), near = Math.max(0, 1 - away / 330), at = side === 'center' ? x + w / 2 : side === 'right' ? x + w : x;
    pen.save();
    pen.globalAlpha = shown * (away < 90 ? 1 : away < 300 ? 1 - (away - 90) / 210 * 0.3 : 0.7);
    pen.fillStyle = '#fff2dc'; pen.textAlign = side; pen.textBaseline = 'alphabetic';
    pen.shadowColor = `rgba(255, 236, 204, ${0.26 + 0.34 * near})`; pen.shadowBlur = (8 + size * 0.4) * scale;
    font(pen, face, size, 400);
    lines.forEach((line, row) => pen.fillText(line, at, y + size * (LINE * row + 1.085)));
    if (source) { font(pen, face, sourceSize, 400); pen.fillText(source, at, y + lines.length * size * LINE + sourceSize * 1.1); }
    pen.restore();
  }
  mark(pen, face, WIDE, H, scale, 1);
}

function mark(pen: Pen, face: string, w: number, h: number, scale: number, shown: number) {
  pen.save();
  font(pen, face, 11, 400); pen.textAlign = 'center'; pen.textBaseline = 'middle';
  pen.shadowColor = 'rgba(2, 4, 10, 0.6)'; pen.shadowBlur = 4 * scale;
  pen.fillStyle = `rgba(255, 242, 220, ${0.62 * shown})`;
  pen.fillText(MARK, w / 2, h - 22);
  pen.restore();
}
