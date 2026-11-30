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
 *
 * EACH PERSON IS PREPARED ONCE PER PASS (`preparePerson`): vectors
 * normalised once into one flat array, the centroid computed once, and the
 * set of themes held computed once. Everything after is set lookups and one
 * dot product per candidate, so a pass over the whole pool stays cheap
 * (`introduction-meaning.test.ts` times 1000 people).
 */

export type Vector = ArrayLike<number>;

export const MATCH_FLOOR = 0.62;
export const THEME_FLOOR = 0.5;
/** A person needs this many active signals with vectors before they are
 * matched. Migration 0100's readiness trigger says 3 too; a test holds them equal. */
export const MIN_SIGNALS = 3;

function dot(a: Vector, ai: number, b: Vector, bi: number, n: number): number {
  let sum = 0;
  for (let i = 0; i < n; i += 1) sum += a[ai + i]! * b[bi + i]!;
  return sum;
}

/** The vector scaled to length 1, or null when it has no length. */
export function unit(v: Vector): Float64Array | null {
  const n = Math.sqrt(dot(v, 0, v, 0, v.length));
  if (!(n > 0) || !Number.isFinite(n)) return null;
  const out = new Float64Array(v.length);
  for (let i = 0; i < v.length; i += 1) out[i] = v[i]! / n;
  return out;
}

export function cosine(a: Vector, b: Vector): number {
  if (a.length !== b.length || !a.length) return 0;
  const d = Math.sqrt(dot(a, 0, a, 0, a.length) * dot(b, 0, b, 0, b.length));
  return d > 0 ? dot(a, 0, b, 0, a.length) / d : 0;
}

/** The normalised mean of normalised vectors; null when there is none. */
export function centroid(vectors: readonly Vector[]): Float64Array | null {
  const units = vectors.map(unit).filter((v): v is Float64Array => v !== null);
  if (!units.length) return null;
  const sum = new Float64Array(units[0]!.length);
  for (const v of units) if (v.length === sum.length) for (let i = 0; i < v.length; i += 1) sum[i]! += v[i]!;
  return unit(sum);
}

/** WAKA's themes, each normalised once. */
export type Themes = ReadonlyMap<string, Float64Array>;
export function prepareThemes(themes: ReadonlyMap<string, Vector>): Map<string, Float64Array> {
  const out = new Map<string, Float64Array>();
  for (const [key, vector] of themes) { const u = unit(vector); if (u) out.set(key, u); }
  return out;
}

export interface PreparedPerson {
  profileId: string;
  /** How many usable vectors they have. */
  count: number;
  centre: Float64Array | null;
  /** The themes they hold. */
  holds: ReadonlySet<string>;
}

/** One person, prepared once: normalised vectors, centroid, themes held. */
export function preparePerson(profileId: string, vectors: readonly Vector[], themes: Themes, floor = THEME_FLOOR): PreparedPerson {
  const units = vectors.map(unit).filter((v): v is Float64Array => v !== null);
  const dims = units[0]?.length ?? 0;
  const flat = new Float64Array(units.length * dims);
  const sum = new Float64Array(dims);
  units.forEach((v, k) => {
    if (v.length !== dims) return;
    flat.set(v, k * dims);
    for (let i = 0; i < dims; i += 1) sum[i]! += v[i]!;
  });
  const holds = new Set<string>();
  for (const [key, theme] of themes) {
    if (theme.length !== dims) continue;
    for (let k = 0; k < units.length; k += 1) {
      /* Four lanes at a time: the one hot loop of a pass. */
      const at = k * dims;
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0, i = 0;
      for (; i + 3 < dims; i += 4) {
        s0 += flat[at + i]! * theme[i]!; s1 += flat[at + i + 1]! * theme[i + 1]!;
        s2 += flat[at + i + 2]! * theme[i + 2]!; s3 += flat[at + i + 3]! * theme[i + 3]!;
      }
      let sum = s0 + s1 + s2 + s3;
      for (; i < dims; i += 1) sum += flat[at + i]! * theme[i]!;
      if (sum >= floor) { holds.add(key); break; }
    }
  }
  return { profileId, count: units.length, centre: dims ? unit(sum) : null, holds };
}

/** How many prepared people hold each theme. */
export function themeHolderCounts(people: readonly PreparedPerson[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const person of people) for (const key of person.holds) counts.set(key, (counts.get(key) ?? 0) + 1);
  return counts;
}

/** The closeness of two prepared people: the cosine of their unit centroids. */
export function closeness(a: PreparedPerson, b: PreparedPerson): number {
  if (!a.centre || !b.centre || a.centre.length !== b.centre.length) return 0;
  return dot(a.centre, 0, b.centre, 0, a.centre.length);
}

/**
 * The one theme a pair's line may name: held by both, held by at least `k`
 * people in all, and of those the MOST widely held (the least identifying).
 * Ties go to the catalog order. `allowed` refuses a theme outright (the
 * structural name guard). Null: light only.
 */
export function sayableTheme(a: PreparedPerson, b: PreparedPerson, order: readonly string[],
  counts: ReadonlyMap<string, number>, k: number, allowed: (key: string) => boolean = () => true): string | null {
  let best: { key: string; count: number } | null = null;
  for (const key of order) {
    const count = counts.get(key) ?? 0;
    if (count < k || !a.holds.has(key) || !b.holds.has(key) || !allowed(key)) continue;
    if (!best || count > best.count) best = { key, count };
  }
  return best?.key ?? null;
}
