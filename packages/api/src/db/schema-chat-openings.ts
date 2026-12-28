import { sql } from 'drizzle-orm';
import { check, foreignKey, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { inspirations } from './schema-inspirations';
import { profiles } from './schema-profiles';

/** `grounds`: every save the answers were written from, as it read then. One changed or gone, and no answer here is used. */
export interface ReadyAnswers {
  grounds: Array<{ id: string; hash: string }>;
  rows: Array<{ ask: string; answer: string; citations: Array<{ inspirationId: string; quote: string }> }>;
}
/**
 * ═══ WHAT THE PERSON MIGHT ASK NEXT UNDER A LINE, WRITTEN AHEAD (2026-12-28) ═
 *
 * Founder: "not expect me to do this from the very beginning"; of the wait,
 * "체팅 경험 너무 느리고". One row per line of the reading. The line itself is
 * what a chat on it opens with; `asks` are the two or three questions the
 * PERSON might ask next, the first of which is also the words of the act
 * under the line on home. Home and the chat read the same row, so a press
 * waits for nothing.
 *
 * `subject_hash` is the line's words (`openingSubjectHash`), because a line
 * gets a new id with every version of the reading.
 *
 * A ROW GOES WITH ITS SAVES: both are foreign keys that cascade, and one left
 * out of memory hides the row at the next read.
 */
export const chatOpenings = pgTable('chat_openings', {
  id: uuid('id').primaryKey().defaultRandom(),
  profileId: uuid('profile_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  subjectHash: text('subject_hash').notNull(),
  line: text('line').notNull(),
  asks: jsonb('asks').$type<string[]>().notNull(),
  /** What WAKA says when one of `asks` is pressed, written with them (0138); null: written before that. */
  answers: jsonb('answers').$type<ReadyAnswers>(),
  inspirationId: uuid('inspiration_id').notNull(),
  otherInspirationId: uuid('other_inspiration_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  subjectUnique: unique('chat_openings_subject_unique').on(table.profileId, table.subjectHash),
  inspirationFk: foreignKey({ columns: [table.profileId, table.inspirationId], foreignColumns: [inspirations.profileId, inspirations.id],
    name: 'chat_openings_inspiration_fk' }).onDelete('cascade'),
  otherFk: foreignKey({ columns: [table.profileId, table.otherInspirationId], foreignColumns: [inspirations.profileId, inspirations.id],
    name: 'chat_openings_other_fk' }).onDelete('cascade'),
  shape: check('chat_openings_shape', sql`length(trim(${table.line})) > 0 AND length(${table.line}) <= 4000 AND jsonb_typeof(${table.asks}) = 'array'`),
}));
export type ChatOpening = typeof chatOpenings.$inferSelect;
