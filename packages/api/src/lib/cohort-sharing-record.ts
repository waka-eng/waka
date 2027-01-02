/**
 * THE RECORD OF A STUDENT'S OWN SHARING (goal `the-week-comes-home`, "What
 * has to be true", assumption 2). The only writer of the three tables in
 * `db/schema-cohort-sharing.ts`:
 *
 *   - a save went into a cohort, or came out of it: when, why it came out,
 *     and under which notice. Always done by the save's owner;
 *   - the first time a student was answered with a classmate's name;
 *   - two counts with nobody in them: "Not now" pressed on the notice, and a
 *     member erasing their account.
 *
 * NOTHING HERE READS A SAVE. Every statement starts from a placement the
 * owner made (`group_inspirations`) or is given its ids by the code that just
 * made or removed one. A save kept private never reaches this file, so no
 * row can say anything about it.
 *
 * NOBODY ELSE IS SERVED THIS. No route returns a row of it; the readers are
 * the person's own export and the counts in `cohort-assumptions.ts`
 * (`cohort-sharing-scope.test.ts` holds that list).
 */
import { sql } from 'drizzle-orm';

import type { PlacementCause } from '../db/index.js';

type Executor = { execute: (query: ReturnType<typeof sql>) => Promise<unknown> };
export interface PlacementRef { groupId: string; profileId: string; inspirationId: string }

/** The notice the student has said yes to in this cohort and not withdrawn. */
const noticeOf = (group: ReturnType<typeof sql>, profile: ReturnType<typeof sql>) => sql`(SELECT gc.notice_version FROM group_consents gc
  WHERE gc.group_id = ${group} AND gc.profile_id = ${profile} AND gc.withdrawn_at IS NULL ORDER BY gc.accepted_at DESC LIMIT 1)`;

async function append(db: Executor, refs: readonly PlacementRef[], act: 'put_in' | 'taken_out', cause: PlacementCause): Promise<void> {
  for (const ref of refs) {
    await db.execute(sql`INSERT INTO group_placement_events (group_id, profile_id, acted_by_profile_id, inspiration_id, act, cause, notice_version)
      VALUES (${ref.groupId}::uuid, ${ref.profileId}::uuid, ${ref.profileId}::uuid, ${ref.inspirationId}::uuid, ${act}, ${cause},
        ${noticeOf(sql`${ref.groupId}::uuid`, sql`${ref.profileId}::uuid`)})`);
  }
}

/** A save just went into a cohort, by its owner's own act. Call in the same transaction as the placement. */
export function recordPutIn(db: Executor, ref: PlacementRef): Promise<void> {
  return append(db, [ref], 'put_in', 'chosen');
}

/** Saves just came out. `refs` are the placement rows that were removed; call in the same transaction, before a consent is withdrawn. */
export function recordTakenOut(db: Executor, refs: readonly PlacementRef[], cause: PlacementCause): Promise<void> {
  return append(db, refs, 'taken_out', cause);
}

/** A save is about to be deleted: every cohort it sits in loses it. Call before the delete, in its transaction. */
export async function recordSaveDeleted(db: Executor, input: { profileId: string; inspirationId: string }): Promise<void> {
  await db.execute(sql`INSERT INTO group_placement_events (group_id, profile_id, acted_by_profile_id, inspiration_id, act, cause, notice_version)
    SELECT gi.group_id, gi.profile_id, gi.profile_id, gi.inspiration_id, 'taken_out', 'save_deleted', ${noticeOf(sql`gi.group_id`, sql`gi.profile_id`)}
    FROM group_inspirations gi
    WHERE gi.inspiration_id = ${input.inspirationId}::uuid AND gi.profile_id = ${input.profileId}::uuid`);
}

/**
 * A student was just answered with at least one classmate's name. Only the
 * first time in each cohort is kept, and only for the one who asked: who was
 * named is not written anywhere. The cohorts are found through the asker's
 * own placements of the saves they asked about.
 */
export async function noteWhoElseShown(db: Executor, input: { profileId: string; inspirationIds: readonly string[]; groupId?: string }): Promise<void> {
  if (!input.inspirationIds.length) return;
  await db.execute(sql`INSERT INTO who_else_first_shown (group_id, profile_id)
    SELECT DISTINCT gi.group_id, gi.profile_id
    FROM group_inspirations gi JOIN groups g ON g.id = gi.group_id AND g.kind = 'cohort'
    WHERE gi.profile_id = ${input.profileId}::uuid
      AND gi.inspiration_id IN (${sql.join(input.inspirationIds.map((id) => sql`${id}::uuid`), sql`, `)})
      ${input.groupId ? sql`AND gi.group_id = ${input.groupId}::uuid` : sql``}
    ON CONFLICT DO NOTHING`);
}

/**
 * "Not now" was pressed on a cohort's notice. A count, with no person and no
 * time: it says how often the press happened, not how many people pressed.
 * False when the link names no cohort.
 */
export async function countDecline(db: Executor, code: string): Promise<boolean> {
  const result = await db.execute(sql`INSERT INTO group_tallies (group_id, kind, count)
    SELECT g.id, 'declined', 1 FROM groups g
    WHERE g.join_code = ${code.trim().toUpperCase()} AND g.kind = 'cohort' AND g.join_closed_at IS NULL
    ON CONFLICT ON CONSTRAINT group_tallies_pk DO UPDATE SET count = group_tallies.count + 1
    RETURNING group_id`);
  return (Array.isArray(result) ? result : (result as { rows?: unknown[] }).rows ?? []).length > 0;
}

/**
 * An account is about to be erased: each cohort it sits in as a student
 * counts one more erasure. The count is all that stays; call before the
 * seats go, in the erasure's transaction.
 */
export async function countErasure(db: Executor, profileIds: readonly string[]): Promise<void> {
  if (!profileIds.length) return;
  await db.execute(sql`INSERT INTO group_tallies (group_id, kind, count)
    SELECT DISTINCT gm.group_id, 'erased', 1
    FROM group_members gm JOIN groups g ON g.id = gm.group_id AND g.kind = 'cohort'
    WHERE gm.role <> 'owner' AND gm.profile_id IN (${sql.join(profileIds.map((id) => sql`${id}::uuid`), sql`, `)})
    ON CONFLICT ON CONSTRAINT group_tallies_pk DO UPDATE SET count = group_tallies.count + 1`);
}
