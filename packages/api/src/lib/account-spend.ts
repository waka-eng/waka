/**
 * Universal per-account monthly model spend ceiling (`account_model_spend`)
 * combined with cohort ceilings (`cohort-spend.ts`).
 *
 * Security review (2027-01-02): every account — cohort or not — is bounded by
 * `ACCOUNT_MONTHLY_MODEL_CEILING_USD` (US$10/month UTC). Saves are never
 * refused; queued AI work defers until rechecked and synchronous model calls
 * are refused unsent via `refuseAtModelCeiling()`.
 */
import { and, eq, sql } from 'drizzle-orm';

import { accountModelSpend, profiles } from '../db/index.js';
import { chargeCohortSpend, cohortSpendHold, spendMonth, type CohortSpendHold } from './cohort-spend.js';
import type { getDb } from './db.js';
import { ACCOUNT_MONTHLY_MODEL_CEILING_USD, ACCOUNT_SPEND_RECHECK_MS } from './model-budget.js';
import { together } from './together.js';

type Db = ReturnType<typeof getDb>;

const usdToMicros = (amount: number) => Math.round(amount * 1_000_000);

/** Null when this account is below its universal monthly USD ceiling. */
export async function accountSpendHold(db: Pick<Db, 'select'>, accountId: string, now: Date): Promise<CohortSpendHold | null> {
  const [row] = await db
    .select({ micros: accountModelSpend.micros })
    .from(accountModelSpend)
    .where(and(eq(accountModelSpend.accountId, accountId), eq(accountModelSpend.month, spendMonth(now))))
    .limit(1);
  if (Number(row?.micros ?? 0) >= usdToMicros(ACCOUNT_MONTHLY_MODEL_CEILING_USD)) {
    return { until: new Date(now.getTime() + ACCOUNT_SPEND_RECHECK_MS), accountIds: [accountId] };
  }
  return null;
}

/** Add metered model spend (`micros`, millionths of a US dollar) for an account. */
export async function chargeAccountSpend(db: Db, profileId: string, micros: number, now: Date): Promise<void> {
  if (micros <= 0) return;
  const [owner] = await db
    .select({ accountId: profiles.accountId })
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .limit(1);
  const accountId = owner?.accountId;
  if (!accountId) return;
  await db
    .insert(accountModelSpend)
    .values({ accountId, month: spendMonth(now), micros, updatedAt: now })
    .onConflictDoUpdate({
      target: [accountModelSpend.accountId, accountModelSpend.month],
      set: {
        micros: sql`${accountModelSpend.micros} + ${micros}`,
        updatedAt: now,
      },
    });
}

/** Enforces the stricter of the universal account ceiling ($10/mo) and any active cohort ceiling. */
export async function combinedSpendHold(db: Db, accountId: string, now: Date): Promise<CohortSpendHold | null> {
  const [accountHold, cohortHold] = await together(
    () => accountSpendHold(db, accountId, now),
    () => cohortSpendHold(db, accountId, now),
  );
  if (cohortHold && accountHold) {
    const ids = [...new Set([...cohortHold.accountIds, ...accountHold.accountIds])];
    return { until: cohortHold.until >= accountHold.until ? cohortHold.until : accountHold.until, accountIds: ids };
  }
  return cohortHold ?? accountHold;
}

/** Records metered spend on both the universal account ledger and (when applicable) the cohort ledger. */
export async function chargeModelSpend(db: Db, profileId: string, micros: number, now: Date): Promise<void> {
  if (micros <= 0) return;
  await Promise.all([
    chargeAccountSpend(db, profileId, micros, now),
    chargeCohortSpend(db, profileId, micros, now),
  ]);
}
