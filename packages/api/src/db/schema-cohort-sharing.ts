/**
 * Drizzle ORM schema: what a student did with their own sharing (goal
 * `the-week-comes-home`, "What has to be true", assumption 2: people will
 * share what they want when they control who sees it).
 *
 *   `group_placement_events`  one row each time a save went into a cohort
 *                             and each time it came out, with the time, why
 *                             it came out, and the notice version the
 *                             student had said yes to. APPEND-ONLY: a
 *                             trigger refuses any change to a row. It holds
 *                             ids and times, never a word of the save.
 *   `who_else_first_shown`    the first time WAKA answered a student with
 *                             the name of a classmate who kept something
 *                             like theirs. One row per student per cohort:
 *                             the time only, not who was named.
 *   `group_tallies`           two counts per cohort with nobody in them and
 *                             no time: how often "Not now" was pressed on
 *                             the notice, and how many members erased their
 *                             account.
 *
 * WHO ACTED IS ALWAYS THE STUDENT. `acted_by_profile_id` must equal
 * `profile_id` (a check constraint): nobody places or takes out another
 * person's save, and the table cannot say otherwise.
 *
 * WHO THIS IS FOR. The student (their data export carries their rows) and the
 * counts in `cohort-baseline.ts --assumptions`. No classmate and no organizer
 * is served a row of it; `cohort-sharing-scope.test.ts` lists every file that
 * may name these tables. Erasing an account removes its rows (both person
 * columns cascade from `profiles`); `inspiration_id` is deliberately not a
 * foreign key, because the record that a save left has to outlive the save.
 */
import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { groups } from './schema-groups';
import { profiles } from './schema-profiles';

export const placementActValues = ['put_in', 'taken_out'] as const;
export type PlacementAct = (typeof placementActValues)[number];

/** Why a save came out: the student took this one out, left the cohort, or deleted the save. */
export const placementCauseValues = ['chosen', 'left', 'save_deleted'] as const;
export type PlacementCause = (typeof placementCauseValues)[number];

export const groupPlacementEvents = pgTable('group_placement_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  /** Whose save it is. */
  profileId: uuid('profile_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  /** Who did it: always the same person (the check below). */
  actedByProfileId: uuid('acted_by_profile_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  /** The save, by id only. Not a foreign key: the record outlives the save. */
  inspirationId: uuid('inspiration_id').notNull(),
  act: text('act').$type<PlacementAct>().notNull(),
  cause: text('cause').$type<PlacementCause>().notNull().default('chosen'),
  /** The notice the student had said yes to when they did this; null when none stood. */
  noticeVersion: text('notice_version'),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  self: check('group_placement_events_self_check', sql`${table.actedByProfileId} = ${table.profileId}`),
  actCheck: check('group_placement_events_act_check', sql`${table.act} IN ('put_in', 'taken_out')`),
  causeCheck: check('group_placement_events_cause_check', sql`${table.cause} IN ('chosen', 'left', 'save_deleted') AND (${table.act} = 'taken_out' OR ${table.cause} = 'chosen')`),
  groupProfileIdx: index('group_placement_events_group_profile_idx').on(table.groupId, table.profileId, table.at),
  profileIdx: index('group_placement_events_profile_idx').on(table.profileId),
}));

export type GroupPlacementEvent = typeof groupPlacementEvents.$inferSelect;

export const whoElseFirstShown = pgTable('who_else_first_shown', {
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  profileId: uuid('profile_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  shownAt: timestamp('shown_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ name: 'who_else_first_shown_pk', columns: [table.groupId, table.profileId] }),
  profileIdx: index('who_else_first_shown_profile_idx').on(table.profileId),
}));

export type WhoElseFirstShown = typeof whoElseFirstShown.$inferSelect;

export const groupTallyKindValues = ['declined', 'erased'] as const;
export type GroupTallyKind = (typeof groupTallyKindValues)[number];

export const groupTallies = pgTable('group_tallies', {
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<GroupTallyKind>().notNull(),
  count: integer('count').notNull().default(0),
}, (table) => ({
  pk: primaryKey({ name: 'group_tallies_pk', columns: [table.groupId, table.kind] }),
  kindCheck: check('group_tallies_kind_check', sql`${table.kind} IN ('declined', 'erased')`),
  countCheck: check('group_tallies_count_check', sql`${table.count} >= 0`),
}));

export type GroupTally = typeof groupTallies.$inferSelect;
