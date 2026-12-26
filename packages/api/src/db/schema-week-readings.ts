/**
 * THE WEEK'S READING (goal `the-week-comes-home`, plan F2; audit 2026-12-23
 * finding 4). One sentence about a student, written from the saves they
 * kept during the cohort's week, read from the saves' own material, never
 * from signals (which rarely reach active: `docs/goals/signals-that-gather.md`).
 * Shown with the saves it rests on; answered True / Partly / Not true and,
 * after True or Partly, I knew this / I hadn't seen this. One answer per
 * reading, on the server, so a second device does not count twice.
 *
 * Goes with the seat: leaving the cohort or erasing the account removes it.
 */
import { sql } from 'drizzle-orm';
import { check, foreignKey, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { groupMembers, groups } from './schema-groups';

export const weekReadings = pgTable('week_readings', {
  id: uuid('id').primaryKey().defaultRandom(),
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  profileId: uuid('profile_id').notNull(),
  body: text('body').notNull(),
  /** The saves it rests on: the student's own. */
  inspirationIds: uuid('inspiration_ids').array().notNull(),
  /** How many of the week's saves the writer read. */
  savesRead: integer('saves_read').notNull(),
  /** The language it was written in (null on readings older than the column). */
  locale: text('locale'),
  writtenAt: timestamp('written_at', { withTimezone: true }).notNull().defaultNow(),
  verdict: text('verdict'),
  novelty: text('novelty'),
  answeredAt: timestamp('answered_at', { withTimezone: true }),
}, (table) => ({
  verdictCheck: check('week_readings_verdict_check', sql`${table.verdict} IS NULL OR ${table.verdict} IN ('true', 'partly', 'not_true')`),
  noveltyCheck: check('week_readings_novelty_check', sql`${table.novelty} IS NULL OR (${table.novelty} IN ('knew', 'new') AND ${table.verdict} IN ('true', 'partly'))`),
  memberFk: foreignKey({ columns: [table.groupId, table.profileId], foreignColumns: [groupMembers.groupId, groupMembers.profileId],
    name: 'week_readings_member_fk' }).onDelete('cascade'),
  latestIdx: index('week_readings_member_idx').on(table.groupId, table.profileId, table.writtenAt),
}));

export type WeekReading = typeof weekReadings.$inferSelect;
