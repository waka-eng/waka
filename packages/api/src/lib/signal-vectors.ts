/**
 * The current vector of each signal statement, read once from
 * `signal_embeddings` and validated in process.
 *
 * A vector counts only when it was computed in the policy's readable space,
 * from the statement's CURRENT wording (input hash), and has the space's
 * geometry. A stale vector from an edited statement describes words the
 * signal no longer says, so it is absent rather than wrong. Shared by the
 * gardener (pairwise suspects) and top-of-mind selection (redundancy).
 */

import { and, eq, inArray } from "drizzle-orm";

import { signalEmbeddings } from "../db/index.js";
import type { getDb } from "./db.js";
import { embeddingInSpace, embeddingInputHash, type EmbeddingSpace } from "./embedding-provider.js";

type WakaDb = ReturnType<typeof getDb>;
type WakaTx = Parameters<Parameters<WakaDb["transaction"]>[0]>[0];

export async function loadSignalVectors(
  db: Pick<WakaDb | WakaTx, "select">,
  profileId: string,
  rows: ReadonlyArray<{ id: string; statement: string }>,
  space: EmbeddingSpace,
): Promise<Map<string, number[]>> {
  const vectorById = new Map<string, number[]>();
  if (rows.length === 0) return vectorById;
  const currentHashes = new Map(rows.map((row) => [row.id, embeddingInputHash(space, row.statement)]));
  const embeddingRows = await db
    .select({
      signalId: signalEmbeddings.signalId,
      embedding: signalEmbeddings.embedding,
      dimensions: signalEmbeddings.dimensions,
      inputHash: signalEmbeddings.inputHash,
    })
    .from(signalEmbeddings)
    .where(and(
      eq(signalEmbeddings.profileId, profileId),
      eq(signalEmbeddings.model, space.model),
      eq(signalEmbeddings.dimensions, space.dimensions),
      inArray(signalEmbeddings.signalId, rows.map((row) => row.id)),
    ));
  for (const row of embeddingRows) {
    if (row.inputHash === currentHashes.get(row.signalId) && embeddingInSpace(row.embedding, row.dimensions, space) &&
      !vectorById.has(row.signalId)) vectorById.set(row.signalId, row.embedding);
  }
  return vectorById;
}
