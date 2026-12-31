/**
 * Aggregate analytics for `/admin` and `/admin/analytics`
 * (goal `admin-console`).
 *
 * Privacy and operational invariants:
 * - Zero personal data: returns no names, emails, profile ids, or private text.
 * - Verified WAKA admins see exact aggregate counts (no under-5 floor hiding),
 *   excluding guests (except dedicated guest metrics), agent profiles,
 *   allowlisted admin accounts, and cohort owners, and counting finished
 *   `Asia/Seoul` days for product sections.
 * - Sections run sequentially (respecting Lambda pool max 1), each inside its
 *   own read-only transaction with a 3-second statement timeout and fault
 *   isolation so one failing query never blanks the page.
 * - Every question goes through `ask`, so the page can show the SQL that was
 *   run beside the number it gave (`analytics-queries.ts`).
 * - A day before anything was written down is not a day with nobody in it:
 *   what was not recorded is null, never 0 (`openedSince`).
 * - How people move through WAKA is counted in `admin-journey.ts`; who is
 *   counted, and what an answer is, in `analytics-people.ts`.
 * - Delegates cohort outcomes to `readOutcomesReport` and list reach to
 *   `countListReach` rather than reading private or restricted tables directly.
 */
import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';

import {
  adminAnalyticsSnapshots,
  broadcastItems,
  broadcastLists,
  groupMembers,
  groups,
  type BackgroundJobType,
} from '../db/index.js';
import { getAdminEmailAllowlist } from './admin-auth.js';
import { readJourneySection, type AdminJourneySection } from './admin-journey.js';
import { eligibleAccountsCte, rowsOf, whatTheyDid } from './analytics-people.js';
import { asker, type AnalyticsQuery, type AnalyticsQueryId, type Asker } from './analytics-queries.js';
import { countListReach } from './broadcast-lists.js';
import { spendMonth } from './cohort-spend.js';
import type { getDb } from './db.js';
import { firstVisitEnabled } from './first-visit.js';
import { COHORT_MODEL_CEILING_USD, modelBudgetStarts } from './model-budget.js';
import { readOutcomesReport, type OutcomesReport } from './outcomes-report.js';
import { PRINCIPLE_ASK_SINCE } from './principle-proposal.js';
import { readBackgroundJobRecoveryState } from './queue.js';
import { signupConfiguration, type SignupConfig } from './signup-admission.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const DAY_MS = 24 * 60 * 60 * 1_000;
const HOUR_MS = 60 * 60 * 1_000;
const SEOUL_OFFSET_MS = 9 * HOUR_MS;
const MIN_PACE_ELAPSED_MS = 3 * DAY_MS;
const DEFAULT_ANALYTICS_DEADLINE_MS = 25_000;
const MAX_ANALYTICS_LISTS = 20;
const MAX_ANALYTICS_PROGRAMS = 20;

export type AnalyticsCount = number | null;
/** `countedAt` is when the numbers were read: a finished day is read once and kept, so it can be earlier than the page. */
export type AnalyticsSection<T> = ({ state: 'ok'; countedAt?: string; queries?: AnalyticsQuery[] } & T) | { state: 'failed' };
export type AnalyticsCohortSection<T> = AnalyticsSection<T> | { state: 'off' };

export type FailedJobKind = 'reading' | 'replies' | 'lines' | 'pictures' | 'other';
export type NeedsLookReason = 'waiting' | 'failed' | 'signups' | 'spend';

export const FAILED_JOB_KIND_ORDER: readonly FailedJobKind[] = ['reading', 'replies', 'lines', 'pictures', 'other'];

/** Exhaustive mapping so any new background job type must be classified at compile time. */
export const FAILED_JOB_KIND: Record<BackgroundJobType, FailedJobKind> = {
  enrich_attachment: 'reading',
  derive_signals: 'reading',
  review_signal_support: 'reading',
  assess_signal_support: 'reading',
  refresh_top_of_mind: 'reading',
  refresh_group_top_of_mind: 'reading',
  refresh_principles: 'reading',
  reembed_signal: 'reading',
  tend_signal_garden: 'reading',
  index_embedding: 'reading',
  write_week_reading: 'reading',
  generate_conversation_reply: 'replies',
  react_to_save: 'lines',
  generate_hunch: 'lines',
  write_tonight_line: 'lines',
  answer_asked: 'lines',
  draw_save: 'pictures',
  generate_reflection_question: 'other',
  generate_review_question: 'other',
  derive_review_answer: 'other',
  match_introductions: 'other',
  write_pod_steps: 'other',
  quote_marks: 'other',
};

export interface AdminRunningSection {
  needsLook: NeedsLookReason[];
  waiting: { overdue: number; oldestMs: number; stuck: number };
  failed: Array<{ kind: FailedJobKind; jobs: number }>;
  answerTime: Record<'line' | 'reply', { medianMs: AnalyticsCount; p90Ms: AnalyticsCount }>;
  atHourlyLimit: AnalyticsCount;
  signups: { mode: 'limited' | 'unlimited' | 'closed'; busiestHour: AnalyticsCount; limit: number | null };
  spend: Array<{ groupId: string; name: string; usd: AnalyticsCount; paceUsd: AnalyticsCount; ceilingUsd: number }>;
}

/** One finished day of what WAKA owes people, for everybody with an account. */
export interface AdminWorkDay {
  day: string;
  /** From a save to the line that answers it. Null on a day with no line. */
  lineMedianMs: AnalyticsCount;
  /** Saves that were to get a line, and those that got none. */
  saves: number;
  noLine: number;
  /** Chat replies that were asked for, and those that failed. */
  replies: number;
  failedReplies: number;
  /** Any work that failed for good. */
  failedWork: number;
}

/** What happened on one finished day, or in one whole week of them. */
export interface AdminActivityPoint {
  /** The day, or the first and last day of the week. */
  from: string;
  to: string;
  /** Null for days before openings were written down. */
  opened: AnalyticsCount;
  tookPart: number;
  joined: number;
  saved: number;
}

/** What is counted for everybody at once, and not by group. */
export interface AdminTotalsSection {
  accounts: number;
  newAccounts: { yesterday: number; week: number };
  /** Of those who joined this week and have had their first 24 hours. */
  firstDay: { joined: number; saved: number; gotLine: number };
  /** Opened WAKA while signed in. Null where no day of the window was recorded. */
  opened: { yesterday: AnalyticsCount; week: AnalyticsCount; month: AnalyticsCount };
  /** Opened it this week and in the three weeks before. Null until a day before this week was recorded. */
  returning: AnalyticsCount;
  /** Saved, wrote or answered, this week. */
  tookPart: number;
  /** The last seven days, and twelve whole weeks; the oldest first. */
  daily: AdminActivityPoint[];
  weekly: AdminActivityPoint[];
  /** The first Seoul day an opening was written down anywhere, or null when none was. */
  openedSince: string | null;
  /** Null while nobody can use WAKA without an account (`WAKA_FIRST_VISIT`). */
  guests: { live: number; withSaves: number; saves: number; startedYesterday: number } | null;
  inspirations: { total: number; week: number; yesterday: number; ownWeek: number; fromListsWeek: number };
  /** People who saved one of their own this week, and how many the one in the middle saved. */
  savers: { people: number; middle: AnalyticsCount };
  /** What people have now, so every one of these can fall. */
  layers: { inspirations: number; signals: number; activeSignals: number; topOfMind: number; principles: number; heldPrinciples: number };
  /** `medianPerPerson`: the person in the middle, so one long talker does not move it. */
  chats: { peopleWeek: number; messagesWeek: number; medianPerPerson: AnalyticsCount; totalMessages: number };
  mcp: { peopleMonth: number; readsMonth: number };
  weekReadings: { given: number; answered: number };
  putRight: number;
  work: {
    /** All seven days together: a middle of middles would be no middle. */
    lineMedianMs: AnalyticsCount;
    lineP90Ms: AnalyticsCount;
    days: AdminWorkDay[];
  };
}

export interface AdminSharedListsSection {
  lists: Array<{
    id: string;
    groupId: string;
    programName: string;
    title: string;
    couldOpen: AnalyticsCount;
    opened: AnalyticsCount;
    saved: AnalyticsCount;
    lines: Array<{ position: number; savers: AnalyticsCount }>;
  }>;
  afterSaving: {
    savers: AnalyticsCount;
    withThought: AnalyticsCount;
    settled: AnalyticsCount;
    ownSaveWithin7Days: AnalyticsCount;
  };
}

export interface AdminProgramsSection {
  rows: Array<{
    id: string;
    name: string;
    runs: boolean;
    belowFloor: boolean;
    students: AnalyticsCount;
    figures: OutcomesReport['figures'];
  }>;
}

export interface AdminAnalytics {
  asOf: string;
  days: { from: string; to: string };
  running: AnalyticsSection<AdminRunningSection>;
  journey: AnalyticsSection<AdminJourneySection>;
  totals: AnalyticsSection<AdminTotalsSection>;
  sharedLists: AnalyticsCohortSection<AdminSharedListsSection>;
  programs: AnalyticsCohortSection<AdminProgramsSection>;
}

export interface AdminAnalyticsStatus {
  asOf: string;
  cohorts: boolean;
  running: AnalyticsSection<AdminRunningSection>;
}

export interface SeoulDayBounds {
  /** UTC instant of `00:00:00+09:00` on `now`'s Seoul calendar date (`d0`). */
  todayStart: Date;
  /** UTC instant of `d0 - 1 day` (`yesterday` start). */
  yesterdayStart: Date;
  /** UTC instant of `d0 - 7 days` (start of 7 finished days). */
  weekStart: Date;
  /** UTC instant of `d0 - 28 days` (start of 28 finished days / 4-week window). */
  monthStart: Date;
  /** First finished Seoul date of 7-day window (`YYYY-MM-DD`, inclusive). */
  fromDay: string;
  /** First finished Seoul date of 28-day window (`YYYY-MM-DD`, inclusive). */
  monthFromDay: string;
  /** Last finished Seoul date (`YYYY-MM-DD`, yesterday, inclusive). */
  toDay: string;
  /** Ordered 7 finished Seoul dates (`fromDay` .. `toDay`). */
  days: string[];
}

/** Seven finished `Asia/Seoul` calendar days ending at the most recent Seoul midnight. */
export function seoulDayBounds(now: Date): SeoulDayBounds {
  const seoulEpochMs = now.getTime() + SEOUL_OFFSET_MS;
  const seoulTodayStartUtcMs = Math.floor(seoulEpochMs / DAY_MS) * DAY_MS - SEOUL_OFFSET_MS;
  const todayStart = new Date(seoulTodayStartUtcMs);
  const yesterdayStart = new Date(seoulTodayStartUtcMs - DAY_MS);
  const weekStart = new Date(seoulTodayStartUtcMs - 7 * DAY_MS);
  const monthStart = new Date(seoulTodayStartUtcMs - 28 * DAY_MS);
  const formatSeoul = (utcDate: Date) => new Date(utcDate.getTime() + SEOUL_OFFSET_MS).toISOString().slice(0, 10);
  const days: string[] = [];
  for (let i = 7; i >= 1; i -= 1) {
    days.push(formatSeoul(new Date(seoulTodayStartUtcMs - i * DAY_MS)));
  }
  return {
    todayStart,
    yesterdayStart,
    weekStart,
    monthStart,
    fromDay: formatSeoul(weekStart),
    monthFromDay: formatSeoul(monthStart),
    toDay: formatSeoul(yesterdayStart),
    days,
  };
}

/** Classifies failed job counts by kind in deterministic order, dropping zero-count kinds. */
export function groupFailedJobsByKind(
  rows: ReadonlyArray<{ type: BackgroundJobType; jobs: number }>,
): Array<{ kind: FailedJobKind; jobs: number }> {
  const totals = new Map<FailedJobKind, number>();
  for (const row of rows) {
    if (row.jobs <= 0) continue;
    const kind = FAILED_JOB_KIND[row.type];
    totals.set(kind, (totals.get(kind) ?? 0) + row.jobs);
  }
  return FAILED_JOB_KIND_ORDER.flatMap((kind) => {
    const jobs = totals.get(kind) ?? 0;
    return jobs > 0 ? [{ kind, jobs }] : [];
  });
}

/** Computes monthly USD spend and projected end-of-month pace for any program. */
export function computeProgramSpend(
  input: { students: number; micros: number; ceilingUsd: number },
  now: Date,
): { usd: AnalyticsCount; paceUsd: AnalyticsCount; ceilingUsd: number } {
  const usdRaw = input.micros / 1_000_000;
  const monthStartMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const nextMonthStartMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  const monthLengthMs = nextMonthStartMs - monthStartMs;
  const elapsedMs = Math.max(now.getTime() - monthStartMs, MIN_PACE_ELAPSED_MS);
  const paceRaw = (usdRaw / elapsedMs) * monthLengthMs;
  const round2 = (value: number) => Math.round(value * 100) / 100;
  return {
    usd: round2(usdRaw),
    paceUsd: round2(paceRaw),
    ceilingUsd: input.ceilingUsd,
  };
}

/** Decides which operational states need attention, using only already-suppressed figures. */
export function deriveNeedsLook(input: {
  waiting: AdminRunningSection['waiting'];
  failed: AdminRunningSection['failed'];
  signups: AdminRunningSection['signups'];
  spend: AdminRunningSection['spend'];
}): NeedsLookReason[] {
  const reasons: NeedsLookReason[] = [];
  if (input.waiting.overdue > 0 || input.waiting.stuck > 0) reasons.push('waiting');
  if (input.failed.length > 0) reasons.push('failed');
  if (
    input.signups.mode === 'closed' ||
    (input.signups.mode === 'limited' &&
      input.signups.limit !== null &&
      input.signups.busiestHour !== null &&
      input.signups.busiestHour >= input.signups.limit * 0.8)
  ) {
    reasons.push('signups');
  }
  if (input.spend.some((item) => item.paceUsd !== null && item.paceUsd > item.ceilingUsd)) {
    reasons.push('spend');
  }
  return reasons;
}

/** A window with no recorded day in it has no number, never 0. */
export function openedCounts(
  raw: { yesterday: number; week: number; month: number },
  since: string | null,
  lastDay: string,
): AdminTotalsSection['opened'] {
  return since !== null && since <= lastDay ? raw : { yesterday: null, week: null, month: null };
}

/** Exact aggregate shaping for the shared-list follow-on funnel. */
export function suppressAfterSavingCounts(raw: {
  savers: number;
  withThought: number;
  settled: number;
  ownSaveWithin7Days: number;
}): AdminSharedListsSection['afterSaving'] {
  return {
    savers: raw.savers,
    withThought: raw.withThought,
    settled: raw.settled,
    ownSaveWithin7Days: raw.ownSaveWithin7Days,
  };
}

function signupLimitInfo(config: SignupConfig): {
  mode: 'limited' | 'unlimited' | 'closed';
  limit: number | null;
  stage: string | null;
} {
  if (config.mode === 'closed') return { mode: 'closed', limit: null, stage: null };
  if (config.mode === 'turnstile') return { mode: 'limited', limit: config.limits.createHour, stage: config.stage };
  if (config.creation) return { mode: 'limited', limit: config.creation.limits.createHour, stage: config.creation.stage };
  const rawStage = process.env.WAKA_STAGE;
  const stage = rawStage && ['development', 'dev', 'production'].includes(rawStage) ? rawStage : null;
  return { mode: 'unlimited', limit: null, stage };
}

async function readRunningSection(
  { ask }: Asker,
  opts: { now: Date; cohortsOn: boolean; adminEmails: readonly string[]; signupConfig?: SignupConfig },
): Promise<AdminRunningSection> {
  const nowIso = opts.now.toISOString();
  const since24hIso = new Date(opts.now.getTime() - DAY_MS).toISOString();
  const since48hIso = new Date(opts.now.getTime() - 2 * DAY_MS).toISOString();
  const eligible = eligibleAccountsCte(opts.adminEmails);

  const recovery = await readBackgroundJobRecoveryState({ execute: (query: SQL) => ask('waiting', query) } as unknown as Tx, opts.now);
  const waiting = {
    overdue: recovery.overdue,
    oldestMs: recovery.oldestOverdueMs,
    stuck: recovery.exhaustedLeases,
  };

  const failedRows = rowsOf<{ type: BackgroundJobType; jobs: number }>(
    await ask('failed', sql`
      SELECT type::text AS type, count(*)::int AS jobs
      FROM background_jobs
      WHERE status = 'failed'
        AND updated_at >= ${since24hIso}::timestamptz
        AND updated_at <= ${nowIso}::timestamptz
      GROUP BY type
    `),
  );
  const failed = groupFailedJobsByKind(failedRows.map((row) => ({ type: row.type, jobs: Number(row.jobs ?? 0) })));

  const [lineLatency] = rowsOf<{ people: number; median_ms: number | null; p90_ms: number | null }>(
    await ask('lineTime', sql`
      WITH eligible AS (${eligible})
      SELECT count(DISTINCT sr.profile_id)::int AS people,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM sr.created_at - i.created_at) * 1000) AS median_ms,
        percentile_cont(0.9) WITHIN GROUP (ORDER BY extract(epoch FROM sr.created_at - i.created_at) * 1000) AS p90_ms
      FROM save_reactions sr
      JOIN inspirations i ON i.profile_id = sr.profile_id AND i.id = sr.inspiration_id
      JOIN eligible e ON e.profile_id = sr.profile_id
      WHERE sr.created_at >= ${since24hIso}::timestamptz
        AND sr.created_at <= ${nowIso}::timestamptz
        AND sr.created_at >= i.created_at
    `),
  );

  const [replyLatency] = rowsOf<{ people: number; median_ms: number | null; p90_ms: number | null }>(
    await ask('replyTime', sql`
      WITH eligible AS (${eligible})
      SELECT count(DISTINCT r.profile_id)::int AS people,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM r.finished_at - r.created_at) * 1000) AS median_ms,
        percentile_cont(0.9) WITHIN GROUP (ORDER BY extract(epoch FROM r.finished_at - r.created_at) * 1000) AS p90_ms
      FROM conversation_reply_requests r
      JOIN eligible e ON e.profile_id = r.profile_id
      WHERE r.status = 'ready'
        AND r.finished_at IS NOT NULL
        AND r.finished_at >= ${since24hIso}::timestamptz
        AND r.finished_at <= ${nowIso}::timestamptz
        AND r.finished_at >= r.created_at
    `),
  );

  const toLatency = (row: { people: number; median_ms: number | null; p90_ms: number | null } | undefined) => {
    const people = Number(row?.people ?? 0);
    if (people < 1 || row?.median_ms == null || row?.p90_ms == null) {
      return { medianMs: null, p90Ms: null };
    }
    return { medianMs: Math.round(Number(row.median_ms)), p90Ms: Math.round(Number(row.p90_ms)) };
  };

  const [limitRow] = rowsOf<{ people: number }>(
    await ask('hourlyLimit', sql`
      WITH eligible AS (${eligible}),
      bursts AS (
        SELECT r.account_id,
          count(*) OVER (
            PARTITION BY r.account_id
            ORDER BY r.started_at
            RANGE BETWEEN interval '1 hour' PRECEDING AND CURRENT ROW
          ) AS in_hour
        FROM background_job_runs r
        JOIN eligible e ON e.account_id = r.account_id
        WHERE r.started_at >= ${since48hIso}::timestamptz
          AND r.started_at <= ${nowIso}::timestamptz
      )
      SELECT count(DISTINCT account_id)::int AS people
      FROM bursts
      -- where work nobody is waiting on starts to be put off
      WHERE in_hour >= ${modelBudgetStarts(false)}
    `),
  );
  const atHourlyLimit = Number(limitRow?.people ?? 0);

  const signupInfo = signupLimitInfo(opts.signupConfig ?? signupConfiguration());
  const stageFilter = signupInfo.stage ? sql`AND stage = ${signupInfo.stage}` : sql``;
  // When signup admission gating is off (`unlimited`), `signup_admissions` is not populated;
  // fall back to non-guest account creations so the 24h peak reflects actual signups.
  const [signupRow] =
    signupInfo.mode === 'unlimited'
      ? rowsOf<{ busiest: number }>(
          await ask('signups', sql`
            WITH eligible AS (${eligible}),
            hourly AS (
              SELECT count(*) OVER (
                ORDER BY created_at
                RANGE BETWEEN interval '1 hour' PRECEDING AND CURRENT ROW
              ) AS in_hour
              FROM eligible
              WHERE created_at >= ${since24hIso}::timestamptz
                AND created_at <= ${nowIso}::timestamptz
            )
            SELECT coalesce(max(in_hour), 0)::int AS busiest
            FROM hourly
          `),
        )
      : rowsOf<{ busiest: number }>(
          await ask('signups', sql`
            WITH hourly AS (
              SELECT count(*) OVER (
                ORDER BY creation_started_at
                RANGE BETWEEN interval '1 hour' PRECEDING AND CURRENT ROW
              ) AS in_hour
              FROM signup_admissions
              WHERE flow <> 'guest'
                AND creation_started_at IS NOT NULL
                AND creation_started_at >= ${since24hIso}::timestamptz
                AND creation_started_at <= ${nowIso}::timestamptz
                ${stageFilter}
            )
            SELECT coalesce(max(in_hour), 0)::int AS busiest
            FROM hourly
          `),
        );
  const signups: AdminRunningSection['signups'] = {
    mode: signupInfo.mode,
    busiestHour: Number(signupRow?.busiest ?? 0),
    limit: signupInfo.limit,
  };

  let spend: AdminRunningSection['spend'] = [];
  if (opts.cohortsOn) {
    const month = spendMonth(opts.now);
    const emailExclude =
      opts.adminEmails.length > 0
        ? sql`AND lower(btrim(coalesce(a.email, ''))) NOT IN (${sql.join(
            opts.adminEmails.map((email) => sql`${email}`),
            sql`, `,
          )})`
        : sql``;
    const spendRows = rowsOf<{ group_id: string; name: string; students: number; micros: string }>(
      await ask('spend', sql`
        WITH recent_cohorts AS (
          SELECT id, name, created_at
          FROM groups
          WHERE kind = 'cohort'
          ORDER BY created_at DESC, id DESC
          LIMIT ${MAX_ANALYTICS_PROGRAMS}
        )
        SELECT c.id AS group_id,
          c.name,
          (SELECT count(*)::int
            FROM group_members gm
            JOIN profiles p ON p.id = gm.profile_id AND p.type = 'human'
            JOIN accounts a ON a.id = p.account_id
            WHERE gm.group_id = c.id
              AND gm.role <> 'owner'
              AND a.guest_expires_at IS NULL
              ${emailExclude}) AS students,
          coalesce((
            SELECT sum(cms.micros)
            FROM cohort_model_spend cms
            WHERE cms.group_id = c.id AND cms.month = ${month}::date
          ), 0)::text AS micros
        FROM recent_cohorts c
        ORDER BY c.created_at DESC, c.id DESC
      `),
    );
    spend = spendRows.map((row) => ({
      groupId: row.group_id,
      name: row.name,
      ...computeProgramSpend(
        {
          students: Number(row.students ?? 0),
          micros: Number(row.micros ?? 0),
          ceilingUsd: COHORT_MODEL_CEILING_USD.cohort,
        },
        opts.now,
      ),
    }));
  }

  const needsLook = deriveNeedsLook({ waiting, failed, signups, spend });
  return {
    needsLook,
    waiting,
    failed,
    answerTime: { line: toLatency(lineLatency), reply: toLatency(replyLatency) },
    atHourlyLimit,
    signups,
    spend,
  };
}

/** As far back as the activity chart goes. */
const ACTIVITY_WEEKS = 12;

async function readTotalsSection(
  { ask }: Asker,
  opts: { bounds: SeoulDayBounds; adminEmails: readonly string[] },
): Promise<AdminTotalsSection> {
  const { weekStart, monthStart, yesterdayStart, todayStart, fromDay, monthFromDay, toDay, days } = opts.bounds;
  const eligible = eligibleAccountsCte(opts.adminEmails);
  const weekIso = weekStart.toISOString();
  const toIso = todayStart.toISOString();

  const [accountRow] = rowsOf<{
    total_accounts: number;
    new_yesterday: number;
    new_earlier: number;
    first_day_saved: number;
    first_day_got_line: number;
  }>(
    await ask('accounts', sql`
      WITH eligible AS (${eligible}),
      earlier AS (
        SELECT account_id, profile_id, created_at
        FROM eligible
        WHERE created_at >= ${weekStart.toISOString()}::timestamptz
          AND created_at < ${yesterdayStart.toISOString()}::timestamptz
      ),
      first_day_saves AS (
        SELECT e.account_id,
          e.profile_id,
          e.created_at AS account_created_at,
          i.id AS inspiration_id
        FROM earlier e
        JOIN inspirations i ON i.profile_id = e.profile_id
        WHERE i.source = 'app'
          AND (i.arrived_via IS NULL OR i.arrived_via NOT IN ('list', 'import'))
          AND i.created_at >= e.created_at
          AND i.created_at < e.created_at + interval '24 hours'
      )
      SELECT
        (SELECT count(*)::int FROM eligible WHERE created_at < ${todayStart.toISOString()}::timestamptz) AS total_accounts,
        (SELECT count(*)::int FROM eligible WHERE created_at >= ${yesterdayStart.toISOString()}::timestamptz AND created_at < ${todayStart.toISOString()}::timestamptz) AS new_yesterday,
        (SELECT count(*)::int FROM earlier) AS new_earlier,
        (SELECT count(DISTINCT account_id)::int FROM first_day_saves) AS first_day_saved,
        (SELECT count(DISTINCT f.account_id)::int
          FROM first_day_saves f
          JOIN save_reactions sr ON sr.profile_id = f.profile_id AND sr.inspiration_id = f.inspiration_id
          WHERE sr.created_at >= f.account_created_at
            AND sr.created_at < f.account_created_at + interval '24 hours') AS first_day_got_line
    `),
  );

  const [openedRow] = rowsOf<{ yesterday: number; week: number; month: number; returning: number; since: string | null }>(
    await ask('opened', sql`
      WITH eligible AS (${eligible}),
      opened AS (
        SELECT aad.account_id, aad.day
        FROM account_activity_days aad
        JOIN eligible e ON e.account_id = aad.account_id
        WHERE aad.day >= ${monthFromDay}::date AND aad.day <= ${toDay}::date
      )
      SELECT
        (SELECT count(DISTINCT account_id)::int FROM opened WHERE day = ${toDay}::date) AS yesterday,
        (SELECT count(DISTINCT account_id)::int FROM opened WHERE day >= ${fromDay}::date) AS week,
        (SELECT count(DISTINCT account_id)::int FROM opened) AS month,
        (SELECT count(DISTINCT now.account_id)::int FROM opened now
          JOIN opened before ON before.account_id = now.account_id AND before.day < ${fromDay}::date
          WHERE now.day >= ${fromDay}::date) AS returning,
        -- the first day anybody's opening was written down: before it nothing is known
        (SELECT to_char(min(day), 'YYYY-MM-DD') FROM account_activity_days) AS since
    `),
  );
  const since = openedRow?.since ?? null;

  const trendFrom = new Date(todayStart.getTime() - ACTIVITY_WEEKS * 7 * DAY_MS).toISOString();
  const activityRows = rowsOf<{ span: 'day' | 'week'; from_day: string; to_day: string; opened: number; took: number; joined: number; saved: number }>(
    await ask('activity', sql`
      WITH eligible AS (${eligible}),
      -- seven days, and twelve whole weeks back from the last of them
      spans AS (
        SELECT 'day' AS span, ${toDay}::date - back AS from_day, ${toDay}::date - back AS to_day FROM generate_series(0, 6) AS back
        UNION ALL
        SELECT 'week', ${toDay}::date - 7 * back - 6, ${toDay}::date - 7 * back FROM generate_series(0, ${ACTIVITY_WEEKS - 1}::int) AS back
      ),
      -- what somebody left behind by using WAKA: a save, their words to WAKA, an answer
      acts AS (${whatTheyDid}),
      took AS (
        SELECT DISTINCT e.account_id, (a.at AT TIME ZONE 'Asia/Seoul')::date AS day
        FROM acts a
        JOIN eligible e ON e.profile_id = a.profile_id
        WHERE a.at >= ${trendFrom}::timestamptz AND a.at < ${toIso}::timestamptz
      ),
      saved AS (
        SELECT (i.created_at AT TIME ZONE 'Asia/Seoul')::date AS day, count(*) AS saves
        FROM inspirations i
        JOIN eligible e ON e.profile_id = i.profile_id
        WHERE i.source = 'app' AND (i.arrived_via IS NULL OR i.arrived_via <> 'import')
          AND i.created_at >= ${trendFrom}::timestamptz AND i.created_at < ${toIso}::timestamptz
        GROUP BY 1
      )
      SELECT w.span, to_char(w.from_day, 'YYYY-MM-DD') AS from_day, to_char(w.to_day, 'YYYY-MM-DD') AS to_day,
        (SELECT count(DISTINCT aad.account_id)::int FROM account_activity_days aad
          JOIN eligible e ON e.account_id = aad.account_id WHERE aad.day BETWEEN w.from_day AND w.to_day) AS opened,
        (SELECT count(DISTINCT account_id)::int FROM took WHERE day BETWEEN w.from_day AND w.to_day) AS took,
        (SELECT count(*)::int FROM eligible e
          WHERE (e.created_at AT TIME ZONE 'Asia/Seoul')::date BETWEEN w.from_day AND w.to_day) AS joined,
        (SELECT coalesce(sum(saves), 0)::int FROM saved WHERE day BETWEEN w.from_day AND w.to_day) AS saved
      FROM spans w
      ORDER BY w.span, w.from_day
    `),
  );
  const activity = (span: 'day' | 'week'): AdminActivityPoint[] =>
    activityRows.filter((row) => row.span === span).map((row) => ({
      from: row.from_day,
      to: row.to_day,
      opened: since !== null && since <= row.to_day ? Number(row.opened ?? 0) : null,
      tookPart: Number(row.took ?? 0),
      joined: Number(row.joined ?? 0),
      saved: Number(row.saved ?? 0),
    }));
  const daily = activity('day'), weekly = activity('week');

  let guests: AdminTotalsSection['guests'] = null;
  if (firstVisitEnabled()) {
    const guestStage =
      process.env.WAKA_STAGE && ['development', 'dev', 'production', 'local'].includes(process.env.WAKA_STAGE)
        ? process.env.WAKA_STAGE
        : null;
    const guestStageFilter = guestStage ? sql`AND gs.stage = ${guestStage}` : sql``;
    const [guestRow] = rowsOf<{ live: number; with_saves: number; saves: number; started_yesterday: number }>(
      await ask('guests', sql`
        WITH live_guests AS (
          SELECT a.id AS account_id, p.id AS profile_id
          FROM accounts a
          JOIN profiles p ON p.account_id = a.id AND p.type = 'human'
          WHERE a.guest_expires_at IS NOT NULL
            AND a.guest_expires_at > ${toIso}::timestamptz
            AND a.created_at < ${toIso}::timestamptz
        ),
        guest_saves AS (
          SELECT i.profile_id
          FROM inspirations i
          JOIN live_guests lg ON lg.profile_id = i.profile_id
          WHERE i.created_at < ${toIso}::timestamptz
        )
        SELECT
          (SELECT count(*)::int FROM live_guests) AS live,
          (SELECT count(DISTINCT profile_id)::int FROM guest_saves) AS with_saves,
          (SELECT count(*)::int FROM guest_saves) AS saves,
          (SELECT count(*)::int
            FROM guest_starts gs
            WHERE gs.created_at >= ${yesterdayStart.toISOString()}::timestamptz
              AND gs.created_at < ${toIso}::timestamptz
              ${guestStageFilter}) AS started_yesterday
      `),
    );
    guests = {
      live: Number(guestRow?.live ?? 0),
      withSaves: Number(guestRow?.with_saves ?? 0),
      saves: Number(guestRow?.saves ?? 0),
      startedYesterday: Number(guestRow?.started_yesterday ?? 0),
    };
  }

  const [inspirationRow] = rowsOf<{ total: number; week: number; yesterday: number; own_week: number; from_lists_week: number }>(
    await ask('inspirations', sql`
      WITH eligible AS (${eligible})
      SELECT count(*)::int AS total,
        count(*) FILTER (WHERE i.created_at >= ${weekIso}::timestamptz)::int AS week,
        count(*) FILTER (WHERE i.created_at >= ${yesterdayStart.toISOString()}::timestamptz)::int AS yesterday,
        count(*) FILTER (WHERE i.created_at >= ${weekIso}::timestamptz AND i.arrived_via IS DISTINCT FROM 'list')::int AS own_week,
        count(*) FILTER (WHERE i.created_at >= ${weekIso}::timestamptz AND i.arrived_via = 'list')::int AS from_lists_week
      FROM inspirations i
      JOIN eligible e ON e.profile_id = i.profile_id
      WHERE i.source = 'app'
        AND (i.arrived_via IS NULL OR i.arrived_via <> 'import')
        AND i.created_at < ${toIso}::timestamptz
    `),
  );

  const [saverRow] = rowsOf<{ people: number; middle: number | null }>(
    await ask('ownSaves', sql`
      WITH eligible AS (${eligible}),
      each_person AS (
        SELECT i.profile_id, count(*) AS saves
        FROM inspirations i
        JOIN eligible e ON e.profile_id = i.profile_id
        WHERE i.source = 'app'
          AND (i.arrived_via IS NULL OR i.arrived_via NOT IN ('list', 'import'))
          AND i.created_at >= ${weekIso}::timestamptz AND i.created_at < ${toIso}::timestamptz
        GROUP BY i.profile_id
      )
      SELECT count(*)::int AS people, percentile_cont(0.5) WITHIN GROUP (ORDER BY saves) AS middle FROM each_person
    `),
  );

  const [layerRow] = rowsOf<{
    people_with_inspirations: number;
    people_with_signals: number;
    active_signals: number;
    people_with_top_of_mind: number;
    people_with_principles: number;
    held_principles: number;
  }>(
    await ask('layers', sql`
      WITH eligible AS (${eligible})
      SELECT
        -- Layer 1 includes any non-excluded save (including Day-1 imports) so Layer 1 is a true superset of Layers 2-4.
        (SELECT count(DISTINCT i.profile_id)::int
          FROM inspirations i
          JOIN eligible e ON e.profile_id = i.profile_id
          WHERE i.memory_excluded_at IS NULL AND i.created_at < ${toIso}::timestamptz) AS people_with_inspirations,
        (SELECT count(DISTINCT s.profile_id)::int
          FROM signals s
          JOIN eligible e ON e.profile_id = s.profile_id
          WHERE s.status = 'active' AND s.created_at < ${toIso}::timestamptz) AS people_with_signals,
        (SELECT count(*)::int
          FROM signals s
          JOIN eligible e ON e.profile_id = s.profile_id
          WHERE s.status = 'active' AND s.created_at < ${toIso}::timestamptz) AS active_signals,
        -- the last thing written of each person before midnight; one with nothing to say is no thought on anybody's mind
        (SELECT count(*)::int
          FROM (
            SELECT DISTINCT ON (tom.profile_id) tom.id
            FROM top_of_minds tom
            JOIN eligible e ON e.profile_id = tom.profile_id
            WHERE tom.created_at < ${toIso}::timestamptz
            ORDER BY tom.profile_id, tom.created_at DESC
          ) newest
          WHERE EXISTS (SELECT 1 FROM top_of_mind_entries said WHERE said.top_of_mind_id = newest.id)) AS people_with_top_of_mind,
        (SELECT count(DISTINCT pr.profile_id)::int
          FROM principles pr
          JOIN eligible e ON e.profile_id = pr.profile_id
          WHERE pr.state IN ('held', 'contested')
            AND pr.created_at < ${toIso}::timestamptz
            AND NOT (
              pr.origin = 'minted'
              AND pr.locked_at IS NULL
              AND pr.held_since IS NULL
              AND pr.unsupported_at IS NULL
              AND pr.created_at >= ${PRINCIPLE_ASK_SINCE}::timestamptz
            )) AS people_with_principles,
        (SELECT count(*)::int
          FROM principles pr
          JOIN eligible e ON e.profile_id = pr.profile_id
          WHERE pr.state IN ('held', 'contested')
            AND pr.created_at < ${toIso}::timestamptz
            AND NOT (
              pr.origin = 'minted'
              AND pr.locked_at IS NULL
              AND pr.held_since IS NULL
              AND pr.unsupported_at IS NULL
              AND pr.created_at >= ${PRINCIPLE_ASK_SINCE}::timestamptz
            )) AS held_principles
    `),
  );

  const [chatRow] = rowsOf<{ people_week: number; messages_week: number; middle: number | null; total: number }>(
    await ask('chats', sql`
      WITH eligible AS (${eligible}),
      written AS (
        SELECT m.profile_id, m.created_at >= ${weekIso}::timestamptz AS this_week
        FROM conversation_messages m
        JOIN conversations c ON c.id = m.conversation_id AND c.profile_id = m.profile_id AND c.deleted_at IS NULL
        JOIN eligible e ON e.profile_id = m.profile_id
        WHERE m.role = 'user' AND m.created_at < ${toIso}::timestamptz
      ),
      each_person AS (SELECT profile_id, count(*) AS messages FROM written WHERE this_week GROUP BY profile_id)
      SELECT
        (SELECT count(*)::int FROM each_person) AS people_week,
        (SELECT coalesce(sum(messages), 0)::int FROM each_person) AS messages_week,
        -- the person in the middle
        (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY messages) FROM each_person) AS middle,
        (SELECT count(*)::int FROM written) AS total
    `),
  );

  const [mcpRow] = rowsOf<{ people_month: number; reads_month: number }>(
    await ask('mcp', sql`
      WITH eligible AS (${eligible})
      SELECT
        count(DISTINCT mr.profile_id)::int AS people_month,
        count(*)::int AS reads_month
      FROM mcp_reads mr
      JOIN eligible e ON e.profile_id = mr.profile_id
      WHERE mr.read_at >= ${monthStart.toISOString()}::timestamptz
        AND mr.read_at < ${toIso}::timestamptz
    `),
  );

  const [weekReadRow] = rowsOf<{ given: number; answered: number }>(
    await ask('weekReadings', sql`
      WITH eligible AS (${eligible})
      SELECT
        count(DISTINCT w.profile_id)::int AS given,
        count(DISTINCT w.profile_id) FILTER (
          WHERE w.verdict IS NOT NULL
            AND w.answered_at >= ${weekIso}::timestamptz
            AND w.answered_at < ${toIso}::timestamptz
        )::int AS answered
      FROM week_readings w
      JOIN eligible e ON e.profile_id = w.profile_id
      WHERE w.written_at >= ${weekIso}::timestamptz
        AND w.written_at < ${toIso}::timestamptz
    `),
  );

  const [putRightRow] = rowsOf<{ people: number }>(
    await ask('putRight', sql`
      WITH eligible AS (${eligible}),
      corrected AS (
        SELECT f.profile_id, f.created_at AS at FROM feedback f WHERE btrim(coalesce(f.correction_text, '')) <> ''
        UNION ALL
        SELECT m.profile_id, m.created_at FROM conversation_messages m WHERE m.corrects_message_id IS NOT NULL
        UNION ALL
        SELECT s.profile_id, s.closer_at FROM save_reactions s WHERE s.closer_at IS NOT NULL
        UNION ALL
        SELECT h.profile_id, h.updated_at FROM hunches h WHERE h.status = 'declined' AND btrim(coalesce(h.correction, '')) <> ''
        UNION ALL
        SELECT b.profile_id, b.closer_at FROM asked_before b WHERE b.closer_at IS NOT NULL
      )
      SELECT count(DISTINCT c.profile_id)::int AS people
      FROM corrected c
      JOIN eligible e ON e.profile_id = c.profile_id
      WHERE c.at >= ${weekIso}::timestamptz AND c.at < ${toIso}::timestamptz
    `),
  );

  const lineRows = rowsOf<{ day: string | null; middle: number | null; slowest: number | null }>(
    await ask('lineDays', sql`
      WITH eligible AS (${eligible})
      -- the row with no day is all seven together
      SELECT to_char((r.created_at AT TIME ZONE 'Asia/Seoul')::date, 'YYYY-MM-DD') AS day,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM r.created_at - i.created_at) * 1000) AS middle,
        percentile_cont(0.9) WITHIN GROUP (ORDER BY extract(epoch FROM r.created_at - i.created_at) * 1000) AS slowest
      FROM save_reactions r
      JOIN inspirations i ON i.profile_id = r.profile_id AND i.id = r.inspiration_id
      JOIN eligible e ON e.profile_id = r.profile_id
      WHERE r.created_at >= ${weekIso}::timestamptz AND r.created_at < ${toIso}::timestamptz
        AND r.created_at >= i.created_at
      GROUP BY GROUPING SETS (((r.created_at AT TIME ZONE 'Asia/Seoul')::date), ())
    `),
  );
  const lineOn = new Map(lineRows.map((row) => [row.day, row]));
  const ms = (value: number | null | undefined) => (value == null ? null : Math.round(Number(value)));

  const workRows = rowsOf<{ day: string; saves: number; no_line: number; replies: number; failed_replies: number; failed_work: number }>(
    await ask('workDays', sql`
      WITH eligible AS (${eligible}),
      -- a save that was to get a line has a job for it; what nobody owes a line is not here
      owed AS (
        SELECT (i.created_at AT TIME ZONE 'Asia/Seoul')::date AS day,
          EXISTS (SELECT 1 FROM save_reactions r WHERE r.profile_id = i.profile_id AND r.inspiration_id = i.id) AS has_line
        FROM background_jobs j
        JOIN eligible e ON e.profile_id = j.profile_id
        JOIN inspirations i ON i.profile_id = j.profile_id AND i.id::text = j.payload->>'inspirationId'
        WHERE j.type = 'react_to_save' AND j.status IN ('succeeded', 'failed')
          AND i.created_at >= ${weekIso}::timestamptz AND i.created_at < ${toIso}::timestamptz
      ),
      replies AS (
        SELECT (r.created_at AT TIME ZONE 'Asia/Seoul')::date AS day, r.status
        FROM conversation_reply_requests r
        JOIN eligible e ON e.profile_id = r.profile_id
        WHERE r.created_at >= ${weekIso}::timestamptz AND r.created_at < ${toIso}::timestamptz
      ),
      failed AS (
        SELECT (j.updated_at AT TIME ZONE 'Asia/Seoul')::date AS day
        FROM background_jobs j
        WHERE j.status = 'failed' AND j.updated_at >= ${weekIso}::timestamptz AND j.updated_at < ${toIso}::timestamptz
      )
      SELECT to_char(d, 'YYYY-MM-DD') AS day,
        (SELECT count(*)::int FROM owed WHERE owed.day = d::date) AS saves,
        (SELECT count(*)::int FROM owed WHERE owed.day = d::date AND NOT has_line) AS no_line,
        (SELECT count(*)::int FROM replies WHERE replies.day = d::date) AS replies,
        (SELECT count(*)::int FROM replies WHERE replies.day = d::date AND status = 'failed') AS failed_replies,
        (SELECT count(*)::int FROM failed WHERE failed.day = d::date) AS failed_work
      FROM generate_series(${fromDay}::date, ${toDay}::date, interval '1 day') AS d
      ORDER BY d
    `),
  );
  const workOn = new Map(workRows.map((row) => [row.day, row]));

  return {
    accounts: Number(accountRow?.total_accounts ?? 0),
    newAccounts: { yesterday: Number(accountRow?.new_yesterday ?? 0), week: Number(accountRow?.new_yesterday ?? 0) + Number(accountRow?.new_earlier ?? 0) },
    firstDay: {
      joined: Number(accountRow?.new_earlier ?? 0),
      saved: Number(accountRow?.first_day_saved ?? 0),
      gotLine: Number(accountRow?.first_day_got_line ?? 0),
    },
    opened: openedCounts(
      { yesterday: Number(openedRow?.yesterday ?? 0), week: Number(openedRow?.week ?? 0), month: Number(openedRow?.month ?? 0) },
      since,
      toDay,
    ),
    openedSince: since,
    returning: since !== null && since < fromDay ? Number(openedRow?.returning ?? 0) : null,
    tookPart: weekly.at(-1)?.tookPart ?? 0,
    daily,
    weekly,
    guests,
    inspirations: {
      total: Number(inspirationRow?.total ?? 0),
      week: Number(inspirationRow?.week ?? 0),
      yesterday: Number(inspirationRow?.yesterday ?? 0),
      ownWeek: Number(inspirationRow?.own_week ?? 0),
      fromListsWeek: Number(inspirationRow?.from_lists_week ?? 0),
    },
    savers: { people: Number(saverRow?.people ?? 0), middle: saverRow?.middle == null ? null : Math.round(Number(saverRow.middle) * 10) / 10 },
    layers: {
      inspirations: Number(layerRow?.people_with_inspirations ?? 0),
      signals: Number(layerRow?.people_with_signals ?? 0),
      activeSignals: Number(layerRow?.active_signals ?? 0),
      topOfMind: Number(layerRow?.people_with_top_of_mind ?? 0),
      principles: Number(layerRow?.people_with_principles ?? 0),
      heldPrinciples: Number(layerRow?.held_principles ?? 0),
    },
    chats: {
      peopleWeek: Number(chatRow?.people_week ?? 0),
      messagesWeek: Number(chatRow?.messages_week ?? 0),
      medianPerPerson: chatRow?.middle == null ? null : Math.round(Number(chatRow.middle) * 10) / 10,
      totalMessages: Number(chatRow?.total ?? 0),
    },
    mcp: { peopleMonth: Number(mcpRow?.people_month ?? 0), readsMonth: Number(mcpRow?.reads_month ?? 0) },
    weekReadings: { given: Number(weekReadRow?.given ?? 0), answered: Number(weekReadRow?.answered ?? 0) },
    putRight: Number(putRightRow?.people ?? 0),
    work: {
      lineMedianMs: ms(lineOn.get(null)?.middle),
      lineP90Ms: ms(lineOn.get(null)?.slowest),
      days: days.map((day) => {
        const row = workOn.get(day);
        return {
          day,
          lineMedianMs: ms(lineOn.get(day)?.middle),
          saves: Number(row?.saves ?? 0),
          noLine: Number(row?.no_line ?? 0),
          replies: Number(row?.replies ?? 0),
          failedReplies: Number(row?.failed_replies ?? 0),
          failedWork: Number(row?.failed_work ?? 0),
        };
      }),
    },
  };
}

async function readSharedListsSection(
  tx: Tx,
  { ask, note }: Asker,
  opts: { bounds: SeoulDayBounds; adminEmails: readonly string[] },
): Promise<AdminSharedListsSection> {
  const { weekStart, todayStart } = opts.bounds;
  const eligible = eligibleAccountsCte(opts.adminEmails);

  const listRows = await tx
    .select({
      id: broadcastLists.id,
      groupId: broadcastLists.groupId,
      programName: groups.name,
      title: broadcastLists.title,
    })
    .from(broadcastLists)
    .innerJoin(groups, eq(groups.id, broadcastLists.groupId))
    .where(and(eq(broadcastLists.audience, 'cohort'), eq(broadcastLists.status, 'published'), eq(groups.kind, 'cohort')))
    .orderBy(desc(broadcastLists.publishedAt), desc(broadcastLists.createdAt), desc(broadcastLists.id))
    .limit(MAX_ANALYTICS_LISTS);

  const listIds = listRows.map((row) => row.id);
  const reachByList = listIds.length ? await countListReach(tx, listIds, { before: todayStart, floor: 0, note }) : new Map();

  const itemRows = listIds.length
    ? await tx
        .select({
          id: broadcastItems.id,
          listId: broadcastItems.listId,
          position: broadcastItems.position,
        })
        .from(broadcastItems)
        .where(and(inArray(broadcastItems.listId, listIds), isNull(broadcastItems.removedAt)))
        .orderBy(asc(broadcastItems.listId), asc(broadcastItems.position), asc(broadcastItems.id))
    : [];

  const itemsByList = new Map<string, Array<{ id: string; position: number }>>();
  for (const item of itemRows) {
    const arr = itemsByList.get(item.listId) ?? [];
    arr.push({ id: item.id, position: item.position });
    itemsByList.set(item.listId, arr);
  }

  const lists: AdminSharedListsSection['lists'] = listRows.map((row) => {
    const reach = reachByList.get(row.id);
    const items = itemsByList.get(row.id) ?? [];
    return {
      id: row.id,
      groupId: row.groupId!,
      programName: row.programName,
      title: row.title,
      couldOpen: reach ? reach.couldOpen : 0,
      opened: reach ? reach.opened : 0,
      saved: reach ? reach.saved : 0,
      lines: items.map((item) => ({
        position: item.position,
        savers: reach ? (reach.itemSavers.get(item.id) ?? 0) : 0,
      })),
    };
  });

  const [followRow] = rowsOf<{
    savers: number;
    with_thought: number;
    settled: number;
    own_save_within_7d: number;
  }>(
    await ask('afterSaving', sql`
      WITH eligible AS (${eligible}),
      list_saves AS (
        SELECT s.profile_id, s.inspiration_id, s.saved_at
        FROM broadcast_item_saves s
        JOIN broadcast_items bi ON bi.id = s.item_id
        JOIN broadcast_lists bl ON bl.id = bi.list_id
        JOIN eligible e ON e.profile_id = s.profile_id
        WHERE bl.audience = 'cohort'
          AND s.saved_at < ${todayStart.toISOString()}::timestamptz
      ),
      first_save AS (
        SELECT profile_id, min(saved_at) AS first_saved_at
        FROM list_saves
        GROUP BY profile_id
      ),
      settled AS (
        SELECT profile_id, first_saved_at
        FROM first_save
        WHERE first_saved_at < ${weekStart.toISOString()}::timestamptz
      )
      SELECT
        (SELECT count(*)::int FROM first_save) AS savers,
        (SELECT count(DISTINCT ls.profile_id)::int
          FROM list_saves ls
          JOIN reflections r ON r.profile_id = ls.profile_id AND r.inspiration_id = ls.inspiration_id
          WHERE ls.inspiration_id IS NOT NULL
            AND r.skipped = false
            AND r.answer IS NOT NULL
            AND btrim(r.answer) <> ''
            AND r.created_at < ${todayStart.toISOString()}::timestamptz) AS with_thought,
        (SELECT count(*)::int FROM settled) AS settled,
        (SELECT count(DISTINCT st.profile_id)::int
          FROM settled st
          JOIN inspirations i ON i.profile_id = st.profile_id
          WHERE i.source = 'app'
            AND (i.arrived_via IS NULL OR i.arrived_via NOT IN ('list', 'import'))
            AND i.created_at > st.first_saved_at
            AND i.created_at <= st.first_saved_at + interval '7 days'
            AND i.created_at < ${todayStart.toISOString()}::timestamptz) AS own_save_within_7d
    `),
  );

  return {
    lists,
    afterSaving: suppressAfterSavingCounts({
      savers: Number(followRow?.savers ?? 0),
      withThought: Number(followRow?.with_thought ?? 0),
      settled: Number(followRow?.settled ?? 0),
      ownSaveWithin7Days: Number(followRow?.own_save_within_7d ?? 0),
    }),
  };
}

async function readProgramsSection(
  tx: Tx,
  { ask }: Asker,
  opts: {
    bounds: SeoulDayBounds;
    adminProfileId: string;
    adminEmails: readonly string[];
    deadline?: { startedAt: number; limitMs: number };
  },
): Promise<AdminProgramsSection> {
  const cohortRows = await tx
    .select({ id: groups.id, name: groups.name })
    .from(groups)
    .where(eq(groups.kind, 'cohort'))
    .orderBy(desc(groups.createdAt), desc(groups.id))
    .limit(MAX_ANALYTICS_PROGRAMS);

  if (!cohortRows.length) return { rows: [] };

  const ownerRows = await tx
    .select({ groupId: groupMembers.groupId })
    .from(groupMembers)
    .where(
      and(
        inArray(
          groupMembers.groupId,
          cohortRows.map((row) => row.id),
        ),
        eq(groupMembers.profileId, opts.adminProfileId),
        eq(groupMembers.role, 'owner'),
      ),
    );
  const owned = new Set(ownerRows.map((row) => row.groupId));

  const rows: AdminProgramsSection['rows'] = [];
  for (const cohort of cohortRows) {
    if (opts.deadline && Date.now() - opts.deadline.startedAt >= opts.deadline.limitMs) {
      throw Object.assign(new Error('deadline_exceeded'), { code: 'deadline_exceeded' });
    }
    const outcomes = await readOutcomesReport({ execute: (query) => ask('programs', query) }, cohort.id, {
      excludeAdminEmails: opts.adminEmails,
      requireConsent: true,
      before: opts.bounds.todayStart,
      floor: 0,
    });
    rows.push({
      id: cohort.id,
      name: cohort.name,
      runs: owned.has(cohort.id),
      belowFloor: outcomes.belowFloor,
      students: outcomes.students,
      figures: outcomes.figures,
    });
  }

  return { rows };
}

/** Moved whenever a number changes its meaning: a day kept under the old one is read again. */
const SNAPSHOT_SCHEMA_VERSION = 6;

interface FrozenDailySnapshot {
  version: number;
  journey: AnalyticsSection<AdminJourneySection>;
  totals: AnalyticsSection<AdminTotalsSection>;
  sharedLists: AnalyticsCohortSection<AdminSharedListsSection>;
  programs: AnalyticsCohortSection<AdminProgramsSection>;
}

async function hydrateProgramOwnership(
  db: Db,
  programs: AnalyticsCohortSection<AdminProgramsSection>,
  adminProfileId: string,
): Promise<AnalyticsCohortSection<AdminProgramsSection>> {
  if (programs.state !== 'ok' || programs.rows.length === 0) return programs;
  const ids = programs.rows.map((row) => row.id);
  const ownerRows = await db
    .select({ groupId: groupMembers.groupId })
    .from(groupMembers)
    .where(
      and(
        inArray(groupMembers.groupId, ids),
        eq(groupMembers.profileId, adminProfileId),
        eq(groupMembers.role, 'owner'),
      ),
    );
  const owned = new Set(ownerRows.map((row) => row.groupId));
  return {
    ...programs,
    rows: programs.rows.map((row) => ({ ...row, runs: owned.has(row.id) })),
  };
}

function extractErrorCode(error: unknown): string {
  if (error && typeof error === 'object') {
    if ('code' in error && typeof error.code === 'string' && error.code) return error.code;
    if ('cause' in error && error.cause && typeof error.cause === 'object' && 'code' in error.cause && typeof error.cause.code === 'string' && error.cause.code) {
      return error.cause.code;
    }
  }
  return error instanceof Error ? error.name : 'unknown';
}

async function runSection<T>(
  db: Db,
  section: string,
  fn: (tx: Tx, asked: Asker) => Promise<T>,
  kept: { adminEmails: readonly string[]; now: Date },
  deadline?: { startedAt: number; limitMs: number },
): Promise<AnalyticsSection<T>> {
  const remainingMs = deadline ? deadline.limitMs - (Date.now() - deadline.startedAt) : 3000;
  if (deadline && remainingMs <= 0) {
    console.error('[admin-analytics]', section, 'deadline_exceeded');
    return { state: 'failed' };
  }
  // Cap per-statement timeout to both 3000ms and the remaining overall page budget.
  const stmtTimeoutMs = Math.max(100, Math.min(3000, Math.floor(remainingMs)));
  const asked = new Map<AnalyticsQueryId, string>();
  try {
    const data = await db.transaction(async (tx) => {
      await tx.execute(sql`SET TRANSACTION READ ONLY`);
      await tx.execute(sql.raw(`SET LOCAL statement_timeout = '${stmtTimeoutMs}'`));
      return fn(tx, asker(tx, asked, kept.adminEmails));
    });
    return { state: 'ok', countedAt: kept.now.toISOString(), queries: [...asked].map(([id, text]) => ({ id, sql: text })), ...data };
  } catch (error) {
    console.error('[admin-analytics]', section, extractErrorCode(error));
    return { state: 'failed' };
  }
}

export interface AdminAnalyticsReaders {
  running?: (tx: Tx) => Promise<AdminRunningSection>;
  journey?: (tx: Tx) => Promise<AdminJourneySection>;
  totals?: (tx: Tx) => Promise<AdminTotalsSection>;
  sharedLists?: (tx: Tx) => Promise<AdminSharedListsSection>;
  programs?: (tx: Tx) => Promise<AdminProgramsSection>;
}

export interface ReadAdminAnalyticsOptions {
  now?: Date;
  cohortsOn: boolean;
  adminProfileId: string;
  signupConfig?: SignupConfig;
  deadlineMs?: number;
  readers?: AdminAnalyticsReaders;
  /** Skips reading/writing `admin_analytics_snapshots` (for tests verifying live queries). */
  bypassSnapshot?: boolean;
}

/** Reads the lightweight `/api/admin/analytics/status` payload for `/admin` home. */
export async function readAdminAnalyticsStatus(
  db: Db,
  opts: { now?: Date; cohortsOn: boolean; signupConfig?: SignupConfig; runningReader?: (tx: Tx) => Promise<AdminRunningSection> },
): Promise<AdminAnalyticsStatus> {
  const now = opts.now ?? new Date();
  const adminEmails = [...getAdminEmailAllowlist()];
  const running = await runSection(
    db,
    'running',
    opts.runningReader ?? ((_tx, asked) => readRunningSection(asked, { now, cohortsOn: opts.cohortsOn, adminEmails, signupConfig: opts.signupConfig })),
    { adminEmails, now },
  );
  return {
    asOf: now.toISOString(),
    cohorts: opts.cohortsOn,
    running,
  };
}

/** Reads all five analytics sections sequentially, serving a frozen per-Seoul-day snapshot for finished-day sections. */
export async function readAdminAnalytics(db: Db, opts: ReadAdminAnalyticsOptions): Promise<AdminAnalytics> {
  const now = opts.now ?? new Date();
  const bounds = seoulDayBounds(now);
  const adminEmails = [...getAdminEmailAllowlist()];
  const deadline = { startedAt: Date.now(), limitMs: opts.deadlineMs ?? DEFAULT_ANALYTICS_DEADLINE_MS };

  const running = await runSection(
    db,
    'running',
    opts.readers?.running ??
      ((_tx, asked) => readRunningSection(asked, { now, cohortsOn: opts.cohortsOn, adminEmails, signupConfig: opts.signupConfig })),
    { adminEmails, now },
    deadline,
  );

  const useSnapshot = !opts.readers && !opts.bypassSnapshot && Date.now() - deadline.startedAt < deadline.limitMs;

  let stored: Partial<FrozenDailySnapshot> = {};
  if (useSnapshot) {
    try {
      const [cached] = await db
        .select({ payload: adminAnalyticsSnapshots.payload })
        .from(adminAnalyticsSnapshots)
        .where(and(eq(adminAnalyticsSnapshots.day, bounds.toDay), eq(adminAnalyticsSnapshots.cohortsOn, opts.cohortsOn)))
        .limit(1);
      const snap = cached?.payload as unknown as Partial<FrozenDailySnapshot> | undefined;
      if (snap && snap.version === SNAPSHOT_SCHEMA_VERSION) {
        stored = snap;
      }
    } catch (error) {
      console.error('[admin-analytics] snapshot_read', extractErrorCode(error));
    }
  }

  const cachedJourney = stored.journey?.state === 'ok' ? stored.journey : null;
  const cachedTotals = stored.totals?.state === 'ok' ? stored.totals : null;
  const cachedSharedLists =
    stored.sharedLists && (stored.sharedLists.state === 'ok' || stored.sharedLists.state === 'off')
      ? stored.sharedLists
      : null;
  const cachedPrograms =
    stored.programs && (stored.programs.state === 'ok' || stored.programs.state === 'off')
      ? stored.programs
      : null;

  let journey: AnalyticsSection<AdminJourneySection> =
    cachedJourney ??
    (await runSection(
      db,
      'journey',
      opts.readers?.journey ?? ((_tx, asked) => readJourneySection(asked, { bounds, adminEmails })),
      { adminEmails, now },
      deadline,
    ));

  let totals: AnalyticsSection<AdminTotalsSection> =
    cachedTotals ??
    (await runSection(
      db,
      'totals',
      opts.readers?.totals ?? ((_tx, asked) => readTotalsSection(asked, { bounds, adminEmails })),
      { adminEmails, now },
      deadline,
    ));

  let sharedLists: AnalyticsCohortSection<AdminSharedListsSection> =
    cachedSharedLists ??
    (opts.cohortsOn
      ? await runSection(
          db,
          'sharedLists',
          opts.readers?.sharedLists ?? ((tx, asked) => readSharedListsSection(tx, asked, { bounds, adminEmails })),
          { adminEmails, now },
          deadline,
        )
      : { state: 'off' });

  let programs: AnalyticsCohortSection<AdminProgramsSection> =
    cachedPrograms ??
    (opts.cohortsOn
      ? await runSection(
          db,
          'programs',
          opts.readers?.programs ??
            ((tx, asked) => readProgramsSection(tx, asked, { bounds, adminProfileId: opts.adminProfileId, adminEmails, deadline })),
          { adminEmails, now },
          deadline,
        )
      : { state: 'off' });

  // Persist each finished-day section independently as soon as it succeeds, merging into any existing
  // frozen snapshot with right-side precedence (`EXCLUDED || existing`) so an already-frozen section
  // can never be overwritten and concurrent first loads return the identical stored snapshot.
  const freshPatch: Partial<FrozenDailySnapshot> = {};
  if (!cachedJourney && journey.state === 'ok') freshPatch.journey = journey;
  if (!cachedTotals && totals.state === 'ok') freshPatch.totals = totals;
  if (!cachedSharedLists && (sharedLists.state === 'ok' || sharedLists.state === 'off')) {
    freshPatch.sharedLists = sharedLists;
  }
  if (!cachedPrograms && (programs.state === 'ok' || programs.state === 'off')) {
    freshPatch.programs =
      programs.state === 'ok'
        ? { ...programs, rows: programs.rows.map((row) => ({ ...row, runs: false })) }
        : programs;
  }

  if (useSnapshot && Object.keys(freshPatch).length > 0) {
    try {
      const insertPayload: Partial<FrozenDailySnapshot> = { version: SNAPSHOT_SCHEMA_VERSION, ...freshPatch };
      const mergedRows = rowsOf<{ payload: Partial<FrozenDailySnapshot> }>(
        await db.execute(sql`
          INSERT INTO admin_analytics_snapshots (day, cohorts_on, payload)
          VALUES (${bounds.toDay}::date, ${opts.cohortsOn}, ${JSON.stringify(insertPayload)}::jsonb)
          ON CONFLICT (day, cohorts_on)
          DO UPDATE SET computed_at = now(), payload = CASE
            WHEN admin_analytics_snapshots.payload->>'version' = EXCLUDED.payload->>'version' THEN EXCLUDED.payload || admin_analytics_snapshots.payload
            ELSE EXCLUDED.payload END
          RETURNING payload
        `),
      );
      const winning = mergedRows[0]?.payload;
      if (winning && winning.version === SNAPSHOT_SCHEMA_VERSION) {
        if (winning.journey?.state === 'ok') journey = winning.journey;
        if (winning.totals?.state === 'ok') totals = winning.totals;
        if (winning.sharedLists && (winning.sharedLists.state === 'ok' || winning.sharedLists.state === 'off')) {
          sharedLists = winning.sharedLists;
        }
        if (winning.programs && (winning.programs.state === 'ok' || winning.programs.state === 'off')) {
          programs = winning.programs;
        }
      }
    } catch (error) {
      console.error('[admin-analytics] snapshot_write', extractErrorCode(error));
    }
  }

  // Always hydrate per-admin `runs` ownership live from `group_members` whenever programs came from snapshot.
  if (useSnapshot && programs.state === 'ok') {
    programs = await hydrateProgramOwnership(db, programs, opts.adminProfileId);
  }

  return {
    asOf: now.toISOString(),
    days: { from: bounds.fromDay, to: bounds.toDay },
    running,
    journey,
    totals,
    sharedLists,
    programs,
  };
}
