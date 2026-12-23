/**
 * THE MOMENT'S NOTE (goal `the-week-comes-home`, task E2).
 *
 * A student types through a talk in one running note. The note is theirs
 * alone and is never material: it enters no signal derivation, no embedding
 * for matching and no model prompt. Only a MARK makes a save, and the save is
 * an ordinary inspiration with an origin row pointing back at the lines it
 * came from. Composite keys keep a note and its marks inside one profile.
 */
import { foreignKey, index, integer, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { groupMoments } from './schema-cohorts';
import { inspirations } from './schema-inspirations';
import { profiles } from './schema-profiles';

export const notes = pgTable('notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  profileId: uuid('profile_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  /** The moment it was written in; null for a note outside any moment. */
  groupMomentId: uuid('group_moment_id').references(() => groupMoments.id, { onDelete: 'set null' }),
  text: text('text').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  profileIdUnique: unique('notes_profile_id_unique').on(table.profileId, table.id),
  profileMomentUnique: unique('notes_profile_moment_unique').on(table.profileId, table.groupMomentId),
  profileIdx: index('notes_profile_idx').on(table.profileId, table.updatedAt),
}));

export type Note = typeof notes.$inferSelect;

export const inspirationNoteOrigins = pgTable('inspiration_note_origins', {
  profileId: uuid('profile_id').notNull(),
  inspirationId: uuid('inspiration_id').notNull(),
  noteId: uuid('note_id').notNull(),
  markedAt: timestamp('marked_at', { withTimezone: true }).notNull().defaultNow(),
  /** Zero-based line numbers in the note when marked, inclusive. */
  lineStart: integer('line_start').notNull(),
  lineEnd: integer('line_end').notNull(),
  /** The speaker's words a classmate quoted, when the line holds a quote. */
  quote: text('quote'),
  quoteKo: text('quote_ko'),
  /** The phone's own id for the mark, so a mark sent again from a queue
      makes one save, never two. */
  clientMarkId: uuid('client_mark_id'),
}, (table) => ({
  clientMarkUnique: unique('inspiration_note_origins_client_mark_unique').on(table.profileId, table.clientMarkId),
  pk: primaryKey({ name: 'inspiration_note_origins_pk', columns: [table.inspirationId] }),
  inspirationFk: foreignKey({ columns: [table.profileId, table.inspirationId], foreignColumns: [inspirations.profileId, inspirations.id],
    name: 'inspiration_note_origins_inspiration_fk' }).onDelete('cascade'),
  noteFk: foreignKey({ columns: [table.profileId, table.noteId], foreignColumns: [notes.profileId, notes.id],
    name: 'inspiration_note_origins_note_fk' }).onDelete('cascade'),
  noteIdx: index('inspiration_note_origins_note_idx').on(table.noteId),
}));

export type InspirationNoteOrigin = typeof inspirationNoteOrigins.$inferSelect;
