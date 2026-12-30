/**
 * WHAT A PERSON TOOK FROM ONE TALK, READ BACK TO THEM ALONE: the marks of their
 * own note for it, with the photo or voice note taken from its page.
 *
 * It stands apart from `cohort-place.ts` (2026-12-30), whose file also says who
 * else is there: what writes for others knows nothing of what is attached to a
 * save. Everything here is keyed by ONE profile id, and nobody else's row is read.
 */
import { and, asc, eq, sql } from 'drizzle-orm';

import { attachments, inspirationNoteOrigins, inspirations, notes } from '../db/index.js';
import type { getDb } from './db.js';
import { NO_LINE } from './moment-notes.js';

export interface OwnMark {
  inspirationId: string; text: string;
  /** what the speaker was saying as I marked it (plan F3); mine alone */
  quote: string | null; quoteKo: string | null;
  /** what it is, when it is not only words */
  kind: 'image' | 'link' | 'audio' | null; photoId: string | null;
}

/** How many of my marks under one talk are read back. */
export const OWN_MARKS_LIMIT = 40;

/** `lineless`: taken from the talk's page and no line of its note, so said during the talk too. */
export async function readOwnMarks(db: Pick<ReturnType<typeof getDb>, 'select'>, input: { profileId: string; momentId: string; now: Date }): Promise<Array<{ mark: OwnMark; lineless: boolean }>> {
  const rows = await db.select({ inspirationId: inspirations.id, text: inspirations.text, quote: inspirationNoteOrigins.quote, quoteKo: inspirationNoteOrigins.quoteKo, line: inspirationNoteOrigins.lineStart,
    kind: attachments.type, attachmentId: attachments.id })
    .from(inspirationNoteOrigins)
    .innerJoin(notes, and(eq(notes.profileId, inspirationNoteOrigins.profileId), eq(notes.id, inspirationNoteOrigins.noteId)))
    .innerJoin(inspirations, and(eq(inspirations.profileId, inspirationNoteOrigins.profileId), eq(inspirations.id, inspirationNoteOrigins.inspirationId)))
    .leftJoin(attachments, and(eq(attachments.profileId, inspirationNoteOrigins.profileId), eq(attachments.id, sql`(SELECT a.id FROM attachments a
      WHERE a.profile_id = ${inspirationNoteOrigins.profileId} AND a.inspiration_id = ${inspirationNoteOrigins.inspirationId} AND a.type IN ('image', 'link', 'audio') ORDER BY a.type, a.id LIMIT 1)`)))
    .where(and(eq(inspirationNoteOrigins.profileId, input.profileId), eq(notes.groupMomentId, input.momentId)))
    /* What is no line of the note first: during the talk only that is shown, and forty lines would leave none of it. */
    .orderBy(sql`(${inspirationNoteOrigins.lineStart} <> ${NO_LINE} AND EXISTS (SELECT 1 FROM group_moments talk WHERE talk.id = ${input.momentId} AND talk.ends_at > ${input.now.toISOString()}::timestamptz))`, asc(inspirationNoteOrigins.markedAt))
    .limit(OWN_MARKS_LIMIT);
  return rows.map(({ line, attachmentId, kind, ...row }) => ({ lineless: line === NO_LINE,
    mark: { ...row, kind: kind as OwnMark['kind'], photoId: kind === 'image' ? attachmentId : null } }));
}
