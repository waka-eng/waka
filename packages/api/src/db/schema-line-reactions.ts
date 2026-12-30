import { sql } from 'drizzle-orm';
import { bigint, check, foreignKey, index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { accounts } from './schema-accounts';
import { askedBefore } from './schema-asked-before';
import { feedback } from './schema-feedback';
import { hunches } from './schema-hunches';
import { inspirations } from './schema-inspirations';
import { principles } from './schema-principles';
import { profiles } from './schema-profiles';
import { saveReactions } from './schema-save-reactions';
import { signals } from './schema-signals';
import { tonightLines } from './schema-tonight-lines';
import { topOfMindEntries, topOfMinds } from './schema-top-of-mind';

export const lineReactionKinds = ['moved', 'me', 'try', 'think', 'no'] as const;

/**
 * What a person felt at a thought home says, by one press (founder,
 * 2026-12-29: "i want them to be able to react via emoji somehow"; the rules are in
 * `lib/line-reactions.ts`). A NAME, never the emoji: how it is drawn may change.
 *
 * EVERYTHING WAKA SAYS THERE (2026-12-30: "if something is not a top of mind, still ... let
 * them react to it"): a line of a reading, a pattern said in the first line's place, the
 * early guess, the thought after a save (`thought_id`, the save it was written after), a
 * memo of theirs brought up (`save_id`), a principle they hold, the answer to a question
 * from months ago (`asked_entry_id`, the question's), last night's line. Each row is of
 * exactly one of them.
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
  thoughtId: uuid('thought_id'),
  saveId: uuid('save_id'),
  principleId: uuid('principle_id'),
  askedEntryId: uuid('asked_entry_id'),
  nightId: uuid('night_id'),
  /** Where a principle stood when their no was acted on, once they had left it: taking the no
      back puts it there again. Null: nothing has acted on it. */
  stood: text('stood', { enum: ['held', 'aspirational'] }),
  /** The wording it was given to; what is not rewritten has only the one. */
  bodyRevision: bigint('body_revision', { mode: 'bigint' }).notNull(),
  kind: text('kind', { enum: lineReactionKinds }).notNull(),
  /** What the sentence did when it was given (`line-answers.ts`), which with `kind` is the word they pressed.
      Null: given while the same five were held out for everything. */
  saidTo: text('said_to', { enum: ['me', 'idea', 'todo', 'ask', 'memory', 'today', 'any'] }),
  feedbackId: uuid('feedback_id').references(() => feedback.id, { onDelete: 'cascade' }),
  /** The days it stood first since, on any of their devices (`YYYY-MM-DD`, theirs). */
  days: text('days').array().notNull().default(sql`'{}'::text[]`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  onceALine: unique('line_reactions_entry_unique').on(table.entryId),
  onceASignal: unique('line_reactions_signal_unique').on(table.signalId),
  onceAGuess: unique('line_reactions_hunch_unique').on(table.hunchId),
  onceAThought: unique('line_reactions_thought_unique').on(table.thoughtId),
  onceASave: unique('line_reactions_save_unique').on(table.saveId),
  onceAPrinciple: unique('line_reactions_principle_unique').on(table.principleId),
  onceAnAnswer: unique('line_reactions_asked_unique').on(table.askedEntryId),
  onceANight: unique('line_reactions_night_unique').on(table.nightId),
  stoodShape: check('line_reactions_stood_check', sql`${table.stood} IS NULL OR (${table.stood} IN ('held', 'aspirational') AND ${table.principleId} IS NOT NULL AND ${table.kind} = 'no')`),
  ofOne: check('line_reactions_of_one_check', sql`num_nonnulls(${table.entryId}, ${table.signalId}, ${table.hunchId}, ${table.thoughtId}, ${table.saveId}, ${table.principleId}, ${table.askedEntryId}, ${table.nightId}) = 1 AND (${table.entryId} IS NULL) = (${table.topOfMindId} IS NULL)`),
  known: check('line_reactions_kind_check', sql`${table.kind} IN ('moved', 'me', 'try', 'think', 'no')`),
  saidToKnown: check('line_reactions_said_to_check', sql`${table.saidTo} IS NULL OR ${table.saidTo} IN ('me', 'idea', 'todo', 'ask', 'memory', 'today', 'any')`),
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
  thoughtFk: foreignKey({ columns: [table.profileId, table.thoughtId], foreignColumns: [saveReactions.profileId, saveReactions.inspirationId],
    name: 'line_reactions_thought_fk' }).onDelete('cascade'),
  saveFk: foreignKey({ columns: [table.profileId, table.saveId], foreignColumns: [inspirations.profileId, inspirations.id],
    name: 'line_reactions_save_fk' }).onDelete('cascade'),
  principleFk: foreignKey({ columns: [table.profileId, table.principleId], foreignColumns: [principles.profileId, principles.id],
    name: 'line_reactions_principle_fk' }).onDelete('cascade'),
  askedFk: foreignKey({ columns: [table.profileId, table.askedEntryId], foreignColumns: [askedBefore.profileId, askedBefore.entryId],
    name: 'line_reactions_asked_fk' }).onDelete('cascade'),
  nightFk: foreignKey({ columns: [table.profileId, table.nightId], foreignColumns: [tonightLines.profileId, tonightLines.id],
    name: 'line_reactions_night_fk' }).onDelete('cascade'),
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
