import { sql } from 'drizzle-orm';
import { waitsForTheirYes } from './ai-answer.js';
import { activeEmbeddingSpaceSql, embeddingPolicyValidated, type EmbeddingIndexPolicy } from './embedding-policy.js';
import { EmbeddingProviderUnavailableError } from './embedding-provider.js';

/** The current work needs enrollment before it may spend or discover. */
export class EmbeddingPolicyWait extends EmbeddingProviderUnavailableError {
  constructor(readonly retainClaimMeter = false) {
    super('compatibility_held');
    this.name = 'EmbeddingPolicyWait';
  }
}

export function requireDerivationEmbedding(policy?: EmbeddingIndexPolicy, retainClaimMeter = false) {
  if (!policy || !embeddingPolicyValidated(policy.activeSpace, policy.activeThresholdPolicy)) {
    throw new EmbeddingPolicyWait(retainClaimMeter);
  }
}

/** Whether a job stands waiting, claimed by nobody: for enrollment, or for its person's yes to AI
 * (`ai-answer.ts`), asked here because every reader of the queue asks here. */
export function embeddingPolicyWaitBlocked(alias: string, many = false) {
  const yes = waitsForTheirYes(alias), policy = policyWaitBlocked(alias, many);
  return yes ? sql<boolean>`(${policy} OR ${yes})` : policy;
}

/** This is a queue-owned payload field. A newer source request may need
 * cleanup without enrollment. A committed policy change makes it runnable
 * on the next normal worker event without rewriting the queue row.
 * `many`: asked of every due job at once, so who is enrolled is read once and
 * not priced again for each (`rankedRunnableJobs`). The answer is the same. */
function policyWaitBlocked(alias: string, many: boolean) {
  const row = sql.identifier(alias);
  if (many) return sql<boolean>`(${row}.payload->>'embeddingPolicyWaitVersion' IS NOT DISTINCT FROM ${row}.request_version::text
    AND ${row}.profile_id NOT IN (SELECT enrolled.profile_id FROM profile_embedding_indexes enrolled
      WHERE ${activeEmbeddingSpaceSql(sql`enrolled.profile_id`)} IS NOT NULL))`;
  return sql<boolean>`(${row}.payload->>'embeddingPolicyWaitVersion' IS NOT DISTINCT FROM ${row}.request_version::text
    AND ${activeEmbeddingSpaceSql(sql`${row}.profile_id`)} IS NULL)`;
}
