/**
 * WHAT THIS MOCKS, AND WHY: nothing. Fixture vectors stand in for stored
 * signal embeddings; the arithmetic under test never sees a model.
 */
import { describe, expect, it } from "vitest";

import {
  centerOnPoolMean,
  centroid,
  rerankForDistinctness,
  symmetricEigenvalues,
  unitVector,
  vendiScore,
} from "./meaning-distinctness.js";

const basis = (dimensions: number, index: number) =>
  Array.from({ length: dimensions }, (_, i) => (i === index ? 1 : 0));

describe("vendiScore: the effective number of distinct items", () => {
  it("is 1 for k identical vectors", () => {
    for (const k of [1, 2, 5, 7]) {
      const v = [0.3, -0.2, 0.9, 0.1];
      expect(vendiScore(Array.from({ length: k }, () => v))).toBeCloseTo(1, 6);
    }
  });

  it("is k for k mutually orthogonal vectors", () => {
    for (const k of [2, 3, 5, 7]) {
      expect(vendiScore(Array.from({ length: k }, (_, i) => basis(8, i)))).toBeCloseTo(k, 6);
    }
  });

  it("ignores length: scaling a vector changes nothing", () => {
    expect(vendiScore([[1, 0], [0, 5]])).toBeCloseTo(2, 6);
  });

  it("sits between 1 and k for a partly redundant set, and falls as two items converge", () => {
    const apart = vendiScore([basis(3, 0), basis(3, 1), basis(3, 2)])!;
    const closer = vendiScore([basis(3, 0), unitVector([1, 0.2, 0])!, basis(3, 2)])!;
    const closest = vendiScore([basis(3, 0), unitVector([1, 0.01, 0])!, basis(3, 2)])!;
    expect(apart).toBeCloseTo(3, 6);
    expect(closer).toBeLessThan(apart);
    expect(closest).toBeLessThan(closer);
    // two near-copies plus one apart: eigenvalues near 2/3 and 1/3, about 1.89
    expect(closest).toBeGreaterThan(1.85);
  });

  it("is null for an empty set or mismatched dimensions", () => {
    expect(vendiScore([])).toBeNull();
    expect(vendiScore([[1, 0], [1, 0, 0]])).toBeNull();
  });
});

describe("symmetricEigenvalues", () => {
  it("recovers the spectrum of a known symmetric matrix", () => {
    const values = symmetricEigenvalues([[2, 1], [1, 2]]).sort((a, b) => a - b);
    expect(values[0]).toBeCloseTo(1, 9);
    expect(values[1]).toBeCloseTo(3, 9);
    const three = symmetricEigenvalues([[4, 1, 0], [1, 3, 1], [0, 1, 2]]);
    expect(three.reduce((a, b) => a + b, 0)).toBeCloseTo(9, 9);
  });
});

describe("centerOnPoolMean", () => {
  it("stays raw (unit length) below the pool floor", () => {
    const prepared = centerOnPoolMean(new Map([["a", [3, 4]], ["b", [0, 2]]]), 3);
    expect(prepared.basis).toBe("raw");
    expect(prepared.byId.get("a")).toEqual([0.6, 0.8]);
  });

  it("drops vectors with no direction rather than guessing", () => {
    const prepared = centerOnPoolMean(new Map([["a", [0, 0]], ["b", [1, 0]]]), 3);
    expect([...prepared.byId.keys()]).toEqual(["b"]);
  });

  it("subtracts the shared direction: a pool whose raw cosines are all about 0.8 still separates", () => {
    // every vector leans hard on one shared axis (index 9), the way one
    // person's saves all do, and differs only in a smaller private part
    const lean = (index: number) => unitVector(basis(10, 9).map((x, i) => 0.9 * x + (i === index ? 0.44 : 0)))!;
    const raw = new Map(Array.from({ length: 8 }, (_, i) => [`s${i}`, lean(i)] as const));
    const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, x, i) => sum + x * b[i]!, 0);
    expect(dot(raw.get("s0")!, raw.get("s1")!)).toBeGreaterThan(0.75);
    const centered = centerOnPoolMean(raw, 8);
    expect(centered.basis).toBe("centered");
    expect(dot(centered.byId.get("s0")!, centered.byId.get("s1")!)).toBeLessThan(0.2);
  });
});

describe("rerankForDistinctness", () => {
  const vectors = new Map([
    ["a", [1, 0, 0]],
    ["a2", [1, 0, 0]],
    ["b", [0, 1, 0]],
  ]);
  const rows = [
    { id: "a", score: 90 },
    { id: "a2", score: 89 },
    { id: "b", score: 50 },
  ];

  it("penalizes without holding back when there is no hard bar", () => {
    const { ranked, redundant } = rerankForDistinctness(rows, vectors, { lambda: 0.7, redundantCosine: null });
    expect(ranked.map((row) => row.id)).toEqual(["a", "b", "a2"]);
    expect(redundant).toEqual([]);
  });

  it("holds a restatement back at the hard bar, unless exempt", () => {
    const held = rerankForDistinctness(rows, vectors, { lambda: 0.7, redundantCosine: 0.6 });
    expect(held.ranked.map((row) => row.id)).toEqual(["a", "b"]);
    expect(held.redundant.map((row) => row.id)).toEqual(["a2"]);
    const exempt = rerankForDistinctness(rows, vectors, { lambda: 0.7, redundantCosine: 0.6, exempt: (row) => row.id === "a2" });
    expect(exempt.redundant).toEqual([]);
  });
});

describe("centroid", () => {
  it("is the renormalized mean, and null when the vectors cancel", () => {
    expect(centroid([[1, 0], [0, 1]])![0]).toBeCloseTo(Math.SQRT1_2, 9);
    expect(centroid([[1, 0], [-1, 0]])).toBeNull();
    expect(centroid([])).toBeNull();
  });
});
