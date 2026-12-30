/**
 * THE COHORT PLACE (goal `the-week-comes-home`, task E4): reads only.
 *
 *   people       the cohort's members with a name, each with their hue; the
 *                asker's own row is marked. No counts.
 *   after(talk)  once a talk has ended: my marks from my note for it
 *                (`own-marks.ts` reads them, for me alone), each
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

import { groupMembers, groupMoments, profiles } from '../db/index.js';
import { readCohortField, type CohortFieldSave } from './cohorts.js';
import type { getDb } from './db.js';
import { readOwnMarks, type OwnMark } from './own-marks.js';
import { hueOf, readWhoElseEach, type WhoElsePerson } from './who-else.js';
import { together } from './together.js';

type Db = ReturnType<typeof getDb>;

const byName = new Intl.Collator('ko');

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
  mine: Array<OwnMark & { alsoBy: WhoElsePerson[] }>;
  others: CohortFieldSave[];
}

export async function readCohortAfter(db: Db, input: { groupId: string; momentId: string; profileId: string; now?: Date }): Promise<CohortAfter | null> {
  const now = input.now ?? new Date();
  const [[moment], marks, field] = await together(() => db.select({ endsAt: groupMoments.endsAt }).from(groupMoments)
    .where(and(eq(groupMoments.groupId, input.groupId), eq(groupMoments.id, input.momentId))),
  () => readOwnMarks(db, { profileId: input.profileId, momentId: input.momentId, now }),
  () => readCohortField(db, { groupId: input.groupId, viewerProfileId: input.profileId, momentId: input.momentId }));
  if (!moment) return null;
  if (moment.endsAt.getTime() > now.getTime()) return { ended: false, mine: marks.filter((own) => own.lineless).map((own) => ({ ...own.mark, alsoBy: [] })), others: [] };
  const alsoBy = await readWhoElseEach(db, { inspirationIds: marks.map(({ mark }) => mark.inspirationId), profileId: input.profileId, groupId: input.groupId });
  const mine = marks.map(({ mark }) => ({ ...mark, alsoBy: alsoBy.get(mark.inspirationId) ?? [] }));
  return { ended: true, mine, others: field.filter((save) => !save.mine) };
}
