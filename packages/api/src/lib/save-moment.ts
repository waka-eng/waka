/**
 * ═══ WHAT THE MOMENT CAME TO, KEPT FOR THE SAVE (founder, 2026-12-26) ═══
 *
 * "i dont want to kill those expectations and anticipation with nothing
 * found every time", and people should "want to save all their inspirations
 * in waka and nowhere else". When something connects at last to a save that had
 * nothing like it, WAKA says so, and it can only if the save remembers: so the
 * outcome
 * of each moment is stored for the save (`save_moments`, migration 0130).
 *
 * NOT ON THE LINE'S ROW. That line comes from the cheap check, with no
 * model, so it is said whether or not the model's line ever lands. Stored on
 * `save_reactions` (0128), a save whose call failed or whose line was
 * refused twice had no row to keep it on: it was told it would be kept
 * close and could never be come back to. The moment has its own row now,
 * and needs nothing from the line. (Until 2026-12-29 the person was told "nothing
 * like this yet" as it was made. It is said to nobody now, and still known.)
 *
 * WHAT IS STORED: the outcome word, the id of the person's own earlier save
 * the moment showed, and when the screen reported it shown and pressed.
 * Never a line and never a save's words: the table has no column for one.
 *
 * WHEN: as the screen reports it shown, which freezes it (WHAT THE PERSON
 * SAW IS WHAT STAYS: a first of its kind that was shown stays one even if a
 * question attaches when the line lands a moment later); when the job ends,
 * with a line or without, so a save knows its outcome even when its screen
 * was closed; and the press adds its time. A report with nothing to show
 * (nothing known, no question) freezes nothing.
 *
 * THE PROMISE KEPT (`readSaveMoment`, `keptPromise`): a later save whose
 * link is an earlier save with the stored outcome `first_of_kind`. It is
 * shown as kept ONCE: the moment that shows it is marked `kept`, and no
 * other save is served it after that.
 */
import { and, eq, isNull, ne } from 'drizzle-orm';

import { inspirations, saveMoments, type StoredSaveMoment, type StoredSaveMomentOutcome } from '../db/index.js';
import type { getDb } from './db.js';
import { readSaveMoment, type SaveMoment, standingThought } from './save-close.js';
import { readSaveReaction } from './save-reactions.js';

type Db = ReturnType<typeof getDb>;

/** What is stored for a moment: `none` when the one question stood in its
    place, or nothing was known. */
export function storedOutcome(moment: SaveMoment, askOpen: boolean): StoredSaveMomentOutcome {
  if (moment.link) return moment.outcome!;
  return askOpen ? 'none' : moment.outcome ?? 'none';
}

/** The stored moment of one of the person's own saves, or null. */
export async function readStoredMoment(db: Pick<Db, 'select'>, profileId: string, inspirationId: string): Promise<StoredSaveMoment | null> {
  const [row] = await db.select().from(saveMoments).where(and(eq(saveMoments.profileId, profileId), eq(saveMoments.inspirationId, inspirationId))).limit(1);
  if (!row) return null;
  return { outcome: row.outcome, ...(row.linkedId ? { linkedId: row.linkedId } : {}), ...(row.kept ? { kept: true as const } : {}),
    ...(row.shownAt ? { shownAt: row.shownAt.toISOString() } : {}), ...(row.openedAt ? { openedAt: row.openedAt.toISOString() } : {}) };
}

/** Whether anything is on the screen after this save: an earlier one beside it, its line, or a question. A line can be
    kept for a chat and never said (`isShown`), which to the person is the same as none. */
export async function anythingSaid(db: Db, profileId: string, inspirationId: string): Promise<boolean> {
  const reaction = await readSaveReaction(db, profileId, inspirationId);
  /* With no line of its own, too, the nearest earlier save may be shown alone (`link_only`). */
  return Boolean(reaction?.ask) || Boolean((await readSaveMoment(db, profileId, inspirationId, reaction)).link) || await standingThought(db, profileId, inspirationId, reaction) !== null;
}

/**
 * Reads what the moment comes to now and keeps it for the save, with or
 * without a reaction row. `act`: the screen's report. Returns the moment as
 * read, for the caller's count. Only for the person's own save while it is
 * in memory: anything else writes nothing.
 */
export async function recordSaveMoment(db: Db, profileId: string, inspirationId: string, act?: 'shown' | 'opened', now = new Date()): Promise<SaveMoment> {
  const reaction = await readSaveReaction(db, profileId, inspirationId);
  const moment = await readSaveMoment(db, profileId, inspirationId, reaction);
  const mine = and(eq(saveMoments.profileId, profileId), eq(saveMoments.inspirationId, inspirationId));
  const inMemory = (id: string) => and(eq(inspirations.profileId, profileId), eq(inspirations.id, id), isNull(inspirations.memoryExcludedAt));
  await db.transaction(async (tx) => {
    /* Held for the write, so the save cannot leave memory in between. */
    const [own] = await tx.select({ id: inspirations.id }).from(inspirations).where(inMemory(inspirationId)).for('share').limit(1);
    if (!own) return;
    /* One row per save, taken for update: the screen's report and the job's
       end may arrive together, and the report must win whichever is first. */
    await tx.insert(saveMoments).values({ profileId, inspirationId, outcome: 'none' }).onConflictDoNothing();
    const [row] = await tx.select().from(saveMoments).where(mine).for('update').limit(1);
    if (!row) return;
    const next = { outcome: row.outcome, linkedId: row.linkedId, kept: row.kept, shownAt: row.shownAt, openedAt: row.openedAt };
    /* Once shown it is what the person saw: later reads never rewrite it. */
    if (!row.shownAt) {
      /* The earlier save as it is at the write: one deleted or left out
         since the read is not stored. */
      const earlierId = moment.link?.save.id ?? null;
      const [earlier] = earlierId ? await tx.select({ id: inspirations.id }).from(inspirations).where(inMemory(earlierId)).for('share').limit(1) : [];
      const askOpen = Boolean(reaction?.ask);
      next.outcome = storedOutcome(moment, askOpen);
      next.linkedId = earlier?.id ?? null;
      /* Shown as the promise kept: marked only while no other moment holds
         the mark. The earlier save's own row is taken first, so two saves
         shown at once cannot both take it. */
      next.kept = false;
      if (act === 'shown' && earlier && moment.link?.keptPromise) {
        await tx.select({ id: saveMoments.inspirationId }).from(saveMoments)
          .where(and(eq(saveMoments.profileId, profileId), eq(saveMoments.inspirationId, earlier.id))).for('update');
        const [taken] = await tx.select({ id: saveMoments.inspirationId }).from(saveMoments)
          .where(and(eq(saveMoments.profileId, profileId), ne(saveMoments.inspirationId, inspirationId), eq(saveMoments.linkedId, earlier.id), eq(saveMoments.kept, true))).limit(1);
        next.kept = !taken;
      }
      /* Frozen only when there was something to show. */
      if (act === 'shown' && (moment.outcome || askOpen)) next.shownAt = now;
    }
    /* A press counts only on the save the moment stored, still the one shown. */
    if (act === 'opened' && !next.openedAt && next.linkedId && next.linkedId === moment.link?.save.id) next.openedAt = now;
    await tx.update(saveMoments).set(next).where(mine);
  });
  return moment;
}
