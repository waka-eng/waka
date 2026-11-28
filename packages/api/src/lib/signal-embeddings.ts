import {EMBEDDING_2_SPACE} from './embedding-2-space.js';
import {embeddingPolicySql,parseEmbeddingPolicy,embeddingPolicyMatchesSql,embeddingPolicyIdentity,type EmbeddingIndexPolicy} from './embedding-policy.js';
import {settleEmbeddingIndexWork,EmbeddingIndexError} from './embedding-index-coordination.js';
import {createEmbeddingClient,embeddingInSpace,embeddingSpaceForClient,embeddingInputHash,readableEmbeddingSpace,holdUntilEmbeddingSpaceReadable} from './embedding-provider.js';
/**
 * A signal's vector — the only four things that ever happen to one.
 *
 * A signal's vector is its statement's vector, and match-or-mint compares
 * every incoming candidate against these rows. That makes a stale vector a
 * correctness problem rather than a cache miss: a vector describing wording a
 * signal no longer carries goes on winning matches, and every match it wins
 * attaches evidence to the wrong thing. So writing, dropping and re-embedding
 * are gathered here, where the invariant can be stated once instead of being
 * re-argued at each call site.
 *
 * Two of these spend the shared model key and two do not, and the difference
 * decides where they may be called from. `dropSignalEmbedding` is a delete —
 * cheap enough for a request handler. `reembedSignalStatement` and
 * `reembedSignal` call the embedding service, so they run from the queue,
 * where the per-account budget is enforced; `model-spend-stays-on-the-queue.test.ts`
 * names this file as their home and fails if a route so much as mentions them.
 */

import { and, eq, ne,sql } from "drizzle-orm";

import { signalEmbeddings, signals } from "../db/index.js";
import { getDb } from "./db.js";

type WakaDb = ReturnType<typeof getDb>;
type WakaTx = Parameters<Parameters<WakaDb["transaction"]>[0]>[0];

/** Whatever can produce a vector for a statement, so tests need no network. */
export interface StatementEmbeddingClient {
  readonly model: string;
  readonly dimensions?: number;
  embed(input: string): Promise<number[]>;
}

interface ReembeddingDependencies {
  embeddingClient?: StatementEmbeddingClient;
  embeddingPolicy?:EmbeddingIndexPolicy;
  /** The queue verifies its still-current claim inside the write transaction. */
  beforeCommit?: (tx: WakaTx) => Promise<void>;
}

/**
 * A signal's vector is its statement's vector. Keyed by (signal, model) so a
 * restatement replaces the old vector rather than leaving match-or-mint
 * comparing against text the signal no longer says.
 */
export async function writeSignalEmbedding(
  tx: WakaTx,
  input: {
    profileId: string;
    signalId: string;
    statement: string;
    embedding: number[];
    model: string;
    embeddingPolicy?:EmbeddingIndexPolicy;
  },
): Promise<void> {
  embeddingSpaceForClient({model:input.model,dimensions:input.embedding.length});
  const hash=embeddingInputHash(input.model,input.statement);
  const put=async()=>{const rows=await tx.execute(sql`INSERT INTO signal_embeddings(profile_id,signal_id,model,dimensions,input_hash,embedding)
   SELECT ${input.profileId}::uuid,${input.signalId}::uuid,${input.model},${input.embedding.length},${hash},${JSON.stringify(input.embedding)}::jsonb
   WHERE EXISTS(SELECT 1 FROM signals WHERE profile_id=${input.profileId}::uuid AND id=${input.signalId}::uuid AND statement=${input.statement}) ${input.embeddingPolicy?sql`AND ${embeddingPolicyMatchesSql(input.embeddingPolicy)}`:sql``}
   ON CONFLICT(signal_id,model) DO UPDATE SET dimensions=excluded.dimensions,input_hash=excluded.input_hash,embedding=excluded.embedding,updated_at=clock_timestamp() RETURNING id`);if(rows.length!==1)throw new EmbeddingIndexError('stale');};
  if(input.model!==EMBEDDING_2_SPACE.id){await put();return;}
  const policy=input.embeddingPolicy;if(!policy||readableEmbeddingSpace(policy)?.model!==input.model||!embeddingInSpace(input.embedding,input.embedding.length,{model:input.model,dimensions:768}))throw new EmbeddingIndexError('identity');
  const [work]=await tx.execute<{id:string;version:string}>(sql`SELECT id,requested_version::text AS version FROM embedding_index_work WHERE profile_id=${input.profileId}::uuid AND source_kind='signal' AND source_id=${input.signalId}::uuid AND input_scope='statement' AND space=${input.model}`);if(!work)throw new EmbeddingIndexError('missing');
  await settleEmbeddingIndexWork(tx,{profileId:input.profileId,workId:work.id,version:BigInt(work.version),space:input.model,activeEpoch:policy.activeEpoch,inputHash:hash,outcome:'current'},{
   prove:async transaction=>{const rows=await transaction.execute(sql`SELECT id FROM signals WHERE profile_id=${input.profileId}::uuid AND id=${input.signalId}::uuid AND statement=${input.statement} AND ${embeddingPolicyMatchesSql(policy)} FOR UPDATE NOWAIT`);if(rows.length!==1)throw new EmbeddingIndexError('stale');await transaction.execute(sql`SELECT profile_id FROM generation_revisions WHERE profile_id=${input.profileId}::uuid FOR UPDATE NOWAIT`);},
   current:async transaction=>{const [row]=await transaction.select().from(signalEmbeddings).where(and(eq(signalEmbeddings.profileId,input.profileId),eq(signalEmbeddings.signalId,input.signalId),eq(signalEmbeddings.model,input.model))).for('share',{noWait:true});return !!row&&row.inputHash===hash&&embeddingInSpace(row.embedding,row.dimensions,{model:input.model,dimensions:768});},
   write:put,
  });
}

/**
 * Forget what a signal used to mean.
 *
 * Cheap on purpose: a delete, no model call, safe to do inside a request. It
 * is what an edit route can afford, and it is the half of re-embedding that
 * cannot wait — a vector describing the owner's *previous* wording goes on
 * matching captures to a pattern they have just told us they no longer hold,
 * and every match it wins is evidence attached to the wrong thing.
 *
 * The state it leaves is the one this pipeline always prefers: with no vector
 * a signal is briefly not a match target, so a similar capture mints a visible
 * near-duplicate its owner can merge. Visible and recoverable, rather than
 * silent and wrong.
 */
export async function dropSignalEmbedding(
  db: Pick<WakaDb, 'delete'>,
  input: { profileId: string; signalId: string },
): Promise<void> {
  await db
    .delete(signalEmbeddings)
    .where(
      and(
        eq(signalEmbeddings.profileId, input.profileId),
        eq(signalEmbeddings.signalId, input.signalId),
        eq(signalEmbeddings.model, EMBEDDING_2_SPACE.id),
      ),
    );
}

/**
 * Bring a signal's stored vector back in line with its statement after a
 * human edit. Match-or-mint compares captures against these vectors, so a
 * signal whose owner rewrote it to mean something else must not keep matching
 * the old meaning and accruing evidence for a pattern it no longer names.
 *
 * This spends the shared model key, so it runs from the queue and nowhere
 * else — see `reembedSignal` below and the `reembed_signal` job type.
 *
 * A provider failure cannot remove a newer successful vector. Only this
 * model's mismatched cache may be removed, under the same source/claim locks
 * as a successful write. Missing current output then fails for the queue's
 * bounded retry; a valid concurrent result already satisfies the request.
 */
export async function reembedSignalStatement(
  db: WakaDb,
  input: { profileId: string; signalId: string; statement: string },
  deps: ReembeddingDependencies = {},
): Promise<void> {
  const [initial] = await db.select({ statement: signals.statement,embeddingPolicy:embeddingPolicySql(input.profileId) }).from(signals)
    .where(and(eq(signals.profileId, input.profileId), eq(signals.id, input.signalId))).limit(1);
  if (!initial) return;
  const policy=parseEmbeddingPolicy(input.profileId,initial.embeddingPolicy);
  if(deps.embeddingPolicy&&embeddingPolicyIdentity(deps.embeddingPolicy)!==embeddingPolicyIdentity(policy))throw new EmbeddingIndexError('stale');
  if(!deps.embeddingClient)holdUntilEmbeddingSpaceReadable(policy);
  const client=deps.embeddingClient??createEmbeddingClient(undefined,policy),space=embeddingSpaceForClient(client);
  if (initial.statement !== input.statement) throw new Error("Signal statement changed; retry current wording");
  if(client.model===EMBEDDING_2_SPACE.id){const {indexEmbeddingSource}=await import('./embedding-indexer.js');await indexEmbeddingSource(db,{profileId:input.profileId,sourceKind:'signal',sourceId:input.signalId,space:client.model},{client,expectedPolicy:policy,beforeCommit:deps.beforeCommit});return;}
  const inputHash=embeddingInputHash(client.model,input.statement);
  const [cached] = await db.select({ inputHash: signalEmbeddings.inputHash,embedding:signalEmbeddings.embedding,dimensions:signalEmbeddings.dimensions }).from(signalEmbeddings)
    .where(and(eq(signalEmbeddings.profileId, input.profileId), eq(signalEmbeddings.signalId, input.signalId), eq(signalEmbeddings.model, client.model))).limit(1);
  if (cached?.inputHash === inputHash&&embeddingInSpace(cached.embedding,cached.dimensions,space)) return;

  let embedding: number[] | null = null;
  try {
    embedding = await client.embed(input.statement);
  } catch {
    // Provider errors may include private inputs. Only a stable failure code
    // reaches the worker; source/DB/claim errors are not embedding failures.
  }
  const missing = await db.transaction(async (tx) => {
    const [current] = await tx.select({ statement: signals.statement }).from(signals)
      .where(and(eq(signals.profileId, input.profileId), eq(signals.id, input.signalId),embeddingPolicyMatchesSql(policy)))
      .limit(1).for("no key update", { noWait: true });
    if (!current) return false;
    if (current.statement !== input.statement) throw new Error("Signal statement changed; retry current wording");
    await deps.beforeCommit?.(tx);
    const [concurrent] = await tx.select({ inputHash: signalEmbeddings.inputHash,embedding:signalEmbeddings.embedding,dimensions:signalEmbeddings.dimensions }).from(signalEmbeddings)
      .where(and(eq(signalEmbeddings.profileId, input.profileId), eq(signalEmbeddings.signalId, input.signalId), eq(signalEmbeddings.model, client.model))).limit(1);
    if (concurrent?.inputHash === inputHash&&embeddingInSpace(concurrent.embedding,concurrent.dimensions,space)) return false;
    if (!embedding||!embeddingInSpace(embedding,space.dimensions,space)) {
      await tx.delete(signalEmbeddings).where(and(eq(signalEmbeddings.profileId, input.profileId),
        eq(signalEmbeddings.signalId, input.signalId), eq(signalEmbeddings.model, client.model), ne(signalEmbeddings.inputHash, inputHash)));
      return true;
    }
    await writeSignalEmbedding(tx, { ...input, model: client.model, embedding,embeddingPolicy:policy });
    return false;
  });
  if (missing) throw new Error("Signal embedding unavailable; retry current wording");
}

/**
 * The queue's entry point for a re-embedding: load the statement, then embed
 * it.
 *
 * The statement is read here rather than carried on the job for the reason
 * `ReembedSignalPayload` documents — a second edit joins the pending row
 * without rewriting its payload, so the only wording that can be trusted is
 * the one in the table at the moment the job runs. Reading it here also means
 * this job never has to be reconciled against a delete: a signal that is gone
 * simply has nothing to embed.
 */
export async function reembedSignal(
  input: { profileId: string; signalId: string },
  deps: ReembeddingDependencies & { db?: WakaDb } = {},
): Promise<void> {
  const db = deps.db ?? getDb();
  const [signal] = await db
    .select({ statement: signals.statement })
    .from(signals)
    .where(and(eq(signals.profileId, input.profileId), eq(signals.id, input.signalId)))
    .limit(1);

  // Edited, then deleted, before the queue got here. The cascade took the
  // vector with the signal; there is nothing left to describe.
  if (!signal) return;

  await reembedSignalStatement(
    db,
    { profileId: input.profileId, signalId: input.signalId, statement: signal.statement },
    deps,
  );
}
