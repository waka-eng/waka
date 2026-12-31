/**
 * Drizzle ORM schema — frozen daily Admin Analytics snapshots and Admin
 * directory read audit log.
 *
 * - `admin_analytics_snapshots`: one immutable, already-suppressed JSON
 *   snapshot per finished `Asia/Seoul` calendar day (`day`, `cohorts_on`),
 *   holding `journey`, `totals`, `sharedLists`, and `programs` (minus the
 *   viewing admin's `runs` flag). Freezing finished days stops reload-diffing
 *   across guest conversions, account deletions, and roster edits, while
 *   turning repeat `/admin` loads into a single primary-key lookup.
 * - `admin_directory_reads`: append-only audit record written whenever an
 *   allowlisted admin reads `/api/admin/users`. Records who read, which
 *   filter/cohort was queried, whether a search term was used (never the raw
 *   search text), and how many rows were returned.
 */
import { boolean, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { profiles } from './schema-profiles';

export const adminAnalyticsSnapshots = pgTable(
  'admin_analytics_snapshots',
  {
    /** Last finished Asia/Seoul date (`YYYY-MM-DD`, i.e. Seoul yesterday). */
    day: date('day', { mode: 'string' }).notNull(),
    /** Whether cohort sections (`sharedLists`, `programs`) were enabled. */
    cohortsOn: boolean('cohorts_on').notNull(),
    /** Suppressed section payloads (`journey`, `totals`, `sharedLists`, `programs`). */
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    computedAt: timestamp('computed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ name: 'admin_analytics_snapshots_pk', columns: [table.day, table.cohortsOn] }),
  }),
);

export type AdminAnalyticsSnapshot = typeof adminAnalyticsSnapshots.$inferSelect;

export const adminDirectoryReads = pgTable(
  'admin_directory_reads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorProfileId: uuid('actor_profile_id').references(() => profiles.id, { onDelete: 'set null' }),
    filter: text('filter').notNull(),
    cohortId: uuid('cohort_id'),
    hadQuery: boolean('had_query').notNull().default(false),
    resultCount: integer('result_count').notNull(),
    readAt: timestamp('read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    readAtIdx: index('admin_directory_reads_read_at_idx').on(table.readAt),
    actorIdx: index('admin_directory_reads_actor_idx').on(table.actorProfileId, table.readAt),
  }),
);

export type AdminDirectoryRead = typeof adminDirectoryReads.$inferSelect;
