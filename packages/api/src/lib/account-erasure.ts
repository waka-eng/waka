import { cancelBackgroundJobWakes } from './background-job-wake.js';
/**
 * Permanent account erasure.
 *
 * Two kinds of work, in a deliberate order:
 *
 *   1. **Bytes we own outside Postgres** — the S3 objects behind image and
 *      file attachments. They go first, while the database still lists them:
 *      the rows are the only inventory of what to delete, so dropping them
 *      before the objects would strand private bytes with nothing left
 *      pointing at them. Every external delete is idempotent, so a failure
 *      leaves the inventory intact and a retry finishes the same work.
 *
 *   2. **The account row.** Everything a person owns hangs off their
 *      profiles, and every memory table cascades from `profiles`, which
 *      cascades from `accounts` — so one delete takes the whole stack:
 *      inspirations, attachments, reflections, embeddings, signals and their
 *      evidence and shares, personal top-of-mind artifacts, group
 *      memberships, background jobs, feedback, sessions, CLI login codes.
 *
 * What cascades cannot reach is anything owned by a *group* — and the
 * erasure doctrine (founder ruling, 2026-08-23) is that it MUST NOT reach
 * it: a sentence the room approved belongs to the room. This function used
 * to delete every group artifact the person was ever cited in, "to
 * regenerate clean" — one member erasing themselves destroyed the room's
 * settled record, the exact class of destruction Phase 0a closed at every
 * other door. Now:
 *
 *   - **The room's record stays whole.** Versions, entries, settled
 *     proposals, settled stances, and door marks all survive; the FKs to
 *     `profiles` are `set null`, so each becomes a departed mark — the
 *     surface reads "someone" where a name used to be. The name is what
 *     erasure removes; the fact that someone was here is the room's.
 *   - **Live hands are withdrawn.** The erased person's OPEN proposals and
 *     their stances on anyone's OPEN proposals are deleted in the same
 *     transaction — an unanswered ask leaves with the asker, the same way
 *     removal from a room withdraws a live vote (the 0a rule).
 *   - **The door is marked.** Erasing is leaving every room at once, so a
 *     `left` event is written per membership before the cascade takes the
 *     seat.
 */

import { unreferencedAttachmentKeys } from "./conversation-attachments.js";
import { attachmentKeyHash, attachmentStorageScope, deleteAttachmentObjectBatch, withSeenCopies } from './attachment-sweep.js';
import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";

import {
  accounts,
  attachmentObjects,
  attachments,
  backgroundJobs,
  broadcastItemSaves,
  consultations,
  conversationReplyRequests,
  conversations,
  deletedInspirations,
  harvestCandidates,
  inspirationConversationOrigins,
  inspirationProcessing,
  inspirations,
  profiles,
  reviewAnswerProcessing,
  signalEvidence,
  suppressions,
  topOfMindEntries,
  topOfMindEntrySignals,
  topOfMinds,
} from "../db/index.js";
import { getDb } from "./db.js";
import { countErasure } from "./cohort-sharing-record.js";
import { leaveEveryGroup } from "./group-departure.js";
import { holdEverythingOf } from "./people-base.js";

type WakaDb = ReturnType<typeof getDb>;

export interface EraseAccountDependencies {
  db?: WakaDb;
  deleteAttachmentObjects?: (keys: string[]) => Promise<void>;
  /**
   * ERASE ONLY WHILE THIS HOLDS (the guest sweep: still a guest, and its
   * week is up). Read with the account row locked, once before any stored
   * object is deleted and again inside the final transaction before any row
   * is, so an account that stopped qualifying (a guest kept a moment before)
   * loses nothing. False: the erasure does nothing and returns false.
   */
  eligible?: (tx: Pick<WakaDb, 'select'>) => Promise<boolean>;
}

/**
 * Erase an account and every profile it owns. Safe to retry: the external
 * deletes are idempotent and the database work happens in one transaction.
 */
export async function eraseAccount(
  accountId: string,
  deps: EraseAccountDependencies = {},
): Promise<boolean> {
  const db = deps.db ?? getDb();
  let removedJobPayloads: unknown[] = [];
  let refused = false;
  if (deps.eligible) {
    const eligible = deps.eligible;
    const ok = await db.transaction(async (tx) => {
      const [locked] = await tx.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, accountId)).for('update');
      return Boolean(locked) && await eligible(tx);
    });
    if (!ok) return false;
  }

  const readAttachmentKeys = async (reader: Pick<WakaDb, 'select'>, profileIds: string[]): Promise<string[]> => {
    if (!profileIds.length) return [];
    const live = await reader.select({ s3Key: attachments.s3Key }).from(attachments)
      .where(and(inArray(attachments.profileId, profileIds), isNotNull(attachments.s3Key)));
    const copies = await reader.select({ attachments: deletedInspirations.attachments }).from(deletedInspirations)
      .where(inArray(deletedInspirations.profileId, profileIds));
    const keys = [...new Set([...live, ...copies.flatMap(row => row.attachments)]
      .flatMap(row => row.s3Key ? [row.s3Key] : []))];
    return unreferencedAttachmentKeys(reader, keys, profileIds);
  };
  const deleteObjects = deps.deleteAttachmentObjects ?? (async (keys: string[]) => {
    if (!keys.length) return;
    const scope = attachmentStorageScope();
    const bound = await db.select({ hash: attachmentObjects.keyHash }).from(attachmentObjects)
      .where(and(inArray(attachmentObjects.keyHash, keys.map(attachmentKeyHash)),eq(attachmentObjects.storageScope,scope)));
    if (bound.length !== new Set(keys).size) throw new Error('Attachment storage scope must be verified before account erasure');
    const failed = await deleteAttachmentObjectBatch(await withSeenCopies(db, keys));
    if (failed.length) throw new Error(`Failed to erase ${failed.length} attachment object(s)`);
  });
  const initialProfiles = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.accountId, accountId));
  const deletedKeys = new Set(await readAttachmentKeys(db, initialProfiles.map(row => row.id)));
  await deleteObjects([...deletedKeys]);

  const eraseRows = () => db.transaction(async (tx): Promise<string[]> => {
    // These FK parents fence new profiles and attachment inventories only
    // during the final SQL pass. No network request runs under these locks.
    const [account] = await tx.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, accountId)).for('update');
    if (!account) return [];
    if (deps.eligible && !await deps.eligible(tx)) { refused = true; return []; }
    /* Talks between people hold a talk, then what points at a profile. The same
       order here, or a message sent now and this wait for each other. */
    await holdEverythingOf(tx, (await tx.select({ id: profiles.id }).from(profiles).where(eq(profiles.accountId, accountId))).map(row => row.id));
    const currentProfiles = await tx.select({ id: profiles.id }).from(profiles)
      .where(eq(profiles.accountId, accountId)).orderBy(asc(profiles.id)).for('update');
    const profileIds = currentProfiles.map(row => row.id);
    const pendingKeys = (await readAttachmentKeys(tx, profileIds)).filter(key => !deletedKeys.has(key));
    if (pendingKeys.length) return pendingKeys;
    /* LEAVING EVERY GROUP AT ONCE (`group-departure.ts`, shared with the
       re-proof of an unproven credential): the door is marked before the
       seat goes, live hands are withdrawn, settled ones stay as the group's
       history, and no group is left without an owner. */
    /* A cohort keeps a count that a student erased their account, and
       nothing else about them ("what has to be true", 2). A guest swept
       after its week (`eligible`) chose nothing, so it is not counted. */
    if (!deps.eligible) await countErasure(tx, profileIds);
    await leaveEveryGroup(tx, profileIds);

    /* THE CITATIONS LEAVE BEFORE THE CASCADE RUNS. `entry_signals` points
       three ways with mixed actions — entry CASCADE, signal SET NULL, owner
       SET NULL — and inside the account cascade the SET NULL updates can
       fire on a row whose entry is already deleted but whose own cascade
       delete is still queued; the update re-validates the entry FK and the
       whole erasure fails (observed live 2026-08-31: ri_ReportViolation,
       "Key (entry_id) is not present"). The erased profiles' boards die
       here anyway, so their citations are removed first, by hand, and the
       cascade that follows has no mixed-action row left to trip on. */
    if (profileIds.length > 0) {
      const ownBoardEntryIds = tx
        .select({ id: topOfMindEntries.id })
        .from(topOfMindEntries)
        .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
        .where(inArray(topOfMinds.profileId, profileIds));
      await tx
        .delete(topOfMindEntrySignals)
        .where(inArray(topOfMindEntrySignals.entryId, ownBoardEntryIds));
      /* Pre-clear mixed-action FK tables owned by the erased profiles
         (security review, 2027-01-02, H13): whenever a child carries both
         ON DELETE CASCADE (e.g. from profiles/inspirations) and ON DELETE SET
         NULL on another parent also dying in the same account cascade, Postgres
         can fire the SET NULL update after the cascade parent is gone and
         abort the entire account erasure with a 23503 FK violation. Removing
         these owned rows and clearing experience/issuer links explicitly keeps
         the final `DELETE FROM accounts` deterministic and complete. */
      await tx
        .delete(broadcastItemSaves)
        .where(inArray(broadcastItemSaves.profileId, profileIds));
      await tx
        .delete(harvestCandidates)
        .where(inArray(harvestCandidates.profileId, profileIds));
      await tx
        .delete(inspirationConversationOrigins)
        .where(inArray(inspirationConversationOrigins.profileId, profileIds));
      await tx
        .delete(conversationReplyRequests)
        .where(inArray(conversationReplyRequests.profileId, profileIds));
      await tx
        .delete(conversations)
        .where(inArray(conversations.profileId, profileIds));
      await tx
        .delete(consultations)
        .where(inArray(consultations.profileId, profileIds));
      await tx
        .delete(suppressions)
        .where(inArray(suppressions.profileId, profileIds));
      await tx
        .delete(inspirationProcessing)
        .where(inArray(inspirationProcessing.profileId, profileIds));
      await tx
        .delete(reviewAnswerProcessing)
        .where(inArray(reviewAnswerProcessing.profileId, profileIds));
      await tx
        .delete(signalEvidence)
        .where(inArray(signalEvidence.profileId, profileIds));
      await tx
        .update(inspirations)
        .set({ experienceId: null })
        .where(and(inArray(inspirations.profileId, profileIds), isNotNull(inspirations.experienceId)));
      await tx
        .update(attachmentObjects)
        .set({ issuedProfileId: null })
        .where(inArray(attachmentObjects.issuedProfileId, profileIds));
    }

    if (profileIds.length) {
      const jobs = await tx.select({ payload: backgroundJobs.payload }).from(backgroundJobs)
        .where(inArray(backgroundJobs.profileId, profileIds)).orderBy(backgroundJobs.id).for('update');
      removedJobPayloads = jobs.map(row => row.payload);
    }
    await tx.delete(accounts).where(eq(accounts.id, accountId));
    return [];
  });
  const eraseRowsWithRetry = async (): Promise<string[]> => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await eraseRows();
      } catch (error) {
        // A publishing worker can hold a source while the account cascade
        // holds its profile. Postgres rolls back one entire transaction; retry
        // that transaction after the worker can finish. Object deletion above
        // remains outside this retry; rolled-back room changes repeat safely.
        const failure = error as { code?: string; cause?: { code?: string } };
        if ((failure.cause?.code ?? failure.code) !== '40P01' || attempt >= 2) throw error;
        await new Promise(resolve => setTimeout(resolve, 50 * (attempt + 1)));
      }
    }
  };
  for (let pass = 0; ; pass += 1) {
    const pendingKeys = await eraseRowsWithRetry();
    if (refused) return false;
    if (!pendingKeys.length) { await cancelBackgroundJobWakes(removedJobPayloads); return true; }
    // Ongoing uploads must not create an unbounded HTTP request. Preserve
    // the entire SQL inventory on failure so the owner can retry erasure.
    if (pass >= 2) throw new Error('Attachments changed during account erasure; retry deletion');
    await deleteObjects(pendingKeys);
    for (const key of pendingKeys) deletedKeys.add(key);
  }
}
