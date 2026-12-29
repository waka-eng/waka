/**
 * ═══ A PAGE OF THE REPORT, AS THE PICTURE SOMEBODY POSTS ══════════════════
 *
 * Founder, 2026-12-29: "무조건 인스타에 올리고 싶은 감성 만들어야해", "자랑 가능이
 * 젤 중요한듯", "이쁘고 감각적인거". Each part of the report is one 9:16 picture
 * that looks like a print from an exhibition of theirs: the poster, a work on
 * the wall, then and now, an empty frame for what is not there yet. The page
 * on the screen IS this picture, so nothing is drawn twice.
 *
 * It uses what sharing already has (the grain, the evened lines, the face)
 * and carries only what can be seen on it: no date, no time, no number, no id.
 *
 * `pair` is the private side. It is drawn the same way and never offered for
 * posting (`MAY_BE_POSTED`, `report-parts.ts`).
 */
import { FACE, REPORT_FACE, REPORT_FACE_NAME } from "./face";
import { formatMessage, t, type SupportedLocale } from "./locales";
import { ArtifactLayoutError, cardFace, laySignedGrain, wrapArtifactText } from "./principle-artifact";
import type { Paper } from "./report-paper";
import type { ReportPage } from "./report-parts";

export type ReportPhoto = CanvasImageSource & { width: number; height: number };

export const PAGE_W = 1080, PAGE_H = 1920;
/** What a story covers with its own name and reply box. Nothing is set in either. */
export const CLEAR_TOP = 250, CLEAR_BOTTOM = 340;
export const REPORT_MARK = "waka.im";
const LEFT = 84, WIDE = PAGE_W - LEFT * 2, FOOT = PAGE_H - CLEAR_BOTTOM;

/** Another line has to make the words this much larger: "다 / 풀어도 / 됨" was a list, and not a title. */
const MORE_LINES_FOR = 1.22;

type Measure = (text: string, size: number) => number;
export interface Fitted { size: number; lines: string[] }

/**
 * THE LARGEST THESE WORDS CAN STAND, BROKEN ONLY BETWEEN WORDS. Every number
 * of lines is tried, each at its most even break, and the one that lets the
 * words be largest is taken, the fewer lines where it is close. A line is never cut and never ends in dots: a
 * long one is set smaller. Only a single word too long for the paper at the
 * smallest size is broken, letter by letter.
 */
export function fitWords(text: string, box: { w: number; h: number; most: number; least: number; lines: number; leading: number }, measure: Measure): Fitted {
  const said = text.normalize("NFC").replace(/\s+/gu, " ").trim(), words = said.split(" ");
  if (!said) throw new ArtifactLayoutError("empty");
  const width = (from: number, to: number) => measure(words.slice(from, to).join(" "), 100) / 100;
  let best: Fitted | null = null;
  for (let count = 1; count <= Math.min(box.lines, words.length); count += 1) {
    const lines = evenly(words, count, width);
    const widest = Math.max(...lines.map(line => measure(line, 100) / 100));
    const size = Math.floor(Math.min(box.most, box.w / widest, box.h / (count * box.leading)));
    if (!best || size > best.size * MORE_LINES_FOR) best = { size, lines };
  }
  if (best!.size >= box.least) return best!;
  const lines = wrapArtifactText(said, box.w, part => measure(part, box.least));
  if (lines.length * box.least * box.leading > box.h) throw new ArtifactLayoutError("too_long");
  return { size: box.least, lines };
}

/** The break into `count` lines whose widest is narrowest. */
function evenly(words: string[], count: number, width: (from: number, to: number) => number): string[] {
  const from = Array.from({ length: count + 1 }, () => new Array<number>(words.length + 1).fill(Infinity));
  const cut = Array.from({ length: count + 1 }, () => new Array<number>(words.length + 1).fill(0));
  from[0]![0] = 0;
  for (let line = 1; line <= count; line += 1) for (let to = line; to <= words.length; to += 1) for (let at = line - 1; at < to; at += 1) {
    const worst = Math.max(from[line - 1]![at]!, width(at, to));
    if (worst < from[line]![to]!) { from[line]![to] = worst; cut[line]![to] = at; }
  }
  const lines: string[] = [];
  for (let line = count, to = words.length; line > 0; to = cut[line]![to]!, line -= 1) lines.unshift(words.slice(cut[line]![to]!, to).join(" "));
  return lines;
}

/** Large type is set closer than the file sets it. Hangul more than Latin, whose letters are fitted already. */
const closeness = (text: string) => (/\p{Script=Hangul}/u.test(text) ? -0.055 : -0.02);
const graphemes = (text: string) => typeof Intl.Segmenter === "function" ? Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), part => part.segment) : Array.from(text);

type Look = { face: string; weight: number; close?: boolean };
const TITLE: Look = { face: REPORT_FACE, weight: 900, close: true };

/** Draws, and says how wide. Letters are placed one by one where they stand closer, because not every phone's canvas can be told to. */
function put(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, look: Look, right = false): void {
  ctx.font = `${look.weight} ${size}px ${look.face}`;
  if (right) x -= widthOf(ctx, text, size, look);
  if (!look.close) { ctx.fillText(text, x, y); return; }
  const by = closeness(text) * size, letters = graphemes(text);
  let before = "";
  letters.forEach((letter, at) => { ctx.fillText(letter, x + ctx.measureText(before).width + by * at, y); before += letter; });
}
function widthOf(ctx: CanvasRenderingContext2D, text: string, size: number, look: Look): number {
  ctx.font = `${look.weight} ${size}px ${look.face}`;
  return ctx.measureText(text).width + (look.close ? closeness(text) * size * (graphemes(text).length - 1) : 0);
}
/** Lines from a top edge down; answers where the next thing may begin. The top is the top of the letters, not of the line. */
function lines(ctx: CanvasRenderingContext2D, fitted: Fitted, x: number, top: number, leading: number, look: Look, right = false): number {
  fitted.lines.forEach((line, at) => put(ctx, line, x, top + fitted.size * (0.88 + at * leading), fitted.size, look, right));
  return top + fitted.size * (1.02 + (fitted.lines.length - 1) * leading);
}

/** Fills the box from the photo's middle, never stretched. */
function hang(ctx: CanvasRenderingContext2D, photo: ReportPhoto, x: number, y: number, w: number, h: number): void {
  const by = Math.max(w / photo.width, h / photo.height), sw = w / by, sh = h / by;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(photo, (photo.width - sw) / 2, (photo.height - sh) / 2, sw, sh, x, y, w, h);
}

const SEASON = { winter: "reportWinter", spring: "reportSpring", summer: "reportSummer", autumn: "reportAutumn" } as const;

export function paintReportPage(ctx: CanvasRenderingContext2D, page: ReportPage, { paper, photo, locale, family = FACE }: { paper: Paper; photo?: ReportPhoto | null; locale: SupportedLocale; family?: string }): void {
  const has = photo && photo.width > 0 && photo.height > 0 ? photo : null;
  /* Then and now stands on the other side of the same paper. */
  const turned = page.kind === "turn" || (page.kind === "work" && !has);
  const ground = page.kind === "pair" ? "#f1efe9" : turned ? paper.ink : paper.paper, ink = page.kind === "pair" ? "#141414" : turned ? paper.paper : paper.ink;
  const small = (weight = 500): Look => ({ face: family, weight });
  const fit = (text: string, box: { w?: number; h: number; most: number; least?: number; lines: number; leading: number }, look: Look) =>
    fitWords(text, { w: WIDE, least: 30, ...box }, (part, size) => widthOf(ctx, part, size, look));
  const faint = (by: number, draw: () => void) => { ctx.save(); ctx.globalAlpha = by; draw(); ctx.restore(); };
  const mark = (right: boolean) => faint(0.55, () => put(ctx, REPORT_MARK, right ? PAGE_W - LEFT : LEFT, FOOT - 8, 22, small(), right));

  ctx.save();
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  ctx.fillStyle = ground; ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  laySignedGrain(ctx, PAGE_W, PAGE_H);
  ctx.fillStyle = ctx.strokeStyle = ink;

  if (page.kind === "poster") {
    const title = fit(page.title, { h: has ? 770 : 1000, most: 420, least: 56, lines: has ? 4 : 5, leading: 1.02 }, TITLE);
    lines(ctx, title, LEFT - title.size * 0.05, CLEAR_TOP + 8, 1.02, TITLE);
    const pw = 396, ph = 528;
    if (has) hang(ctx, has, PAGE_W - LEFT - pw, FOOT - ph, pw, ph);
    /* Whose, and three things of theirs, up from the mark. */
    const beside = has ? WIDE - pw - 48 : WIDE;
    const about = [{ text: formatMessage(locale, SEASON[page.season], { name: page.name }), look: small(700) }, ...page.things.slice(0, 3).map(text => ({ text, look: small() }))]
      .map(one => ({ ...one, set: fit(one.text, { w: beside, h: 100, most: 31, least: 22, lines: 2, leading: 1.4 }, one.look) }));
    let top = FOOT - 62 - about.reduce((sum, one) => sum + one.set.lines.length * one.set.size * 1.4 + 6, 0);
    for (const one of about) { lines(ctx, one.set, LEFT, top, 1.4, one.look); top += one.set.lines.length * one.set.size * 1.4 + 6; }
    mark(false);
  } else if (page.kind === "work") {
    const line = page.line ? fit(page.line, { h: 150, most: 35, least: 28, lines: 3, leading: 1.5 }, small()) : null;
    if (has) {
      const name = fit(page.name, { h: 190, most: 62, least: 38, lines: 2, leading: 1.25 }, TITLE);
      const under = 34 + name.size * (1.02 + (name.lines.length - 1) * 1.25) + (line ? 22 + line.lines.length * line.size * 1.5 : 0);
      /* The frame is the photo's own shape, as far as the paper allows, so little of it is cut. */
      const h = Math.min(FOOT - 60 - CLEAR_TOP - 20 - under, Math.max(WIDE * 0.7, Math.min(WIDE * 1.12, WIDE * has.height / has.width)));
      const top = CLEAR_TOP + 20 + Math.max(0, (FOOT - 60 - CLEAR_TOP - 20 - under - h) * 0.4);
      hang(ctx, has, LEFT, top, WIDE, h);
      const next = lines(ctx, name, LEFT, top + h + 34, 1.25, TITLE);
      if (line) lines(ctx, line, LEFT, next + 16, 1.5, small());
    } else {
      /* Nothing to hang, so their words are the work. */
      const name = fit(page.name, { h: 900, most: 300, least: 60, lines: 6, leading: 1.2 }, TITLE);
      const next = lines(ctx, name, LEFT, CLEAR_TOP + 60, 1.2, TITLE);
      if (line) lines(ctx, line, LEFT, Math.max(next + 60, FOOT - 240), 1.5, small());
    }
    mark(true);
  } else if (page.kind === "turn") {
    const then = fit(page.then, { h: 420, most: 92, least: 40, lines: 4, leading: 1.36 }, small(400));
    put(ctx, t(locale, "reportThen"), LEFT, CLEAR_TOP + 66, 34, small(600));
    faint(0.68, () => { lines(ctx, then, LEFT, CLEAR_TOP + 100, 1.36, small(400)); });
    const now = fit(page.now, { h: 560, most: 176, least: 56, lines: 5, leading: 1.16 }, TITLE);
    const top = FOOT - 100 - now.size * (1.02 + (now.lines.length - 1) * 1.16);
    lines(ctx, now, LEFT, top, 1.16, TITLE);
    put(ctx, t(locale, "reportNow"), LEFT, top - 30, 34, small(600));
    mark(false);
  } else if (page.kind === "want") {
    const thing = fit(page.thing, { h: 260, most: 76, least: 42, lines: 3, leading: 1.25 }, TITLE);
    const under = thing.size * (1.02 + (thing.lines.length - 1) * 1.25), h = FOOT - 60 - CLEAR_TOP - 20 - under - 110;
    ctx.lineWidth = 2; ctx.strokeRect(LEFT + 1, CLEAR_TOP + 21, WIDE - 2, h);
    const next = lines(ctx, thing, LEFT, CLEAR_TOP + 20 + h + 34, 1.25, TITLE);
    put(ctx, t(locale, "reportNotYet"), LEFT, next + 52, 35, small());
    mark(true);
  } else {
    const look: Look = { ...TITLE }, box = { w: WIDE * 0.86, h: 480, most: 92, least: 44, lines: 5, leading: 1.36 };
    const one = fit(page.one, box, look), other = fit(page.other, box, look), size = Math.min(one.size, other.size);
    /* Neither is said louder than the other. */
    const alike = (text: string) => fit(text, { ...box, most: size }, look);
    lines(ctx, alike(page.one), LEFT, CLEAR_TOP + 40, 1.36, look);
    const last = alike(page.other);
    lines(ctx, last, PAGE_W - LEFT, FOOT - 120 - last.size * (1.02 + (last.lines.length - 1) * 1.36), 1.36, look, true);
    faint(0.6, () => put(ctx, t(locale, "reportOnlyYou"), LEFT, FOOT - 8, 28, small()));
  }
  ctx.restore();
}

/** What a page says, for the picture's `alt`. */
export function wordsOnPage(page: ReportPage, locale: SupportedLocale): string {
  switch (page.kind) {
    case "poster": return [page.title, formatMessage(locale, SEASON[page.season], { name: page.name }), ...page.things.slice(0, 3)].join("\n");
    case "work": return [page.name, page.line].filter(Boolean).join("\n");
    case "turn": return [t(locale, "reportThen"), page.then, t(locale, "reportNow"), page.now].join("\n");
    case "want": return [page.thing, t(locale, "reportNotYet")].join("\n");
    case "pair": return [page.one, page.other].join("\n");
  }
}

const FACE_BY_MS = 4000;
/** The title's face, only its slices these words need. A picture made without it is a different picture, so it says whether it came. */
async function titleFace(words: string): Promise<boolean> {
  await import("../styles/font-report.css");
  if (!document.fonts) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const came = await Promise.race([document.fonts.load(`900 100px "${REPORT_FACE_NAME}"`, words), new Promise<null>(done => { timer = setTimeout(() => done(null), FACE_BY_MS); })]);
    return Boolean(came?.length);
  } catch { return false; } finally { clearTimeout(timer); }
}

export async function renderReportPage(page: ReportPage, look: { paper: Paper; photo?: ReportPhoto | null; locale: SupportedLocale }): Promise<{ blob: Blob; words: string; fallbackFont: boolean }> {
  const words = wordsOnPage(page, look.locale);
  const [came, { family, fallbackFont }] = await Promise.all([titleFace(words), cardFace(`${words}${REPORT_MARK}`)]);
  const canvas = document.createElement("canvas");
  canvas.width = PAGE_W; canvas.height = PAGE_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ArtifactLayoutError("unavailable");
  paintReportPage(ctx, page, { ...look, family });
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, "image/png"));
  canvas.width = canvas.height = 0;
  if (!blob) throw new ArtifactLayoutError("unavailable");
  return { blob, words, fallbackFont: fallbackFont || !came };
}
