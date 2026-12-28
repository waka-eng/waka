/**
 * ═══ ONE FIGURE, ONE LIGHT, THREE WORDS (founder, 2026-12-28) ═══
 *
 * "I feel like Waka's drawing can be even more simplified and simple
 * beautiful." It drew all a model named: up to seven things, three kinds of
 * box, trays and arrowheads, a diagram to be read. Now a thought is one line
 * or one circle, the light where the point is, and at most two other things
 * that are truly linked to it (four, only where they go round). What is left
 * out was never the point; nothing is said that the spec does not say.
 *
 * It lays a spec out at the width it is given, in either language, and then
 * CHECKS ITS OWN WORK (`drawingFault`): no two words meet, no line crosses a
 * word, nothing leaves the frame. A figure that fails is tried once more with
 * the light and one other thing; if that fails too there is no drawing.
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
  /** The words' own box. */ x: number; y: number; w: number; h: number;
  lines: string[]; size: number; leading: number; dot: Point | null; step: number;
}
export interface DrawnLine { d: string; points: Point[]; lit: boolean; dotted: boolean; quiet: boolean; step: number }
export interface DrawnRing { x: number; y: number; r: number; lit: boolean; dotted: boolean; step: number }
export interface DrawnWord { text: string; x: number; y: number; w: number; h: number }
export type DrawingFigure = 'meet' | 'part' | 'through' | 'pair' | 'weigh' | 'round' | 'inside' | 'ways' | 'corners';
export interface Drawing { width: number; height: number; nodes: DrawnNode[]; lines: DrawnLine[]; rings: DrawnRing[]; words: DrawnWord[]; steps: number; as: DrawingFigure }
type Kinds = ReadonlyMap<string, DrawingForm>;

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

/* ── what is shown ─────────────────────────────────────────────────────── */
interface Figure { as: DrawingFigure; ids: string[] }
/** From the one above to the one below: what holds a thing up stands under it. */
const upper = (link: DrawingLink): [string, string] => link.how === 'holds_up' ? [link.to, link.from] : [link.from, link.to];

/** The figures a spec can honestly be, best first. Every one holds the lit thing. */
function figures(spec: DrawingSpec, kinds: Kinds): Figure[] {
  const { lit, things, links } = spec, by = new Map(things.map(thing => [thing.id, thing])), found: Figure[] = [];
  /* Theirs before the rest: a thing woven in from another day is what the picture adds. */
  const worth = (id: string) => { const at = ['inspiration', 'principle', 'line'].indexOf(kinds.get(id) ?? ''); return at < 0 ? 9 : at; };
  const best = (ids: readonly string[]) => [...new Set(ids)].filter(id => id !== lit).sort((a, b) => worth(a) - worth(b));
  if (spec.arrange === 'two_ways') {
    const taken = new Set([by.get(lit)!.at]), ids = [lit];
    for (const id of best(things.map(thing => thing.id))) if (ids.length < 3 && !taken.has(by.get(id)!.at)) { taken.add(by.get(id)!.at); ids.push(id); }
    return ids.length > 1 ? [{ as: 'corners', ids }] : [];
  }
  if (spec.arrange === 'time') {
    if (things.some(thing => thing.way)) {
      const up = things.filter(thing => thing.way === 'rises'), down = things.filter(thing => thing.way === 'fades'), of = (from: DrawingThing[]) => from.find(thing => thing.id === lit) ?? from[0];
      const ids = [of(up), of(down)].filter(Boolean).map(thing => thing!.id);
      return ids.includes(lit) ? [{ as: 'ways', ids }] : [];
    }
    const slots = (['before', 'now', 'after'] as const).map(at => things.filter(thing => thing.at === at)).filter(slot => slot.length)
      .map(slot => slot.find(thing => thing.id === lit)?.id ?? best(slot.map(thing => thing.id))[0]!);
    if (slots.includes(lit)) {
      if (slots.length === 3) found.push({ as: 'through', ids: slots });
      if (slots.length > 1) { const at = slots.indexOf(lit); found.push({ as: 'pair', ids: slots.length === 2 ? slots : at ? [slots[at - 1]!, lit] : [lit, slots[1]!] }); }
    }
  }
  const against = links.filter(link => link.how === 'pulls' && (link.from === lit || link.to === lit));
  if (against.length) {
    const other = best(against.map(link => link.from === lit ? link.to : link.from))[0]!, link = against.find(each => each.from === other || each.to === other)!;
    found.push({ as: 'weigh', ids: [link.from, link.to] });
  }
  if (spec.arrange === 'circling') {
    const runs = links.filter(link => link.how !== 'pulls').map(link => [link.from, link.to] as const);
    const go = (path: string[]): string[] | null => { for (const [from, to] of runs) { if (from !== path.at(-1)) continue; if (to === lit && path.length > 2) return path; if (!path.includes(to) && path.length < 4) { const more = go([...path, to]); if (more) return more; } } return null; };
    const ring = go([lit]);
    if (ring) { const first = Math.max(0, ring.findIndex(id => id === things.find(thing => ring.includes(thing.id))!.id)); found.push({ as: 'round', ids: [...ring.slice(first), ...ring.slice(0, first)] }); }
  }
  if (spec.arrange === 'inside') {
    const holds = links.filter(link => link.how === 'contains'), chain: string[] = [];
    if (holds.length) { let at = holds.find(link => !holds.some(each => each.to === link.from))?.from; while (at && !chain.includes(at)) { chain.push(at); const next = holds.filter(link => link.from === at).map(link => link.to); at = next.includes(lit) ? lit : next[0]; } } else chain.push(...things.map(thing => thing.id));
    const at = chain.indexOf(lit);
    if (at >= 0 && chain.length > 1) { found.push({ as: 'inside', ids: at ? [chain[at - 1]!, lit] : [lit, chain[1]!] }); }
  }
  /* What comes back round to where it began is not a second way in. */
  const runs = links.filter((link, at) => link.how !== 'pulls' && !links.some((each, first) => first < at && each.from === link.to && each.to === link.from)).map(upper), over = (id: string) => runs.filter(([, to]) => to === id).map(([from]) => from), under = (id: string) => runs.filter(([from]) => from === id).map(([, to]) => to);
  const three = (hub: string, must: string | null): Figure[] => {
    const up = [...new Set(over(hub))], down = [...new Set(under(hub))].filter(id => !up.includes(id)), sort = (ids: string[]) => best(ids).sort((a, b) => Number(b === must) - Number(a === must)), made: Figure[] = [];
    if (must === lit && up.includes(lit)) { const other = best(up)[0]; if (other) made.push({ as: 'meet', ids: [lit, other, hub] }); }
    if (must === lit && down.includes(lit)) { const other = best(down)[0]; if (other) made.push({ as: 'part', ids: [hub, lit, other] }); }
    if (!must) { const a = sort(up), b = sort(down); if (a.length > 1) made.push({ as: 'meet', ids: [a[0]!, a[1]!, hub] }); if (b.length > 1) made.push({ as: 'part', ids: [hub, b[0]!, b[1]!] }); if (a.length && b.length) made.push({ as: 'through', ids: [a[0]!, hub, b[0]!] }); }
    else if (!made.length) { const other = best(up.includes(lit) ? down : up)[0]; if (other) made.push({ as: 'through', ids: up.includes(lit) ? [lit, hub, other] : [other, hub, lit] }); }
    /* The one that shows most of what is theirs. */
    const theirs = (figure: Figure) => figure.ids.filter(id => kinds.has(id)).length;
    return made.sort((a, b) => theirs(b) - theirs(a));
  };
  found.push(...three(lit, null));
  const near = best([...over(lit), ...under(lit)]);
  if (!found.length) for (const id of near) found.push(...three(id, lit));
  if (near.length) found.push({ as: 'pair', ids: over(lit).includes(near[0]!) ? [near[0]!, lit] : [lit, near[0]!] });
  /* In the spec's own order from left to right, wherever the figure does not care. */
  const order = (id: string) => things.findIndex(thing => thing.id === id);
  for (const figure of found) { const side = figure.as === 'meet' ? 0 : figure.as === 'part' ? 1 : -1; if (side >= 0) figure.ids.splice(side, 2, ...figure.ids.slice(side, side + 2).sort((a, b) => order(a) - order(b))); }
  return found;
}

/* ── the figure ────────────────────────────────────────────────────────── */
const n = (value: number) => Math.round(value * 10) / 10;
const say = (points: readonly Point[]) => points.map((point, at) => `${at ? 'L' : 'M'}${n(point[0])} ${n(point[1])}`).join('');
const curve = (a: Point, b: Point, c: Point, d: Point): Point[] => Array.from({ length: 33 }, (_, at) => { const t = at / 32, u = 1 - t;
  return [u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]] as const; });

function draw(spec: DrawingSpec, kinds: Kinds, width: number, { as, ids }: Figure): Drawing | null {
  const by = new Map(spec.things.map(thing => [thing.id, thing])), middle = width / 2, step = (id: string) => ids.indexOf(id);
  const out: Drawing = { width, height: 0, as, nodes: [], lines: [], rings: [], words: [], steps: ids.length };
  const words = (id: string, max: number) => { const lit = id === spec.lit, size = lit ? 16.5 : 15, leading = lit ? 24 : 22, lines = wrapWords(by.get(id)!.words, max, size, 3);
    return lines && { id, lit, size, leading, lines, w: Math.ceil(Math.max(...lines.map(line => textWidth(line, size)))), h: lines.length * leading }; };
  type Words = NonNullable<ReturnType<typeof words>>;
  const put = (made: Words, x: number, y: number, dot: Point | null) => out.nodes.push({ id: made.id, form: kinds.get(made.id) ?? 'idea', lit: made.lit, ...(by.get(made.id)!.state ? { state: by.get(made.id)!.state! } : {}),
    x: Math.min(width - PAD - made.w, Math.max(PAD, x - made.w / 2)), y, w: made.w, h: made.h, lines: made.lines, size: made.size, leading: made.leading, dot, step: step(made.id) });
  const line = (points: Point[], of: string[], quiet = false) => out.lines.push({ d: say(points), points, quiet, lit: !quiet && of.includes(spec.lit) && !of.some(id => by.get(id)!.state), dotted: of.some(id => by.get(id)!.state !== undefined), step: Math.max(...of.map(step)) });
  /* Two side by side, as far apart as their words and the page let them stand. */
  const apart = (made: readonly Words[], most = 124) => Math.min(most, middle - PAD - Math.max(...made.map(each => each.w)) / 2), half = middle - PAD - 8, over = 13, below = 16;
  const all = (widths: number[]) => { const made = ids.map((id, at) => words(id, widths[at]!)); return made.every(Boolean) ? made as Words[] : null; };

  if (as === 'meet' || as === 'part') {
    const top = as === 'meet', order = top ? ids : [ids[1]!, ids[2]!, ids[0]!], made = order.map((id, at) => words(id, at < 2 ? half : width - PAD * 2)); if (!made.every(Boolean)) return null;
    const [a, b, hub] = made as [Words, Words, Words], s = apart([a, b]), tall = Math.max(a.h, b.h), drop = 92;
    const ends = top ? tall + over : hub.h + over + drop, at: Point = [middle, top ? tall + over + drop : hub.h + over], turn = top ? 1 : -1;
    for (const [each, x] of [[a, middle - s], [b, middle + s]] as const) {
      put(each, x, top ? tall - each.h : ends + below, [x, ends]);
      line(curve([x, ends], [x + (middle - x) * 0.12, ends + turn * drop * 0.66], [middle - (middle - x) * 0.5, at[1]], at), [each.id, hub.id]);
    }
    put(hub, middle, top ? at[1] + below : 0, at);
    out.height = top ? at[1] + below + hub.h : ends + below + tall;
  } else if (as === 'through') {
    const made = all([half, width - PAD * 2, half]); if (!made) return null;
    const [a, hub, b] = made as [Words, Words, Words], s = apart([a, b]), crest = hub.h + over, foot = crest + 74;
    line(curve([middle - s, foot], [middle - s * 0.86, crest + 18], [middle - s * 0.45, crest], [middle, crest]), [a.id, hub.id]);
    line(curve([middle, crest], [middle + s * 0.45, crest], [middle + s * 0.86, crest + 18], [middle + s, foot]), [hub.id, b.id]);
    put(a, middle - s, foot + below, [middle - s, foot]); put(hub, middle, 0, [middle, crest]); put(b, middle + s, foot + below, [middle + s, foot]);
    out.height = foot + below + Math.max(a.h, b.h);
  } else if (as === 'pair') {
    const made = all([half, half]); if (!made) return null;
    const [a, b] = made as [Words, Words], s = apart([a, b], 96), from: Point = [middle - s, a.h + over], to: Point = [middle + s, a.h + over + 78];
    line(curve(from, [from[0], to[1] - 14], [middle - s * 0.1, to[1]], to), [a.id, b.id]);
    put(a, from[0], 0, from); put(b, to[0], to[1] + below, to); out.height = to[1] + below + b.h;
  } else if (as === 'weigh') {
    const made = all([half, half]); if (!made) return null;
    const [a, b] = made as [Words, Words], s = apart([a, b], 118), low = a.lit ? a : b, high = a.lit ? b : a, up = high.h + over, down = up + 44, x = (each: Words) => each === a ? middle - s : middle + s;
    line([[x(a), a === low ? down : up], [x(b), b === low ? down : up]], ids); out.lines[0]!.points = Array.from({ length: 33 }, (_, at) => [x(a) + (x(b) - x(a)) * at / 32, (a === low ? down : up) + ((b === low ? down : up) - (a === low ? down : up)) * at / 32] as const);
    /* What it turns on: a short upright under the middle, and nothing else. */
    line([[middle, (up + down) / 2 + 1], [middle, (up + down) / 2 + 26]], ids, true);
    put(high, x(high), 0, [x(high), up]); put(low, x(low), down + below, [x(low), down]); out.height = down + below + low.h;
  } else if (as === 'round') {
    /* A word beside the circle's foot starts clear of it: `clear` is how far out the circle still reaches there. */
    const four = ids.length === 4, clear = four ? 30 : 44, side = middle - PAD - clear, made = all(four ? [side, side, side, side] : [width - PAD * 2, side, side]); if (!made) return null;
    const angles = four ? [-135, -45, 45, 135] : [-90, 30, 150], R = 58, rise = four ? R * Math.SQRT1_2 : R, cy = Math.max(...made.filter((_, at) => angles[at]! < 0).map(each => each.h)) + over + rise;
    const spot = (degrees: number): Point => [middle + R * Math.cos(degrees * Math.PI / 180), cy + R * Math.sin(degrees * Math.PI / 180)];
    made.forEach((each, at) => {
      const [x, y] = spot(angles[at]!), before = (at + ids.length - 1) % ids.length, from = angles[before]!, to = angles[at]! < from ? angles[at]! + 360 : angles[at]!, way = Math.abs(x - middle) < 2 ? 0 : Math.sign(x - middle);
      line(Array.from({ length: 33 }, (_, i) => spot(from + (to - from) * i / 32)), [made[before]!.id, each.id]); const drawn = out.lines.at(-1)!; drawn.lit = each.lit && !drawn.dotted;
      put(each, way ? middle + way * Math.max(Math.abs(x - middle), clear + each.w / 2) : x, angles[at]! < 0 ? y - over - each.h : y + 13, [x, y]);
    });
    out.height = Math.max(...out.nodes.map(node => node.y + node.h), cy + R + 4);
  } else if (as === 'inside') {
    const inner = words(ids.at(-1)!, 132); if (!inner) return null;
    const outer = ids.slice(0, -1).reverse().map(id => words(id, 190)); if (!outer.every(Boolean)) return null;
    /* Each stands in the next, resting on the same foot; a thing's words are at the head of its own circle. */
    let r = Math.max(46, Math.hypot(inner.w / 2, inner.h / 2) + 16); const stack: Array<{ made: Words; r: number }> = [{ made: inner, r }];
    for (const made of outer as Words[]) { let next = r + (made.h + 26) / 2; while (2 * Math.sqrt(Math.max(0, next * next - (next - 16) ** 2)) < made.w + 14) { next += 3; if (next > 160) return null; } r = next; stack.push({ made, r }); }
    const foot = r * 2 + 2, whole = r; if (whole * 2 > width - PAD * 2) return null;
    stack.forEach(({ made, r: own }, at) => {
      const y = foot - own - 7 * (stack.length - 1 - at);
      out.rings.push({ x: middle, y, r: own - (at < stack.length - 1 ? 3 : 0), lit: made.lit, dotted: by.get(made.id)!.state !== undefined, step: step(made.id) });
      put(made, middle, at ? y - own + 16 : y - made.h / 2, null);
    });
    out.height = foot + 2; out.rings.reverse();
  } else if (as === 'ways') {
    const made = all([half + 20, half + 20]) ?? null; if (!made) return null;
    const rising = made.find(each => by.get(each.id)!.way === 'rises'), fading = made.find(each => by.get(each.id)!.way === 'fades'), high = (rising?.h ?? 0) + over, start: Point = [width * 0.16, high + (rising ? 64 : 0)], x = width - PAD - Math.max(...made.map(each => each.w)) / 2, low = start[1] + 64;
    if (rising) { line(curve(start, [start[0] + 90, start[1] - 4], [x - 60, high + 16], [x, high]), [rising.id]); put(rising, x, 0, [x, high]); }
    if (fading) { line(curve(start, [start[0] + 90, start[1] + 4], [x - 60, low - 16], [x, low]), [fading.id]); out.lines.at(-1)!.quiet = !fading.lit; put(fading, x, low + below, [x, low]); }
    out.height = fading ? low + below + fading.h : start[1] + 6;
  } else {
    const made = all(ids.map(() => middle - 26)); if (!made || !spec.ends || !spec.sides) return null;
    const small = (text: string, x: number, y: number) => { const w = Math.ceil(textWidth(text, 13)); out.words.push({ text, x: x - w / 2, y, w, h: 18 }); return w; };
    const cell = Math.max(...made.map(each => each.h)) + below + 40, cy = 22 + cell, foot = cy + cell, left = Math.ceil(textWidth(spec.ends[0], 13)), right = Math.ceil(textWidth(spec.ends[1], 13));
    line([[middle, 22], [middle, foot]], ids, true); line([[PAD + left + 8, cy], [width - PAD - right - 8, cy]], ids, true); for (const axis of out.lines) { axis.dotted = false; axis.step = 0; }
    small(spec.sides[1], middle, 0); small(spec.sides[0], middle, foot + 4); small(spec.ends[0], PAD + left / 2, cy - 9); small(spec.ends[1], width - PAD - right / 2, cy - 9);
    for (const each of made) { const at = by.get(each.id)!.at!, x = middle + (at.startsWith('right') ? 1 : -1) * (middle / 2 + 4), y = (at.endsWith('top') ? 22 : cy) + (cell - each.h - below) / 2; put(each, x, y + below, [x, y]); }
    out.height = foot + 22;
  }
  out.height = Math.ceil(out.height); out.nodes.sort((a, b) => a.step - b.step);
  return out;
}

/* ── its own check ─────────────────────────────────────────────────────── */
type Box = { x: number; y: number; w: number; h: number };
const meet = (a: Box, b: Box, space = 0) => a.x < b.x + b.w + space && b.x < a.x + a.w + space && a.y < b.y + b.h + space && b.y < a.y + a.h + space;
/** What is wrong with a finished drawing, or null. Tested over thousands of specs. */
export function drawingFault({ width, height, nodes, lines, words, rings }: Pick<Drawing, 'width' | 'height' | 'nodes' | 'lines' | 'words' | 'rings'>): string | null {
  const all: Array<{ box: Box; id: string }> = [...nodes.map(node => ({ box: node, id: node.id })), ...words.map((word, at) => ({ box: word, id: `word ${at}` }))];
  if (height > DRAWING_MAX_HEIGHT) return 'too tall';
  for (const { box, id } of all) if (box.x < 0 || box.y < 0 || box.x + box.w > width + 0.5 || box.y + box.h > height + 0.5) return `${id} leaves the frame`;
  for (const ring of rings) {
    if (ring.x - ring.r < 0 || ring.x + ring.r > width || ring.y - ring.r < 0 || ring.y + ring.r > height) return 'a circle leaves the frame';
    /* Words are wholly in a circle or wholly out of it. */
    for (const { box, id } of all) { const far = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => Math.hypot(box.x + box.w * x! - ring.x, box.y + box.h * y! - ring.y) < ring.r); if (far.some(Boolean) && !far.every(Boolean)) return `a circle crosses ${id}`; }
  }
  for (const node of nodes) for (const line of node.lines) if (textWidth(line, node.size) > node.w + 1) return `${node.id} does not fit`;
  for (let i = 0; i < all.length; i += 1) for (let j = i + 1; j < all.length; j += 1) if (meet(all[i]!.box, all[j]!.box, 6)) return `${all[i]!.id} meets ${all[j]!.id}`;
  for (const line of lines) for (const [x, y] of line.points) {
    if (x < 0 || y < 0 || x > width || y > height) return 'a line leaves the frame';
    for (const { box, id } of all) if (x > box.x - 2 && x < box.x + box.w + 2 && y > box.y - 2 && y < box.y + box.h + 2) return `a line crosses ${id}`;
  }
  for (const node of nodes) if (node.dot) for (const { box, id } of all) if (node.dot[0] > box.x - 4 && node.dot[0] < box.x + box.w + 4 && node.dot[1] > box.y - 4 && node.dot[1] < box.y + box.h + 4) return `a point stands on ${id}`;
  return null;
}

/** The drawing of a spec at a width, or null when it cannot be drawn cleanly. `kinds` says what each woven thing is, by its id. */
export function layDrawing(spec: DrawingSpec, kinds: Kinds, width: number): Drawing | null {
  const wide = Math.min(DRAWING_MAX_WIDTH, Math.max(DRAWING_MIN_WIDTH, Math.floor(width)));
  for (const figure of figures(spec, kinds)) { const drawing = draw(spec, kinds, wide, figure); if (drawing && !drawingFault(drawing)) return drawing; }
  return null;
}
/** Whether it can be drawn at the width of the smallest phone and a wide page alike. */
export const drawable = (spec: DrawingSpec, kinds: Kinds): boolean => [DRAWING_MIN_WIDTH, 342, DRAWING_MAX_WIDTH].every(width => layDrawing(spec, kinds, width) !== null);
/** The things a drawing shows, by id: what is woven in but left out of the figure is still to be listed under it. */
export const shownIn = (spec: DrawingSpec, kinds: Kinds): ReadonlySet<string> => new Set(layDrawing(spec, kinds, 342)?.nodes.map(node => node.id));
