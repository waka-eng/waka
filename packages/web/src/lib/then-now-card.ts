/**
 * ═══ ME THEN, ME NOW: THE PICTURE (`components/ThenNowShare`; founder, 2026-12-31, of how a
 * thought changed: "more prettier", and before it "자랑하고 싶고!") ═══
 *
 * Two of WAKA, looking at each other. The small one, dim, says what it said then; the one below, lit, what it says
 * now. That is all of it: no reason between them, no "better", no count, and a day only where they asked for it.
 *
 * Drawn here, on the device, from what is on the screen. Nothing is sent anywhere, and no name or id is taken.
 *
 * TWO SHAPES, EACH CLEAR OF WHAT INSTAGRAM LAYS OVER IT. A story has the name over its top and the reply field over
 * its foot; a square is cut to three by four in a profile, so nothing said stands in the outer eighth of its sides.
 */
import { rampFromCss } from '../canvas/palette';
import { OWNER_BEING } from '../character/body';
import { restPose, towards } from '../character/raster';
import { FACE } from './face';
import { ArtifactLayoutError, SHARE_MARK, balanceArtifactText, cardFace, laySignedGrain, seeded, type ArtifactFormat, type ShareCardLayout } from './principle-artifact';

export interface ThenNowLine { /** "Me then", and the day where they put it on. */ label: string; text: string }
/** One of theirs, only where they pressed for it. */
export interface ThenNowSave { words: string; photo?: ImageBitmap | null }
export interface ThenNowContent { format: ArtifactFormat; then: ThenNowLine | null; now: ThenNowLine | null; save?: ThenNowSave | null }
type Measure = (text: string, size: number) => number;
interface Said { x: number; y: number; w: number; h: number; size: number; lines: string[]; label: string; labelY: number; labelSize: number; textY: number; padX: number }
export interface ThenNowPlaces { width: number; height: number; then: Said | null; now: Said | null; /** The middle and size of each body. */ small: Body | null; large: Body;
  save: { x: number; y: number; w: number; h: number; lines: string[]; size: number } | null; mark: { x: number; y: number } }
interface Body { x: number; y: number; size: number }

export const LEADING = 1.42;
/** What is said stands inside this, on each shape. */
export const CLEAR = { portrait: { left: 90, right: 990, top: 250, bottom: 1590 }, square: { left: 135, right: 945, top: 64, bottom: 1024 } } as const;
const LEAST = 24;

/** Two lines where they go in without getting small, else as many as it needs. */
function rowsOf(text: string, width: number, top: number, measure: Measure): { size: number; lines: string[] } {
  const at = (size: number) => ({ size, lines: balanceArtifactText(text, width, part => measure(part, size)) });
  /* Never under the least there is: it is three lines then, or one of sixty letters was too long where one of a hundred went in. */
  for (const by of [1, 0.94, 0.88, 0.82, 0.76, 0.7]) { const size = Math.round(top * by); if (size < LEAST) break; const rows = at(size); if (rows.lines.length <= 2) return rows; }
  return at(top);
}

/** Where each stands. Everything gets smaller together until it goes in; what never does is `too_long`. */
export function thenNowPlaces({ format, then, now, save }: Omit<ThenNowContent, 'save'> & { save?: { words: string; photo?: { width: number; height: number } | null } | null }, measure: Measure): ThenNowPlaces {
  if (!then && !now || [then, now].some(line => line && !line.text.trim())) throw new ArtifactLayoutError('empty');
  const tall = format === 'portrait', clear = CLEAR[format], width = 1080, height = tall ? 1920 : 1080, deep = clear.bottom - clear.top, wide = clear.right - clear.left;
  const alone = !then || !now;
  for (let by = 1; by > 0.42; by -= 0.04) {
    const small = then && now ? tall ? 194 : 122 : 0, large = Math.round((tall ? alone ? 430 : 364 : alone ? 270 : 214) * Math.max(0.72, by));
    const say = (line: ThenNowLine, top: number, most: number, dim: boolean): Omit<Said, 'x' | 'y'> => {
      const padX = tall ? 66 : 52, labelSize = tall ? dim ? 33 : 37 : dim ? 26 : 28, padTop = tall ? dim ? 35 : 42 : dim ? 22 : 26;
      const rows = rowsOf(line.text.trim(), most - padX * 2, Math.round(top * by), measure), labelW = measure(line.label, labelSize);
      const textY = padTop + labelSize * 1.4 + (tall ? 12 : 8);
      return { ...rows, label: line.label, labelSize, labelY: padTop, textY, padX, h: Math.round(textY + rows.lines.length * rows.size * LEADING + padTop),
        w: Math.round(Math.min(most, Math.max(labelW, (dim ? small : large) * 1.1 - padX * 2, ...rows.lines.map(part => measure(part, rows.size))) + padX * 2)) };
    };
    const above = then && now ? say(then, tall ? 51 : 36, tall ? 790 : 620, true) : null, below = say((now ?? then)!, tall ? alone ? 74 : 66 : alone ? 56 : 48, wide, false);
    if (Math.min(above?.size ?? 99, below.size) < LEAST) break;
    /* Its card, beside the small one, or over the bubble where there is no small one. */
    const cardW = save ? tall ? 346 : 236 : 0, cardLines = save && !save.photo ? balanceArtifactText(save.words.trim(), cardW - 48, part => measure(part, tall ? 35 : 26)) : [];
    const cardSize = tall ? 35 : 26, cardH = !save ? 0 : save.photo ? Math.round(cardW * (tall ? 0.8 : 0.7)) : Math.min(3, cardLines.length) * cardSize * 1.4 + 44;
    const smallH = small * 0.72, tailA = above ? tall ? 66 : 50 : 0, gap = above ? tall ? 70 : 24 : 0;
    const between = above ? Math.max(tailA + smallH + gap, cardH ? cardH + (tall ? 24 : 8) : 0) : cardH ? cardH - 14 : 0;
    /* Its name is under WAKA, past the bright of its light. */
    const tailB = tall ? 92 : 70, named = tall ? 122 : 66, total = (above?.h ?? 0) + between + below.h + tailB + large * 0.72 + named;
    if (total > deep) continue;
    const y = clear.top + (deep - total) / 2, belowY = Math.round(y + (above?.h ?? 0) + between);
    /* One to each side, and near enough to be looking at each other when what they say is short. */
    const span = !above || save ? wide : Math.min(wide, Math.max(above.w, below.w) + Math.min(above.w, below.w) * 0.4), left = Math.round((width - span) / 2), right = left + span;
    const belowX = above ? Math.round(right - below.w) : Math.round((width - below.w) / 2), middle = belowX + below.w / 2;
    const smallX = left + (above ? Math.min(above.w / 2, wide - cardW - small * 0.62 - 20) : 0);
    const under: Said = { ...below, x: belowX, y: belowY };
    return { width, height, then: above ? { ...above, x: left, y: Math.round(y) } : now ? null : under, now: now ? under : null,
      small: above ? { x: smallX, y: y + above.h + tailA + smallH / 2, size: small } : null,
      large: { x: middle, y: belowY + below.h + tailB + large * 0.36, size: large },
      save: save ? { x: above ? right - cardW : (width - cardW) / 2, y: belowY - cardH + (above ? tall ? 6 : -4 : 14), w: cardW, h: cardH, size: cardSize,
        lines: cardLines.length > 3 ? [...cardLines.slice(0, 2), `${Array.from(cardLines[2]!).slice(0, -1).join('').trimEnd()}…`] : cardLines } : null,
      mark: { x: middle, y: belowY + below.h + tailB + large * 0.72 + named - 13 } };
  }
  throw new ArtifactLayoutError('too_long');
}

const GLOW = '255,242,220', ON_LIGHT = '#15171d', IN = 12;

/** A line as the field that changes it is laid over it (`CardWords`). */
function field(said: Said, dim: boolean, page: { width: number; height: number }, family: string): ShareCardLayout {
  const fill = dim ? '#857e72' : '#ece2d3', radius = Math.min(60, said.h / 2), box = { x: said.x, y: said.y, w: said.w, h: said.h, radius, fill };
  const half = said.size * (LEADING - 1) / 2;
  return { ...page, bubble: box, text: { x: said.x + said.padX, y: said.y + said.textY + half, w: said.w - said.padX * 2, size: said.size, leading: LEADING, weight: 400, family, ink: ON_LIGHT, align: 'center' },
    /* Under its label, which is not theirs to type over, and inside the bubble's own edge. */
    edit: { x: said.x + IN, y: said.y + said.textY, w: said.w - IN * 2, h: said.h - said.textY, padTop: 0, padX: said.padX - IN, padBottom: 0, radiusTop: 0, radiusBottom: radius, rotation: 0, origin: { x: 540, y: 500 } } };
}

/** Where they are changed when nothing could be drawn at all: a line too long is made shorter where it would stand. */
export function blankFields(format: ArtifactFormat, then: boolean, now: boolean): ThenNowPicture['fields'] {
  const tall = format === 'portrait', page = { width: 1080, height: tall ? 1920 : 1080 }, clear = CLEAR[format];
  /* Room over the first for its marks, and under each for what is said of it. */
  const [over, between, under] = tall ? [0, 200, 0] : [40, 130, 190], top = clear.top + over, half = (clear.bottom - top - between - under) / 2;
  const at = (y: number, dim: boolean) => { const one = field({ x: clear.left, y, w: clear.right - clear.left, h: half, size: tall ? 34 : 28, lines: [], label: '', labelY: 0, labelSize: 0, textY: 24, padX: 52 }, dim, page, FACE); return { ...one, edit: { ...one.edit, y, h: half, padTop: 36, radiusTop: 60 } }; };
  return { ...(then ? { then: at(top, true) } : {}), ...(now ? { now: at(top + half + between, false) } : {}) };
}

export interface ThenNowPicture { blob: Blob; width: number; height: number; fields: { then?: ShareCardLayout; now?: ShareCardLayout } }

export async function renderThenNow(content: ThenNowContent): Promise<ThenNowPicture> {
  const { family } = await cardFace([content.then, content.now].map(line => line ? `${line.label}${line.text}` : '').join('') + (content.save?.words ?? ''));
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  if (!ctx) throw new ArtifactLayoutError('unavailable');
  const at = thenNowPlaces(content, (text, size) => { ctx.font = `400 ${size}px ${family}`; return ctx.measureText(text).width; });
  canvas.width = at.width; canvas.height = at.height;

  /* Home's own night, and its dust. */
  const night = ctx.createLinearGradient(0, 0, 0, at.height);
  night.addColorStop(0, '#080e19'); night.addColorStop(1, '#02040a');
  ctx.fillStyle = night; ctx.fillRect(0, 0, at.width, at.height);
  const rand = seeded(7);
  for (let i = 0; i < at.height / 24; i++) { const x = rand() * at.width, y = rand() * at.height, r = 0.8 + rand() * 1.8; ctx.fillStyle = `rgba(${GLOW},${0.05 + rand() * 0.16})`; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }

  const light = ({ x, y, size }: Body, strong: number) => {
    const reach = size * 2.1, lit = ctx.createRadialGradient(x, y, size * 0.2, x, y, reach);
    lit.addColorStop(0, `rgba(${GLOW},${strong})`); lit.addColorStop(0.3, `rgba(${GLOW},${strong * 0.32})`); lit.addColorStop(1, `rgba(${GLOW},0)`);
    ctx.fillStyle = lit; ctx.fillRect(0, 0, at.width, at.height);
  };
  const ramp = rampFromCss(document.documentElement);
  /* Drawn apart and laid down whole: a body half see-through showed its hands through itself. */
  const body = ({ x, y, size }: Body, look: { x: number; y: number }, dim: boolean) => {
    const own = document.createElement('canvas'), pen = own.getContext('2d'); own.width = own.height = Math.ceil(size * 2);
    if (!pen) return;
    pen.translate(size / 2, size / 2); restPose(pen, size, ramp, OWNER_BEING, dim ? 0.6 : 1, 1, null, 'open', 0, 0, look);
    ctx.save(); ctx.globalAlpha = dim ? 0.64 : 1; ctx.drawImage(own, x - size, y - size); ctx.restore();
  };
  const bubble = (said: Said, dim: boolean) => {
    const middle = said.x + said.w / 2, foot = said.y + said.h, big = !dim && content.format === 'portrait', fill = ctx.createRadialGradient(middle, said.y, 0, middle, said.y, said.w * 0.8);
    fill.addColorStop(0, dim ? '#8d867a' : '#f4ece0'); fill.addColorStop(1, dim ? '#7d766a' : '#e1d6c4');
    ctx.save(); ctx.fillStyle = fill; ctx.shadowColor = `rgba(${GLOW},${dim ? 0.12 : 0.42})`; ctx.shadowBlur = dim ? 20 : 46;
    ctx.beginPath(); ctx.roundRect(said.x, said.y, said.w, said.h, Math.min(60, said.h / 2)); ctx.fill();
    ctx.beginPath(); ctx.arc(tail(said), foot + 3, dim ? 14 : big ? 22 : 18, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(tail(said), foot + (dim ? 34 : big ? 50 : 40), dim ? 6 : 8, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    ctx.font = `500 ${said.labelSize}px ${family}`; ctx.fillStyle = dim ? '#322f29' : '#6b6458'; ctx.fillText(said.label, middle, said.y + said.labelY + said.labelSize * 0.7);
    ctx.font = `400 ${said.size}px ${family}`; ctx.fillStyle = ON_LIGHT;
    said.lines.forEach((line, row) => ctx.fillText(line, middle, said.y + said.textY + (row + 0.5) * said.size * LEADING));
  };
  const tail = (said: Said) => said === at.then && at.small ? at.small.x : said.x + said.w / 2;
  const both = at.small !== null, lower = (at.now ?? at.then)!;
  if (at.small) light(at.small, 0.16);
  light(at.large, 0.5);
  if (at.small && at.then) { bubble(at.then, true); body(at.small, turned(1, 1.15), true); }
  bubble(lower, false); body(at.large, both ? turned(-1, -0.9) : { x: 0, y: 0 }, false);
  if (at.save && content.save) {
    const { x, y, w, h, lines, size } = at.save, photo = content.save.photo;
    ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(0.05); ctx.translate(-w / 2, -h / 2);
    ctx.fillStyle = '#23262d'; ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 24; ctx.beginPath(); ctx.roundRect(0, 0, w, h, 34); ctx.fill(); ctx.shadowColor = 'transparent';
    if (photo) {
      const inset = 14, iw = w - inset * 2, ih = h - inset * 2, scale = Math.max(iw / photo.width, ih / photo.height), sw = iw / scale, sh = ih / scale;
      ctx.beginPath(); ctx.roundRect(inset, inset, iw, ih, 22); ctx.clip(); ctx.drawImage(photo, (photo.width - sw) / 2, (photo.height - sh) * 0.3, sw, sh, inset, inset, iw, ih);
    } else { ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = `400 ${size}px ${family}`; ctx.fillStyle = '#e8e2d6'; lines.forEach((line, row) => ctx.fillText(line, 24, 22 + (row + 0.5) * size * 1.4)); }
    ctx.restore();
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `500 26px ${family}`; ctx.fillStyle = '#8e887d'; ctx.fillText(SHARE_MARK, at.mark.x, at.mark.y);
  laySignedGrain(ctx, at.width, at.height);
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/png'));
  if (!blob) throw new ArtifactLayoutError('unavailable');
  const page = { width: at.width, height: at.height };
  return { blob, ...page, fields: { ...(at.then ? { then: field(at.then, both, page, family) } : {}), ...(at.now ? { now: field(at.now, false, page, family) } : {}) } };
}

/** At the other one, and still with a face to us. */
const turned = (x: number, y: number) => { const to = towards(x, y); return { x: to.x * 0.72, y: to.y > 0 ? 1.7 : to.y * 0.95 }; };
