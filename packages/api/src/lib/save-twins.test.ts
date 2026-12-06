/**
 * The hidden twin's pick: near in why, far in topic, far in time, each
 * ranked within the person's own saves.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. `pickTwin` is pure over
 * similarities and dates; the database path is `save-twins.db.test.ts`.
 */
import { describe, expect, it } from 'vitest';

import { pickTwin, TWIN, type TwinCandidate } from './save-twins.js';

const now = new Date('2026-12-06T12:00:00Z');
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);
/** A spread of ordinary saves: why and topic both middling. */
const crowd = (n: number): TwinCandidate[] => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, at: daysAgo(100 + i), whySimilarity: 0.3 + i * 0.005, topicSimilarity: 0.3 + i * 0.005 }));

describe('the hidden twin', () => {
  it('picks the old save near in why and far in topic', () => {
    const twin = { id: 'cabin', at: daysAgo(200), whySimilarity: 0.92, topicSimilarity: 0.1 };
    const pick = pickTwin([...crowd(30), twin], now);
    expect(pick).toMatchObject({ twinId: 'cabin', candidates: 31 });
    expect(pick!.whyRank).toBeGreaterThanOrEqual(TWIN.whyRank);
    expect(pick!.topicRank).toBeLessThanOrEqual(TWIN.topicRankMax);
  });

  it('never picks the same topic again: near in why and near in topic is the obvious link', () => {
    expect(pickTwin([...crowd(30), { id: 'same', at: daysAgo(200), whySimilarity: 0.92, topicSimilarity: 0.95 }], now)).toBeNull();
  });

  it('never picks a recent save, however good the pair', () => {
    expect(pickTwin([...crowd(30), { id: 'recent', at: daysAgo(TWIN.minGapDays - 1), whySimilarity: 0.92, topicSimilarity: 0.1 }], now)).toBeNull();
  });

  it('says nothing without enough saves to rank in', () => {
    expect(pickTwin([...crowd(TWIN.minCandidates - 2), { id: 'cabin', at: daysAgo(200), whySimilarity: 0.92, topicSimilarity: 0.1 }], now)).toBeNull();
  });

  it('leaves out a save with no topic vector from the ranking', () => {
    const noTopic = Array.from({ length: 40 }, (_, i) => ({ id: `n${i}`, at: daysAgo(90), whySimilarity: 0.1, topicSimilarity: null }));
    expect(pickTwin([...noTopic, { id: 'cabin', at: daysAgo(200), whySimilarity: 0.92, topicSimilarity: 0.1 }], now)).toBeNull();
  });
});
