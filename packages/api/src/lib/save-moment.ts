/**
 * ═══ WHAT THE MOMENT CAME TO, KEPT ON THE SAVE (founder, 2026-12-26) ═══
 *
 * "i dont want to kill those expectations and anticipation with nothing
 * found every time", and people should "want to save all their inspirations
 * in waka and nowhere else". A save that is the first of its kind is told
 * "Nothing like this yet. I'll keep it close." That is a promise, and it can
 * only be seen to be kept if the save remembers it was made: so the outcome
 * of each moment is stored on its reaction row (`save_reactions.moment`),
 * where before it was only counted.
 *
 * WHAT IS STORED: the outcome word, the id of the person's own earlier save
 * the moment showed, and when the screen reported it shown and pressed.
 * Never a line and never a save's words.
 *
 * WHEN: once as the reaction is written (the job), so a save knows its
 * outcome even when its screen was closed or reported before the row
 * existed; again when the screen reports it shown, which freezes it (what
 * the person saw is what stays); and the press adds its time. A save whose
 * reaction was never written has no row, so nothing is stored for it and it
 * can make no promise.
 *
 * THE PROMISE KEPT (`readSaveMoment`, `keptPromise`): a later save whose
 * link is an earlier save with the stored outcome `first_of_kind`. It is
 * shown as kept ONCE: the moment that shows it is marked `kept`, and no
 * other save is served it after that.
 */
import { and, eq } from 'drizzle-orm';

import { saveReactions, type StoredSaveMoment, type StoredSaveMomentOutcome } from '../db/index.js';
import type { getDb } from './db.js';
import { readSaveMoment, type SaveMoment } from './save-close.js';
import { readSaveReaction } from './save-reactions.js';

type Db = ReturnType<typeof getDb>;

/** What is stored for a moment: `none` when the one question stood in its
    place, or nothing was known. */
export function storedOutcome(moment: SaveMoment, askOpen: boolean): StoredSaveMomentOutcome {
  if (moment.link) return moment.outcome!;
  return askOpen ? 'none' : moment.outcome ?? 'none';
}

/**
 * Reads what the moment comes to now and keeps it on the reaction row.
 * `act`: the screen's report. Returns the moment as read, for the caller's
 * count. With no reaction row there is nothing to write on.
 */
export async function recordSaveMoment(db: Db, profileId: string, inspirationId: string, act?: 'shown' | 'opened', now = new Date()): Promise<SaveMoment> {
  const reaction = await readSaveReaction(db, profileId, inspirationId);
  const moment = await readSaveMoment(db, profileId, inspirationId, reaction);
  if (!reaction) return moment;
  const mine = and(eq(saveReactions.profileId, profileId), eq(saveReactions.inspirationId, inspirationId));
  const [row] = await db.select({ stored: saveReactions.moment }).from(saveReactions).where(mine).limit(1);
  if (!row) return moment;
  /* Once shown it is what the person saw: later reads never rewrite it. */
  const next: StoredSaveMoment = row.stored?.shownAt ? { ...row.stored } : {
    outcome: storedOutcome(moment, Boolean(reaction.ask)),
    ...(moment.link ? { linkedId: moment.link.save.id } : {}),
    ...(act === 'shown' && moment.link?.keptPromise ? { kept: true as const } : {}),
    ...(row.stored?.openedAt ? { openedAt: row.stored.openedAt } : {}),
  };
  if (act === 'shown' && !next.shownAt) next.shownAt = now.toISOString();
  /* A press counts only on the save the moment stored, still the one shown. */
  if (act === 'opened' && !next.openedAt && next.linkedId && next.linkedId === moment.link?.save.id) next.openedAt = now.toISOString();
  await db.update(saveReactions).set({ moment: next }).where(mine);
  return moment;
}
