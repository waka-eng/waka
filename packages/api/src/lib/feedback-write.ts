/**
 * WRITING A VERDICT DOWN, and everything that follows from it, in one
 * transaction. Asked by `/api/feedback` and by a reaction to the line on home
 * (`line-reactions.ts`): one no is one no, whichever way it was pressed.
 */
import { and, eq, sql } from "drizzle-orm";

import {
  feedback,
  principles,
  signals,
  topOfMindEntries,
  topOfMinds,
  type Feedback,
  type FeedbackTargetType,
  type FeedbackValue,
} from "../db/index.js";
import { forgetPrincipleOpenings } from "./chat-openings.js";
import { resolveContestedPairs } from "./contested-pairs.js";
import type { getDb } from "./db.js";
import { settlePrinciplesAfterSignalAnswer } from "./principle-generation.js";
import { contestOnConfirmation, principleProposed } from "./principle-proposal.js";
import { enqueueTopOfMindRefresh } from "./queue.js";

type WakaDb = ReturnType<typeof getDb>;
type WakaTx = Parameters<Parameters<WakaDb['transaction']>[0]>[0];

export class FeedbackTargetChangedError extends Error {
  constructor() { super('This wording changed. Read it again before responding.'); }
}

export interface FeedbackRecord {
  id: string;
  profileId: string;
  targetType: FeedbackTargetType;
  targetId: string;
  value: FeedbackValue;
  correctionText: string | null;
  createdAt: string;
  targetRevision?: string | null;
  novelty: "knew" | "new" | null;
}

export interface CreateFeedbackInput {
  profileId: string;
  targetType: FeedbackTargetType;
  targetId: string;
  value: FeedbackValue;
  correctionText?: string;
  targetRevision?: string;
}

export function serializeFeedback(row: Feedback): FeedbackRecord {
  return {
    id: row.id,
    profileId: row.profileId,
    targetType: row.targetType,
    targetId: row.targetId,
    value: row.value,
    correctionText: row.correctionText,
    createdAt: row.createdAt.toISOString(),
    targetRevision: row.targetRevision?.toString() ?? null,
    novelty: row.novelty ?? null,
  };
}

/**
 * Is this target the acting profile's to judge?
 *
 * `feedback.target_id` is not a foreign key — it points at two tables — so
 * this is the check that keeps it honest. Without it, feedback could be filed
 * against any id at all, and regeneration would read a stranger's verdict as
 * the owner's.
 */
async function targetBelongsToProfile(
  db: WakaDb | WakaTx,
  input: { profileId: string; targetType: FeedbackTargetType; targetId: string },
): Promise<boolean> {
  if (input.targetType === "signal") {
    const [own] = await db
      .select({ id: signals.id })
      .from(signals)
      .where(and(eq(signals.id, input.targetId), eq(signals.profileId, input.profileId)))
      .limit(1);
    /* Your own signals only. Answering a statement shared into a room you
       sat in, or one a room's mind grew, was room standing; it retired with
       the room engine (2026-10-17), and the shares and seats it read are
       kept as data only. */
    return Boolean(own);
  }

  if (input.targetType === "principle") {
    const [row] = await db
      .select({ id: principles.id })
      .from(principles)
      .where(and(eq(principles.id, input.targetId), eq(principles.profileId, input.profileId)))
      .limit(1);
    return Boolean(row);
  }

  const [row] = await db
    .select({ id: topOfMindEntries.id })
    .from(topOfMindEntries)
    .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(
      and(
        eq(topOfMindEntries.id, input.targetId),
        eq(topOfMinds.profileId, input.profileId),
      ),
    )
    .limit(1);
  return Boolean(row);
}

export async function persistFeedback(tx: WakaTx, input: CreateFeedbackInput): Promise<FeedbackRecord | null> {
  // No model call spans this lock. A busy writer fails promptly instead of
  // allowing a verdict to settle on different words while waiting.
  await tx.execute(sql`SET LOCAL lock_timeout = '2s'`);
  if (!await targetBelongsToProfile(tx, input)) return null;
  const [target] = input.targetType === 'signal'
    ? await tx.select({ revision: signals.statementRevision, profileId: signals.profileId }).from(signals)
      .where(eq(signals.id, input.targetId)).for('no key update', { noWait: true }).limit(1)
    : input.targetType === 'principle'
      ? await tx.select({ revision: principles.statementRevision, profileId: principles.profileId }).from(principles)
        .where(eq(principles.id, input.targetId)).for('no key update', { noWait: true }).limit(1)
      : await tx.select({ revision: topOfMindEntries.bodyRevision, profileId: topOfMinds.profileId }).from(topOfMindEntries)
        .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
        .where(eq(topOfMindEntries.id, input.targetId)).for('no key update', { of: topOfMindEntries, noWait: true }).limit(1);
  if (!target?.profileId) return null;
  if (!await targetBelongsToProfile(tx, input)) return null;
  if (input.targetRevision && input.targetRevision !== target.revision.toString()) throw new FeedbackTargetChangedError();

  const [row] = await tx
    .insert(feedback)
    .values({
      profileId: input.profileId,
      targetType: input.targetType,
      targetId: input.targetId,
      targetRevision: target.revision,
      value: input.value,
      correctionText: input.correctionText ?? null,
    })
    .returning();

  // A verdict on the owner's OWN signal arbitrates any contested pair it
  // stands in: true → the other side yields, not_true → this side yields,
  // partly → nothing (an invitation to sharpen, not an arbitration). Only
  // the owner can file a signal verdict at all now; the check stays explicit.
  if (
    row &&
    input.targetType === "signal" &&
    (input.value === "true" || input.value === "not_true")
  ) {
    const [ownSignal] = await tx
      .select({ id: signals.id })
      .from(signals)
      .where(and(eq(signals.id, input.targetId), eq(signals.profileId, input.profileId)))
      .limit(1);
    if (ownSignal) {
      await resolveContestedPairs(tx, {
        profileId: input.profileId,
        signalId: input.targetId,
        act: input.value === "true" ? "affirm" : "deny",
      });
    }
  }
  // What already stands on the pattern follows the answer (signal-refusal.ts).
  if (row && input.targetType === "signal") await settlePrinciplesAfterSignalAnswer(tx, input);

  // The owner's dispute marks the principle contested at feedback time —
  // immediate state maintenance, deliberately outside the nightly cadence:
  // waiting a day to stop asserting something already refuted would be
  // dishonesty, not thrift.
  if (row && input.targetType === "principle" && input.value === "not_true") {
    await tx
      .update(principles)
      .set({ state: "contested", updatedAt: new Date() })
      .where(
        and(eq(principles.id, input.targetId), eq(principles.profileId, input.profileId)),
      );
    await forgetPrincipleOpenings(tx, input.profileId, input.targetId);
  }
  /* YES TO "IS THIS YOU?" (founder, 2026-12-26; principle-proposal.ts). A
     sentence the system wrote counts as a principle from the moment the
     person says it is theirs, and not before: "held since" starts here.
     Only a proposed row is touched, so a yes to a principle they already
     hold changes nothing about when they came to hold it. */
  if (row && input.targetType === "principle" && input.value === "true") {
    const now = new Date();
    const confirmed = await tx
      .update(principles)
      .set({ heldSince: now, updatedAt: now })
      .where(
        and(eq(principles.id, input.targetId), eq(principles.profileId, input.profileId), principleProposed()),
      ).returning({ id: principles.id });
    if (confirmed.length) await contestOnConfirmation(tx, input.profileId, input.targetId, now);
  }
  /* A verdict on a statement used to also wake every room it stood in
     (`refresh_group_top_of_mind`). The room engine retired on 2026-10-17;
     the personal refresh below is the whole of what feedback asks for.

     WHICH VERDICTS ASK FOR A READING (the whole journey's walk, 2026-12-26;
     "the world never moves unless the user moved it"). Every verdict used
     to ask for a manual refresh, and a manual refresh always rewrites: a
     yes or a no to a PRINCIPLE replaced the line on the home screen, though
     the reading reads no verdict on a principle. Now:
       a principle         asks for nothing here. What the verdict needs is
                           done above, in this transaction (contested at a
                           no; held-since and the contest check at a yes).
       a signal            asks for a reading now: the reading is written
                           from signals, and the person just judged one.
       a line, no or       asks for a reading now: they moved it, so it is
       "not quite"         rewritten (with their words, when they gave any).
       a line, yes         joins the day's refresh (`signals_changed`): the
                           line HOLDS (`acceptedLeadHold`), so nothing has
                           to be written now, and the job is still queued in
                           this transaction so the next reading reads the yes. */
  if (row && target.profileId === input.profileId && input.targetType !== 'principle') {
    const holds = input.targetType === 'top_of_mind_entry' && input.value === 'true' && !input.correctionText?.trim();
    await enqueueTopOfMindRefresh(input.profileId, holds ? 'signals_changed' : 'manual', tx);
  }
  return row ? serializeFeedback(row) : null;
}
