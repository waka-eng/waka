/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. `formPods` is pure; these are
 * its own inputs, written out.
 */
import { describe, expect, it } from 'vitest';
import { formPods, podAffinity, podCount, type PodCandidate } from './pod-former.js';

const person = (profileId: string, moments: string[], centroid: number[] | null, city: string | null = null): PodCandidate => ({ profileId, moments, centroid, city });

describe('pod former', () => {
  it('sizes: as few pods as keep everyone in four to six, the rest unplaced', () => {
    expect([3, 4, 6, 7, 8, 12, 13, 25, 150].map(podCount)).toEqual([0, 1, 1, 1, 2, 2, 3, 5, 25]);
    const seven = formPods(Array.from({ length: 7 }, (_, i) => person(`p${i}`, [], null)));
    expect(seven.pods.map((pod) => pod.length)).toEqual([6]);
    expect(seven.unplaced).toHaveLength(1);
    expect(formPods([person('a', [], null), person('b', [], null)])).toEqual({ pods: [], unplaced: ['a', 'b'] });
  });

  it('puts together who kept the same talks and wrote close in meaning, and the same city counts (서울 / Seoul)', () => {
    const talksA = ['m1', 'm2']; const talksB = ['m3', 'm4'];
    const people = [
      ...['a1', 'a2', 'a3', 'a4'].map((id) => person(id, talksA, [1, 0, 0], '서울')),
      ...['b1', 'b2', 'b3', 'b4'].map((id) => person(id, talksB, [0, 1, 0], 'Busan')),
    ];
    const { pods, unplaced } = formPods(people);
    expect(unplaced).toEqual([]);
    expect(pods.map((pod) => pod.join(',')).sort()).toEqual(['a1,a2,a3,a4', 'b1,b2,b3,b4']);
    expect(podAffinity(person('x', [], null, ' 서울'), person('y', [], null, '서울'))).toBeCloseTo(0.15);
  });

  it('is the same whatever order people arrive in', () => {
    const people = Array.from({ length: 13 }, (_, i) => person(`p${String(i).padStart(2, '0')}`, [`m${i % 3}`], [Math.cos(i), Math.sin(i)], i % 2 ? 'Seoul' : null));
    const once = formPods(people);
    expect(formPods([...people].reverse())).toEqual(once);
    expect(once.pods.map((pod) => pod.length).sort()).toEqual([4, 4, 5]);
  });
  it('shared rare saves replace the plain talk overlap, and a mutual keep talking pulls two people together', () => {
    const shared = (pairs: Record<string, number>) => new Map(Object.entries(pairs));
    const a: PodCandidate = { profileId: 'a', moments: ['m1'], centroid: null, city: null, shared: shared({ b: 0.2, c: 1.5 }), mutual: ['b'] };
    const b: PodCandidate = { profileId: 'b', moments: ['m1'], centroid: null, city: null, shared: shared({ a: 0.2, c: 0 }), mutual: ['a'] };
    const c: PodCandidate = { profileId: 'c', moments: ['m2'], centroid: null, city: '서울', shared: shared({ a: 1.5, b: 0 }) };
    /* the same talk alone is worth nothing once shared saves are read */
    expect(podAffinity(b, c)).toBe(0);
    expect(podAffinity(a, c)).toBe(1.5);
    /* both said keep talking: worth one rare shared word, and it is symmetric */
    expect(podAffinity(a, b)).toBe(1.2);
    expect(podAffinity(b, a)).toBe(1.2);
    /* a one-sided mutual list (never produced: only pairs where both said yes are read) still counts once, never twice */
    const lone: PodCandidate = { ...b, mutual: [] };
    expect(podAffinity(a, lone)).toBe(1.2);
  });
});
