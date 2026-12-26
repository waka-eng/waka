/**
 * A cohort's monthly model ceilings (goal `the-week-comes-home`, task H2,
 * ruling 4): one per account, one for the whole cohort.
 *
 * A CEILING NEVER REFUSES A SAVE. Nothing on the save path reads this file.
 * The queue's drain asks {@link cohortSpendHold} before it starts a job, and
 * at the ceiling the job waits: the save is kept, and only what WAKA would
 * have said about it is late.
 *
 * With `WAKA_COHORTS` off neither function touches the database.
 */
import { and, desc, eq, sql } from 'drizzle-orm';

import { cohortModelSpend, groupMembers, groups, profiles } from '../db/index.js';
import { cohortsAvailable } from './cohorts.js';
import type { getDb } from './db.js';
import { COHORT_MODEL_CEILING_USD, COHORT_SPEND_RECHECK_MS } from './model-budget.js';
import { recordOperationalFault } from './operational-fault.js';

type Db = ReturnType<typeof getDb>;

const usd = (amount: number) => amount * 1_000_000;

export function spendMonth(now: Date): string {
  return `${now.toISOString().slice(0, 7)}-01`;
}

/** The cohort an account's work is charged to: the one it joined last. */
async function cohortOf(db: Pick<Db, 'select'>, accountId: string): Promise<string | null> {
  const [seat] = await db.select({ groupId: groupMembers.groupId }).from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .innerJoin(profiles, eq(profiles.id, groupMembers.profileId))
    .where(and(eq(profiles.accountId, accountId), eq(groups.kind, 'cohort')))
    .orderBy(desc(groupMembers.createdAt), desc(groupMembers.id)).limit(1);
  return seat?.groupId ?? null;
}

async function spentThisMonth(db: Pick<Db, 'select'>, groupId: string, accountId: string, now: Date) {
  const [row] = await db.select({
    cohort: sql<string>`coalesce(sum(${cohortModelSpend.micros}), 0)`,
    account: sql<string>`coalesce(sum(${cohortModelSpend.micros}) FILTER (WHERE ${cohortModelSpend.accountId} = ${accountId}::uuid), 0)`,
  }).from(cohortModelSpend).where(and(eq(cohortModelSpend.groupId, groupId), eq(cohortModelSpend.month, spendMonth(now))));
  return { cohort: Number(row?.cohort ?? 0), account: Number(row?.account ?? 0) };
}

export interface CohortSpendHold {
  until: Date;
  /** Whose waiting work moves: one account, or everyone in the cohort. */
  accountIds: string[];
}

/** Null when this account's work may start now. */
export async function cohortSpendHold(db: Db, accountId: string, now: Date): Promise<CohortSpendHold | null> {
  if (!cohortsAvailable()) return null;
  const groupId = await cohortOf(db, accountId);
  if (!groupId) return null;
  const spent = await spentThisMonth(db, groupId, accountId, now);
  /* Looked at again within the hour, so a raised ceiling or a new month is
     noticed without anyone moving rows by hand. */
  const until = new Date(now.getTime() + COHORT_SPEND_RECHECK_MS);
  if (spent.cohort >= usd(COHORT_MODEL_CEILING_USD.cohort)) {
    const seats = await db.selectDistinct({ accountId: profiles.accountId }).from(groupMembers)
      .innerJoin(profiles, eq(profiles.id, groupMembers.profileId)).where(eq(groupMembers.groupId, groupId));
    return { until, accountIds: seats.flatMap((seat) => seat.accountId ? [seat.accountId] : []) };
  }
  return spent.account >= usd(COHORT_MODEL_CEILING_USD.account) ? { until, accountIds: [accountId] } : null;
}

/** Adds one job's cost, and says once when the cohort passes half and four fifths of its ceiling. */
export async function chargeCohortSpend(db: Db, profileId: string, micros: number, now: Date): Promise<void> {
  if (!cohortsAvailable() || micros <= 0) return;
  const [owner] = await db.select({ accountId: profiles.accountId }).from(profiles).where(eq(profiles.id, profileId));
  const accountId = owner?.accountId;
  if (!accountId) return;
  const groupId = await cohortOf(db, accountId);
  if (!groupId) return;
  const after = await db.transaction(async (tx) => {
    /* one at a time per cohort, so each threshold is crossed by exactly one charge */
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`waka.cohort-spend:${groupId}`}, 0))`);
    await tx.insert(cohortModelSpend).values({ groupId, accountId, month: spendMonth(now), micros })
      .onConflictDoUpdate({ target: [cohortModelSpend.groupId, cohortModelSpend.month, cohortModelSpend.accountId],
        set: { micros: sql`${cohortModelSpend.micros} + ${micros}`, updatedAt: now } });
    return (await spentThisMonth(tx, groupId, accountId, now)).cohort;
  });
  const ceiling = usd(COHORT_MODEL_CEILING_USD.cohort);
  const passed = (share: number) => after >= ceiling * share && after - micros < ceiling * share;
  if (passed(0.5)) recordOperationalFault('cohort_spend_half');
  if (passed(0.8)) recordOperationalFault('cohort_spend_most');
}
