import { sql } from 'drizzle-orm';
import { bigint, check, foreignKey, index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { accounts } from './schema-accounts';
import { feedback } from './schema-feedback';
import { hunches } from './schema-hunches';
import { profiles } from './schema-profiles';
import { signals } from './schema-signals';
import { topOfMindEntries, topOfMinds } from './schema-top-of-mind';

export const lineReactionKinds = ['moved', 'me', 'try', 'think', 'no'] as const;

/**
 * What a person felt at a thought home says, by one press (founder,
 * 2026-12-29: "i want them to be able to react via emoji somehow"; the rules are in
 * `lib/line-reactions.ts`). A NAME, never the emoji: how it is drawn may change.
 *
 * EVERY THOUGHT HOME SHOWS (2026-12-30): a line of a reading, a pattern said in the first
 * line's place, or the early guess. Each row is of exactly one of the three.
 *
 * NOT ON THE ENTRY, because a write there moves the profile's generation revision and
 * throws away a reading being written. One a line, for the wording it was given to;
 * taken back, the row is gone. `feedback_id` is the answer a yes or a no filed, so that
 * taking it back takes that answer and no other, and a yes or a no whose answer is gone
 * is gone too.
 *
 * THEIRS ONLY, HELD BY THE DATABASE: whatever it is of must belong to the same
 * profile. The row goes with that, with the reading or with the person.
 */
export const lineReactions = pgTable('line_reactions', {
  id: uuid('id').primaryKey().defaultRandom(),
  profileId: uuid('profile_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  topOfMindId: uuid('top_of_mind_id'),
  entryId: uuid('entry_id'),
  signalId: uuid('signal_id'),
  hunchId: uuid('hunch_id'),
  /** The wording it was given to; a guess has only the one. */
  bodyRevision: bigint('body_revision', { mode: 'bigint' }).notNull(),
  kind: text('kind', { enum: lineReactionKinds }).notNull(),
  feedbackId: uuid('feedback_id').references(() => feedback.id, { onDelete: 'cascade' }),
  /** The days it stood first since, on any of their devices (`YYYY-MM-DD`, theirs). */
  days: text('days').array().notNull().default(sql`'{}'::text[]`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  onceALine: unique('line_reactions_entry_unique').on(table.entryId),
  onceAPattern: unique('line_reactions_signal_unique').on(table.signalId),
  onceAGuess: unique('line_reactions_hunch_unique').on(table.hunchId),
  ofOne: check('line_reactions_of_one_check', sql`num_nonnulls(${table.entryId}, ${table.signalId}, ${table.hunchId}) = 1 AND (${table.entryId} IS NULL) = (${table.topOfMindId} IS NULL)`),
  known: check('line_reactions_kind_check', sql`${table.kind} IN ('moved', 'me', 'try', 'think', 'no')`),
  few: check('line_reactions_days_check', sql`cardinality(${table.days}) <= 12`),
  personIdx: index('line_reactions_person_idx').on(table.profileId, table.createdAt.desc()),
  answerIdx: index('line_reactions_feedback_idx').on(table.feedbackId),
  readingFk: foreignKey({ columns: [table.profileId, table.topOfMindId], foreignColumns: [topOfMinds.profileId, topOfMinds.id],
    name: 'line_reactions_reading_fk' }).onDelete('cascade'),
  entryFk: foreignKey({ columns: [table.topOfMindId, table.entryId], foreignColumns: [topOfMindEntries.topOfMindId, topOfMindEntries.id],
    name: 'line_reactions_entry_fk' }).onDelete('cascade'),
  signalFk: foreignKey({ columns: [table.profileId, table.signalId], foreignColumns: [signals.profileId, signals.id],
    name: 'line_reactions_signal_fk' }).onDelete('cascade'),
  hunchFk: foreignKey({ columns: [table.profileId, table.hunchId], foreignColumns: [hunches.profileId, hunches.id],
    name: 'line_reactions_hunch_fk' }).onDelete('cascade'),
}));
export type LineReaction = typeof lineReactions.$inferSelect;

/** Presses accepted, account-wide across devices; the shape chats are limited by. */
export const accountReactionLimits = pgTable('account_reaction_limits', {
  accountId: uuid('account_id').primaryKey().references(() => accounts.id, { onDelete: 'cascade' }),
  minuteStartedAt: timestamp('minute_started_at', { withTimezone: true }).notNull().defaultNow(),
  minuteCount: integer('minute_count').notNull().default(0),
  hourStartedAt: timestamp('hour_started_at', { withTimezone: true }).notNull().defaultNow(),
  hourCount: integer('hour_count').notNull().default(0),
});
