/**
 * What a cohort's members have cost the shared model key, by calendar month
 * (goal `the-week-comes-home`, task H2). One row per cohort, account and
 * month; the queue's drain adds to it after each job.
 *
 * Money already spent is not refunded by leaving: erasing an account clears
 * `account_id` and keeps the amount, so the cohort's total stays true and the
 * row names nobody. No text, job or save id is kept here.
 */
import { sql } from 'drizzle-orm';
import { bigint, check, date, pgTable, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { accounts } from './schema-accounts';
import { groups } from './schema-groups';

export const cohortModelSpend = pgTable('cohort_model_spend', {
  id: uuid('id').primaryKey().defaultRandom(),
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
  /** First day of the month, UTC. */
  month: date('month').notNull(),
  /** Millionths of a US dollar. */
  micros: bigint('micros', { mode: 'number' }).notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  groupMonthAccount: unique('cohort_model_spend_group_month_account').on(table.groupId, table.month, table.accountId),
  micros: check('cohort_model_spend_micros', sql`${table.micros} >= 0`),
}));
