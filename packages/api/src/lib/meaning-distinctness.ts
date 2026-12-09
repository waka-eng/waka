/**
 * Distinctness by meaning, pure and model-free.
 *
 * Two jobs share this arithmetic: choosing which signals the reading writer
 * sees (a redundancy penalty, so a dominant theme cannot spend every slot
 * restating itself) and describing how many different ideas a published
 * board holds (the Vendi score, logged for operators and never rendered).
 *
 * WHY CENTERED. Raw cosine between one person's signals is high across the
 * board: everything a person saves shares a direction, and on Waka's pool the
 * mean pairwise cosine was 0.804 (docs/goals/board-selection.md). An absolute
 * raw bar either prunes everything or nothing. Subtracting the profile's mean
 * vector removes that shared "everything this person saves" direction, so
 * what is left compares what is particular to each signal. The centered
 * cosine is still a number on an uncalibrated scale; the constants that read
 * it are starting values to calibrate on labelled pairs (algorithm audit
 * 2026-12-06, P0-1 and P0-2).
 *
 * Deterministic by construction: every ordering ties on score, then id.
 */

/** The unit vector of `v`, or null when it has no direction (zero, non-finite). */
export function unitVector(v: readonly number[]): number[] | null {
  let norm = 0;
  for (const x of v) {
    if (!Number.isFinite(x)) return null;
    norm += x * x;
  }
  if (!(norm > 0)) return null;
  const length = Math.sqrt(norm);
  return v.map((x) => x / length);
}

function dot(a: readonly number[], b: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
}

export interface PreparedVectors {
  /** `centered`: v' = unit(unit(v) − μ). `raw`: unit(v). */
  basis: "centered" | "raw";
  /** Unit vectors by id. Ids whose vector has no usable direction are absent. */
  byId: ReadonlyMap<string, readonly number[]>;
}

/**
 * Center every vector on the pool mean, then renormalize. Below `minPool`
 * usable vectors the mean is mostly the vectors themselves, so the basis
 * stays raw (unit length) and the caller decides what raw may be used for.
 * Vectors of a different length from the first are left out: they cannot
 * share a mean.
 */
export function centerOnPoolMean(
  vectors: ReadonlyMap<string, readonly number[]>,
  minPool: number,
): PreparedVectors {
  const units = new Map<string, number[]>();
  let dimensions: number | null = null;
  for (const [id, v] of [...vectors].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const unit = unitVector(v);
    if (!unit) continue;
    dimensions ??= unit.length;
    if (unit.length !== dimensions) continue;
    units.set(id, unit);
  }
  if (units.size < minPool || dimensions === null) return { basis: "raw", byId: units };
  const mean = new Array<number>(dimensions).fill(0);
  for (const unit of units.values()) for (let i = 0; i < dimensions; i++) mean[i]! += unit[i]! / units.size;
  const centered = new Map<string, number[]>();
  for (const [id, unit] of units) {
    const shifted = unitVector(unit.map((x, i) => x - mean[i]!));
    if (shifted) centered.set(id, shifted);
  }
  return { basis: "centered", byId: centered };
}

export interface DistinctnessOptions<T> {
  /** Weight of relevance against redundancy, in 0..1 (MMR's λ). */
  lambda: number;
  /** At or above this cosine to an already-picked row, a row is held back
      rather than merely penalized. Null: penalize only, hold nothing back. */
  redundantCosine: number | null;
  /** Rows that may be penalized in order but are never held back. */
  exempt?: (row: T) => boolean;
  /** The relevance term, in 0..1. Defaults to score/100. Ties still break
      on score, then id. */
  relevance?: (row: T) => number;
}

/**
 * Greedy maximal marginal relevance. Each step picks
 *   argmax  λ·relevance(c) − (1−λ)·max_{s ∈ picked} cos(c, s)
 * over the rows not yet placed. Relevance is `options.relevance`, by default score/100. A row with no vector is compared to nothing:
 * its penalty is 0 and it never holds another row back (the rule the earlier
 * `diversifyRanked` had). A row whose cosine to a picked row reaches
 * `redundantCosine` is held back, unless `exempt`, and returned separately so
 * the caller can still let it widen coverage. The input order is irrelevant.
 */
export function rerankForDistinctness<T extends { id: string; score: number }>(
  rows: readonly T[],
  vectors: ReadonlyMap<string, readonly number[]>,
  options: DistinctnessOptions<T>,
): { ranked: T[]; redundant: T[] } {
  const remaining = [...rows].sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  /* max cosine to the picked set, per remaining row; 0 until anything with a
     vector is picked (an empty set is no evidence of redundancy) */
  const nearest = new Map<string, number>();
  const ranked: T[] = [];
  const redundant: T[] = [];
  while (remaining.length > 0) {
    let bestIndex = -1;
    let bestValue = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < remaining.length; i++) {
      const row = remaining[i]!;
      const relevance = options.relevance ? options.relevance(row) : row.score / 100;
      const value = options.lambda * relevance - (1 - options.lambda) * (nearest.get(row.id) ?? 0);
      /* strict > keeps the earlier row (higher score, then lower id) on ties */
      if (value > bestValue) {
        bestValue = value;
        bestIndex = i;
      }
    }
    const [picked] = remaining.splice(bestIndex, 1) as [T];
    const pickedVector = vectors.get(picked.id);
    const cap = options.redundantCosine;
    if (cap !== null && pickedVector && (nearest.get(picked.id) ?? Number.NEGATIVE_INFINITY) >= cap &&
      !(options.exempt?.(picked) ?? false)) {
      redundant.push(picked);
      continue;
    }
    ranked.push(picked);
    if (!pickedVector) continue;
    for (const row of remaining) {
      const v = vectors.get(row.id);
      if (!v || v.length !== pickedVector.length) continue;
      const similarity = dot(v, pickedVector);
      if (similarity > (nearest.get(row.id) ?? Number.NEGATIVE_INFINITY)) nearest.set(row.id, similarity);
    }
  }
  return { ranked, redundant };
}

/** The mean of unit vectors, renormalized; null when they cancel or are absent. */
export function centroid(vectors: ReadonlyArray<readonly number[]>): number[] | null {
  if (vectors.length === 0) return null;
  const dimensions = vectors[0]!.length;
  if (vectors.some((v) => v.length !== dimensions)) return null;
  const sum = new Array<number>(dimensions).fill(0);
  for (const v of vectors) for (let i = 0; i < dimensions; i++) sum[i]! += v[i]!;
  return unitVector(sum);
}

/**
 * Eigenvalues of a small symmetric matrix by cyclic Jacobi rotation. Boards
 * hold at most a handful of entries, so an n×n solve is trivially cheap.
 */
export function symmetricEigenvalues(matrix: ReadonlyArray<readonly number[]>): number[] {
  const n = matrix.length;
  const a = matrix.map((row) => [...row]);
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p]![q]! * a[p]![q]!;
    if (off < 1e-20) break;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = a[p]![q]!;
        if (Math.abs(apq) < 1e-15) continue;
        const theta = (a[q]![q]! - a[p]![p]!) / (2 * apq);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = a[k]![p]!;
          const akq = a[k]![q]!;
          a[k]![p] = c * akp - s * akq;
          a[k]![q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = a[p]![k]!;
          const aqk = a[q]![k]!;
          a[p]![k] = c * apk - s * aqk;
          a[q]![k] = s * apk + c * aqk;
        }
      }
    }
  }
  return a.map((row, i) => row[i]!);
}

/**
 * The Vendi score (Friedman & Dieng): the exponential of the Shannon entropy
 * of the eigenvalues of K/n, where K is the cosine kernel of the items. It
 * reads as an effective number of distinct items: n identical vectors score
 * 1, n mutually orthogonal vectors score n. Null for an empty set. Vectors
 * are normalized here, so any non-degenerate input is accepted.
 */
export function vendiScore(vectors: ReadonlyArray<readonly number[]>): number | null {
  const units = vectors.map(unitVector).filter((v): v is number[] => v !== null);
  const n = units.length;
  if (n === 0) return null;
  if (units.some((v) => v.length !== units[0]!.length)) return null;
  const kernel = units.map((a) => units.map((b) => dot(a, b) / n));
  let entropy = 0;
  for (const value of symmetricEigenvalues(kernel)) {
    if (value > 1e-12) entropy -= value * Math.log(value);
  }
  return Math.exp(entropy);
}
