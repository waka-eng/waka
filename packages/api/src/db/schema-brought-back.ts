import { sql } from 'drizzle-orm';
import { check, foreignKey, index, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { groupMembers, groups } from './schema-groups';
import { inspirations } from './schema-inspirations';
import { profiles } from './schema-profiles';

/**
 * What of a person's own was brought back to them, and what they pressed
 * (goal `end-the-geography-of-ambition`; the rules are in `lib/brought-back.ts`).
 *
 *   evening  the program's last evening: one of theirs for an evening at home
 *   week     the week's reading was said on home (no inspiration)
 *   quiet    the first quiet days at home: that one again, once
 *   stayed   three weeks on: does it still move them
 *   alone    the same question of one old one, for anybody who has saved nothing in a month
 *   here     they opened WAKA while the program's question stood (no inspiration, no answer)
 *
 * A row is made when it was in front of them. `answer` null: seen, not pressed.
 *
 * THEIRS ONLY, HELD BY THE DATABASE: the inspiration must be the same profile's,
 * and a program's row must be a member's. It goes with the inspiration, the seat
 * or the person. No route gives a row of it to anybody else.
 */
export const broughtBackKinds = ['evening', 'week', 'quiet', 'stayed', 'alone', 'here'] as const;
export const broughtBackAnswers = ['picked', 'passed', 'sent', 'did', 'still', 'gone_quiet'] as const;
export type BroughtBackKind = (typeof broughtBackKinds)[number];
export type BroughtBackAnswer = (typeof broughtBackAnswers)[number];

export const broughtBack = pgTable('brought_back', {
  id: uuid('id').primaryKey().defaultRandom(),
  profileId: uuid('profile_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  groupId: uuid('group_id'),
  inspirationId: uuid('inspiration_id'),
  kind: text('kind', { enum: broughtBackKinds }).notNull(),
  shownAt: timestamp('shown_at', { withTimezone: true }).notNull().defaultNow(),
  answer: text('answer', { enum: broughtBackAnswers }),
  answeredAt: timestamp('answered_at', { withTimezone: true }),
}, (table) => ({
  onceEach: unique('brought_back_once').on(table.profileId, table.kind, table.inspirationId),
  onceAProgram: uniqueIndex('brought_back_program_once_idx').on(table.groupId, table.profileId, table.kind).where(sql`${table.inspirationId} IS NULL`),
  kindCheck: check('brought_back_kind_check', sql`${table.kind} IN ('evening', 'week', 'quiet', 'stayed', 'alone', 'here')`),
  answerCheck: check('brought_back_answer_check', sql`${table.answer} IS NULL OR (${table.kind} = 'evening' AND ${table.answer} IN ('picked', 'passed'))
    OR (${table.kind} = 'quiet' AND ${table.answer} IN ('sent', 'passed')) OR (${table.kind} IN ('stayed', 'alone') AND ${table.answer} IN ('did', 'still', 'gone_quiet'))`),
  answeredCheck: check('brought_back_answered_check', sql`(${table.answer} IS NULL) = (${table.answeredAt} IS NULL)`),
  aboutCheck: check('brought_back_about_check', sql`(${table.inspirationId} IS NULL) = (${table.kind} IN ('week', 'here')) AND (${table.groupId} IS NULL) = (${table.kind} = 'alone')`),
  inspirationFk: foreignKey({ columns: [table.profileId, table.inspirationId], foreignColumns: [inspirations.profileId, inspirations.id], name: 'brought_back_inspiration_fk' }).onDelete('cascade'),
  memberFk: foreignKey({ columns: [table.groupId, table.profileId], foreignColumns: [groupMembers.groupId, groupMembers.profileId], name: 'brought_back_member_fk' }).onDelete('cascade'),
  groupIdx: index('brought_back_group_idx').on(table.groupId, table.kind),
}));

/** A program's counts a month on, taken once after the question closed and never again. Counts of students, held back under five: no person, no id but the program's. */
export const programMonthOn = pgTable('program_month_on', {
  groupId: uuid('group_id').primaryKey().references(() => groups.id, { onDelete: 'cascade' }),
  counts: jsonb('counts').notNull(),
  publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
});
