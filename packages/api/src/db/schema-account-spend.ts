/**
 * Universal monthly model spend ledger (`account_model_spend`) and durable
 * per-account action rate-limit table (`account_action_limits`).
 *
 * Security review (2027-01-02):
 * - Non-cohort accounts previously had no USD ceiling because
 *   `cohort_model_spend` is only charged while `WAKA_COHORTS=1` for cohort
 *   members. `account_model_spend` tracks calendar-month (UTC) USD micros for
 *   every account (`ON DELETE CASCADE`, no personal text or job/save IDs).
 * - `account_action_limits` provides atomic cross-container Postgres rate
 *   limiting for expensive per-account actions (e.g. principle declaration
 *   routing, manual top-of-mind refreshes, write bursts) without extra infra.
 */
import { sql } from 'drizzle-orm';
import { bigint, check, date, integer, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { accounts } from './schema-accounts.js';

export const accountModelSpend = pgTable(
  'account_model_spend',
  {
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    /** First day of the month, UTC (`YYYY-MM-01`). */
    month: date('month').notNull(),
    /** Millionths of a US dollar. */
    micros: bigint('micros', { mode: 'number' }).notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.accountId, table.month], name: 'account_model_spend_pk' }),
    check('account_model_spend_micros', sql`${table.micros} >= 0`),
  ],
);

export const accountActionLimits = pgTable(
  'account_action_limits',
  {
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    action: text('action').notNull(),
    windowStartedAt: timestamp('window_started_at', { withTimezone: true }).notNull().defaultNow(),
    windowCount: integer('window_count').notNull().default(0),
    dayStartedAt: timestamp('day_started_at', { withTimezone: true }).notNull().defaultNow(),
    dayCount: integer('day_count').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.accountId, table.action], name: 'account_action_limits_pk' }),
    check(
      'account_action_limits_counts',
      sql`${table.windowCount} >= 0 AND ${table.dayCount} >= 0 AND char_length(btrim(${table.action})) BETWEEN 1 AND 64`,
    ),
  ],
);
