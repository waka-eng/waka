/**
 * WHERE THE PHRASES STAND ROUND WAKA. The same phrases in the same picture come
 * to the same places. The first is said aloud, under WAKA; the others stand
 * where the light still reaches. Nothing covers WAKA, the bubble or another
 * phrase, nothing leaves the picture, and a line breaks only at a space.
 *
 * Units: the picture is 360 wide, whatever it was taken at.
 */
import { wordsLength, type Phrase } from './phrase-of';

export interface Edges { x: number; y: number; x2: number; y2: number }
export interface Scene { W: number; H: number; field: Edges; being: { x: number; y: number }; clear: Edges[] }
export interface Placed extends Phrase { id: string; x: number; y: number; w: number; h: number; size: number; sourceSize: number; lines: string[]; side: 'left' | 'center' | 'right' }
export type Measure = (text: string, size: number) => number;
interface Shape { lines: string[]; w: number; h: number; size: number; sourceSize: number }
type Wish = [x: number, y: number, side: Placed['side']];

export const LINE = 1.46;
const SMALLEST = 13, SMALLEST_SOURCE = 11, APART = 13;
/** From WAKA's middle, where the middle of each phrase would like to be. */
const WISHES: Wish[] = [[0, 96, 'center'], [0, 142, 'center'], [0, 178, 'center'], [118, 24, 'right'], [-118, 24, 'left'], [0, 204, 'center']];
/** A line that ends on one of these reads as if it were cut. */
const CLINGS = /^(안|못|더|한|그|이|저|좀|잘|제일|가장|a|the|to|of|in|my|be)$/i;
const STOPS = /[.!?。]["'”’」』]?$/;

/** The words in one line, in two, up to `most`, as even as they come. */
export function linesOf(text: string, size: number, measure: Measure, most = 6): { lines: string[]; w: number }[] {
  const words = text.trim().split(/\s+/), count = words.length, wide = (a: number, b: number) => measure(words.slice(a, b).join(' '), size), full = wide(0, count);
  const stopsIn = (a: number, b: number) => words.slice(a, b).some(word => STOPS.test(word));
  return Array.from({ length: Math.min(most, count) }, (_, at) => {
    const rows = at + 1, even = full / rows, known = new Map<string, [number, number[]]>();
    const best = (a: number, left: number): [number, number[]] => {
      if (left === 1) return [(wide(a, count) - even) ** 2 + (rows > 1 && stopsIn(a, -1) ? even * even * 0.4 : 0), [count]];
      const key = `${a}/${left}`, had = known.get(key);
      if (had) return had;
      let kept: [number, number[]] = [Infinity, []];
      for (let b = a + 1; b <= count - left + 1; b += 1) {
        const last = words[b - 1]!;
        let cost = (wide(a, b) - even) ** 2;
        if (STOPS.test(last)) cost -= even * even * 0.12; else if (last.endsWith(',')) cost -= even * even * 0.05;
        if (CLINGS.test(last)) cost += even * even * 0.06;
        if (stopsIn(a, b - 1)) cost += even * even * 0.4;
        const rest = best(b, left - 1);
        if (cost + rest[0] < kept[0]) kept = [cost + rest[0], [b, ...rest[1]]];
      }
      known.set(key, kept);
      return kept;
    };
    let from = 0;
    const lines = best(0, rows)[1].map(to => { const line = words.slice(from, to).join(' '); from = to; return line; });
    return { lines, w: Math.max(...lines.map(line => measure(line, size))) };
  });
}

function shapesOf(phrase: Phrase, size: number, measure: Measure): Shape[] {
  const sourceSize = phrase.source ? Math.max(SMALLEST_SOURCE, size * 0.74) : 0;
  return linesOf(phrase.text, size, measure, 4).map(({ lines, w }) => ({ lines, size, sourceSize,
    w: Math.ceil(Math.max(w, phrase.source ? measure(phrase.source, sourceSize) : 0)), h: Math.ceil(lines.length * size * LINE + (phrase.source ? sourceSize * 1.5 + 2 : 0)) }));
}

type Box = Pick<Placed, 'x' | 'y' | 'w' | 'h'>;
const edges = (box: Box): Edges => ({ x: box.x, y: box.y, x2: box.x + box.w, y2: box.y + box.h });
/** Further apart side by side than one above the other, or two read as one line. */
const touches = (box: Box, other: Edges, gap: number) => box.x < other.x2 + gap * 1.5 && box.x + box.w > other.x - gap * 1.5 && box.y < other.y2 + gap && box.y + box.h > other.y - gap;
export function stands(box: Box, { field, clear }: Scene, others: Box[], gap = APART): boolean {
  return box.x >= field.x - 0.01 && box.y >= field.y - 0.01 && box.x + box.w <= field.x2 + 0.01 && box.y + box.h <= field.y2 + 0.01
    && !clear.some(kept => touches(box, kept, 0)) && !others.some(other => touches(box, edges(other), gap));
}

/** Let go anywhere, it stands at the nearest place it may. */
export function nearest(box: Box, scene: Scene, others: Box[], gap = 6): { x: number; y: number } | null {
  const { field } = scene, within = (value: number, least: number, most: number) => Math.min(Math.max(value, least), most), hair = 1e-3;
  if (box.w > field.x2 - field.x || box.h > field.y2 - field.y) return null;
  const xs = [within(box.x, field.x, field.x2 - box.w)], ys = [within(box.y, field.y, field.y2 - box.h)];
  for (const [kept, air] of [...scene.clear.map(kept => [kept, 0] as const), ...others.map(other => [edges(other), gap] as const)]) {
    xs.push(kept.x - air * 1.5 - box.w - hair, kept.x2 + air * 1.5 + hair);
    ys.push(kept.y - air - box.h - hair, kept.y2 + air + hair);
  }
  let found: { x: number; y: number } | null = null, far = Infinity;
  for (const x of xs) for (const y of ys) {
    const away = (x - box.x) ** 2 + (y - box.y) ** 2;
    if (away < far && stands({ ...box, x, y }, scene, others, gap)) { far = away; found = { x, y }; }
  }
  return found;
}

const sizeOf = (phrase: Phrase, first: boolean) => {
  const long = wordsLength(phrase.text);
  if (first) return long <= 6 ? 34 : long <= 13 ? 29 : long <= 22 ? 26 : long <= 34 ? 22 : long <= 46 ? 19 : 17;
  return long <= 6 ? 17 : long <= 16 ? 15 : 14;
};

/** One phrase as near its wish as it may stand, moving nothing that stands. */
export function place(phrase: Phrase & { id: string }, first: boolean, [dx, dy, side]: Wish, scene: Scene, others: Placed[], measure: Measure, most = 99): (Placed & { cost: number }) | null {
  const { field, being } = scene, cx = being.x + dx, cy = being.y + dy, want = Math.min(most, sizeOf(phrase, first));
  let best: (Placed & { cost: number }) | null = null;
  for (let size = want; size >= SMALLEST; size -= first ? 2 : 1) for (const shape of shapesOf(phrase, size, measure)) {
    const rows = shape.lines.length;
    if (shape.w > field.x2 - field.x || (rows > 1 && wordsLength(phrase.text) < 4 * rows)) continue;
    const dull = (want - size) * 7 + (rows - 1) * 5 + (rows > 3 ? 34 : 0) + (shape.w / shape.h < 1.3 && rows > 2 ? 26 : 0) + (rows === 1 && shape.w > 230 ? 14 : 0);
    for (let y = field.y; y + shape.h <= field.y2; y += 4) for (let x = field.x; x + shape.w <= field.x2; x += 6) {
      const off = x + shape.w / 2 - cx, cost = Math.hypot(off, (y + shape.h / 2 - cy) * 1.25) + dull + (y < scene.clear[0]!.y ? 50 : 0) + (side === 'center' ? Math.abs(off) * 2.2 : 0);
      if ((best && cost >= best.cost) || !stands({ x, y, w: shape.w, h: shape.h }, scene, others)) continue;
      best = { ...phrase, ...shape, x, y, side, cost };
    }
  }
  if (!best) return null;
  /* Middles that almost line up look like a mistake: they are made to. */
  if (best.side === 'center') { const x = being.x - best.w / 2; if (Math.abs(x - best.x) < 20 && stands({ ...best, x }, scene, others)) best.x = x; }
  return best;
}

/** One more, where it stands best among those that stand. */
export function beside(phrase: Phrase & { id: string }, scene: Scene, others: Placed[], measure: Measure): Placed | null {
  const ways = WISHES.slice(1, 5).flatMap((wish, at) => { const one = place(phrase, false, wish, scene, others, measure); return one ? [{ one, cost: one.cost + at + 1 }] : []; });
  return ways.sort((a, b) => a.cost - b.cost)[0]?.one ?? null;
}

/** All of them afresh; fewer when there is no place for the last. Empty when not even one has a place. */
export function arrange(phrases: (Phrase & { id: string })[], scene: Scene, measure: Measure): Placed[] {
  const [first, ...rest] = phrases;
  if (!first) return [];
  let best: { cost: number; all: Placed[] } | null = null;
  for (const most of [99, 22, 19, 17]) {
    const lead = place(first, true, WISHES[0]!, scene, [], measure, most);
    if (!lead) continue;
    const go = (at: number, all: Placed[], cost: number, left: number[]) => {
      if (best && cost >= best.cost) return;
      if (at === rest.length) { best = { cost, all }; return; }
      for (const wish of left) { const next = place(rest[at]!, false, WISHES[wish]!, scene, all, measure); if (next) go(at + 1, [...all, next], cost + next.cost + wish, left.filter(other => other !== wish)); }
    };
    go(0, [lead], lead.cost, [1, 2, 3, 4]);
    if (best) return (best as { all: Placed[] }).all;
  }
  return rest.length ? arrange(phrases.slice(0, -1), scene, measure) : [];
}
