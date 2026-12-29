/**
 * MEETINGS DURING THE WEEK (goal `the-week-comes-home`, Phase 9; ruling 2).
 *
 *   `cohort_meetings`         WAKA's suggestion that two classmates who kept
 *                             the same rare things meet in person. Names
 *                             only; drawn from cohort-visible saves.
 *   `cohort_meeting_answers`  each person's one press afterwards: keep
 *                             talking, or not now. PRIVATE TO THEM. The other
 *                             person never reads it; only the fact that BOTH
 *                             said keep talking ever leaves the database, and
 *                             feeds pod formation.
 *
 * Every person column points at `group_members (group_id, profile_id)` and
 * goes with the seat: leaving or erasing removes the meeting and both answers.
 */
import { sql } from 'drizzle-orm';
import { check, foreignKey, index, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { groupMoments } from './schema-cohorts';
import { groupMembers, groups } from './schema-groups';

export const cohortMeetings = pgTable('cohort_meetings', {
  id: uuid('id').primaryKey().defaultRandom(),
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  /** The pair, in id order, so a pair is one row. */
  firstProfileId: uuid('first_profile_id').notNull(),
  secondProfileId: uuid('second_profile_id').notNull(),
  suggestedAt: timestamp('suggested_at', { withTimezone: true }).notNull().defaultNow(),
  /** The chance to meet this pair was chosen for (`lib/meeting-round.ts`), as a
      reference and never as text: a moment both will be at, or the evening from
      this time on. Both null: none was known. Served to nobody yet. */
  chanceMomentId: uuid('chance_moment_id'),
  chanceEveningAt: timestamp('chance_evening_at', { withTimezone: true }),
}, (table) => ({
  chance: check('cohort_meetings_chance_check', sql`${table.chanceMomentId} IS NULL OR ${table.chanceEveningAt} IS NULL`),
  chanceMomentFk: foreignKey({ columns: [table.groupId, table.chanceMomentId], foreignColumns: [groupMoments.groupId, groupMoments.id],
    name: 'cohort_meetings_chance_moment_fk' }),
  ordered: check('cohort_meetings_ordered_check', sql`${table.firstProfileId} < ${table.secondProfileId}`),
  pair: unique('cohort_meetings_pair_unique').on(table.groupId, table.firstProfileId, table.secondProfileId),
  firstFk: foreignKey({ columns: [table.groupId, table.firstProfileId], foreignColumns: [groupMembers.groupId, groupMembers.profileId],
    name: 'cohort_meetings_first_member_fk' }).onDelete('cascade'),
  secondFk: foreignKey({ columns: [table.groupId, table.secondProfileId], foreignColumns: [groupMembers.groupId, groupMembers.profileId],
    name: 'cohort_meetings_second_member_fk' }).onDelete('cascade'),
  firstIdx: index('cohort_meetings_first_idx').on(table.groupId, table.firstProfileId),
  secondIdx: index('cohort_meetings_second_idx').on(table.groupId, table.secondProfileId),
}));

export type CohortMeeting = typeof cohortMeetings.$inferSelect;

export const meetingAnswerValues = ['keep_talking', 'not_now'] as const;
export type MeetingAnswer = (typeof meetingAnswerValues)[number];

export const cohortMeetingAnswers = pgTable('cohort_meeting_answers', {
  meetingId: uuid('meeting_id').notNull().references(() => cohortMeetings.id, { onDelete: 'cascade' }),
  groupId: uuid('group_id').notNull(),
  profileId: uuid('profile_id').notNull(),
  answer: text('answer').notNull(),
  answeredAt: timestamp('answered_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ name: 'cohort_meeting_answers_pk', columns: [table.meetingId, table.profileId] }),
  answerCheck: check('cohort_meeting_answers_answer_check', sql`${table.answer} IN ('keep_talking', 'not_now')`),
  memberFk: foreignKey({ columns: [table.groupId, table.profileId], foreignColumns: [groupMembers.groupId, groupMembers.profileId],
    name: 'cohort_meeting_answers_member_fk' }).onDelete('cascade'),
}));
