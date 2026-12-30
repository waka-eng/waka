/**
 * TONIGHT'S LINE (goal `the-week-comes-home`, plan F1). One row for each
 * student and evening of the week that WAKA read, whether or not it found
 * something to say: silence is an answer, and the row is what makes it once
 * an evening. `body` is null when nothing was said.
 *
 * `trace` holds ids and codes, never words: the saves read, the rule's
 * version, who wrote it, and why an attempt was refused.
 *
 * Theirs only. It goes when they leave the cohort (cascade), and when a save
 * it quotes is deleted or leaves memory (migration 0121's trigger).
 */
import { sql } from 'drizzle-orm';
import { check, date, foreignKey, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { groupMembers, groups } from './schema-groups';

export interface TonightLineTrace { rule: string; writer: string; read: string[]; refused: string[] }

export const tonightLines = pgTable('tonight_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  profileId: uuid('profile_id').notNull(),
  /** The evening it was read, as a date where the cohort is. */
  evening: date('evening').notNull(),
  body: text('body'),
  /** The saves it rests on: the student's own. */
  inspirationIds: uuid('inspiration_ids').array().notNull().default([]),
  trace: jsonb('trace').$type<TonightLineTrace>().notNull(),
  /** The language it was written in (null on lines older than the column). */
  locale: text('locale'),
  writtenAt: timestamp('written_at', { withTimezone: true }).notNull().defaultNow(),
  verdict: text('verdict'),
  novelty: text('novelty'),
  answeredAt: timestamp('answered_at', { withTimezone: true }),
}, (table) => ({
  own: unique('tonight_lines_profile_id_id_unique').on(table.profileId, table.id),
  evening: unique('tonight_lines_member_evening').on(table.groupId, table.profileId, table.evening),
  verdictCheck: check('tonight_lines_verdict_check', sql`${table.verdict} IS NULL OR (${table.body} IS NOT NULL AND ${table.verdict} IN ('true', 'partly', 'not_true'))`),
  noveltyCheck: check('tonight_lines_novelty_check', sql`${table.novelty} IS NULL OR (${table.novelty} IN ('knew', 'new') AND ${table.verdict} IN ('true', 'partly'))`),
  memberFk: foreignKey({ columns: [table.groupId, table.profileId], foreignColumns: [groupMembers.groupId, groupMembers.profileId],
    name: 'tonight_lines_member_fk' }).onDelete('cascade'),
}));
