import {embeddingPolicySql,parseEmbeddingPolicy,embeddingPolicyMatchesSql,type EmbeddingIndexPolicy} from './embedding-policy.js';
import { and, eq } from "drizzle-orm";
import { generationRevisions, profiles } from "../db/index.js";
import { getDb } from "./db.js";
import type { TopOfMindOwner } from "./top-of-mind-family-lock.js";

type Db = Pick<ReturnType<typeof getDb>, "select">;
export interface GenerationRevision { profileId: string; revision: bigint; embeddingPolicy?:EmbeddingIndexPolicy }

/** Capture BEFORE loading model inputs; text can change back, revision cannot. */
export async function readGenerationRevision(db: Db, owner: TopOfMindOwner): Promise<GenerationRevision | null> {
  const [row] = await db.select({ profileId: generationRevisions.profileId, revision: generationRevisions.revision,embeddingPolicy:embeddingPolicySql(generationRevisions.profileId) })
    .from(generationRevisions).innerJoin(profiles, eq(profiles.id, generationRevisions.profileId))
    .where("profileId" in owner ? eq(profiles.id, owner.profileId)
      : and(eq(profiles.groupId, owner.groupId), eq(profiles.type, "group"))).limit(1);
  return row?{...row,embeddingPolicy:parseEmbeddingPolicy(row.profileId,row.embeddingPolicy)}:null;
}

/** Something this work had read was changed before it could be written. Nothing
 * was; the same work done again reads what is there now. */
export class InputsMovedError extends Error {
  constructor(message = "Generation inputs changed; retry current inputs") { super(message); this.name = "InputsMovedError"; }
}

/** Final transaction only: mutation triggers wait here until this commit.
 * No source text or provider call is held under this lock. */
export async function assertGenerationRevision(db: Db, expected: GenerationRevision, noWait=false): Promise<void> {
  const [current] = await db.select({ revision: generationRevisions.revision }).from(generationRevisions)
    .where(and(eq(generationRevisions.profileId, expected.profileId),expected.embeddingPolicy?embeddingPolicyMatchesSql(expected.embeddingPolicy):undefined)).for("update",noWait?{noWait:true}:{});
  if (!current || current.revision !== expected.revision) throw new InputsMovedError();
}
