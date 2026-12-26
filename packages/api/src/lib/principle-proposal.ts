/**
 * "Is this you?" — a sentence the system wrote about a person is a QUESTION
 * until they answer it (founder, 2026-12-26).
 *
 * No column of its own carries this. A principle is PROPOSED while all of
 * these hold, and each is already written by the code that owns it:
 *
 *   origin = 'minted'        the system wrote it (a declaration never asks)
 *   locked_at IS NULL        the person has not put it in their own words
 *   held_since IS NULL       nobody has said yes ("held since" starts there)
 *   unsupported_at IS NULL   it is not an answered principle that lost support
 *   created_at >= the day asking began (no retroactive asking: what a person
 *                            already had stays as it was)
 *
 * The three answers, each through the door that already existed:
 *   Yes        POST /api/feedback value=true      -> held_since = now
 *   Not quite  PATCH /api/principles/:id          -> locked_at  = now (their words)
 *   No         POST /api/feedback value=not_true  -> the existing dispute; the
 *              row is kept, out of view, as the memory that stops the same
 *              sentence being proposed again.
 *
 * A proposed principle is read by NOTHING that reads a principle the person
 * holds: `personalPrincipleReadable` (personal-output.ts) refuses it, and
 * that predicate is what the document for other AIs, chat context and every
 * list is built on. It still counts where the system counts its own mints
 * (the deed limit, the standing set a new candidate is compared against), so
 * unanswered questions never pile up.
 */
import { and, eq, ne, or, sql, type SQL } from "drizzle-orm";

import { feedback, principles } from "../db/index.js";
import type { getDb } from "./db.js";

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** The day asking began. A minted row from before it was never a question. */
export const PRINCIPLE_ASK_SINCE = "2026-12-26T00:00:00Z";

/* Columns are spelled out with their table: inside a select's field list
   the query builder drops the qualifier, and in the subquery below a bare
   "id" would then be the feedback row's own. */
/** Written by the system and not yet answered with a yes or the person's own words. */
export function principleProposed(): SQL<boolean> {
  return sql<boolean>`("principles"."origin" = 'minted' AND "principles"."locked_at" IS NULL
    AND "principles"."held_since" IS NULL AND "principles"."unsupported_at" IS NULL
    AND "principles"."created_at" >= ${PRINCIPLE_ASK_SINCE}::timestamptz)`;
}

/** Proposed, and answered No. Kept only so the sentence is not asked again. */
export function principleRefused(): SQL<boolean> {
  return sql<boolean>`(${principleProposed()} AND EXISTS (SELECT 1 FROM ${feedback} refusal
    WHERE refusal.profile_id = "principles"."profile_id" AND refusal.target_type = 'principle'
      AND refusal.target_id = "principles"."id" AND refusal.value = 'not_true'))`;
}

/** The same test on a loaded row, for code that already holds one. */
export function isPrincipleProposed(row: {
  origin: "minted" | "declared"; lockedAt: Date | null; heldSince: Date | null; unsupportedAt: Date | null; createdAt: Date;
}): boolean {
  return row.origin === "minted" && row.lockedAt === null && row.heldSince === null && row.unsupportedAt === null
    && row.createdAt.getTime() >= Date.parse(PRINCIPLE_ASK_SINCE);
}

/**
 * A QUESTION IS IN CONFLICT WITH NOTHING. When generation judges a proposal
 * to collide with a principle, only the proposal remembers it
 * (`conflicts_with_id`, its state untouched): a principle the person holds
 * is not put under review by a sentence they have not accepted. This runs at
 * the answer (a yes, or their own words) and marks the pair contested then,
 * exactly as generation does for two principles.
 */
export async function contestOnConfirmation(tx: Tx, profileId: string, principleId: string, now: Date): Promise<void> {
  const [row] = await tx.select({ conflictsWithId: principles.conflictsWithId }).from(principles)
    .where(and(eq(principles.id, principleId), eq(principles.profileId, profileId))).limit(1);
  if (!row) return;
  const partners = await tx.select({ id: principles.id, conflictsWithId: principles.conflictsWithId }).from(principles)
    .where(and(eq(principles.profileId, profileId), ne(principles.id, principleId), sql`NOT ${principleProposed()}`,
      or(eq(principles.conflictsWithId, principleId), row.conflictsWithId ? eq(principles.id, row.conflictsWithId) : undefined)));
  if (partners.length === 0) return;
  await tx.update(principles).set({ state: "contested", conflictsWithId: row.conflictsWithId ?? partners[0]!.id, updatedAt: now })
    .where(and(eq(principles.id, principleId), eq(principles.profileId, profileId)));
  for (const partner of partners) {
    await tx.update(principles).set({ state: "contested", conflictsWithId: partner.conflictsWithId ?? principleId, updatedAt: now })
      .where(and(eq(principles.id, partner.id), eq(principles.profileId, profileId)));
  }
}
