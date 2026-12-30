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
import { and, desc, eq, sql, type SQL } from 'drizzle-orm';

import { cohortModelSpend, groupMembers, groups, profiles } from '../db/index.js';
import { cohortsAvailable } from './cohorts.js';
import type { getDb } from './db.js';
import { COHORT_MODEL_CEILING_USD, COHORT_SPEND_RECHECK_MS } from './model-budget.js';
import { recordOperationalFault } from './operational-fault.js';
import { together } from './together.js';

type Db = ReturnType<typeof getDb>;

const usd = (amount: number) => amount * 1_000_000;

export function spendMonth(now: Date): string {
  return `${now.toISOString().slice(0, 7)}-01`;
}

/** The cohort an account's work is charged to: the one it joined last. */
const cohortSeat = (db: Pick<Db, 'select'>, accountId: string | SQL) => db.select({ groupId: groupMembers.groupId }).from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .innerJoin(profiles, eq(profiles.id, groupMembers.profileId))
    .where(and(eq(profiles.accountId, accountId), eq(groups.kind, 'cohort')))
    .orderBy(desc(groupMembers.createdAt), desc(groupMembers.id)).limit(1);

async function spentThisMonth(db: Pick<Db, 'select'>, groupId: string | ReturnType<typeof cohortSeat>, accountId: string, now: Date) {
  const [row] = await db.select({
    cohort: sql<string>`coalesce(sum(${cohortModelSpend.micros}), 0)`,
    account: sql<string>`coalesce(sum(${cohortModelSpend.micros}) FILTER (WHERE ${cohortModelSpend.accountId} = ${accountId}::uuid), 0)`,
  }).from(cohortModelSpend).where(and(eq(cohortModelSpend.groupId, typeof groupId === 'string' ? groupId : sql`(${groupId})`), eq(cohortModelSpend.month, spendMonth(now))));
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
  const [[seat], spent] = await together(() => cohortSeat(db, accountId), () => spentThisMonth(db, cohortSeat(db, accountId), accountId, now));
  const groupId = seat?.groupId;
  if (!groupId) return null;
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

/** How far a cohort is into its month, for its organizer: a step, never an amount. `all`: WAKA's
    own work waits, and every save is still kept. */
export type CohortSpendStep = 'half' | 'most' | 'all';
export async function cohortSpendStep(db: Pick<Db, 'select'>, groupId: string, now: Date): Promise<CohortSpendStep | null> {
  const [row] = await db.select({ micros: sql<string>`coalesce(sum(${cohortModelSpend.micros}), 0)` }).from(cohortModelSpend)
    .where(and(eq(cohortModelSpend.groupId, groupId), eq(cohortModelSpend.month, spendMonth(now))));
  const share = Number(row?.micros ?? 0) / usd(COHORT_MODEL_CEILING_USD.cohort);
  return share >= 1 ? 'all' : share >= 0.8 ? 'most' : share >= 0.5 ? 'half' : null;
}

/** Adds one job's cost, and says once when the cohort passes half and four fifths of its ceiling. */
export async function chargeCohortSpend(db: Db, profileId: string, micros: number, now: Date): Promise<void> {
  if (!cohortsAvailable() || micros <= 0) return;
  const owned = () => db.select({ accountId: profiles.accountId }).from(profiles).where(eq(profiles.id, profileId));
  const [[owner], [seat]] = await together(owned, () => cohortSeat(db, sql`(${owned()})`));
  const accountId = owner?.accountId, groupId = seat?.groupId;
  if (!accountId || !groupId) return;
  const after = await db.transaction(async (tx) => {
    /* one at a time per cohort, so each threshold is crossed by exactly one charge */
    const [, , spent] = await together(() => tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`waka.cohort-spend:${groupId}`}, 0))`),
      () => tx.insert(cohortModelSpend).values({ groupId, accountId, month: spendMonth(now), micros })
        .onConflictDoUpdate({ target: [cohortModelSpend.groupId, cohortModelSpend.month, cohortModelSpend.accountId],
          set: { micros: sql`${cohortModelSpend.micros} + ${micros}`, updatedAt: now } }),
      () => spentThisMonth(tx, groupId, accountId, now));
    return spent.cohort;
  });
  const ceiling = usd(COHORT_MODEL_CEILING_USD.cohort);
  const passed = (share: number) => after >= ceiling * share && after - micros < ceiling * share;
  if (passed(0.5)) recordOperationalFault('cohort_spend_half');
  if (passed(0.8)) recordOperationalFault('cohort_spend_most');
}
