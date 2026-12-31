/**
 * WHAT THE COHORT SHOWS OF A SAVE, IN ONE PLACE (2026-12-29). Two things read
 * a save its owner put in the cohort for somebody else's eyes: the cohort's
 * field, and the writer of a pod's step, whose sentence every podmate reads.
 * The writer was given the save's whole material (`save-material.ts`), so a
 * private answer under a save, the words read in its picture, what was said in
 * a voice note or the page behind a link could come out in the pod's step.
 * Both now read the same rows from here.
 *
 *   SHOWN      what was typed, that it is a photo, a link or a voice note, when
 *              it was saved, and whose it is.
 *   NOT SHOWN  everything else: the answer under it, the question it answered,
 *              what a picture says or shows, a recording's words, a link's
 *              title and page, a file's name, WAKA's line about it.
 *
 * A new column here is shown to a whole cohort: do not add one that its owner
 * did not see themselves put there.
 */
import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { groupInspirations, inspirations, profiles } from '../db/index.js';
import type { getDb } from './db.js';
import { beingRead, notTender } from './tender.js';

type Db = ReturnType<typeof getDb>;
const newest = alias(groupInspirations, 'newest'), theirs = alias(inspirations, 'theirs');

export interface ShownSave {
  inspirationId: string;
  text: string | null;
  /** What it is, when it is not only words. Only that. */
  kind: 'image' | 'link' | 'audio' | null;
  profileId: string;
  name: string;
  momentId: string | null;
  savedAt: Date;
}

/**
 * Selected FROM `group_inspirations` only: a save with no row cannot appear.
 * Newest first. `inMemory` leaves out what its owner keeps out of WAKA's
 * reading: the field shows it still, a writer is not given it.
 */
export async function shownInCohort(db: Pick<Db, 'select'>, input: { groupId: string; momentId?: string; profileIds?: readonly string[]; inMemory?: true; limit?: number;
  /** Only the viewer's own and the newest few of the others'. */ before?: { viewerProfileId: string; first: number } }): Promise<ShownSave[]> {
  if (input.profileIds && !input.profileIds.length) return [];
  const query = db.select({
    inspirationId: groupInspirations.inspirationId,
    text: inspirations.text,
    kind: sql<ShownSave['kind']>`(SELECT a.type::text FROM attachments a WHERE a.inspiration_id = ${groupInspirations.inspirationId} AND a.profile_id = ${groupInspirations.profileId} AND a.type IN ('image', 'link', 'audio') ORDER BY a.type, a.id LIMIT 1)`,
    profileId: groupInspirations.profileId,
    name: profiles.name,
    momentId: groupInspirations.groupMomentId,
    savedAt: inspirations.createdAt,
  }).from(groupInspirations)
    .innerJoin(inspirations, and(eq(inspirations.profileId, groupInspirations.profileId), eq(inspirations.id, groupInspirations.inspirationId)))
    .innerJoin(profiles, eq(profiles.id, groupInspirations.profileId))
    .where(and(eq(groupInspirations.groupId, input.groupId),
      input.momentId ? eq(groupInspirations.groupMomentId, input.momentId) : undefined,
      input.profileIds ? inArray(groupInspirations.profileId, [...input.profileIds]) : undefined,
      input.before ? or(eq(groupInspirations.profileId, input.before.viewerProfileId), inArray(groupInspirations.inspirationId,
        db.select({ id: newest.inspirationId }).from(newest).innerJoin(theirs, and(eq(theirs.profileId, newest.profileId), eq(theirs.id, newest.inspirationId)))
          .where(and(eq(newest.groupId, input.groupId), input.momentId ? eq(newest.groupMomentId, input.momentId) : undefined, ne(newest.profileId, input.before.viewerProfileId)))
          .orderBy(desc(theirs.createdAt), asc(newest.inspirationId)).limit(input.before.first))) : undefined,
      input.inMemory ? and(isNull(inspirations.memoryExcludedAt), notTender(), sql`NOT ${beingRead()}`) : undefined))
    .orderBy(sql`${inspirations.createdAt} DESC`, asc(groupInspirations.inspirationId));
  return input.limit ? query.limit(input.limit) : query;
}

/** The same rows, as a fingerprint of all that is shown of them: made in the database, so nothing of theirs leaves it. */
export async function shownMark(db: Pick<Db, 'execute'>, input: { groupId: string; momentId?: string; limit: number }): Promise<string> {
  const [row] = await db.execute(sql`SELECT coalesce(md5(string_agg(md5(shown::text), '' ORDER BY shown.at DESC, shown.id)), '') AS mark FROM (
    SELECT gi.inspiration_id AS id, i.created_at AS at, i.text, gi.group_moment_id, gi.profile_id, p.name,
      (SELECT a.type::text FROM attachments a WHERE a.inspiration_id = gi.inspiration_id AND a.profile_id = gi.profile_id AND a.type IN ('image', 'link', 'audio') ORDER BY a.type, a.id LIMIT 1) AS kind
    FROM group_inspirations gi JOIN inspirations i ON i.id = gi.inspiration_id AND i.profile_id = gi.profile_id JOIN profiles p ON p.id = gi.profile_id
    WHERE gi.group_id = ${input.groupId}::uuid ${input.momentId ? sql`AND gi.group_moment_id = ${input.momentId}::uuid` : sql``}
    ORDER BY i.created_at DESC, gi.inspiration_id LIMIT ${input.limit}) shown`) as unknown as Array<{ mark: string }>;
  return row!.mark;
}

const KIND = { image: 'a photo', link: 'a link', audio: 'a voice note' } as const;

/** The same, as a block of text for a writer. Null when nothing was typed: that it is a photo is nothing to write from. */
export function shownMaterial(save: Pick<ShownSave, 'text' | 'kind' | 'savedAt'>, max: number): string | null {
  const words = (save.text ?? '').replace(/\s+/gu, ' ').trim();
  if (!words) return null;
  const block = `saved ${save.savedAt.toISOString().slice(0, 10)} · ${save.kind ? KIND[save.kind] : 'words'}\ntheir words: ${words}`;
  return block.length > max ? `${block.slice(0, max - 1).trimEnd()}…` : block;
}
