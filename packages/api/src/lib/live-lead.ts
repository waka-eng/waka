/**
 * THE LINE ON THE HOME SCREEN, as a row: the first entry of the person's
 * live reading that they have not dismissed.
 *
 * Two of the person's own acts move that line and nothing else, so each
 * asks for a reading NOW instead of joining the day's refresh (the whole
 * journey's walk, 2026-12-26; "the world never moves unless the user moved
 * it", read the other way: when they did move it, it may move):
 *
 *   they dismiss it                     home would say nothing until the next
 *                                       save or the daily refresh
 *                                       (`routes/top-of-mind.ts`);
 *   they delete, or leave out of        the sentence and its stored
 *   memory, a save it was written from  `ground_save_ids` are stale until
 *                                       the same refresh
 *                                       (`routes/inspirations-editing.ts`,
 *                                       `routes/inspiration-relevance.ts`).
 *
 * Reads only, and only this profile's live reading. A lead written before
 * pairs were stored (migration 0127) has no stored saves, so the second
 * case cannot see it: that lead still joins the day's refresh.
 */
import { and, asc, eq, isNull } from 'drizzle-orm';

import { topOfMindEntries, topOfMinds } from '../db/index.js';
import type { getDb } from './db.js';

type Db = Pick<ReturnType<typeof getDb>, 'select'>;

export interface LiveLead { id: string; groundSaveIds: string[] }

export async function readLiveLead(db: Db, profileId: string): Promise<LiveLead | null> {
  const [row] = await db.select({ id: topOfMindEntries.id, groundSaveIds: topOfMindEntries.groundSaveIds })
    .from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMinds.profileId, profileId), eq(topOfMinds.status, 'live'), isNull(topOfMindEntries.dismissedAt)))
    .orderBy(asc(topOfMindEntries.sortOrder), asc(topOfMindEntries.id)).limit(1);
  if (!row) return null;
  return { id: row.id, groundSaveIds: Array.isArray(row.groundSaveIds) ? row.groundSaveIds.filter((id): id is string => typeof id === 'string') : [] };
}

/** True when the save is one of those the live lead was written from. */
export async function liveLeadStandsOn(db: Db, profileId: string, inspirationId: string): Promise<boolean> {
  return (await readLiveLead(db, profileId))?.groundSaveIds.includes(inspirationId) ?? false;
}
