/**
 * THE COHORT PLACE (goal `the-week-comes-home`, task E4): reads only.
 *
 *   people       the cohort's members with a name, each with their hue; the
 *                asker's own row is marked. No counts.
 *   after(talk)  once a talk has ended: my marks from my note for it, each
 *                with the classmates who kept the same thing (`readWhoElseEach`,
 *                which only ever reads saves their owners put in the cohort,
 *                so a private mark names nobody); and the classmates' saves
 *                they put under that talk (`readCohortField`).
 *                During a talk only what was taken from its page and is no line
 *                of the note (a photo, a voice note): the lines are lit there.
 * A note's unmarked lines are never read here: only `inspiration_note_origins`
 * rows, which are marks, and the saves they made.
 */
import { and, asc, eq, sql } from 'drizzle-orm';

import { attachments, groupMembers, groupMoments, inspirationNoteOrigins, inspirations, notes, profiles } from '../db/index.js';
import { readCohortField, type CohortFieldSave } from './cohorts.js';
import type { getDb } from './db.js';
import { NO_LINE } from './moment-notes.js';
import { hueOf, readWhoElseEach, type WhoElsePerson } from './who-else.js';
import { together } from './together.js';

type Db = ReturnType<typeof getDb>;

const byName = new Intl.Collator('ko');

/** How many of my marks under one talk are read back with who else. */
export const AFTER_MARKS_LIMIT = 40;

export async function readCohortPeople(db: Db, groupId: string, viewerProfileId: string) {
  const rows = await db.select({ profileId: groupMembers.profileId, name: profiles.name, role: groupMembers.role })
    .from(groupMembers).innerJoin(profiles, eq(profiles.id, groupMembers.profileId))
    .where(and(eq(groupMembers.groupId, groupId), sql`btrim(${profiles.name}) <> ''`))
    .orderBy(asc(groupMembers.profileId));
  /* Names in Korean order, decided here and not by the database's collation,
     which differs between machines (CI put 학생 before Student). */
  return rows.sort((a, b) => byName.compare(a.name, b.name) || a.profileId.localeCompare(b.profileId))
    .map((row) => ({ profileId: row.profileId, name: row.name, hue: hueOf(row.profileId), organizer: row.role === 'owner', me: row.profileId === viewerProfileId }));
}

export interface CohortAfter {
  ended: boolean;
  mine: Array<{ inspirationId: string; text: string; /** what the speaker was saying as I marked it (plan F3); mine alone */ quote: string | null; quoteKo: string | null; /** what it is, when it is not only words */ kind: CohortFieldSave['kind']; photoId: string | null; alsoBy: WhoElsePerson[] }>;
  others: CohortFieldSave[];
}

export async function readCohortAfter(db: Db, input: { groupId: string; momentId: string; profileId: string; now?: Date }): Promise<CohortAfter | null> {
  const [[moment], marks, field] = await together(() => db.select({ endsAt: groupMoments.endsAt }).from(groupMoments)
    .where(and(eq(groupMoments.groupId, input.groupId), eq(groupMoments.id, input.momentId))),
  () => db.select({ inspirationId: inspirations.id, text: inspirations.text, quote: inspirationNoteOrigins.quote, quoteKo: inspirationNoteOrigins.quoteKo, line: inspirationNoteOrigins.lineStart,
    kind: attachments.type, attachmentId: attachments.id })
    .from(inspirationNoteOrigins)
    .innerJoin(notes, and(eq(notes.profileId, inspirationNoteOrigins.profileId), eq(notes.id, inspirationNoteOrigins.noteId)))
    .innerJoin(inspirations, and(eq(inspirations.profileId, inspirationNoteOrigins.profileId), eq(inspirations.id, inspirationNoteOrigins.inspirationId)))
    .leftJoin(attachments, and(eq(attachments.profileId, inspirationNoteOrigins.profileId), eq(attachments.id, sql`(SELECT a.id FROM attachments a
      WHERE a.profile_id = ${inspirationNoteOrigins.profileId} AND a.inspiration_id = ${inspirationNoteOrigins.inspirationId} AND a.type IN ('image', 'link', 'audio') ORDER BY a.type, a.id LIMIT 1)`)))
    .where(and(eq(inspirationNoteOrigins.profileId, input.profileId), eq(notes.groupMomentId, input.momentId)))
    /* What is no line of the note first: during the talk only that is shown, and forty lines would leave none of it. */
    .orderBy(sql`(${inspirationNoteOrigins.lineStart} <> ${NO_LINE} AND EXISTS (SELECT 1 FROM group_moments talk WHERE talk.id = ${input.momentId} AND talk.ends_at > ${(input.now ?? new Date()).toISOString()}::timestamptz))`, asc(inspirationNoteOrigins.markedAt))
    .limit(AFTER_MARKS_LIMIT),
  () => readCohortField(db, { groupId: input.groupId, viewerProfileId: input.profileId, momentId: input.momentId }));
  if (!moment) return null;
  const view = (mark: (typeof marks)[number], alsoBy: WhoElsePerson[]) => ({ inspirationId: mark.inspirationId, text: mark.text, quote: mark.quote, quoteKo: mark.quoteKo,
    kind: mark.kind as CohortFieldSave['kind'], photoId: mark.kind === 'image' ? mark.attachmentId : null, alsoBy });
  if (moment.endsAt.getTime() > (input.now ?? new Date()).getTime()) return { ended: false, mine: marks.filter((mark) => mark.line === NO_LINE).map((mark) => view(mark, [])), others: [] };
  const alsoBy = await readWhoElseEach(db, { inspirationIds: marks.map((mark) => mark.inspirationId), profileId: input.profileId, groupId: input.groupId });
  const mine = marks.map((mark) => view(mark, alsoBy.get(mark.inspirationId) ?? []));
  return { ended: true, mine, others: field.filter((save) => !save.mine) };
}
