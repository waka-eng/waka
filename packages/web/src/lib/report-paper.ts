/**
 * ═══ THE PAPER A REPORT IS PRINTED ON ═════════════════════════════════════
 *
 * A page somebody would post stands on a paper that goes with their own photo.
 * The paper is CHOSEN, never mixed: every one below was looked at with its
 * ink, so none can come out muddy and the title always reads. What is worked
 * out from the photo is only which.
 *
 * Pure: pixels in, a pair of colours out. The same photo always gives the same
 * paper, whatever size it was read at.
 */
export interface Paper { name: string; paper: string; ink: string }

type Tone = 'pale' | 'full';
/** `hue` in OKLCH degrees. Two for each part of the wheel: a pale paper for a quiet photo, a full one for a photo with a colour that insists. */
const BY_HUE: ReadonlyArray<Paper & { hue: number; tone: Tone }> = [
  { name: 'rose', hue: 10, tone: 'pale', paper: '#efcfd0', ink: '#5a1024' },
  { name: 'peach', hue: 48, tone: 'pale', paper: '#f2d3bd', ink: '#5b1d0c' },
  { name: 'butter', hue: 92, tone: 'pale', paper: '#f3e3a6', ink: '#3c2a06' },
  { name: 'pistachio', hue: 122, tone: 'pale', paper: '#dbe4b8', ink: '#22330f' },
  { name: 'mint', hue: 168, tone: 'pale', paper: '#c6d2cc', ink: '#10312f' },
  { name: 'ice', hue: 215, tone: 'pale', paper: '#c3dbe2', ink: '#0d2f3e' },
  { name: 'sky', hue: 262, tone: 'pale', paper: '#c2d0e8', ink: '#14234f' },
  { name: 'lilac', hue: 305, tone: 'pale', paper: '#dad0ea', ink: '#2e1650' },
  { name: 'crimson', hue: 25, tone: 'full', paper: '#b3261c', ink: '#fff1ea' },
  { name: 'vermilion', hue: 42, tone: 'full', paper: '#c2401b', ink: '#fff4e6' },
  { name: 'marigold', hue: 80, tone: 'full', paper: '#f0b429', ink: '#2b1a04' },
  { name: 'forest', hue: 142, tone: 'full', paper: '#1f5b3a', ink: '#eef3dc' },
  { name: 'teal', hue: 205, tone: 'full', paper: '#0e4a52', ink: '#e9efe6' },
  { name: 'cobalt', hue: 262, tone: 'full', paper: '#1f3fae', ink: '#eef1fb' },
  { name: 'violet', hue: 300, tone: 'full', paper: '#4a2a86', ink: '#f3ecfb' },
  { name: 'magenta', hue: 355, tone: 'full', paper: '#a81f5c', ink: '#ffeef3' },
];
/** For a photo with no colour of its own: a receipt, a grey sky, a night. */
const QUIET = {
  bone: { name: 'bone', paper: '#e7e1d4', ink: '#3a1f14' },
  slate: { name: 'slate', paper: '#b9c3cc', ink: '#14181d' },
  pine: { name: 'pine', paper: '#1d2422', ink: '#dfe8dd' },
  midnight: { name: 'midnight', paper: '#141a2c', ink: '#f2c27a' },
} satisfies Record<string, Paper>;

const plain = ({ name, paper, ink }: Paper): Paper => ({ name, paper, ink });
export const PAPERS: readonly Paper[] = [...BY_HUE.map(plain), ...Object.values(QUIET)];

const channel = (value: number) => { const v = value / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export function oklch(red: number, green: number, blue: number): { l: number; c: number; h: number } {
  const r = channel(red), g = channel(green), b = channel(blue);
  const x = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459085 * b);
  const y = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const z = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const p = 1.9779984951 * x - 2.428592205 * y + 0.4505937099 * z, q = 0.0259040371 * x + 0.7827717662 * y - 0.808675766 * z;
  return { l: 0.2104542553 * x + 0.793617785 * y - 0.0040720468 * z, c: Math.hypot(p, q), h: (Math.atan2(q, p) * 180 / Math.PI + 360) % 360 };
}
const rgbOf = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
const lightOf = (hex: string) => { const [r, g, b] = rgbOf(hex).map(channel) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function contrast(one: string, other: string): number {
  const [low, high] = [lightOf(one), lightOf(other)].sort((a, b) => a - b) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

const BINS = 36, READ = 4096;
/** Under this a pixel is grey: paper, a wall, a cloud, and what a camera makes of them. */
const COLOURED = 0.045, INSISTS = 0.11;
/* A face, an arm, a wooden desk, at any lightness. Paper the colour of somebody's skin behind
   their face is the one thing nobody posts, so it is hardly counted. */
const skin = (h: number, c: number) => h > 25 && h < 82 && c < 0.13;
const apart = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };

/** Which paper, for a photo's pixels (RGBA, as a canvas gives them). With no photo, `without` decides: any words of theirs, so it is theirs and always the same. */
export function paperFor(pixels: ArrayLike<number> | null, without = '', beside: readonly string[] = []): Paper {
  const count = pixels ? Math.floor(pixels.length / 4) : 0;
  if (!pixels || !count) return byWords(without, beside);
  const step = Math.max(1, Math.floor(count / READ)), weight = new Float64Array(BINS);
  let seen = 0, light = 0, warm = 0, insists = 0, coloured = 0;
  for (let at = 0; at < count; at += step) {
    const i = at * 4;
    if (pixels[i + 3]! < 128) continue;
    const { l, c, h } = oklch(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!);
    seen += 1; light += l; warm += (pixels[i]! - pixels[i + 2]!);
    if (c < COLOURED || l < 0.12) continue;
    const counted = skin(h, c) ? 0.06 : 1;
    coloured += counted;
    if (c >= INSISTS) insists += counted;
    /* A small red valve on a beige wall is what the eye goes to. */
    weight[Math.floor(h / 360 * BINS) % BINS]! += counted * c * c;
  }
  if (!seen) return byWords(without, beside);
  light /= seen; warm /= seen;
  if (coloured / seen < 0.035) return plain(light < 0.24 ? (warm > 3 ? QUIET.midnight : QUIET.pine) : warm > 5 ? QUIET.bone : QUIET.slate);
  const around = (bin: number) => [-2, -1, 0, 1, 2].reduce((sum, by) => sum + weight[(bin + by + BINS) % BINS]! * (3 - Math.abs(by)), 0);
  let top = 0;
  for (let bin = 1; bin < BINS; bin += 1) if (around(bin) > around(top)) top = bin;
  const hue = (top + 0.5) * 360 / BINS, tone: Tone = insists / seen > 0.045 ? 'full' : 'pale';
  return plain(BY_HUE.filter(one => one.tone === tone).reduce((best, one) => apart(one.hue, hue) < apart(best.hue, hue) ? one : best));
}

/** With nothing to go by, one their words settle, so it is the same each time; and not one already on a page of theirs. */
function byWords(words: string, beside: readonly string[]): Paper {
  const free = PAPERS.filter(one => !beside.includes(one.name)), from = free.length ? free : PAPERS;
  return from[hash(words) % from.length]!;
}

function hash(words: string): number {
  let sum = 2166136261;
  for (const one of words.normalize('NFC')) sum = Math.imul(sum ^ one.codePointAt(0)!, 16777619);
  return sum >>> 0;
}
