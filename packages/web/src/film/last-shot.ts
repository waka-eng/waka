/**
 * ═══ THE LAST SHOT: WHAT IS WORKED OUT BEFORE IT IS DRAWN ═════════════════
 *
 * The one line still to come, as large as a story holds, and WAKA looking over it.
 * Everything here is numbers, so it is tested without a canvas (`film-last-shot.test`).
 *
 * NEVER A FLASH. Large bright words changing on black can bring on a seizure. No more
 * than three changes in any second is the published limit (WCAG 2.3.1); here two
 * never start closer than `BEAT.least`, each fades into the next, and WAKA's light
 * stays on under them, so there is no black between two.
 */
import { together } from "../lib/held-words";
import { wordsLength } from "../lib/phrase-of";

/** What a story lays over a picture of 1080 by 1920: 269 pixels at the top, 384 at the bottom (Meta's own advice, read 2026-12-29). */
export const SAFE = { top: 0.14, bottom: 0.8 } as const;

/* ── a line, phrase by phrase ── */
const MOST = 6, EASY = 6.5;
/** The line in phrases of about one breath, six at most. One word is one phrase, and so is a short line. */
export function phrasesOf(words: string): string[] {
  const groups = together(words, "\u0001").split(" ").map(one => one.replaceAll("\u0001", " "));
  const easy = Math.max(EASY, wordsLength(words) / MOST);
  if (wordsLength(words) <= EASY) return [words];
  /* the evenest way to cut it: `best[k][i]` is the first i groups in k phrases */
  let best: Array<{ cost: number; cut: string[] } | null> = [{ cost: 0, cut: [] }, ...groups.map(() => null)], least: { cost: number; cut: string[] } | null = null;
  for (let k = 1; k <= Math.min(MOST, groups.length); k++) {
    const next: typeof best = [null, ...groups.map(() => null)];
    for (let i = k; i <= groups.length; i++) for (let from = k - 1; from < i; from++) {
      const before = best[from];
      if (!before) continue;
      const phrase = groups.slice(from, i).join(" "), cost = before.cost + (wordsLength(phrase) - easy) ** 2;
      if (!next[i] || cost < next[i]!.cost) next[i] = { cost, cut: [...before.cut, phrase] };
    }
    best = next;
    const whole = best[groups.length];
    if (whole && (!least || whole.cost < least.cost)) least = whole;
  }
  return least?.cut ?? [words];
}

/* ── when ── */
/** How close two changes may start, how long one fades into the next, and the most all the phrases may take. */
export const BEAT = { first: 260, least: 430, fades: 260, all: 2600 } as const;
/** After the whole line stands: hands, eyes, all of it, a blink, and then it holds still to be read. */
export const AFTER = { hands: 260, peeks: 420, looks: 800, up: 1080, stands: 1400, blinks: 1450, named: 1000, still: 1600, over: 2150 } as const;
export interface Cues { phrases: Array<{ words: string; from: number }>; whole: number; over: number }
/** One phrase is not shown twice: the whole line is what arrives. */
export function cuesOf(words: string): Cues {
  const said = phrasesOf(words);
  if (said.length < 2) return { phrases: [], whole: BEAT.first, over: BEAT.first + AFTER.over };
  const wish = said.map(one => Math.max(BEAT.least, Math.min(780, 330 + 40 * wordsLength(one)))), sum = wish.reduce((a, b) => a + b, 0);
  /* too long together: what is over the least is what gives way */
  const spare = sum - BEAT.least * said.length, most = BEAT.all - BEAT.least * said.length, give = spare > most ? most / spare : 1;
  let from: number = BEAT.first;
  const phrases = said.map((one, i) => { const at = from; from += BEAT.least + (wish[i]! - BEAT.least) * give; return { words: one, from: at }; });
  return { phrases, whole: from, over: from + AFTER.over };
}

/* ── where its hands go ── */
export interface Seat { x: number; y: number }
/** The highest ink in each column of the letters, or `Infinity` where there is none. */
export type Skyline = (x: number) => number;
/**
 * A hand sits ON the letters, never over one: as low as it goes without touching.
 * It looks for an empty place (between two words, past the end of the line, over a
 * short letter), because a round thing right above a letter reads as part of it: a
 * dot over 제 is 체. In that place it stays with the letters' upper edge and goes no
 * more than `DIPS` of itself below it: it sat a whole hand deep between two words, and
 * was read as one of their letters (2026-12-30). `from` and `to` are how far out it can
 * reach, `r` its size.
 */
const DIPS = 0.35;
export function seatOf(sky: Skyline, { from, to, likes, r, gap = 2 }: { from: number; to: number; likes: number; r: number; gap?: number }): Seat | null {
  const low = Math.min(from, to), high = Math.max(from, to), top = Math.min(...Array.from({ length: Math.ceil(high - low + 2 * r) }, (_, i) => sky(low - r + i)));
  if (!Number.isFinite(top)) return null;
  const inked = (x: number) => Number.isFinite(sky(x)) && sky(x) < top + 2.4 * r;
  let best: (Seat & { score: number }) | null = null;
  for (let x = low; x <= high; x++) {
    let y = Infinity;
    for (let dx = -Math.ceil(r + gap); dx <= r + gap; dx++) y = Math.min(y, sky(x + dx) - Math.sqrt(Math.max(0, (r + gap) ** 2 - dx * dx)));
    /* it holds on to something, and is not lost between two letters far apart */
    if (!Number.isFinite(y) || y > top + r * 0.9) continue;
    y = Math.min(y, top - r + r * DIPS);
    let under = 0;
    for (let dx = -r / 2; dx <= r / 2; dx++) if (inked(x + dx)) under++;
    const score = (y - (top - r)) - (under / (r + 1)) * r * 1.6 - Math.abs(x - likes) * 0.2;
    if (!best || score > best.score) best = { x, y, score };
  }
  return best && { x: best.x, y: best.y };
}
