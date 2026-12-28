/**
 * ═══ WHAT ELSE CAN BE SAID FIRST WHEN EVERY LINE ASKS (founder, 2026-12-29:
 * "the first one should always say top of mind and then show the top of mind") ═══
 *
 * Home's first line is a line of the reading that states, else a pattern one of
 * its questions rests on (`web/src/lib/stated-for.ts`). When there is neither, "too
 * soon to say it" would be false of someone who has saved for months: patterns are
 * written in the language of the save, and older Korean ones are notes, not speech.
 * So, in this order:
 *
 *   THE NEWEST LINE OF AN EARLIER READING THAT STILL HOLDS. It was their top of
 *   mind, in words written to be said to them. What every reader of a stored line
 *   asks is asked of it: what it cites is current, each save it was written from is
 *   there, in memory and unedited, they have not taken it away or answered it no or
 *   "not quite", and it is not one that is no longer said (`hidden-lines.ts`).
 *
 *   A PRINCIPLE THEY SAID YES TO. It is about how they are and not about this week,
 *   so it comes after what was on their mind. But it states, it is theirs by their
 *   own answer, and it is never false, which "too soon" would be.
 *
 * AND WHEN EVERY LINE THAT STATES WAS READ ON AN EARLIER DAY (2026-12-29). With no new
 * save the reading stands for weeks, and home opened on the same sentence every day of
 * them. What was read is known on their own device only (`web/src/lib/lines-read.ts`), so
 * the server offers a few of each, newest first, no two saying the same thing, and home
 * takes one they have not read (`web/src/lib/home-lines.ts`).
 *
 * NO OLDER THAN `EARLIER_DAYS` SINCE IT WAS LAST SAID, not since it was written: a
 * line carried for weeks was their top of mind until it was replaced. Thirty days is
 * how far back an answer still counts here (`ANSWER_WINDOW_DAYS`); past that it is
 * a memory, and the name over it says "lately".
 *
 * ONLY THIS PERSON'S: every table is read by their own profile id.
 */
import { and, asc, desc, eq, sql } from 'drizzle-orm';

import { standsFirstOver } from '../../../web/src/lib/stated-for.js';
import { principles, topOfMindEntries, topOfMinds } from '../db/index.js';
import type { getDb } from './db.js';
import { hiddenLineIds } from './hidden-lines.js';
import { ANSWER_WINDOW_DAYS } from './person-answers.js';
import { personalEntrySupportCurrent, personalPrincipleReadable } from './personal-output.js';
import { PRINCIPLE_MIN_SIGNALS } from './principle-generation.js';
import { PRINCIPLE_ASK_SINCE } from './principle-proposal.js';
import { evidenceSupportCurrent } from './signal-support-state.js';

type Db = Pick<ReturnType<typeof getDb>, 'select'>;

export const EARLIER_DAYS = ANSWER_WINDOW_DAYS;
/** Newest earlier readings looked at: more than a month of daily ones. */
const EARLIER_READINGS = 40;

/** How many of each are offered: with the reading's own lines, about two weeks of days. */
const EARLIER_OFFERED = 8, PRINCIPLES_OFFERED = 3;

export interface EarlierStatement { id: string; body: string; signalIds: string[]; groundSaveIds: string[] }

/** The first few that say something neither those standing nor one before them says. */
function eachNew<Row>(rows: readonly Row[], words: (row: Row) => string, standing: readonly string[], most: number): Row[] {
  const chosen: Row[] = [];
  for (const row of rows) if (chosen.length < most && standsFirstOver(words(row), [...standing, ...chosen.map(words)])) chosen.push(row);
  return chosen;
}

/** `standing`: every line of the reading in front of them, the ones that ask first. */
export async function earlierStatements(db: Db, profileId: string, standing: readonly string[], now = new Date()): Promise<EarlierStatement[]> {
  const since = new Date(now.getTime() - EARLIER_DAYS * 86_400_000).toISOString();
  const rows = await db.select({ id: topOfMindEntries.id, body: topOfMindEntries.body, groundSaveIds: topOfMindEntries.groundSaveIds,
    lockedAt: topOfMindEntries.lockedAt, pinnedAt: topOfMindEntries.pinnedAt, dismissedAt: topOfMindEntries.dismissedAt,
    signalIds: sql<string[]>`ARRAY(SELECT cited.signal_id::text FROM top_of_mind_entry_signals cited WHERE cited.entry_id = "top_of_mind_entries"."id" AND cited.signal_id IS NOT NULL ORDER BY cited.id)` })
    .from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMinds.profileId, profileId),
      sql`${topOfMinds.id} IN (SELECT past.id FROM top_of_minds past WHERE past.profile_id = ${profileId}::uuid AND past.status <> 'live'
        AND coalesce(past.replaced_at, past.created_at) >= ${since}::timestamptz ORDER BY past.version DESC LIMIT ${EARLIER_READINGS})`,
      sql`${topOfMindEntries.dismissedAt} IS NULL`,
      /* The newest row with these words speaks for them: one they took away later is gone. */
      sql`NOT EXISTS (SELECT 1 FROM top_of_mind_entries later JOIN top_of_minds held ON held.id = later.top_of_mind_id
        WHERE held.profile_id = ${profileId}::uuid AND held.version > "top_of_minds"."version" AND later.body = "top_of_mind_entries"."body")`,
      /* Their latest answer to these words, in whichever reading they gave it, is nothing or a plain yes. */
      sql`coalesce((SELECT answer.value = 'true' AND coalesce(btrim(answer.correction_text), '') = '' FROM feedback answer
        JOIN top_of_mind_entries judged ON judged.id = answer.target_id JOIN top_of_minds held ON held.id = judged.top_of_mind_id
        WHERE answer.profile_id = ${profileId}::uuid AND held.profile_id = ${profileId}::uuid AND answer.target_type = 'top_of_mind_entry'
          AND coalesce(answer.target_revision, 1) = judged.body_revision AND judged.body = "top_of_mind_entries"."body"
        ORDER BY answer.created_at DESC, answer.id DESC LIMIT 1), true)`,
      personalEntrySupportCurrent(profileId),
      /* Each save it was written from still stands under what it cites, and is as it was then. */
      sql`NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof("top_of_mind_entries"."ground_save_ids") = 'array'
          THEN "top_of_mind_entries"."ground_save_ids" ELSE '[]'::jsonb END) AS ground(save_id)
        WHERE NOT EXISTS (SELECT 1 FROM top_of_mind_entry_signals cited JOIN signals ON signals.id = cited.signal_id
          JOIN signal_evidence proof ON proof.signal_id = cited.signal_id AND proof.profile_id = ${profileId}::uuid AND proof.owner_profile_id = ${profileId}::uuid
          JOIN inspiration_revisions material ON material.inspiration_id = proof.inspiration_id AND material.profile_id = proof.owner_profile_id
          WHERE cited.entry_id = "top_of_mind_entries"."id" AND proof.inspiration_id::text = ground.save_id
            AND (material.personal_revision = 1 OR material.updated_at <= "top_of_mind_entries"."created_at") AND ${evidenceSupportCurrent('proof')}))`))
    .orderBy(desc(topOfMinds.version), asc(topOfMindEntries.sortOrder));
  const fits = rows.filter(row => standsFirstOver(row.body, standing));
  const hidden = fits.length ? await hiddenLineIds(db, profileId, fits, now) : new Set<string>();
  return eachNew(fits.filter(row => !hidden.has(row.id)), row => row.body, standing, EARLIER_OFFERED).map(row => ({ id: row.id, body: row.body, signalIds: row.signalIds,
    groundSaveIds: Array.isArray(row.groundSaveIds) ? row.groundSaveIds.filter((id): id is string => typeof id === 'string') : [] }));
}

/** The principles they put first, of those they said yes to: declared, in their own words, or answered. One WAKA
    wrote before it asked was never said yes to, and one in conflict with another is not held. */
export async function confirmedPrinciples(db: Db, profileId: string, standing: readonly string[]): Promise<Array<{ id: string; statement: string }>> {
  const rows = await db.select({ id: principles.id, statement: principles.statement }).from(principles)
    .where(and(eq(principles.profileId, profileId), eq(principles.state, 'held'), personalPrincipleReadable(profileId, PRINCIPLE_MIN_SIGNALS),
      sql`(${principles.lockedAt} IS NOT NULL OR ${principles.origin} = 'declared' OR (${principles.heldSince} IS NOT NULL AND ${principles.createdAt} >= ${PRINCIPLE_ASK_SINCE}::timestamptz))`))
    .orderBy(asc(principles.rank), asc(principles.id)).limit(20);
  return eachNew(rows, row => row.statement, standing, PRINCIPLES_OFFERED);
}
