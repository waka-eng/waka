/**
 * What is real before a cohort arrives (goal `the-week-comes-home`, task B1).
 *
 * Counts only, never a save's words or an id: how many people saved in the
 * last thirty days, how many of them hold three or more active signals, how
 * often they save, which embedding space they read in, and what the retired
 * room era left in the group tables. `scripts/cohort-baseline.ts` prints this
 * over a read-only connection the founder opens; the agent never holds the
 * production URL.
 *
 * "Active" is a human profile on a kept (non-guest) account with at least one
 * save in the window. Agent profiles and guest accounts are out: neither is a
 * student.
 */
import { sql } from 'drizzle-orm';

type Executor = { execute: (query: ReturnType<typeof sql>) => Promise<unknown> };
const rowsOf = <T>(result: unknown): T[] => (Array.isArray(result) ? result : (result as { rows?: T[] }).rows ?? []) as T[];
const DAY = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 30;

export interface CohortBaseline {
  windowDays: number;
  activeProfiles: number;
  /** Of the active, how many hold 3 or more signals with `status = 'active'`. */
  withThreeActiveSignals: number;
  /** Saves in the window per active profile, per week. */
  savesPerWeek: { mean: number | null; median: number | null; total: number };
  /** Active profiles by the space their reads use; `none` has no index row. */
  embeddingSpaces: { space: string; profiles: number }[];
  /** Saves of active profiles still marked with the room-era `public` flag. */
  publicFlaggedSaves: number;
  /** Rows the room era left behind, kept untouched. */
  kept: { groups: number; groupMembers: number; signalShares: number };
}

const n = (value: string | number | null | undefined) => (value == null ? 0 : Number(value));
const round = (value: string | null | undefined) => (value == null ? null : Math.round(Number(value) * 100) / 100);

export async function readCohortBaseline(db: Executor, now: Date = new Date()): Promise<CohortBaseline> {
  const from = new Date(now.getTime() - WINDOW_DAYS * DAY).toISOString();
  const to = now.toISOString();
  const weeks = WINDOW_DAYS / 7;
  const active = sql`SELECT p.id, count(i.id)::int AS saves
    FROM profiles p
    JOIN accounts a ON a.id = p.account_id
    JOIN inspirations i ON i.profile_id = p.id AND i.created_at >= ${from}::timestamptz AND i.created_at < ${to}::timestamptz
    WHERE p.type = 'human' AND a.guest_expires_at IS NULL
    GROUP BY p.id`;

  const [people] = rowsOf<{ active: string; total: string | null; mean: string | null; median: string | null }>(await db.execute(sql`
    WITH active AS (${active})
    SELECT count(*)::text AS active, sum(saves)::text AS total,
      (avg(saves) / ${weeks})::text AS mean,
      (percentile_cont(0.5) WITHIN GROUP (ORDER BY saves) / ${weeks})::text AS median
    FROM active`));

  const [signalled] = rowsOf<{ profiles: string }>(await db.execute(sql`
    WITH active AS (${active})
    SELECT count(*)::text AS profiles FROM active
    WHERE (SELECT count(*) FROM signals s WHERE s.profile_id = active.id AND s.status = 'active') >= 3`));

  const spaces = rowsOf<{ space: string; profiles: string }>(await db.execute(sql`
    WITH active AS (${active})
    SELECT coalesce(e.active_space, 'none') AS space, count(*)::text AS profiles
    FROM active LEFT JOIN profile_embedding_indexes e ON e.profile_id = active.id
    GROUP BY 1 ORDER BY 1`));

  const [flagged] = rowsOf<{ saves: string }>(await db.execute(sql`
    WITH active AS (${active})
    SELECT count(*)::text AS saves FROM inspirations i JOIN active ON active.id = i.profile_id
    WHERE i.visibility = 'public'`));

  const [kept] = rowsOf<{ groups: string; members: string; shares: string }>(await db.execute(sql`
    SELECT (SELECT count(*) FROM groups)::text AS groups,
      (SELECT count(*) FROM group_members)::text AS members,
      (SELECT count(*) FROM signal_shares)::text AS shares`));

  return {
    windowDays: WINDOW_DAYS,
    activeProfiles: n(people?.active),
    withThreeActiveSignals: n(signalled?.profiles),
    savesPerWeek: { mean: round(people?.mean), median: round(people?.median), total: n(people?.total) },
    embeddingSpaces: spaces.map((row) => ({ space: row.space, profiles: n(row.profiles) })),
    publicFlaggedSaves: n(flagged?.saves),
    kept: { groups: n(kept?.groups), groupMembers: n(kept?.members), signalShares: n(kept?.shares) },
  };
}

export function renderCohortBaseline(b: CohortBaseline, now: Date): string {
  const lines = [
    `# Cohort baseline, ${now.toISOString().slice(0, 10)} (last ${b.windowDays} days)`,
    '',
    '| Measure | Value |',
    '| --- | --- |',
    `| Active human profiles (a save in ${b.windowDays} days, not guests) | ${b.activeProfiles} |`,
    `| Of those, holding 3 or more active signals | ${b.withThreeActiveSignals} |`,
    `| Saves per active profile per week, mean | ${b.savesPerWeek.mean ?? '—'} |`,
    `| Saves per active profile per week, median | ${b.savesPerWeek.median ?? '—'} |`,
    `| Saves by active profiles in the window | ${b.savesPerWeek.total} |`,
    ...b.embeddingSpaces.map((row) => `| Active profiles reading in \`${row.space}\` | ${row.profiles} |`),
    `| Saves of active profiles still flagged \`public\` (room era) | ${b.publicFlaggedSaves} |`,
    `| Kept \`groups\` rows | ${b.kept.groups} |`,
    `| Kept \`group_members\` rows | ${b.kept.groupMembers} |`,
    `| Kept \`signal_shares\` rows | ${b.kept.signalShares} |`,
    '',
  ];
  return lines.join('\n');
}
