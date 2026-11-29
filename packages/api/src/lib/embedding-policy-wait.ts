import { sql } from 'drizzle-orm';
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

/** This is a queue-owned payload field. A newer source request may need
 * cleanup without enrollment. A committed policy change makes it runnable
 * on the next normal worker event without rewriting the queue row. */
export function embeddingPolicyWaitBlocked(alias: string) {
  const row = sql.identifier(alias);
  return sql<boolean>`(${row}.payload->>'embeddingPolicyWaitVersion' IS NOT DISTINCT FROM ${row}.request_version::text
    AND ${activeEmbeddingSpaceSql(sql`${row}.profile_id`)} IS NULL)`;
}
