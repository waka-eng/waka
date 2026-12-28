import { sql } from 'drizzle-orm';
import { bigint, check, foreignKey, index, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { topOfMindEntries, topOfMinds } from './schema-top-of-mind';
import { inspirations } from './schema-inspirations';

/**
 * ═══ A QUESTION WAKA ASKED, AND WHAT ANSWERED IT LATER (migration 0148) ═══
 *
 * One row per question of their reading that was really on their screen
 * (`shown_at`), written by the page while `WAKA_ASKED_BEFORE=1` and never
 * otherwise. Months later one of their inspirations may answer it: then the
 * words that answer (`span`), what WAKA says of it (`sentence`) and one next
 * question, if a good one was written, stand on the same row. Said once.
 *
 * `tried` holds the inspirations already checked against this question, so a
 * pair is never paid for twice. It is not a count and nothing shows it.
 *
 * WHAT IT RESTS ON TAKES IT. The question's entry, its reading or the person
 * going deletes the row. Triggers empty the answer when its inspiration is
 * changed, left out of memory or deleted. A question refused later is left
 * unsaid by the read (`lib/asked-before.ts`), as every reader of a line does.
 *
 * THEIRS ONLY, HELD BY THE DATABASE: the entry's reading and the inspiration
 * must both belong to the same profile as the row.
 */
export const askedBefore = pgTable('asked_before', {
  profileId: uuid('profile_id').notNull(),
  entryId: uuid('entry_id').notNull(),
  topOfMindId: uuid('top_of_mind_id').notNull(),
  /** The wording that was on screen (`top_of_mind_entries.body_revision`). */
  bodyRevision: bigint('body_revision', { mode: 'bigint' }).notNull(),
  shownAt: timestamp('shown_at', { withTimezone: true }).notNull().defaultNow(),
  tried: uuid('tried').array().notNull().default([]),
  inspirationId: uuid('inspiration_id'),
  span: text('span'),
  sentence: text('sentence'),
  nextQuestion: text('next_question'),
  answeredAt: timestamp('answered_at', { withTimezone: true }),
  /** When home first said it. Past the day it is never said again. */
  saidAt: timestamp('said_at', { withTimezone: true }),
  /** Their own words, when they said the sentence was not quite it. */
  closer: text('closer'),
  closerAt: timestamp('closer_at', { withTimezone: true }),
}, (table) => ({
  pk: primaryKey({ name: 'asked_before_pkey', columns: [table.profileId, table.entryId] }),
  readingFk: foreignKey({ columns: [table.profileId, table.topOfMindId], foreignColumns: [topOfMinds.profileId, topOfMinds.id],
    name: 'asked_before_reading_fk' }).onDelete('cascade'),
  entryFk: foreignKey({ columns: [table.topOfMindId, table.entryId], foreignColumns: [topOfMindEntries.topOfMindId, topOfMindEntries.id],
    name: 'asked_before_entry_fk' }).onDelete('cascade'),
  inspirationFk: foreignKey({ columns: [table.profileId, table.inspirationId], foreignColumns: [inspirations.profileId, inspirations.id],
    name: 'asked_before_inspiration_fk' }).onDelete('cascade'),
  inspirationIdx: index('asked_before_inspiration_idx').on(table.profileId, table.inspirationId),
  shape: check('asked_before_shape', sql`CASE WHEN ${table.inspirationId} IS NULL
    THEN ${table.span} IS NULL AND ${table.sentence} IS NULL AND ${table.nextQuestion} IS NULL AND ${table.answeredAt} IS NULL AND ${table.closer} IS NULL AND ${table.closerAt} IS NULL
    ELSE coalesce(char_length(${table.span}) BETWEEN 1 AND 240 AND char_length(${table.sentence}) BETWEEN 1 AND 200, false) AND ${table.answeredAt} IS NOT NULL
      AND (${table.nextQuestion} IS NULL OR char_length(${table.nextQuestion}) BETWEEN 1 AND 200)
      AND (${table.closer} IS NULL) = (${table.closerAt} IS NULL) AND (${table.closer} IS NULL OR char_length(${table.closer}) BETWEEN 1 AND 1000) END`),
  bounded: check('asked_before_bounded', sql`cardinality(${table.tried}) <= 24`),
}));
