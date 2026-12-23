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
});
