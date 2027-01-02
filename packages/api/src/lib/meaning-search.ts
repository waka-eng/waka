/**
 * ═══ SEARCH THAT FINDS BY MEANING WHEN WORDS FAIL (journeys audit, item 8,
 * 2026-12-06) ═══
 *
 * "craft that takes time" found nothing in a walk, though two saves were
 * exactly that: archive search matched words only. When the words find
 * fewer than MEANING_FALLBACK.belowWordMatches saves on the first page, the
 * query is embedded once and the person's own saves nearest it in meaning
 * are added after the word matches, marked so the page can say "Close in
 * meaning" rather than pretend they matched.
 *
 * One embedding call per such search, reserved against the same per-account
 * recall budget the signal recall uses (`recall-budget.ts`), so a typing
 * person cannot spend more than recall already may. No budget, no client, a
 * failed call: no meaning results, and the word results stand alone. Never
 * a save that left memory.
 */
import { and, desc, eq, isNull } from 'drizzle-orm';

import { inspirationEmbeddings, inspirations } from '../db/index.js';
import { cosineSimilarity } from '../scoring/vector.js';
import type { getDb } from './db.js';
import type { EmbeddingIndexPolicy } from './embedding-policy.js';
import { together } from './together.js';
import { readEmbeddingIndexPolicy } from './embedding-index-coordination.js';
import { embeddingRetrievalMinimum } from './embedding-policy.js';
import { configuredEmbeddingClient } from './embedding-provider.js';
import type { GeminiEmbeddingClient } from './inspiration-embeddings.js';
import { RECALL_TIMEOUT_MS, reserveRecallAttempt } from './recall-budget.js';
import { RECALL_MIN_COSINE } from './signal-derivation-thresholds.js';

type Db = ReturnType<typeof getDb>;

export const MEANING_FALLBACK = {
  /** Fewer word matches than this on the first page asks meaning too. */
  belowWordMatches: 3,
  /** At most this many saves are added by meaning. */
  results: 8,
  /** How many stored vectors are read, newest first. */
  scanRows: 2000,
} as const;

/** Ids of the person's saves nearest the query in meaning, strongest first. */
export async function findByMeaning(db: Db, input: {
  profileId: string; accountId: string; query: string; exclude: readonly string[]; client?: GeminiEmbeddingClient;
  /** Already read beside the words, when the caller did. */
  policy?: EmbeddingIndexPolicy;
}): Promise<string[]> {
  try {
    const policy = input.policy ?? await readEmbeddingIndexPolicy(db, input.profileId);
    const client = input.client ?? configuredEmbeddingClient({ timeoutMs: RECALL_TIMEOUT_MS, exchangeTimeoutMs: RECALL_TIMEOUT_MS + 1_000 }, policy).client;
    if (!client) return [];
    // Skip paid query embedding and recall-budget spend if the profile has no
    // active indexed vectors yet (security review, 2027-01-02, H10).
    const [hasAny] = await db
      .select({ id: inspirationEmbeddings.inspirationId })
      .from(inspirationEmbeddings)
      .innerJoin(inspirations, and(eq(inspirations.profileId, inspirationEmbeddings.profileId), eq(inspirations.id, inspirationEmbeddings.inspirationId)))
      .where(and(eq(inspirationEmbeddings.profileId, input.profileId), eq(inspirationEmbeddings.model, client.model),
        eq(inspirationEmbeddings.inputScope, 'personal'), isNull(inspirations.memoryExcludedAt)))
      .limit(1);
    if (!hasAny) return [];
    if (!(await reserveRecallAttempt(db, input.accountId)).allowed) return [];
    /* The stored vectors are the same whatever the query turns out to be, so they are read while it is embedded. */
    const [vector, rows] = await together(() => client.embed(input.query, 'RETRIEVAL_QUERY'), () => db.select({ id: inspirationEmbeddings.inspirationId, embedding: inspirationEmbeddings.embedding })
      .from(inspirationEmbeddings)
      .innerJoin(inspirations, and(eq(inspirations.profileId, inspirationEmbeddings.profileId), eq(inspirations.id, inspirationEmbeddings.inspirationId)))
      .where(and(eq(inspirationEmbeddings.profileId, input.profileId), eq(inspirationEmbeddings.model, client.model),
        eq(inspirationEmbeddings.inputScope, 'personal'), isNull(inspirations.memoryExcludedAt)))
      .orderBy(desc(inspirations.createdAt)).limit(MEANING_FALLBACK.scanRows));
    const floor = embeddingRetrievalMinimum(policy, 'recall', RECALL_MIN_COSINE);
    const skip = new Set(input.exclude);
    return rows
      .filter(row => !skip.has(row.id))
      .map(row => ({ id: row.id, similarity: cosineSimilarity(vector, row.embedding as number[]) ?? -1 }))
      .filter(row => row.similarity >= floor)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, MEANING_FALLBACK.results)
      .map(row => row.id);
  } catch (error) {
    console.warn('[meaning-search] words only', { reason: error instanceof Error ? error.name : 'unknown' });
    return [];
  }
}
