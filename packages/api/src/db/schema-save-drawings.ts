import { sql } from 'drizzle-orm';
import { check, foreignKey, index, jsonb, pgTable, primaryKey, text, timestamp, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { conversationMessages } from './schema-conversations';
import { inspirations } from './schema-inspirations';

/* NOTHING IS DRAWN ANY MORE (founder, 2026-12-29: "too many things dont generate a good
   image to view sinpirations so lets just remove that functionality"). No code writes
   these two tables now. What was drawn stays: in the person's export, in erasure, and
   under the triggers below; a chat begun on a drawing's sentence still reads it. */

/** One thing in a drawing that is something of theirs, with its words as shown when it was drawn. */
export interface StoredDrawingSource { thing: string; kind: 'inspiration' | 'line' | 'principle'; id: string; words: string; /** A line only: the inspirations it was written from. */ under?: string[] }

/** What is kept of a drawing, whatever it was drawn of. */
const drawingColumns = () => ({
  outcome: text('outcome').$type<'drawn' | 'none' | 'refused'>().notNull(),
  spec: jsonb('spec').$type<Record<string, unknown>>(),
  sentence: text('sentence'),
  question: text('question'),
  sources: jsonb('sources').$type<StoredDrawingSource[]>().notNull().default([]),
  shows: uuid('shows').array().notNull().default([]),
  showsPrinciples: uuid('shows_principles').array().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** When this person first saw it drawn. Null: it still draws itself once. */
  seenAt: timestamp('seen_at', { withTimezone: true }),
});
const drawingShape = (table: { outcome: AnyPgColumn; spec: AnyPgColumn; sentence: AnyPgColumn; question: AnyPgColumn; sources: AnyPgColumn }) => sql`(${table.outcome} = 'drawn' AND ${table.spec} IS NOT NULL AND jsonb_typeof(${table.spec}) = 'object' AND char_length(${table.sentence}) BETWEEN 1 AND 160 AND char_length(${table.question}) BETWEEN 1 AND 160)
    OR (${table.outcome} IN ('none', 'refused') AND ${table.spec} IS NULL AND ${table.sentence} IS NULL AND ${table.question} IS NULL AND ${table.sources} = '[]'::jsonb)`;

/**
 * ═══ WHAT WAKA DREW OF AN OPENED INSPIRATION (founder, 2026-12-28) ═══
 *
 * "visualize that inspiration in a way I can like understand it further",
 * "that same visual should also like bring in things they saved before, their
 * current top of mind principle". One row per inspiration, written once when
 * it is first opened. `spec` is words and relations only,
 * never a drawing: the device drew it.
 *
 * `outcome` is kept when there is nothing to draw ('none') or nothing that
 * passed ('refused'), with no words in the row, so opening it again never
 * pays again.
 *
 * A DRAWING GOES WITH WHAT IT SHOWS. Triggers delete the row when its own
 * inspiration, or one it shows, is changed, deleted or leaves memory, or when
 * a principle it shows is rewritten, disputed or deleted; opening it then
 * draws it again. A top-of-mind line changes often, so its words are kept as
 * they were shown and the read decides whether it can still be opened, or, once
 * the person refused it or what it was written from is gone, shown at all.
 */
export const saveDrawings = pgTable('save_drawings', {
  profileId: uuid('profile_id').notNull(),
  inspirationId: uuid('inspiration_id').notNull(),
  ...drawingColumns(),
}, (table) => ({
  pk: primaryKey({ name: 'save_drawings_pkey', columns: [table.profileId, table.inspirationId] }),
  inspirationFk: foreignKey({ columns: [table.profileId, table.inspirationId], foreignColumns: [inspirations.profileId, inspirations.id],
    name: 'save_drawings_inspiration_fk' }).onDelete('cascade'),
  showsIdx: index('save_drawings_shows_idx').using('gin', table.shows),
  shape: check('save_drawings_shape', drawingShape(table)),
  bounded: check('save_drawings_bounded', sql`cardinality(${table.shows}) <= 3 AND cardinality(${table.showsPrinciples}) <= 3`),
}));

/**
 * ═══ A WAKA REPLY, SEEN AS A PICTURE (founder, 2026-12-28; migration 0144) ═══
 *
 * The same drawing, of a thought in a chat: one row per reply, written only
 * when the person asked to see that reply as a picture. Its own table and not
 * a nullable column on the one above, because what it goes with is different:
 * the reply (so deleting the chat takes it) rather than one inspiration.
 *
 * `shows` holds EVERY inspiration the writer was given, shown or not: an idea
 * in the picture may come from any of them. The triggers of migration 0143
 * delete these rows on the same changes.
 */
export const conversationDrawings = pgTable('conversation_drawings', {
  profileId: uuid('profile_id').notNull(),
  conversationId: uuid('conversation_id').notNull(),
  messageId: uuid('message_id').notNull(),
  ...drawingColumns(),
}, (table) => ({
  pk: primaryKey({ name: 'conversation_drawings_pkey', columns: [table.profileId, table.conversationId, table.messageId] }),
  messageFk: foreignKey({ columns: [table.profileId, table.conversationId, table.messageId], foreignColumns: [conversationMessages.profileId, conversationMessages.conversationId, conversationMessages.id],
    name: 'conversation_drawings_message_fk' }).onDelete('cascade'),
  showsIdx: index('conversation_drawings_shows_idx').using('gin', table.shows),
  shape: check('conversation_drawings_shape', drawingShape(table)),
  bounded: check('conversation_drawings_bounded', sql`cardinality(${table.shows}) <= 6 AND cardinality(${table.showsPrinciples}) <= 3`),
}));
