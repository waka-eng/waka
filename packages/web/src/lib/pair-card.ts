/**
 * ═══ TWO OF MINE, FOR A FRIEND TO JOIN (`components/PairShare`) ══════════
 *
 * The picture a person hands to a friend after they have found a pair: their
 * two saves, the light between them, and the creature asking. What joins them
 * is NOT on it: the friend says what they see, and the two of them talk.
 *
 * Drawn here, on the device, from what is on the screen. Nothing is sent
 * anywhere, and no name, date or id is taken.
 */
import { OWNER_BEING } from '../character/body';
import { restPose } from '../character/raster';
import { rampFromCss } from '../canvas/palette';
import { ArtifactLayoutError, SHARE_MARK, balanceArtifactText, cardFace, laySignedGrain, seeded, wrapArtifactText } from './principle-artifact';

/** One of the two: its picture where it has one, as its card on home, else its words. */
export type PairCardSide = { words: string; photo?: ImageBitmap | null };

const SIDE = 1080, MARGIN = 96, WIDE = SIDE - MARGIN * 2;
const LEADING = 1.5, SIZES = [50, 46, 42, 40, 38, 36, 34, 32], ASK_SIZES = [84, 76, 68];
const GLOW = '255,242,220', WARM = '#fff0d6', INK = '#d9d3c7';

/** The largest size both fit at, so neither looks more said than the other.
    At the smallest, one that is still too long ends on a whole line, and says
    that it goes on. */
export function fitPair(words: readonly string[], width: number, height: number, measure: (text: string, size: number) => number): { size: number; lines: string[][] } {
  for (const size of SIZES) {
    const lines = words.map(text => balanceArtifactText(text, width, part => measure(part, size)));
    if (lines.every(rows => rows.length * size * LEADING <= height)) return { size, lines };
  }
  const size = SIZES.at(-1)!, most = Math.floor(height / (size * LEADING));
  return { size, lines: words.map(text => {
    const rows = wrapArtifactText(text, width, part => measure(part, size));
    if (rows.length <= most) return rows;
    let last = rows[most - 1]!;
    /* Cut between words, unless the row is one long word. */
    while (last && measure(`${last}…`, size) > width) last = /\S\s+\S+$/u.test(last) ? last.replace(/\s+\S+$/u, '') : Array.from(last).slice(0, -1).join('');
    return [...rows.slice(0, most - 1), `${last.trimEnd()}…`];
  }) };
}

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export async function renderPairCard({ sides, asks }: { sides: readonly [PairCardSide, PairCardSide]; asks: string }): Promise<Blob> {
  if (sides.some(side => !side.photo && !side.words.trim())) throw new ArtifactLayoutError('empty');
  const { family } = await cardFace([asks, ...sides.map(side => side.words)].join('\n'));
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = SIDE;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new ArtifactLayoutError('unavailable');
  const measure = (text: string, size: number) => { ctx.font = `400 ${size}px ${family}`; return ctx.measureText(text).width; };

  /* Home's own night, and its dust. */
  const night = ctx.createLinearGradient(0, 0, 0, SIDE);
  night.addColorStop(0, '#070d16'); night.addColorStop(1, '#02040a');
  ctx.fillStyle = night; ctx.fillRect(0, 0, SIDE, SIDE);
  const rand = seeded(7);
  for (let i = 0; i < 46; i++) { const x = rand() * SIDE, y = rand() * SIDE, r = 0.8 + rand() * 1.8; ctx.fillStyle = `rgba(${GLOW},${0.05 + rand() * 0.16})`; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }

  /* ═══ THE QUESTION FIRST, AND THE SQUARE FILLED (founder, 2026-12-28, of
     two cards over a bubble: "디자인이 이상해") ═══ The question is what a
     friend is handed, so it is read first and largest. The two are plain
     words, or a picture, with the light between them, as on their page
     (`LinePage`). WAKA is small at the foot, and its light is the floor. What
     is between the two ends stands in the middle of what they leave. */
  const being = 200, beingH = being * 0.66;
  const askSize = ASK_SIZES.find(size => balanceArtifactText(asks, WIDE, text => measure(text, size)).length <= 2) ?? ASK_SIZES.at(-1)!;
  const askRows = balanceArtifactText(asks, WIDE, text => measure(text, askSize)), askLine = askSize * 1.28, askH = askRows.length * askLine;
  const photos = sides.filter(side => side.photo).length, photoH = photos === 2 ? 400 : 300, sparkH = 92;
  /* What the words may take: all that the question, the light, the creature and a picture leave. */
  const spare = SIDE - MARGIN * 2 - askH - 56 - sparkH - beingH - 40 - (photos === 1 ? photoH : 0);
  const fit = fitPair(sides.map(side => side.photo ? '' : side.words.trim()), WIDE - 40, photos ? spare : spare / 2, measure);
  const row = fit.size * LEADING;
  const sideH = (at: number) => sides[at]!.photo ? photoH : fit.lines[at]!.length * row;
  const body = photos === 2 ? photoH : sideH(0) + sparkH + sideH(1);
  const beingTop = SIDE - MARGIN - beingH, bodyTop = MARGIN + askH + (beingTop - MARGIN - askH - body) / 2 - 6;
  const X = (width: number) => (SIDE - width) / 2;
  const cy = beingTop + beingH * 0.55, light = ctx.createRadialGradient(SIDE / 2, cy, being * 0.2, SIDE / 2, cy, being * 2.4);
  light.addColorStop(0, `rgba(${GLOW},0.62)`); light.addColorStop(0.28, `rgba(${GLOW},0.2)`); light.addColorStop(1, `rgba(${GLOW},0)`);
  ctx.fillStyle = light; ctx.fillRect(0, 0, SIDE, SIDE);
  ctx.save(); ctx.translate((SIDE - being) / 2, beingTop - being * 0.17); restPose(ctx, being, rampFromCss(document.documentElement), OWNER_BEING, 1, 1); ctx.restore();
  ctx.textBaseline = 'top';
  ctx.font = `500 ${askSize}px ${family}`; ctx.fillStyle = WARM; ctx.shadowColor = `rgba(${GLOW},0.45)`; ctx.shadowBlur = 34;
  askRows.forEach((text, line) => ctx.fillText(text, X(ctx.measureText(text).width), MARGIN + line * askLine)); ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
  let y = bodyTop;
  const spark = (cx: number, cy: number, r: number) => {
    const lit = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    lit.addColorStop(0, '#fffaf0'); lit.addColorStop(0.09, '#fffaf0'); lit.addColorStop(0.16, 'rgba(255,226,184,0.5)'); lit.addColorStop(0.44, 'rgba(255,226,184,0.16)'); lit.addColorStop(1, 'rgba(255,226,184,0)');
    ctx.fillStyle = lit; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  };
  const picture = (photo: ImageBitmap, x: number, top: number, w: number) => {
    ctx.save(); ctx.beginPath(); rounded(ctx, x, top, w, photoH, 36); ctx.clip();
    const scale = Math.max(w / photo.width, photoH / photo.height), sw = w / scale, sh = photoH / scale;
    ctx.drawImage(photo, (photo.width - sw) / 2, (photo.height - sh) * 0.12, sw, sh, x, top, w, photoH); ctx.restore();
  };
  if (photos === 2) { const w = (WIDE - 24) / 2; sides.forEach((side, at) => picture(side.photo!, MARGIN + at * (w + 24), y, w)); spark(SIDE / 2, y + photoH / 2, 80); }
  else sides.forEach((side, at) => {
    if (side.photo) { const w = Math.min(WIDE, Math.max(photoH, side.photo.width / side.photo.height * photoH)); picture(side.photo, X(w), y, w); }
    else { ctx.font = `400 ${fit.size}px ${family}`; ctx.fillStyle = INK; fit.lines[at]!.forEach((text, line) => ctx.fillText(text, X(ctx.measureText(text).width), y + (row - fit.size) / 2 + line * row)); }
    y += sideH(at);
    if (!at) { spark(SIDE / 2, y + sparkH / 2, 64); y += sparkH; }
  });

  ctx.font = `500 24px ${family}`; ctx.fillStyle = '#8e887d';
  ctx.fillText(SHARE_MARK, SIDE - MARGIN - ctx.measureText(SHARE_MARK).width, SIDE - 60 - 24);
  laySignedGrain(ctx, SIDE, SIDE);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new ArtifactLayoutError('unavailable')), 'image/png'));
}
