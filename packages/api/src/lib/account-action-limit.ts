/**
 * Atomic cross-container Postgres rate limiter for expensive per-account actions.
 *
 * Security review (2027-01-02): enforces both a short window (`windowSeconds`,
 * `maxInWindow`) and a 24-hour ceiling (`maxPerDay`) in a single atomic
 * upsert, matching `lib/recall-budget.ts`.
 */
import { sql } from 'drizzle-orm';

import type { getDb } from './db.js';

export interface AccountActionQuota {
  windowSeconds: number;
  maxInWindow: number;
  maxPerDay: number;
}

export type AccountActionVerdict =
  | { allowed: true; retryAfter: 0 }
  | { allowed: false; retryAfter: number };

export const PRINCIPLE_DECLARATION_QUOTA: AccountActionQuota = {
  windowSeconds: 3600,
  maxInWindow: 10,
  maxPerDay: 30,
};

export const TOP_OF_MIND_REFRESH_QUOTA: AccountActionQuota = {
  windowSeconds: 1800,
  maxInWindow: 2,
  maxPerDay: 4,
};

export const INSPIRATION_WRITE_QUOTA: AccountActionQuota = {
  windowSeconds: 3600,
  maxInWindow: 120,
  maxPerDay: 500,
};

export const REFLECTION_WRITE_QUOTA: AccountActionQuota = {
  windowSeconds: 3600,
  maxInWindow: 60,
  maxPerDay: 250,
};

export const COHORT_JOIN_QUOTA: AccountActionQuota = {
  windowSeconds: 3600,
  maxInWindow: 20,
  maxPerDay: 60,
};

export const COHORT_DECLINE_QUOTA: AccountActionQuota = {
  windowSeconds: 3600,
  maxInWindow: 20,
  maxPerDay: 60,
};

export const PUSH_DEVICE_WRITE_QUOTA: AccountActionQuota = {
  windowSeconds: 3600,
  maxInWindow: 30,
  maxPerDay: 100,
};

export async function reserveAccountAction(
  db: Pick<ReturnType<typeof getDb>, 'execute'>,
  accountId: string,
  action: string,
  quota: AccountActionQuota,
): Promise<AccountActionVerdict> {
  const rows = await db.execute(sql`
    INSERT INTO account_action_limits AS a
      (account_id, action, window_started_at, window_count, day_started_at, day_count)
    VALUES (${accountId}::uuid, ${action}, clock_timestamp(), 1, clock_timestamp(), 1)
    ON CONFLICT (account_id, action) DO UPDATE SET
      window_started_at = CASE
        WHEN a.window_started_at <= clock_timestamp() - make_interval(secs => ${quota.windowSeconds})
        THEN clock_timestamp()
        ELSE a.window_started_at
      END,
      window_count = CASE
        WHEN a.window_started_at <= clock_timestamp() - make_interval(secs => ${quota.windowSeconds})
        THEN 1
        ELSE a.window_count + 1
      END,
      day_started_at = CASE
        WHEN a.day_started_at <= clock_timestamp() - interval '24 hours'
        THEN clock_timestamp()
        ELSE a.day_started_at
      END,
      day_count = CASE
        WHEN a.day_started_at <= clock_timestamp() - interval '24 hours'
        THEN 1
        ELSE a.day_count + 1
      END
    WHERE (a.window_started_at <= clock_timestamp() - make_interval(secs => ${quota.windowSeconds}) OR a.window_count < ${quota.maxInWindow})
      AND (a.day_started_at <= clock_timestamp() - interval '24 hours' OR a.day_count < ${quota.maxPerDay})
    RETURNING account_id
  `);

  if (rows.length > 0) {
    return { allowed: true, retryAfter: 0 };
  }

  const [blocked] = await db.execute<{ seconds: number }>(sql`
    SELECT greatest(1, ceil(greatest(
      CASE
        WHEN window_count >= ${quota.maxInWindow}
        THEN extract(epoch FROM window_started_at + make_interval(secs => ${quota.windowSeconds}) - clock_timestamp())
        ELSE 0
      END,
      CASE
        WHEN day_count >= ${quota.maxPerDay}
        THEN extract(epoch FROM day_started_at + interval '24 hours' - clock_timestamp())
        ELSE 0
      END
    )))::int AS seconds
    FROM account_action_limits
    WHERE account_id = ${accountId}::uuid AND action = ${action}
  `);

  return { allowed: false, retryAfter: blocked?.seconds ?? quota.windowSeconds };
}
