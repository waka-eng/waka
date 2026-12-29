import { sql } from 'drizzle-orm';
import { boolean, check, date, foreignKey, index, pgTable, primaryKey, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { attachments } from './schema-attachments';
import { inspirations } from './schema-inspirations';
import { profiles } from './schema-profiles';

/**
 * ═══ A REPORT ABOUT SOMEBODY (migration 0158, docs/goals/a-report-about-me.md) ═══
 *
 * One a season, made when they ask for it. Its pages are not stored as pages:
 * each line is a row that rests on the inspiration it was cut from, and a page
 * stands while the lines that hold it up do.
 *
 * WHAT IT RESTS ON TAKES IT. The database deletes a line with its inspiration,
 * and a trigger deletes it when that inspiration is changed or left out of
 * memory, so nothing they took away stays on a page or in this table.
 *
 * THEIRS ONLY, HELD BY THE DATABASE: a line, a photo and a refusal can only
 * name an inspiration or a picture of the same profile.
 */
export const reports = pgTable('reports', {
  profileId: uuid('profile_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  /** The first day of the season it is about, as their part of the world counts it. */
  season: date('season', { mode: 'string' }).notNull(),
  /** What it was made from (a hash). The same again is the same report, and nothing is written. */
  madeFrom: text('made_from').notNull(),
  /** Whether WAKA worded anything on it (`WAKA_REPORT_WRITER`), or all of it is theirs. */
  worded: boolean('worded').notNull().default(false),
  madeAt: timestamp('made_at', { withTimezone: true }).notNull().defaultNow(),
}, table => ({ pk: primaryKey({ name: 'reports_pkey', columns: [table.profileId, table.season] }) }));

export const reportLines = pgTable('report_lines', {
  profileId: uuid('profile_id').notNull(),
  season: date('season', { mode: 'string' }).notNull(),
  /** Which page, in the order they are turned. */
  place: smallint('place').notNull(),
  kind: text('kind').notNull(),
  /** Where on it. `spare0`… on the first page are titles that were not used. */
  slot: text('slot').notNull(),
  /** Cut from the inspiration, or a title of WAKA's that rests on two. */
  words: text('words').notNull(),
  /** What the person put on the page instead: a slip put right. The inspiration is not changed. */
  shown: text('shown'),
  /** They chose this title themselves, so a new report keeps it. */
  chosen: boolean('chosen').notNull().default(false),
  inspirationId: uuid('inspiration_id').notNull(),
  alsoId: uuid('also_id'),
}, table => ({
  pk: primaryKey({ name: 'report_lines_pkey', columns: [table.profileId, table.season, table.place, table.slot] }),
  reportFk: foreignKey({ columns: [table.profileId, table.season], foreignColumns: [reports.profileId, reports.season], name: 'report_lines_report_fk' }).onDelete('cascade'),
  inspirationFk: foreignKey({ columns: [table.profileId, table.inspirationId], foreignColumns: [inspirations.profileId, inspirations.id], name: 'report_lines_inspiration_fk' }).onDelete('cascade'),
  alsoFk: foreignKey({ columns: [table.profileId, table.alsoId], foreignColumns: [inspirations.profileId, inspirations.id], name: 'report_lines_also_fk' }).onDelete('cascade'),
  inspirationIdx: index('report_lines_inspiration_idx').on(table.profileId, table.inspirationId),
  alsoIdx: index('report_lines_also_idx').on(table.profileId, table.alsoId),
  shape: check('report_lines_shape', sql`${table.kind} IN ('poster', 'work', 'turn', 'want', 'pair') AND ${table.place} BETWEEN 0 AND 11
    AND char_length(${table.words}) BETWEEN 1 AND 240 AND (${table.shown} IS NULL OR char_length(${table.shown}) BETWEEN 1 AND 240)`),
}));

/** The photo on a page. No row: no photo. */
export const reportPhotos = pgTable('report_photos', {
  profileId: uuid('profile_id').notNull(),
  season: date('season', { mode: 'string' }).notNull(),
  place: smallint('place').notNull(),
  attachmentId: uuid('attachment_id').notNull(),
}, table => ({
  pk: primaryKey({ name: 'report_photos_pkey', columns: [table.profileId, table.season, table.place] }),
  reportFk: foreignKey({ columns: [table.profileId, table.season], foreignColumns: [reports.profileId, reports.season], name: 'report_photos_report_fk' }).onDelete('cascade'),
  /* Whose picture it is, a trigger asks (`report_photo_is_theirs`, 0158): a key on both would need a new
     index on `attachments`, and building it stops every read and write of a file meanwhile. */
  attachmentFk: foreignKey({ columns: [table.attachmentId], foreignColumns: [attachments.id], name: 'report_photos_attachment_fk' }).onDelete('cascade'),
  attachmentIdx: index('report_photos_attachment_idx').on(table.attachmentId),
}));

/** Words they took off a report. They are on no later one, for as long as the inspiration they came from is there. */
export const reportRefusals = pgTable('report_refusals', {
  profileId: uuid('profile_id').notNull(),
  inspirationId: uuid('inspiration_id').notNull(),
  words: text('words').notNull(),
  refusedAt: timestamp('refused_at', { withTimezone: true }).notNull().defaultNow(),
}, table => ({
  pk: primaryKey({ name: 'report_refusals_pkey', columns: [table.profileId, table.inspirationId, table.words] }),
  inspirationFk: foreignKey({ columns: [table.profileId, table.inspirationId], foreignColumns: [inspirations.profileId, inspirations.id], name: 'report_refusals_inspiration_fk' }).onDelete('cascade'),
  shape: check('report_refusals_shape', sql`char_length(${table.words}) BETWEEN 1 AND 240`),
}));
