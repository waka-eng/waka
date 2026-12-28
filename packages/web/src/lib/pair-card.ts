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

const SIDE = 1080, MARGIN = 84, GAP = 24, PAD = 38, CARD_W = (SIDE - MARGIN * 2 - GAP) / 2, CARD_MAX = 430;
const LEADING = 1.5, SIZES = [42, 40, 38, 36, 34, 32];
const GLOW = '255,242,220', PAPER = '#d7cdbb', ON_PAPER = '#11131a', CARD = '#25272d', INK = '#efe9dc';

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

  /* Measured first, so the whole of it stands in the middle of the card. */
  const fit = fitPair(sides.map(side => side.photo ? '' : side.words.trim()), CARD_W - PAD * 2, CARD_MAX - PAD * 2, measure);
  const cardH = sides.some(side => side.photo) ? CARD_MAX : Math.max(250, PAD * 2 + Math.max(...fit.lines.map(rows => rows.length)) * fit.size * LEADING);
  const askSize = 43, askLine = askSize * 1.4;
  const askRows = balanceArtifactText(asks, SIDE - MARGIN * 2 - 120, text => measure(text, askSize));
  const bubbleW = Math.max(...askRows.map(row => measure(row, askSize))) + 104, bubbleH = askRows.length * askLine + 52;
  const being = 250, tail = 20;
  const whole = cardH + 60 + bubbleH + tail + 46 + being * 0.63;
  const top = Math.round(Math.max(MARGIN * 0.75, (SIDE - whole) / 2 - 8)), bubbleTop = top + cardH + 60, bubbleFoot = bubbleTop + bubbleH, beingTop = bubbleFoot + tail + 46 - being * 0.17;

  const light = ctx.createRadialGradient(SIDE / 2, beingTop + being * 0.55, being * 0.2, SIDE / 2, beingTop + being * 0.55, being * 1.35);
  light.addColorStop(0, `rgba(${GLOW},0.72)`); light.addColorStop(0.45, `rgba(${GLOW},0.22)`); light.addColorStop(1, `rgba(${GLOW},0)`);
  ctx.fillStyle = light; ctx.fillRect(0, 0, SIDE, SIDE);

  ctx.textBaseline = 'top';
  sides.forEach((side, at) => {
    const x = MARGIN + at * (CARD_W + GAP);
    ctx.save(); ctx.beginPath(); rounded(ctx, x, top, CARD_W, cardH, 40); ctx.fillStyle = CARD; ctx.fill();
    if (side.photo) {
      ctx.clip();
      const { width, height } = side.photo, scale = Math.max(CARD_W / width, cardH / height), w = CARD_W / scale, h = cardH / scale;
      ctx.drawImage(side.photo, (width - w) / 2, (height - h) * 0.12, w, h, x, top, CARD_W, cardH);
    } else {
      ctx.font = `400 ${fit.size}px ${family}`; ctx.fillStyle = INK;
      const lead = (fit.size * (LEADING - 1)) / 2;
      fit.lines[at]!.forEach((row, line) => ctx.fillText(row, x + PAD, top + PAD + lead + line * fit.size * LEADING));
    }
    ctx.restore();
  });
  /* The light that says they meet. It does not say how. */
  const meet = { x: SIDE / 2, y: top + cardH / 2, r: 104 }, spark = ctx.createRadialGradient(meet.x, meet.y, 0, meet.x, meet.y, meet.r);
  spark.addColorStop(0, '#fffaf0'); spark.addColorStop(0.07, '#fffaf0'); spark.addColorStop(0.14, 'rgba(255,226,184,0.62)'); spark.addColorStop(0.42, 'rgba(255,226,184,0.2)'); spark.addColorStop(1, 'rgba(255,226,184,0)');
  ctx.fillStyle = spark; ctx.fillRect(meet.x - meet.r, meet.y - meet.r, meet.r * 2, meet.r * 2);

  /* And the creature asks. */
  const left = (SIDE - bubbleW) / 2;
  const bubble = () => { ctx.beginPath(); rounded(ctx, left, bubbleTop, bubbleW, bubbleH, Math.min(50, bubbleH / 2));
    ctx.moveTo(SIDE / 2 - 24, bubbleFoot - 1); ctx.quadraticCurveTo(SIDE / 2 - 5, bubbleFoot + tail - 4, SIDE / 2, bubbleFoot + tail); ctx.quadraticCurveTo(SIDE / 2 + 5, bubbleFoot + tail - 4, SIDE / 2 + 24, bubbleFoot - 1); ctx.closePath(); };
  ctx.save(); ctx.fillStyle = PAPER;
  for (const [blur, alpha] of [[190, 0.05], [86, 0.1], [30, 0.2]] as const) { ctx.shadowColor = `rgba(${GLOW},${alpha})`; ctx.shadowBlur = blur; bubble(); ctx.fill(); }
  ctx.restore();
  ctx.font = `400 ${askSize}px ${family}`; ctx.fillStyle = ON_PAPER; ctx.textAlign = 'center';
  askRows.forEach((row, line) => ctx.fillText(row, SIDE / 2, bubbleTop + 26 + (askLine - askSize) / 2 + line * askLine));
  ctx.textAlign = 'left';
  ctx.save(); ctx.translate((SIDE - being) / 2, beingTop);
  restPose(ctx, being, rampFromCss(document.documentElement), OWNER_BEING, 1, 1);
  ctx.restore();

  ctx.font = `500 24px ${family}`; ctx.fillStyle = '#8e887d';
  ctx.fillText(SHARE_MARK, SIDE - MARGIN - ctx.measureText(SHARE_MARK).width, SIDE - 60 - 24);
  laySignedGrain(ctx, SIDE, SIDE);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new ArtifactLayoutError('unavailable')), 'image/png'));
}
