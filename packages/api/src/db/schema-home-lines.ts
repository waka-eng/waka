import { sql } from 'drizzle-orm';
import { check, foreignKey, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { profiles } from './schema-profiles';
import { topOfMindEntries, topOfMinds, type TopOfMindEntryType } from './schema-top-of-mind';

/** What kind of line it is, in labels only (`lib/line-landing.ts`). */
export interface HomeLineShape {
  type: TopOfMindEntryType;
  /** What it leaves the person with: a question, a thought or an act. */
  move: 'question' | 'thought' | 'act';
  /** What it stands on: one save, or saves near or far apart in time. Null: not known. */
  ground: 'one' | 'near' | 'far' | null;
}
export interface HomeLineCandidate extends HomeLineShape {
  /** The scoring call's total; null for a line nothing scored. */
  score: number | null;
}

/**
 * ═══ WHICH LINE HOME CHOSE, AND WHAT CAME OF IT ═══════════════════════════
 * (docs/goals/after-the-reset.md, item 5; docs/what-lands.md)
 *
 * One row each time a newly written line took the lead of a person's own
 * reading. `candidates` are the lines that could have led, in the order used
 * today, so the first is what was said. `shadow_pick` is the place in that
 * list of the line the person's own past reactions would have put first.
 * NOTHING SHOWN READS THIS: it is how the two orders are compared.
 *
 * NO WORDS, AND NO SAVE IDS. The line itself is on its entry.
 *
 * `seen_at` and `opened_at` are the two reactions kept nowhere else: the
 * line was on screen, and it was opened to what it stands on. They are here
 * and not on the entry because a write to an entry moves the profile's
 * generation revision and would throw away a reading being written.
 *
 * THEIRS ONLY, HELD BY THE DATABASE: the entry must belong to a reading of
 * the same profile. The row goes with the entry, the reading or the person.
 */
export const homeLineChoices = pgTable('home_line_choices', {
  id: uuid('id').primaryKey().defaultRandom(),
  profileId: uuid('profile_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  topOfMindId: uuid('top_of_mind_id').notNull(),
  entryId: uuid('entry_id').notNull(),
  candidates: jsonb('candidates').$type<HomeLineCandidate[]>().notNull(),
  shadowPick: integer('shadow_pick').notNull(),
  /** The scoring rule `shadow_pick` was made by (`LANDING_RULE`). */
  rule: text('rule').notNull(),
  /** How many of the person's earlier lines had a reaction it could read. */
  reactionsRead: integer('reactions_read').notNull(),
  seenAt: timestamp('seen_at', { withTimezone: true }),
  openedAt: timestamp('opened_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  onceAnEntry: unique('home_line_choices_entry_unique').on(table.entryId),
  shape: check('home_line_choices_shape', sql`CASE WHEN jsonb_typeof(${table.candidates}) = 'array'
    THEN ${table.shadowPick} >= 0 AND ${table.shadowPick} < jsonb_array_length(${table.candidates}) ELSE false END AND ${table.reactionsRead} >= 0`),
  personIdx: index('home_line_choices_person_idx').on(table.profileId, table.createdAt.desc()),
  readingFk: foreignKey({ columns: [table.profileId, table.topOfMindId], foreignColumns: [topOfMinds.profileId, topOfMinds.id],
    name: 'home_line_choices_reading_fk' }).onDelete('cascade'),
  entryFk: foreignKey({ columns: [table.topOfMindId, table.entryId], foreignColumns: [topOfMindEntries.topOfMindId, topOfMindEntries.id],
    name: 'home_line_choices_entry_fk' }).onDelete('cascade'),
}));
export type HomeLineChoice = typeof homeLineChoices.$inferSelect;
