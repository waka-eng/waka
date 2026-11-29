/**
 * ═══ MATCHING ON MEANING ONLY ═══
 *
 * Two people are close when their active signals point the same way in the
 * Embedding2 space. Only vectors are read here: never a statement, a save or
 * a principle. Pure arithmetic, so it is tested without a database.
 *
 *   - A person's meaning is the normalised mean of their active signals'
 *     vectors (`centroid`); closeness is the cosine of two centroids.
 *   - A person HOLDS a theme when one of their signal vectors is within
 *     `THEME_FLOOR` of the theme's vector. The theme's vector is WAKA's own
 *     phrase embedded in the same space (`introduction-themes.ts`).
 *   - A theme is SAYABLE for a pair only when both hold it and at least K
 *     consenting people hold it in all (k-anonymity): a theme only a handful
 *     of people share could point at who they are.
 */

export type Vector = readonly number[];

export const MATCH_FLOOR = 0.62;
export const THEME_FLOOR = 0.5;
/** A person needs this many active signals with vectors before they are matched. */
export const MIN_SIGNALS = 3;

const norm = (v: Vector) => Math.sqrt(v.reduce((sum, x) => sum + x * x, 0));

export function cosine(a: Vector, b: Vector): number {
  if (a.length !== b.length || !a.length) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) dot += a[i]! * b[i]!;
  const d = norm(a) * norm(b);
  return d > 0 ? dot / d : 0;
}

/** The normalised mean of normalised vectors; null when there is none. */
export function centroid(vectors: readonly Vector[]): number[] | null {
  const usable = vectors.filter((v) => v.length && norm(v) > 0);
  if (!usable.length) return null;
  const sum = new Array<number>(usable[0]!.length).fill(0);
  for (const v of usable) {
    if (v.length !== sum.length) continue;
    const n = norm(v);
    for (let i = 0; i < v.length; i += 1) sum[i]! += v[i]! / n;
  }
  const n = norm(sum);
  return n > 0 ? sum.map((x) => x / n) : null;
}

export function holdsTheme(vectors: readonly Vector[], theme: Vector, floor = THEME_FLOOR): boolean {
  return vectors.some((v) => cosine(v, theme) >= floor);
}

export interface PoolMember { profileId: string; vectors: readonly Vector[] }

/** How many people in the pool hold each theme. */
export function themeHolderCounts(pool: readonly PoolMember[], themes: ReadonlyMap<string, Vector>, floor = THEME_FLOOR): Map<string, number> {
  const counts = new Map<string, number>();
  for (const [key, vector] of themes) {
    let n = 0;
    for (const member of pool) if (holdsTheme(member.vectors, vector, floor)) n += 1;
    counts.set(key, n);
  }
  return counts;
}

/**
 * The one theme a pair's line may name: held by both, held by at least `k`
 * people in all, and of those the MOST widely held (the least identifying).
 * Ties go to the catalog order. Null: light only.
 */
export function sayableTheme(a: readonly Vector[], b: readonly Vector[], themes: ReadonlyMap<string, Vector>,
  counts: ReadonlyMap<string, number>, k: number, floor = THEME_FLOOR): string | null {
  let best: { key: string; count: number } | null = null;
  for (const [key, vector] of themes) {
    const count = counts.get(key) ?? 0;
    if (count < k) continue;
    if (!holdsTheme(a, vector, floor) || !holdsTheme(b, vector, floor)) continue;
    if (!best || count > best.count) best = { key, count };
  }
  return best?.key ?? null;
}
