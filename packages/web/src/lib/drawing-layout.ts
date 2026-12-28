/**
 * ═══ ANY VALID SPEC, DRAWN CLEANLY OR NOT AT ALL (founder, 2026-12-28) ═══
 *
 * The one place a drawing's geometry is decided. A model said what the things
 * are and how they relate (`drawing-spec.ts`); this lays them out, at the
 * width it is given, in either language, and then CHECKS ITS OWN WORK: no two
 * words overlap, no line crosses a word, nothing leaves the frame, no two
 * links cross. A layout that fails its own check is tried once more as the
 * plainest arrangement (rows, in the order the links run), and when that
 * fails too there is no drawing. In the sketches this came from, labels sat
 * on lines; the check is what ends that for good.
 *
 * ROWS ARE THE GROUND EVERY OTHER ARRANGEMENT STANDS ON. Meeting, branching
 * and layered are the same rows with different links. The rest have a middle
 * of their own (rings, two fields, a beam, a circle, a time line, two
 * directions), and whatever else the spec holds hangs above or below it.
 *
 * Text is measured from a table of widths, a little wide on purpose, so the
 * same spec gives the same drawing on every device and in the API's own check.
 * Pure: no DOM.
 */
import type { DrawingLink, DrawingSource, DrawingSpec, DrawingThing } from './drawing-spec';

export type DrawingForm = 'idea' | DrawingSource;
type Point = readonly [number, number];
export interface DrawnNode {
  id: string; form: DrawingForm; lit: boolean; state?: 'not_taken' | 'not_yet';
  x: number; y: number; w: number; h: number;
  lines: string[]; textY: number; size: number; leading: number;
  dot: Point | null; step: number;
}
export interface DrawnLine { d: string; points: Point[]; dotted: boolean; lit: boolean; head: string | null; step: number; /** Endpoints' things: a line may touch these alone. */ of: string[]; quiet?: boolean }
export interface DrawnShape { kind: 'ellipse' | 'ring' | 'stand'; x: number; y: number; w: number; h: number; r: number; dotted: boolean; lit: boolean; form: DrawingForm; step: number }
export interface DrawnWord { text: string; x: number; y: number; w: number; h: number }
export interface Drawing { width: number; height: number; nodes: DrawnNode[]; lines: DrawnLine[]; shapes: DrawnShape[]; words: DrawnWord[]; lens: { d: string; step: number } | null; steps: number; as: string }

export const DRAWING_MIN_WIDTH = 300;
export const DRAWING_MAX_WIDTH = 460;
/** The tallest a drawing may stand: it shares a phone's screen with the words it is about. */
export const DRAWING_MAX_HEIGHT = 330;
const PAD = 6;

/* ── words ─────────────────────────────────────────────────────────────── */
const NARROW = /[iljtfrI.,:;'’‘!|()[\]·]/u, WIDE = /[mwMW@%—…]/u;
export function textWidth(text: string, size: number): number {
  let em = 0;
  for (const char of text) em += /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7a3\uff00-\uffef]/u.test(char) ? 0.9 : char === ' ' ? 0.26 : NARROW.test(char) ? 0.34 : WIDE.test(char) ? 0.92 : /[A-Z0-9]/u.test(char) ? 0.7 : 0.58;
  return em * size;
}
/** In as few lines as fit, then as even as those lines allow; null when a word or the whole cannot. */
export function wrapWords(text: string, max: number, size: number, most = 3): string[] | null {
  const words = text.trim().split(/\s+/u), widths = words.map(word => textWidth(word, size)), space = textWidth(' ', size);
  if (widths.some(width => width > max)) return null;
  const at = (limit: number) => {
    const lines: string[][] = [[]]; let used = 0;
    words.forEach((word, index) => {
      const next = used ? used + space + widths[index]! : widths[index]!;
      if (next > limit && used) { lines.push([word]); used = widths[index]!; } else { lines.at(-1)!.push(word); used = next; }
    });
    return lines.map(line => line.join(' '));
  };
  const first = at(max);
  if (first.length > most) return null;
  let best = first;
  for (let limit = max; limit >= Math.max(...widths); limit -= 4) { const tried = at(limit); if (tried.length > first.length) break; best = tried; }
  return best;
}

/* ── one thing ─────────────────────────────────────────────────────────── */
interface Made { thing: DrawingThing; form: DrawingForm; lit: boolean; lines: string[]; size: number; leading: number; w: number; h: number; dotted: boolean; dot: boolean }
const FACE = { idea: [14.5, 20], lit: [16, 22], inspiration: [13.5, 18], line: [13.5, 18], principle: [13.5, 18] } as const;
function make(thing: DrawingThing, form: DrawingForm, lit: boolean, max: number, dot = true, most = 3): Made | null {
  const [size, leading] = form === 'idea' && lit ? FACE.lit : FACE[form];
  const [padX, padY] = form === 'idea' ? [0, 0] : [14, 9];
  const lines = wrapWords(thing.words, max - padX * 2, size, most);
  if (!lines) return null;
  const hasDot = dot && form === 'idea';
  return { thing, form, lit, lines, size, leading, dot: hasDot, dotted: thing.state !== undefined,
    w: Math.ceil(Math.max(...lines.map(line => textWidth(line, size)))) + padX * 2, h: lines.length * leading + padY * 2 + (hasDot ? (lit ? 22 : 16) : 0) };
}
const place = (made: Made, cx: number, y: number): DrawnNode => ({ id: made.thing.id, form: made.form, lit: made.lit, ...(made.thing.state ? { state: made.thing.state } : {}),
  x: cx - made.w / 2, y, w: made.w, h: made.h, lines: made.lines, size: made.size, leading: made.leading, step: 0,
  textY: made.dot ? y + (made.lit ? 22 : 16) : made.form === 'idea' ? y : y + 9, dot: made.dot ? [cx, y + (made.lit ? 7 : 5)] : null });

/* ── lines ─────────────────────────────────────────────────────────────── */
const n = (value: number) => Math.round(value * 10) / 10;
const curve = (a: Point, b: Point, c: Point, d: Point): Point[] => Array.from({ length: 19 }, (_, at) => { const t = at / 18, u = 1 - t;
  return [u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]] as const; });
const say = (points: readonly Point[]) => points.map((point, at) => `${at ? 'L' : 'M'}${n(point[0])} ${n(point[1])}`).join('');
function headAt(points: readonly Point[], size = 4.5): string {
  const end = points.at(-1)!, back = points.at(-3) ?? points[0]!, angle = Math.atan2(end[1] - back[1], end[0] - back[0]);
  const wing = (turn: number) => `${n(end[0] - size * Math.cos(angle + turn))} ${n(end[1] - size * Math.sin(angle + turn))}`;
  return `M${wing(0.6)}L${n(end[0])} ${n(end[1])}L${wing(-0.6)}`;
}
interface Draft { nodes: DrawnNode[]; lines: DrawnLine[]; shapes: DrawnShape[]; words: DrawnWord[]; lens?: string; height: number; as: string }
type Kinds = ReadonlyMap<string, DrawingForm>;
type Ports = Map<string, { top?: Point; bottom?: Point }>;

/** Down (or up) from one row to the next: straight out of its own thing, then across in the space between rows only. */
function between(link: DrawingLink, from: Point, to: Point, band: readonly [number, number], look: { dotted: boolean; lit: boolean }): DrawnLine[] {
  const mid = (band[1] - band[0]) * 0.55, points: Point[] = [from, ...curve([from[0], band[0]], [from[0], band[0] + mid], [to[0], band[1] - mid], [to[0], band[1]]), to];
  const base = { ...look, head: null, step: 0, of: [link.from, link.to] };
  if (link.how !== 'pulls') return [{ ...base, d: say(points), points }];
  /* Pulling against: two lines that stop short of each other, each with a bar. */
  const at = Math.floor(points.length / 2), one = points.slice(0, at), other = points.slice(at + 1).reverse();
  return [one, other].map(half => { const end = half.at(-1)!, back = half.at(-3) ?? half[0]!, angle = Math.atan2(end[1] - back[1], end[0] - back[0]) + Math.PI / 2;
    return { ...base, d: say(half), points: half, head: `M${n(end[0] - 6 * Math.cos(angle))} ${n(end[1] - 6 * Math.sin(angle))}L${n(end[0] + 6 * Math.cos(angle))} ${n(end[1] + 6 * Math.sin(angle))}` }; });
}

/* ── rows ──────────────────────────────────────────────────────────────── */
/** Above or below, as the relation reads: what holds a thing up stands under it. */
const upper = (link: DrawingLink) => (link.how === 'holds_up' ? [link.to, link.from] : [link.from, link.to]) as [string, string];
function permutations<T>(items: readonly T[]): T[][] { return items.length < 2 ? [[...items]] : items.flatMap((item, at) => permutations([...items.slice(0, at), ...items.slice(at + 1)]).map(rest => [item, ...rest])); }

function rows(spec: DrawingSpec, kinds: Kinds, width: number): Draft | null {
  const ids = spec.things.map(thing => thing.id), byId = new Map(spec.things.map(thing => [thing.id, thing]));
  if (!spec.links.length) return null;
  const down: Array<{ link: DrawingLink; a: string; b: string }> = [], back: DrawingLink[] = [];
  const reaches = (from: string, to: string, seen = new Set<string>()): boolean => from === to || down.some(edge => edge.a === from && !seen.has(edge.b) && (seen.add(edge.b), reaches(edge.b, to, seen)));
  for (const link of spec.links) { const [a, b] = upper(link); if (reaches(b, a)) back.push(link); else down.push({ link, a, b }); }
  if (back.length > 1) return null;
  const rank = new Map(ids.map(id => [id, 0]));
  for (let turn = 0; turn < ids.length; turn += 1) for (const edge of down) rank.set(edge.b, Math.max(rank.get(edge.b)!, rank.get(edge.a)! + 1));
  /* A thing that only leads somewhere stands just above it, not at the very top. */
  for (const id of [...ids].reverse()) if (!down.some(edge => edge.b === id)) { const next = down.filter(edge => edge.a === id).map(edge => rank.get(edge.b)!); if (next.length) rank.set(id, Math.min(...next) - 1); }
  const wide = width - PAD * 2 - (back.length ? 60 : 0), form = (id: string) => kinds.get(id) ?? 'idea';
  /* A sentence that would be squeezed in its row stands on the other side of what it relates to. */
  for (const id of ids) {
    if (form(id) !== 'line' && form(id) !== 'principle') continue;
    const mates = ids.filter(other => other !== id && rank.get(other) === rank.get(id)), mine = down.filter(edge => edge.a === id || edge.b === id);
    if (!mates.length || mine.length !== 1) continue;
    const other = mine[0]!.a === id ? mine[0]!.b : mine[0]!.a, side = rank.get(other)! * 2 - rank.get(id)!;
    if (ids.some(each => rank.get(each) === side)) continue;
    rank.set(id, side); [mine[0]!.a, mine[0]!.b] = [mine[0]!.b, mine[0]!.a];
  }
  const low = Math.min(...rank.values());
  const levels: string[][] = Array.from({ length: Math.max(...rank.values()) - low + 1 }, () => []);
  for (const id of ids) levels[rank.get(id)! - low]!.push(id);
  if (levels.some(level => !level.length || level.length > 3) || levels.length > 5) return null;
  /* A link past a row passes through a gap kept for it. */
  const steps: Array<{ link: DrawingLink; a: string; b: string; first: boolean; last: boolean }> = [];
  down.forEach((edge, at) => {
    const from = rank.get(edge.a)! - low, to = rank.get(edge.b)! - low; let prior = edge.a;
    for (let level = from + 1; level < to; level += 1) { const gap = `~${at}:${level}`; levels[level]!.push(gap); steps.push({ link: edge.link, a: prior, b: gap, first: prior === edge.a, last: false }); prior = gap; }
    steps.push({ link: edge.link, a: prior, b: edge.b, first: prior === edge.a, last: true });
  });
  const gapWidth = 18, gutter = 14, centre = PAD + (back.length ? 30 : 0) + wide / 2;
  const boxes = new Map<string, Made>();
  for (const level of levels) {
    const real = level.filter(id => !id.startsWith('~')), gaps = level.length - real.length;
    const most = Math.min(real.length === 1 && !gaps ? 290 : 220, (wide - gaps * (gapWidth + gutter) - (real.length - 1) * gutter) / real.length);
    for (const id of real) { const made = make(byId.get(id)!, form(id), id === spec.lit, most); if (!made) return null; boxes.set(id, made); }
  }
  const boxWidth = (id: string) => boxes.get(id)?.w ?? gapWidth;
  const lay = (order: string[][]) => {
    const x = new Map<string, number>();
    order.forEach((level) => {
      const spread = Math.min(level.length > 1 ? 34 : 0, level.length > 1 ? (wide - level.reduce((sum, id) => sum + boxWidth(id), 0)) / (level.length - 1) : 0);
      const total = level.reduce((sum, id) => sum + boxWidth(id), 0) + Math.max(gutter, spread) * (level.length - 1);
      let left = centre - total / 2;
      for (const id of level) { x.set(id, left + boxWidth(id) / 2); left += boxWidth(id) + Math.max(gutter, spread); }
    });
    /* A thing under (or over) one other lines up with it when nothing is in the way. */
    const settle = (level: string[], beside: (id: string) => string[]) => {
      const wanted = level.map(id => { const near = beside(id); return near.length ? near.reduce((sum, other) => sum + x.get(other)!, 0) / near.length : x.get(id)!; });
      /* Two that want the same spot make space, each giving as little as it must. */
      for (let at = 1; at < level.length; at += 1) wanted[at] = Math.max(wanted[at]!, wanted[at - 1]! + (boxWidth(level[at - 1]!) + boxWidth(level[at]!)) / 2 + gutter);
      const over = Math.max(0, wanted.at(-1)! + boxWidth(level.at(-1)!) / 2 - (centre + wide / 2)), short = Math.max(0, centre - wide / 2 - (wanted[0]! - boxWidth(level[0]!) / 2));
      if (over && short) return;
      wanted.forEach((at, index) => { wanted[index] = at - over + short; });
      if (wanted[0]! - boxWidth(level[0]!) / 2 < centre - wide / 2 - 0.5 || wanted.at(-1)! + boxWidth(level.at(-1)!) / 2 > centre + wide / 2 + 0.5) return;
      level.forEach((id, at) => x.set(id, wanted[at]!));
    };
    for (let at = 1; at < order.length; at += 1) settle(order[at]!, id => steps.filter(step => step.b === id).map(step => step.a));
    for (let at = order.length - 2; at >= 0; at -= 1) if (order[at]!.length === 1) settle(order[at]!, id => steps.filter(step => step.a === id).map(step => step.b));
    return x;
  };
  const crossings = (x: Map<string, number>) => { let count = 0;
    for (let i = 0; i < steps.length; i += 1) for (let j = i + 1; j < steps.length; j += 1) { const p = steps[i]!, q = steps[j]!;
      if (levels.findIndex(level => level.includes(p.a)) !== levels.findIndex(level => level.includes(q.a))) continue;
      if ((x.get(p.a)! - x.get(q.a)!) * (x.get(p.b)! - x.get(q.b)!) < -1) count += 1; }
    return count; };
  /* A few things: every order of every row is tried, the spec's own first. */
  let best: { order: string[][]; x: Map<string, number> } | null = null;
  const walk = (at: number, chosen: string[][]): boolean => {
    if (at === levels.length) { const x = lay(chosen); if (crossings(x)) return false; best = { order: chosen, x }; return true; }
    return permutations(levels[at]!).some(order => walk(at + 1, [...chosen, order]));
  };
  walk(0, []);
  const found = best as { order: string[][]; x: Map<string, number> } | null;
  if (!found) return null;
  const nodes = new Map<string, DrawnNode>(), band: Array<{ top: number; bottom: number }> = [];
  let y = PAD;
  found.order.forEach((level, at) => {
    const tall = Math.max(0, ...level.map(id => boxes.get(id)?.h ?? 0));
    for (const id of level) { const made = boxes.get(id); if (made) nodes.set(id, place(made, found.x.get(id)!, at === 0 ? y + tall - made.h : y)); }
    band.push({ top: y, bottom: y + tall }); y += tall + (levels.length > 3 ? 26 : 34);
  });
  const lines: DrawnLine[] = [], look = (link: DrawingLink) => ({ dotted: [link.from, link.to].some(id => byId.get(id)!.state !== undefined), lit: link.to === spec.lit || link.from === spec.lit });
  for (const step of steps) {
    const level = found.order.findIndex(row => row.includes(step.a)), a = nodes.get(step.a), b = nodes.get(step.b), xa = found.x.get(step.a)!, xb = found.x.get(step.b)!;
    lines.push(...between(step.first && step.last ? step.link : { ...step.link, how: step.link.how === 'pulls' ? 'leads' : step.link.how },
      [xa, a ? a.y + a.h + 6 : band[level]!.top], [xb, b ? b.y - (b.dot ? 3 : 1) : band[level + 1]!.bottom], [Math.max(band[level]!.bottom + 6, 0), band[level + 1]!.top - 3], look(step.link)));
  }
  for (const link of back) {
    const [from, to] = [nodes.get(link.from)!, nodes.get(link.to)!], right = ids.every(id => nodes.get(id)!.x + nodes.get(id)!.w <= width - 28) && (from.x + from.w / 2 + to.x + to.w / 2) / 2 >= width / 2 - 1;
    const side = right ? 1 : -1, edge = right ? width + 14 : -14, y1 = from.y + from.h / 2, y2 = to.y + to.h / 2;
    const start: Point = [right ? from.x + from.w + 6 : from.x - 6, y1], end: Point = [right ? to.x + to.w + 6 : to.x - 6, y2];
    const points = curve(start, [edge + side * 4, y1], [edge + side * 4, y2], end);
    lines.push({ d: say(points), points, head: headAt(points), step: 0, of: [link.from, link.to], ...look(link) });
  }
  return { nodes: [...nodes.values()], lines, shapes: [], words: [], height: y - (levels.length > 3 ? 26 : 34) + PAD, as: 'rows' };
}

/* ── the arrangements with a middle of their own ───────────────────────── */
type Core = Draft & { ports: Ports };
type Maker = (spec: DrawingSpec, kinds: Kinds, width: number, now: string) => Core | null;
const core = (as: string): Core => ({ nodes: [], lines: [], shapes: [], words: [], height: 0, as, ports: new Map() });
const endWord = (text: string, cx: number, y: number): DrawnWord => { const w = Math.ceil(textWidth(text, 12.5)); return { text, x: cx - w / 2, y, w, h: 17 }; };
const straight = (from: Point, to: Point, look: Partial<DrawnLine> = {}): DrawnLine => ({ d: say([from, to]), points: Array.from({ length: 9 }, (_, at) => [from[0] + (to[0] - from[0]) * at / 8, from[1] + (to[1] - from[1]) * at / 8] as const), dotted: false, lit: false, head: null, step: 0, of: [], ...look });

/** Rings, the outermost first. The last ring may hold two or three side by side. */
const inside: Maker = (spec, kinds, width) => {
  const holds = spec.links.filter(link => link.how === 'contains'), chain: string[][] = [];
  if (holds.length) {
    let level = [...new Set(holds.map(link => link.from))].filter(id => !holds.some(link => link.to === id));
    while (level.length) { chain.push(level); level = [...new Set(level.flatMap(id => holds.filter(link => link.from === id).map(link => link.to)))]; if (chain.length > 5) return null; }
  } else chain.push(...spec.things.map(thing => [thing.id]));
  if (chain.length < 2 || chain.length > 4 || chain.slice(0, -1).some(level => level.length !== 1) || chain.at(-1)!.length > 2) return null;
  const out = core('inside'), byId = new Map(spec.things.map(thing => [thing.id, thing])), inset = 18, whole = Math.min(width - PAD * 2, 380);
  let y = PAD; const tops: number[] = [];
  for (const [at, level] of chain.slice(0, -1).entries()) {
    tops.push(y); const made = make(byId.get(level[0]!)!, kinds.get(level[0]!) ?? 'idea', level[0] === spec.lit, whole - at * inset * 2 - 40, false, 2);
    if (!made) return null;
    out.nodes.push(place(made, width / 2, y + 12)); y += 12 + made.h + 14;
  }
  const last = chain.at(-1)!, space = whole - (chain.length - 1) * inset * 2 - 24, mades = last.map(id => make(byId.get(id)!, kinds.get(id) ?? 'idea', id === spec.lit, (space - (last.length - 1) * 16) / last.length));
  if (mades.some(made => !made)) return null;
  y += 4; mades.forEach((made, at) => out.nodes.push(place(made!, width / 2 + (at - (last.length - 1) / 2) * (space / last.length), y)));
  y += Math.max(...mades.map(made => made!.h)) + 16;
  for (const [at, level] of chain.slice(0, -1).entries()) {
    const thing = byId.get(level[0]!)!, x = width / 2 - whole / 2 + at * inset;
    out.shapes.push({ kind: 'ring', x, y: tops[at]!, w: whole - at * inset * 2, h: y + (chain.length - 2 - at) * 12 - tops[at]!, r: 26 - at * 5, dotted: thing.state !== undefined, lit: thing.id === spec.lit, form: 'idea', step: 0 });
  }
  out.height = y + (chain.length - 2) * 12 + PAD;
  out.ports.set(chain[0]![0]!, { top: [width / 2, tops[0]! - 1], bottom: [width / 2, out.height - PAD + 1] });
  return out;
};

/** Two fields and what both hold, lit where they cross. */
const beside: Maker = (spec, kinds, width) => {
  const shares = spec.links.filter(link => link.how === 'shares'), middle = spec.things.find(thing => shares.filter(link => link.to === thing.id).length === 2);
  if (!middle) return null;
  const [left, right] = shares.filter(link => link.to === middle.id).map(link => spec.things.find(thing => thing.id === link.from)!);
  const out = core('beside'), whole = Math.min(width - PAD * 2, 400), rx = whole * 0.325, cxs = [width / 2 - whole / 2 + rx, width / 2 + whole / 2 - rx] as const, lensHalf = rx - (cxs[1] - cxs[0]) / 2;
  const lit = make(middle, kinds.get(middle.id) ?? 'idea', middle.id === spec.lit, lensHalf * 2 - 14, false), alone = whole / 2 - lensHalf;
  const sides = [left!, right!].map(thing => make(thing, kinds.get(thing.id) ?? 'idea', thing.id === spec.lit, alone - 20, false));
  if (!lit || sides.some(side => !side)) return null;
  /* Tall enough that every word stands inside its own field, corners and all. */
  let ry = 0;
  for (ry = 58; ry <= 96; ry += 2) {
    const within = (px: number, py: number, cx: number) => ((px - cx) / rx) ** 2 + (py / ry) ** 2;
    const holdsBox = (made: Made, x: number, cx: number, most: number) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([sx, sy]) => within(x + sx! * made.w / 2, sy! * made.h / 2, cx) <= most);
    if (holdsBox(lit, width / 2, cxs[0], 0.97) && holdsBox(lit, width / 2, cxs[1], 0.97) && sides.every((side, at) => holdsBox(side!, width / 2 + (at ? 1 : -1) * (lensHalf + alone / 2 - 3), cxs[at]!, 0.97))) break;
  }
  if (ry > 96) return null;
  const cy = PAD + ry, cross = ry * Math.sqrt(Math.max(0, 1 - (((cxs[1] - cxs[0]) / 2) / rx) ** 2));
  sides.forEach((side, at) => { const cx = cxs[at]!; out.nodes.push(place(side!, width / 2 + (at ? 1 : -1) * (lensHalf + alone / 2 - 3), cy - side!.h / 2));
    out.shapes.push({ kind: 'ellipse', x: cx - rx, y: cy - ry, w: rx * 2, h: ry * 2, r: 0, dotted: side!.dotted, lit: side!.lit, form: side!.form, step: 0 });
    out.ports.set(side!.thing.id, { top: [cx + (at ? 1 : -1) * rx * 0.25, cy - ry * 0.97 - 1], bottom: [cx + (at ? 1 : -1) * rx * 0.25, cy + ry * 0.97 + 1] }); });
  out.nodes.push(place(lit, width / 2, cy - lit.h / 2));
  out.lens = `M${n(width / 2)} ${n(cy - cross)}A${n(rx)} ${n(ry)} 0 0 1 ${n(width / 2)} ${n(cy + cross)}A${n(rx)} ${n(ry)} 0 0 1 ${n(width / 2)} ${n(cy - cross)}Z`;
  out.ports.set(middle.id, { top: [width / 2, cy - cross - 2], bottom: [width / 2, cy + cross + 2] });
  out.height = cy + ry + PAD;
  if (spec.ends) {
    const y = out.height + 12, words = [endWord(spec.ends[0], cxs[0], y + 8), endWord(spec.ends[1], cxs[1], y + 8)];
    out.words.push(...words); out.lines.push(straight([cxs[0] - rx * 0.6, y], [cxs[1] + rx * 0.6, y], { quiet: true })); out.height = y + 8 + 17 + PAD;
  }
  return out;
};

/** A beam: what pulls against what, each side with what holds it up under it. */
const weighing: Maker = (spec, kinds, width) => {
  const pull = spec.links.find(link => link.how === 'pulls');
  if (!pull) return null;
  const heads = pull.to === spec.lit ? [pull.from, pull.to] : pull.from === spec.lit ? [pull.to, pull.from] : [pull.from, pull.to];
  const out = core('weighing'), byId = new Map(spec.things.map(thing => [thing.id, thing])), whole = Math.min(width - PAD * 2, 380), column = (whole - 22) / 2;
  const under = (id: string) => spec.links.filter(link => link.to === id && (link.how === 'holds_up' || link.how === 'leads' || link.how === 'feeds')).map(link => link.from);
  const stacks = heads.map(id => [id, ...under(id)]);
  if (stacks.some(stack => stack.length > 3) || stacks[0]!.some(id => stacks[1]!.includes(id))) return null;
  const mades = stacks.map(stack => stack.map(id => make(byId.get(id)!, kinds.get(id) ?? 'idea', id === spec.lit, column - 6)));
  if (mades.some(stack => stack.some(made => !made))) return null;
  const tall = mades.map(stack => stack.reduce((sum, made) => sum + made!.h + 8, 0)), beam = PAD + Math.max(...tall) + 2;
  mades.forEach((stack, side) => { const cx = width / 2 + (side ? 1 : -1) * (column / 2 + 11); let y = beam - tall[side]!;
    stack.forEach((made, at) => { const node = place(made!, cx, y); out.nodes.push(node); if (at === 0) out.ports.set(node.id, { top: [cx, node.y - (node.dot ? 3 : 1)] }); y += made!.h + 8; }); });
  /* It leans to the lit side, hardly: a reading, not a verdict. */
  const lean = heads[1] === spec.lit ? 2.5 : heads[0] === spec.lit ? -2.5 : 0;
  out.lines.push(straight([width / 2 - whole / 2 + 4, beam + 3 - lean], [width / 2 + whole / 2 - 4, beam + 3 + lean], { of: [] }));
  out.shapes.push({ kind: 'stand', x: width / 2 - 13, y: beam + 5, w: 26, h: 20, r: 0, dotted: false, lit: false, form: 'idea', step: 0 });
  out.height = beam + 25 + PAD;
  return out;
};

/** A circle that keeps going, and in the middle what breaks it. */
const circling: Maker = (spec, kinds, width) => {
  const byId = new Map(spec.things.map(thing => [thing.id, thing])), runs = spec.links.filter(link => link.how === 'leads' || link.how === 'feeds');
  let ring: string[] | null = null;
  const seek = (path: string[]): void => { if (ring) return; for (const link of runs.filter(each => each.from === path.at(-1))) { if (link.to === path[0] && path.length > 2) { ring = path; return; } if (!path.includes(link.to) && path.length < 4) seek([...path, link.to]); } };
  for (const thing of spec.things) seek([thing.id]);
  const loop = ring as string[] | null;
  if (!loop) return null;
  const breaks = spec.things.filter(thing => !loop.includes(thing.id) && (kinds.get(thing.id) ?? 'idea') === 'idea' && spec.links.some(link => link.how === 'pulls' && link.from === thing.id && loop.includes(link.to)));
  if (breaks.length > 1) return null;
  const out = core('circling'), R = loop.length === 4 ? 60 : 66, cx = width / 2, side = Math.min(150, width / 2 - PAD - R * 0.85 + 6);
  const mades = loop.map((id, at) => make(byId.get(id)!, kinds.get(id) ?? 'idea', id === spec.lit, loop.length === 4 && at % 2 ? width / 2 - R - 14 - PAD : at === 0 || loop.length === 4 ? 220 : side, false, loop.length === 4 && at % 2 ? 3 : 2));
  if (mades.some(made => !made)) return null;
  const angles = loop.length === 4 ? [-90, 0, 90, 180] : [-90, 32, 148], cy = PAD + mades[0]!.h + 12 + R;
  const spot = (degrees: number): Point => [cx + R * Math.cos(degrees * Math.PI / 180), cy + R * Math.sin(degrees * Math.PI / 180)];
  let bottom = cy + R;
  mades.forEach((made, at) => {
    const [x, y] = spot(angles[at]!), upright = at === 0 ? 'above' : loop.length === 4 && at % 2 ? 'aside' : 'below';
    const mid = upright === 'aside' ? x + (at === 1 ? 1 : -1) * (12 + made!.w / 2) : loop.length === 3 && at ? x + (at === 1 ? 1 : -1) * (made!.w / 2 - 6) : x;
    const node = place(made!, mid, upright === 'above' ? y - 12 - made!.h : upright === 'below' ? y + 14 : y - made!.h / 2);
    node.dot = [x, y]; out.nodes.push(node); bottom = Math.max(bottom, node.y + node.h);
    out.ports.set(node.id, upright === 'above' ? { top: [mid, node.y - 2] } : upright === 'below' ? { bottom: [mid, node.y + node.h + 4] } : {});
  });
  loop.forEach((id, at) => {
    const from = angles[at]!, next = loop[(at + 1) % loop.length]!, to = angles[(at + 1) % loop.length]! + (at === loop.length - 1 ? 360 : 0), gap = 9 / R * 180 / Math.PI;
    const points = Array.from({ length: 25 }, (_, each) => spot(from + gap + (to - from - gap * 2) * each / 24));
    out.lines.push({ d: say(points), points, dotted: byId.get(id)!.state !== undefined || byId.get(next)!.state !== undefined, lit: id === spec.lit || next === spec.lit, head: headAt(points), step: 0, of: [id, next] });
  });
  if (breaks[0]) { const made = make(breaks[0], 'idea', breaks[0].id === spec.lit, R * 2 - 40, false); if (!made) return null; out.nodes.push(place(made, cx, cy - made.h / 2)); }
  out.height = bottom + PAD;
  return out;
};

/** Along time: things before, now and after; or how two of them rise and fade around now. */
const time: Maker = (spec, kinds, width, now) => {
  const out = core('time'), whole = Math.min(width - PAD * 2, 420), left = width / 2 - whole / 2, ways = spec.things.filter(thing => thing.way);
  if (ways.length) {
    if (ways.length > 2 || spec.links.length || spec.things.some(thing => !thing.way)) return null;
    const mades = ways.map(thing => make(thing, kinds.get(thing.id) ?? 'idea', thing.id === spec.lit, 150, false, 2));
    if (mades.some(made => !made)) return null;
    /* Each name stands over the high end of its own line, clear of both. */
    const head = Math.max(...mades.map(made => made!.h)), top = PAD + head + 10, tall = 104, same = ways.length === 2 && ways[0]!.way === ways[1]!.way;
    if (same && head * 2 + 8 > tall + 40) return null;
    ways.forEach((thing, at) => {
      const made = mades[at]!, rises = thing.way === 'rises', late = same && at === 1, high = late ? top + tall * 0.42 : top, low = top + tall - (late ? 0 : 6), start = left + (late ? whole * 0.3 : 4), end = left + whole - 4;
      const from: Point = [start, rises ? low : high], to: Point = [late && !rises ? left + whole * 0.7 : end, rises ? high : low], reach = (to[0] - from[0]) * 0.5;
      const points = curve(from, [from[0] + reach, from[1]], [to[0] - reach, to[1]], to);
      const cx = rises ? end - made.w / 2 : left + 4 + made.w / 2;
      out.nodes.push(place(made, cx, late ? high + 10 : high - 10 - made.h));
      out.lines.push({ d: say(points), points, dotted: thing.state !== undefined, lit: thing.id === spec.lit, head: null, step: 0, of: [thing.id] });
    });
    const base = top + tall + 14;
    out.lines.push(straight([width / 2, PAD + 6], [width / 2, base - 4], { dotted: true, quiet: true }));
    out.words.push(endWord(now, width / 2, base));
    if (spec.ends) { const words = spec.ends.map((text, at) => { const word = endWord(text, 0, base); return { ...word, x: at ? left + whole - 4 - word.w : left + 4 }; }); out.words.push(...words); }
    out.height = base + 17 + PAD;
    return out;
  }
  const slots = (['before', 'now', 'after'] as const).map(slot => spec.things.filter(thing => thing.at === slot)), used = slots.filter(slot => slot.length);
  if (used.length < 2 || slots.some(slot => slot.length > 2)) return null;
  const on = new Set(used.flat().map(thing => thing.id));
  if (spec.links.some(link => on.has(link.from) && on.has(link.to) && link.how === 'pulls')) return null;
  const column = whole / used.length, rise = 13;
  /* Names under the line, each in its own stretch. Where one would be squeezed,
     every other one stands over the line instead, and each has twice the space. */
  const made = (space: number) => used.map(slot => slot.map(thing => make(thing, kinds.get(thing.id) ?? 'idea', thing.id === spec.lit, space, false, 3)));
  const plain = made(column - 14), over = plain.some(slot => slot.some(one => !one)) ? made(Math.min(column * 1.5, whole / 2 - 8, 170)) : null, all = over ?? plain;
  if (all.some(slot => slot.some(one => !one)) || over && used.some((slot, at) => at % 2 === 1 && slot.length > 1)) return null;
  const raised = Math.max(0, ...used.map((_, at) => over && at % 2 ? all[at]![0]!.h + 6 : 0));
  const y0 = PAD + 12 + raised + rise * (used.length - 1), points: Point[] = used.map((_, at) => [left + column * (at + 0.5), y0 - rise * at] as const);
  let bottom = y0 + 8;
  used.forEach((_, at) => { const [x, y] = points[at]!; let next = y + 14;
    for (const [index, one] of all[at]!.entries()) { const up = over && at % 2, cx = Math.min(Math.max(x, PAD + one!.w / 2), width - PAD - one!.w / 2), node = place(one!, cx, up ? y - 14 - one!.h : next);
      if (index === 0) { node.dot = [x, y]; out.ports.set(node.id, { top: up ? [cx, node.y - 3] : [x, y - 9] }); } out.nodes.push(node); if (!up) next += one!.h + 8; }
    bottom = Math.max(bottom, next - 8); });
  const slope = -rise / column;
  for (let at = 0; at < used.length; at += 1) {
    const [x, y] = points[at]!, stretch = (from: number, to: number, look: Partial<DrawnLine>) => out.lines.push(straight([x + from, y + slope * from], [x + to, y + slope * to], look));
    if (at === 0) stretch(-column / 2 + 2, -8, { quiet: true, dotted: slots[0]!.length > 0 });
    if (at < used.length - 1) stretch(8, column - 8, { of: [used[at]![0]!.id, used[at + 1]![0]!.id], dotted: used[at + 1]!.some(thing => thing.state) , lit: used[at + 1]!.some(thing => thing.id === spec.lit) });
    else stretch(8, column / 2 - 2, { quiet: true, dotted: true });
  }
  out.height = bottom + PAD;
  return out;
};

/** Two plain directions; the corner with nothing in it can be the point. */
const twoWays: Maker = (spec, kinds, width) => {
  if (!spec.ends || !spec.sides) return null;
  const out = core('two_ways'), whole = Math.min(width - PAD * 2, 400), left = width / 2 - whole / 2, half = whole / 2 - 10;
  const corners = (['left_top', 'right_top', 'left_bottom', 'right_bottom'] as const).map(at => spec.things.filter(thing => thing.at === at));
  if (corners.some(corner => corner.length > 2) || corners.flat().length !== spec.things.length) return null;
  const mades = corners.map(corner => corner.map(thing => make(thing, kinds.get(thing.id) ?? 'idea', thing.id === spec.lit, half - (thing.state ? 34 : 12), thing.state === undefined, corner.length === 2 ? 2 : 3)));
  if (mades.some(corner => corner.some(made => !made))) return null;
  const tall = mades.map(corner => corner.reduce((sum, made) => sum + made!.h + 10 + (made!.dotted ? 24 : 0), -10)), rowsTall = [Math.max(58, tall[0]!, tall[1]!), Math.max(58, tall[2]!, tall[3]!)];
  const topWord = endWord(spec.sides[1], width / 2, PAD), y0 = PAD + 17 + 8, axis = y0 + rowsTall[0]! + 16, y1 = axis + 16;
  mades.forEach((corner, at) => { const cx = width / 2 + (at % 2 ? 1 : -1) * (half / 2 + 10); let y = (at < 2 ? y0 : y1) + (rowsTall[at < 2 ? 0 : 1]! - tall[at]!) / 2;
    for (const made of corner) { if (made!.dotted) { const wide = made!.w + 36, high = made!.h + 24; out.shapes.push({ kind: 'ellipse', x: cx - wide / 2, y, w: wide, h: high, r: 0, dotted: true, lit: made!.lit, form: 'idea', step: 0 }); out.nodes.push(place(made!, cx, y + 12)); y += high + 10; }
      else { out.nodes.push(place(made!, cx, y)); y += made!.h + 10; } } });
  const ends = spec.ends.map((text, at) => { const word = endWord(text, 0, axis - 8.5); return { ...word, x: at ? left + whole - word.w : left }; });
  const bottom = y1 + rowsTall[1]!;
  out.words.push(topWord, ...ends, endWord(spec.sides[0], width / 2, bottom + 8));
  out.lines.push(straight([ends[0]!.x + ends[0]!.w + 8, axis], [ends[1]!.x - 8, axis], { quiet: true }), straight([width / 2, y0 - 2], [width / 2, bottom + 4], { quiet: true }));
  out.height = bottom + 8 + 17 + PAD;
  return out;
};

const MAKERS: Partial<Record<DrawingSpec['arrange'], Maker>> = { inside, beside, weighing, circling, time, two_ways: twoWays };

/** What the middle does not hold hangs over or under the one thing it relates to. */
function withRest(spec: DrawingSpec, kinds: Kinds, width: number, made: Core): Draft | null {
  const held = new Set(made.nodes.map(node => node.id)), rest = spec.things.filter(thing => !held.has(thing.id));
  if (!rest.length) return made;
  const over: Array<{ thing: DrawingThing; link: DrawingLink; port: Point }> = [], under: typeof over = [];
  for (const thing of rest) {
    const links = spec.links.filter(link => link.from === thing.id || link.to === thing.id), link = links[0];
    if (links.length !== 1 || !link) return null;
    const other = link.from === thing.id ? link.to : link.from, port = made.ports.get(other);
    if (!port) return null;
    const above = upper(link)[0] === thing.id;
    if (port.top && (above || !port.bottom)) over.push({ thing, link, port: port.top }); else if (port.bottom) under.push({ thing, link, port: port.bottom }); else return null;
  }
  const row = (items: typeof over, up: boolean): { nodes: DrawnNode[]; lines: DrawnLine[]; tall: number } | null => {
    if (!items.length) return { nodes: [], lines: [], tall: 0 };
    if (items.length > 3) return null;
    items.sort((a, b) => a.port[0] - b.port[0]);
    const wide = width - PAD * 2, boxes = items.map(item => make(item.thing, kinds.get(item.thing.id) ?? 'idea', item.thing.id === spec.lit, Math.min(items.length === 1 ? 290 : 220, (wide - 14 * (items.length - 1)) / items.length)));
    if (boxes.some(box => !box)) return null;
    const total = boxes.reduce((sum, box) => sum + box!.w, 0), spread = items.length > 1 ? Math.min(34, (wide - total) / (items.length - 1)) : 0, tall = Math.max(...boxes.map(box => box!.h));
    let x = items.length === 1 ? Math.min(Math.max(items[0]!.port[0] - boxes[0]!.w / 2, PAD), width - PAD - boxes[0]!.w) : width / 2 - (total + spread * (items.length - 1)) / 2;
    const nodes: DrawnNode[] = [], lines: DrawnLine[] = [];
    items.forEach((item, at) => { const box = boxes[at]!, cx = x + box.w / 2, node = place(box, cx, up ? PAD + tall - box.h : made.height + 28); nodes.push(node); x += box.w + spread;
      const look = { dotted: box.dotted, lit: item.thing.id === spec.lit || [item.link.from, item.link.to].includes(spec.lit) };
      lines.push(...(up ? between(item.link, [cx, PAD + tall + 6], [item.port[0], item.port[1] + tall + 28], [PAD + tall + 6, PAD + tall + 28 + 4], look)
        : between(item.link, [item.port[0], item.port[1]], [cx, node.y - (node.dot ? 3 : 1)], [made.height - 2, made.height + 25], look))); });
    return { nodes, lines, tall: tall + 28 };
  };
  const top = row(over, true), foot = row(under, false);
  if (!top || !foot) return null;
  const drop = (value: number) => value + top.tall, moved = (point: Point): Point => [point[0], drop(point[1])];
  const shift = (line: DrawnLine): DrawnLine => ({ ...line, points: line.points.map(moved), d: movePath(line.d, top.tall), head: line.head ? movePath(line.head, top.tall) : null });
  return { as: made.as, height: made.height + top.tall + foot.tall,
    nodes: [...top.nodes, ...[...made.nodes, ...foot.nodes].map(node => ({ ...node, y: drop(node.y), textY: drop(node.textY), dot: node.dot ? moved(node.dot) : null }))],
    lines: [...top.lines, ...[...made.lines, ...foot.lines].map(shift)], shapes: made.shapes.map(shape => ({ ...shape, y: drop(shape.y) })), words: made.words.map(word => ({ ...word, y: drop(word.y) })),
    ...(made.lens ? { lens: movePath(made.lens, top.tall) } : {}) };
}
/** Every path here is written by this file: `M x y`, `L x y`, or an arc's `A rx ry 0 0 1 x y`. */
const movePath = (d: string, by: number) => d.replace(/([ML])(-?[\d.]+) (-?[\d.]+)/gu, (_, letter: string, x: string, y: string) => `${letter}${x} ${n(Number(y) + by)}`)
  .replace(/A(-?[\d.]+) (-?[\d.]+) 0 0 1 (-?[\d.]+) (-?[\d.]+)/gu, (_, rx: string, ry: string, x: string, y: string) => `A${rx} ${ry} 0 0 1 ${x} ${n(Number(y) + by)}`);

/* ── its own check ─────────────────────────────────────────────────────── */
type Box = { x: number; y: number; w: number; h: number };
const wordsOf = (node: DrawnNode): Box => node.form === 'idea' ? { x: node.x, y: node.textY, w: node.w, h: node.lines.length * node.leading } : node;
const meet = (a: Box, b: Box, space = 0) => a.x < b.x + b.w + space && b.x < a.x + a.w + space && a.y < b.y + b.h + space && b.y < a.y + a.h + space;
/** What is wrong with a finished drawing, or null. Tested over thousands of specs. */
export function drawingFault(drawing: Pick<Drawing, 'width' | 'height' | 'nodes' | 'lines' | 'words' | 'shapes'>): string | null {
  const { width, height, nodes, lines, words, shapes } = drawing, all: Array<{ box: Box; id: string }> = [...nodes.map(node => ({ box: wordsOf(node), id: node.id })), ...words.map((word, at) => ({ box: word, id: `word ${at}` }))];
  if (height > DRAWING_MAX_HEIGHT) return 'too tall';
  for (const { box, id } of all) if (box.x < 0 || box.y < 0 || box.x + box.w > width + 0.5 || box.y + box.h > height + 0.5) return `${id} leaves the frame`;
  for (const shape of shapes) if (shape.x < 0 || shape.x + shape.w > width + 0.5 || shape.y + shape.h > height + 0.5) return 'a shape leaves the frame';
  for (const node of nodes) for (const line of node.lines) if (textWidth(line, node.size) > node.w + 1) return `${node.id} does not fit`;
  for (let i = 0; i < all.length; i += 1) for (let j = i + 1; j < all.length; j += 1) if (meet(all[i]!.box, all[j]!.box, 2)) return `${all[i]!.id} meets ${all[j]!.id}`;
  for (const line of lines) for (const [x, y] of line.points) {
    if (x < 0 || y < 0 || x > width || y > height) return 'a line leaves the frame';
    for (const { box, id } of all) if (x > box.x - 0.5 && x < box.x + box.w + 0.5 && y > box.y - 0.5 && y < box.y + box.h + 0.5) return `a line crosses ${id}`;
  }
  for (const node of nodes) if (node.dot) for (const { box, id } of all) if (id !== node.id && node.dot[0] > box.x - 4 && node.dot[0] < box.x + box.w + 4 && node.dot[1] > box.y - 4 && node.dot[1] < box.y + box.h + 4) return `a point stands on ${id}`;
  const links = lines.filter(line => line.of.length === 2);
  for (let i = 0; i < links.length; i += 1) for (let j = i + 1; j < links.length; j += 1) if (!links[i]!.of.some(id => links[j]!.of.includes(id)) && links[i]!.points.some(a => links[j]!.points.some(b => Math.hypot(a[0] - b[0], a[1] - b[1]) < 3))) return 'two links meet';
  return null;
}

/** In the order it should be thought: each thing as the spec says it, and a line once both its ends stand. */
function ordered(draft: Draft, spec: DrawingSpec, width: number): Drawing {
  const at = new Map(spec.things.map((thing, index) => [thing.id, index])), step = (ids: readonly string[]) => Math.max(0, ...ids.map(id => at.get(id) ?? 0));
  const shapeOf = (shape: DrawnShape) => { const inside = draft.nodes.filter(node => node.x >= shape.x - 1 && node.x + node.w <= shape.x + shape.w + 1 && node.y >= shape.y - 1 && node.y + node.h <= shape.y + shape.h + 1); return inside.length ? Math.min(...inside.map(node => at.get(node.id)!)) : 0; };
  return { width, height: Math.ceil(draft.height), as: draft.as, steps: spec.things.length, words: draft.words, nodes: draft.nodes.map(node => ({ ...node, step: at.get(node.id)! })).sort((a, b) => a.step - b.step),
    lines: draft.lines.map(line => ({ ...line, step: step(line.of) })), shapes: draft.shapes.map(shape => ({ ...shape, step: shapeOf(shape) })), lens: draft.lens ? { d: draft.lens, step: step([spec.lit]) } : null };
}

/**
 * The drawing of a spec at a width, or null when it cannot be drawn cleanly.
 * `kinds` says what each woven thing is, by its id; `now` is the one word the
 * time arrangement needs, in the person's language.
 */
export function layDrawing(spec: DrawingSpec, kinds: Kinds, width: number, now = 'Now'): Drawing | null {
  const wide = Math.min(DRAWING_MAX_WIDTH, Math.max(DRAWING_MIN_WIDTH, Math.floor(width))), maker = MAKERS[spec.arrange];
  const tries: Array<() => Draft | null> = [() => { const made = maker?.(spec, kinds, wide, now); return made ? withRest(spec, kinds, wide, made) : null; }, () => rows(spec, kinds, wide)];
  for (const attempt of tries) { const draft = attempt(); if (!draft) continue; const drawing = ordered(draft, spec, wide); if (!drawingFault(drawing)) return drawing; }
  return null;
}
/** Whether it can be drawn at the width of the smallest phone and a wide page alike. */
export const drawable = (spec: DrawingSpec, kinds: Kinds): boolean => [DRAWING_MIN_WIDTH, 342, DRAWING_MAX_WIDTH].every(width => layDrawing(spec, kinds, width) !== null);
