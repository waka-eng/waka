/**
 * ═══ THE HIDDEN TWIN, IN SHADOW (docs/craft/wow-moments-research.md,
 * design 2, 2026-12-06) ═══
 *
 * Far in topic, near in why, far in time. Two saves the person filed as
 * unrelated (a cabin built alone, a bakery that remembers every regular)
 * that share a reason, found by comparing each save's why with the domain
 * taken out (`save_reactions.why`, written by the reaction call) beside the
 * save's own topic vector. Linking two saves on the same topic is the
 * obvious connection; this is the one a person did not make themselves,
 * which is what insight is (Kounios & Beeman 2014; Hope et al. 2017 for the
 * purpose/mechanism split that finds far analogies).
 *
 * IN SHADOW: a pair is recorded in `save_twins` and logged, and nothing on a
 * page reads it. LLMs propose analogies with high recall and low precision,
 * so the founder labels pairs (`scripts/weekly-seen-report.ts` counts them)
 * before any is said, and the random-pair test the report asks for comes
 * with the line that will say one.
 *
 * PERCENTILES, NOT COSINES: what counts as "near in why" differs per person
 * and per embedding space, so the bands are the person's own, over the
 * saves read: the twin's why similarity at or above TWIN.whyRank of them,
 * its topic similarity at or below TWIN.topicRankMax. Too few saves with a
 * why to have a distribution (TWIN.minCandidates) means no twin.
 */
import { and, desc, eq, inArray, isNotNull, isNull, ne } from 'drizzle-orm';

import type { getDb } from './db.js';
import { inspirationEmbeddings, inspirations, saveReactions, saveTwins } from '../db/index.js';
import { cosineSimilarity } from '../scoring/vector.js';
import { configuredEmbeddingClient } from './embedding-provider.js';
import { readEmbeddingIndexPolicy } from './embedding-index-coordination.js';
import type { GeminiEmbeddingClient } from './inspiration-embeddings.js';

type Db = ReturnType<typeof getDb>;

export const TWIN = {
  /** Far in time: at least this many days between the two saves. */
  minGapDays: 45,
  /** Near in why: at or above this share of the person's saves read. */
  whyRank: 0.9,
  /** Far in topic: at or below this share. */
  topicRankMax: 0.5,
  /** Fewer saves with a why than this is no distribution to rank in. */
  minCandidates: 20,
  /** How many of the person's whys are read, newest first. */
  scanRows: 2000,
} as const;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface TwinCandidate { id: string; at: Date; whySimilarity: number; topicSimilarity: number | null }
export interface TwinPick { twinId: string; whySimilarity: number; topicSimilarity: number; whyRank: number; topicRank: number; candidates: number }

/** Share of `values` strictly below `value`: 0 for the lowest, near 1 for the highest. */
function rankOf(value: number, values: readonly number[]): number {
  if (!values.length) return 0;
  let below = 0;
  for (const other of values) if (other < value) below += 1;
  return below / values.length;
}

/** The pair to keep, or none: the widest why-over-topic gap that clears both bands. */
export function pickTwin(candidates: readonly TwinCandidate[], savedAt: Date): TwinPick | null {
  const ranked = candidates.filter((row): row is TwinCandidate & { topicSimilarity: number } => row.topicSimilarity !== null);
  if (ranked.length < TWIN.minCandidates) return null;
  const whys = ranked.map(row => row.whySimilarity), topics = ranked.map(row => row.topicSimilarity);
  let best: TwinPick | null = null, bestGap = -Infinity;
  for (const row of ranked) {
    if ((savedAt.getTime() - row.at.getTime()) / MS_PER_DAY < TWIN.minGapDays) continue;
    const whyRank = rankOf(row.whySimilarity, whys), topicRank = rankOf(row.topicSimilarity, topics);
    if (whyRank < TWIN.whyRank || topicRank > TWIN.topicRankMax) continue;
    if (whyRank - topicRank > bestGap) {
      bestGap = whyRank - topicRank;
      best = { twinId: row.id, whySimilarity: row.whySimilarity, topicSimilarity: row.topicSimilarity, whyRank, topicRank, candidates: ranked.length };
    }
  }
  return best;
}

/**
 * Embed this save's why and look for its twin among the person's older
 * whys; record a pair found. Best effort: any failure leaves no pair and no
 * vector, never a changed line. `client` is injectable for tests.
 */
export async function recordWhyTwin(db: Db, input: { profileId: string; inspirationId: string; client?: GeminiEmbeddingClient }): Promise<TwinPick | null> {
  try {
    const [own] = await db.select({ why: saveReactions.why, whyEmbedding: saveReactions.whyEmbedding, savedAt: inspirations.createdAt })
      .from(saveReactions).innerJoin(inspirations, and(eq(inspirations.profileId, saveReactions.profileId), eq(inspirations.id, saveReactions.inspirationId)))
      .where(and(eq(saveReactions.profileId, input.profileId), eq(saveReactions.inspirationId, input.inspirationId), isNull(inspirations.memoryExcludedAt)));
    if (!own?.why) return null;
    const policy = await readEmbeddingIndexPolicy(db, input.profileId);
    const client = input.client ?? configuredEmbeddingClient({ timeoutMs: 5_000, exchangeTimeoutMs: 6_000 }, policy).client;
    if (!client) return null;
    const vector = own.whyEmbedding ?? await client.embed(own.why, 'RETRIEVAL_DOCUMENT');
    if (!own.whyEmbedding) {
      /* Only onto the same why: a row rewritten meanwhile keeps its own. */
      await db.update(saveReactions).set({ whyEmbedding: vector, whyEmbeddingModel: client.model })
        .where(and(eq(saveReactions.profileId, input.profileId), eq(saveReactions.inspirationId, input.inspirationId), eq(saveReactions.why, own.why)));
    }
    const others = await db.select({ id: saveReactions.inspirationId, at: inspirations.createdAt, whyEmbedding: saveReactions.whyEmbedding })
      .from(saveReactions).innerJoin(inspirations, and(eq(inspirations.profileId, saveReactions.profileId), eq(inspirations.id, saveReactions.inspirationId)))
      .where(and(eq(saveReactions.profileId, input.profileId), ne(saveReactions.inspirationId, input.inspirationId),
        isNotNull(saveReactions.whyEmbedding), eq(saveReactions.whyEmbeddingModel, client.model), isNull(inspirations.memoryExcludedAt)))
      .orderBy(desc(inspirations.createdAt)).limit(TWIN.scanRows);
    if (others.length < TWIN.minCandidates) return null;
    const topics = await db.select({ id: inspirationEmbeddings.inspirationId, embedding: inspirationEmbeddings.embedding })
      .from(inspirationEmbeddings)
      .where(and(eq(inspirationEmbeddings.profileId, input.profileId), eq(inspirationEmbeddings.inputScope, 'personal'),
        inArray(inspirationEmbeddings.inspirationId, [input.inspirationId, ...others.map(row => row.id)])));
    const topicOf = new Map(topics.map(row => [row.id, row.embedding as number[]]));
    const ownTopic = topicOf.get(input.inspirationId);
    if (!ownTopic) return null;
    const candidates: TwinCandidate[] = others.map(row => {
      const topic = topicOf.get(row.id);
      return { id: row.id, at: row.at, whySimilarity: cosineSimilarity(vector, row.whyEmbedding as number[]) ?? -1,
        topicSimilarity: topic && topic.length === ownTopic.length ? cosineSimilarity(ownTopic, topic) ?? null : null };
    });
    const pick = pickTwin(candidates, own.savedAt);
    if (!pick) return null;
    await db.insert(saveTwins).values({ profileId: input.profileId, inspirationId: input.inspirationId, ...pick }).onConflictDoNothing();
    console.info('[save-twin] shadow pair', { whyRank: pick.whyRank, topicRank: pick.topicRank, candidates: pick.candidates });
    return pick;
  } catch (error) {
    console.warn('[save-twin] no twin', { reason: error instanceof Error ? error.name : 'unknown' });
    return null;
  }
}
