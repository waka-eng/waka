/**
 * Privacy-safe analytics for `/admin/analytics` and `/admin` status
 * (goal `admin-console`).
 *
 * Privacy and operational invariants:
 * - Zero personal data: returns no names, emails, profile ids, or private text.
 * - Every people count passes through `heldBack` / `allOrNone` (`OUTCOMES_FLOOR = 5`)
 *   with complement suppression against every containing whole.
 * - People metrics exclude guests, agent profiles, allowlisted admin accounts,
 *   and cohort owners, and count finished `Asia/Seoul` days only.
 * - Sections run sequentially (respecting Lambda pool max 1), each inside its
 *   own read-only transaction with a 3-second statement timeout and fault
 *   isolation so one failing query never blanks the page.
 * - Delegates cohort outcomes to `readOutcomesReport` and list reach to
 *   `countListReach` rather than reading private or restricted tables directly.
 */
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';

import {
  adminAnalyticsSnapshots,
  broadcastItems,
  broadcastLists,
  groupMembers,
  groups,
  type BackgroundJobType,
} from '../db/index.js';
import { getAdminEmailAllowlist } from './admin-auth.js';
import { countListReach } from './broadcast-lists.js';
import { spendMonth } from './cohort-spend.js';
import type { getDb } from './db.js';
import { COHORT_MODEL_CEILING_USD, modelBudgetStarts } from './model-budget.js';
import { allOrNone, heldBack, OUTCOMES_FLOOR, readOutcomesReport, tooFew, type OutcomesReport } from './outcomes-report.js';
import { PRINCIPLE_ASK_SINCE } from './principle-proposal.js';
import { readBackgroundJobRecoveryState } from './queue.js';
import { median } from './seen-evaluation.js';
import { signupConfiguration, type SignupConfig } from './signup-admission.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
const rowsOf = <T>(result: unknown): T[] => (Array.isArray(result) ? result : (result as { rows?: T[] }).rows ?? []) as T[];

const DAY_MS = 24 * 60 * 60 * 1_000;
const HOUR_MS = 60 * 60 * 1_000;
const SEOUL_OFFSET_MS = 9 * HOUR_MS;
const MIN_PACE_ELAPSED_MS = 3 * DAY_MS;
const DEFAULT_ANALYTICS_DEADLINE_MS = 25_000;
const MAX_ANALYTICS_LISTS = 20;
const MAX_ANALYTICS_PROGRAMS = 20;

export type AnalyticsCount = number | null;
export type AnalyticsSection<T> = ({ state: 'ok' } & T) | { state: 'failed' };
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

export interface AdminDailyPoint {
  day: string;
  activeUsers: AnalyticsCount;
  newAccounts: AnalyticsCount;
  savedInspirations: AnalyticsCount;
}

export interface AdminPeopleSection {
  totalAccounts: AnalyticsCount;
  newAccounts: { yesterday: AnalyticsCount; earlier: AnalyticsCount; week: AnalyticsCount };
  firstDay: { saved: AnalyticsCount; gotLine: AnalyticsCount };
  active: { yesterday: AnalyticsCount; week: AnalyticsCount; month: AnalyticsCount };
  returningWeek: AnalyticsCount;
  guests: {
    live: AnalyticsCount;
    withSaves: AnalyticsCount;
    saves: AnalyticsCount;
    startedYesterday: AnalyticsCount;
  };
  daily: AdminDailyPoint[];
}

export interface AdminMemorySection {
  inspirations: {
    total: AnalyticsCount;
    week: AnalyticsCount;
    yesterday: AnalyticsCount;
    ownWeek: AnalyticsCount;
    fromListsWeek: AnalyticsCount;
  };
  layers: {
    peopleWithInspirations: AnalyticsCount;
    peopleWithSignals: AnalyticsCount;
    activeSignals: AnalyticsCount;
    peopleWithTopOfMind: AnalyticsCount;
    peopleWithPrinciples: AnalyticsCount;
    heldPrinciples: AnalyticsCount;
  };
  chats: {
    peopleWeek: AnalyticsCount;
    messagesWeek: AnalyticsCount;
    totalMessages: AnalyticsCount;
  };
  mcp: {
    peopleMonth: AnalyticsCount;
    readsMonth: AnalyticsCount;
  };
  savers: AnalyticsCount;
  medianPerSaver: AnalyticsCount;
  waysToSave: Record<'words' | 'link' | 'photo' | 'voice' | 'file' | 'chat', AnalyticsCount>;
  fromSharedLists: AnalyticsCount;
  answers: Record<'true' | 'partly' | 'notTrue', AnalyticsCount>;
  weekReadings: { given: AnalyticsCount; answered: AnalyticsCount };
  putRight: AnalyticsCount;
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
  people: AnalyticsSection<AdminPeopleSection>;
  memory: AnalyticsSection<AdminMemorySection>;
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

/** Computes monthly USD spend and projected end-of-month pace; returns nulls below floor. */
export function computeProgramSpend(
  input: { students: number; micros: number; ceilingUsd: number },
  now: Date,
): { usd: AnalyticsCount; paceUsd: AnalyticsCount; ceilingUsd: number } {
  if (input.students < OUTCOMES_FLOOR) {
    return { usd: null, paceUsd: null, ceilingUsd: input.ceilingUsd };
  }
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

/** Pure suppression for the People section so every boundary can be unit-tested directly. */
export function suppressPeopleCounts(raw: {
  totalAccounts?: number;
  newYesterday: number;
  newEarlier: number;
  firstDaySaved: number;
  firstDayGotLine: number;
  activeYesterday: number;
  activeWeek: number;
  activeMonth?: number;
  returningWeek?: number;
  newActiveWeek?: number;
  dormantReturnedWeek?: number;
  saversWeek?: number;
  earlierWeekSavers?: number;
  yesterdaySavers?: number;
  guests?: {
    live: number;
    withSaves: number;
    saves: number;
    startedYesterday: number;
  };
  daily?: ReadonlyArray<{
    day: string;
    activeUsers: number;
    newAccounts: number;
    savedInspirations: number;
    savers: number;
  }>;
}): AdminPeopleSection {
  const weekRaw = raw.newYesterday + raw.newEarlier;
  const totalRaw = raw.totalAccounts ?? Math.max(weekRaw, raw.activeMonth ?? raw.activeWeek);
  const activeMonthRaw = raw.activeMonth ?? raw.activeWeek;
  const returningRaw = raw.returningWeek ?? 0;
  const saversWeekRaw = raw.saversWeek ?? raw.activeWeek;
  const earlierWeekSaversRaw = raw.earlierWeekSavers ?? 0;
  const rawDaily = raw.daily ?? [];
  const yesterdaySaversRaw = raw.yesterdaySavers ?? (rawDaily.length > 0 ? rawDaily[rawDaily.length - 1]!.savers : 0);

  const totalAccounts = heldBack(totalRaw);
  // Guard newWeek against totalAccounts AND against activeWeek/activeMonth minus newWeek (exposes 1..4 older active users).
  const rawNewWeek = totalAccounts === null ? null : heldBack(weekRaw, totalRaw);
  const newWeek =
    rawNewWeek === null || tooFew(raw.activeWeek - weekRaw) || tooFew(activeMonthRaw - weekRaw)
      ? null
      : rawNewWeek;
  const split =
    newWeek === null
      ? { yesterday: null, earlier: null }
      : allOrNone(
          { yesterday: raw.newYesterday, earlier: raw.newEarlier },
          raw.newYesterday,
          raw.newEarlier,
        );

  // Never show 0 on firstDay when newAccounts.earlier is held back (a visible 0 leaks earlier >= 5).
  const firstDaySaved = split.earlier === null ? null : heldBack(raw.firstDaySaved, raw.newEarlier, weekRaw);
  const firstDayGotLine =
    firstDaySaved === null ? null : heldBack(raw.firstDayGotLine, raw.firstDaySaved, raw.newEarlier, weekRaw);

  const activeMonth = totalAccounts === null ? null : heldBack(activeMonthRaw, totalRaw);
  const activeWeek = activeMonth === null ? null : heldBack(raw.activeWeek, activeMonthRaw, totalRaw);
  const activeYesterday =
    activeWeek === null ? null : heldBack(raw.activeYesterday, raw.activeWeek, activeMonthRaw, totalRaw);

  // Returning check: guard against sibling subtraction (activeWeek - returning - newWeek) and dormant remainder.
  const dormantLeak =
    (raw.dormantReturnedWeek !== undefined && tooFew(raw.dormantReturnedWeek)) ||
    (raw.newActiveWeek !== undefined && tooFew(weekRaw - raw.newActiveWeek)) ||
    (newWeek !== null && tooFew(raw.activeWeek - returningRaw - weekRaw));
  const returningWeek =
    activeWeek === null || dormantLeak
      ? null
      : heldBack(returningRaw, raw.activeWeek, activeMonthRaw, totalRaw);

  const g = raw.guests;
  const guestLive = g ? heldBack(g.live) : 0;
  const guestWithSaves = !g ? 0 : guestLive === null ? null : heldBack(g.withSaves, g.live);
  const guestSaves = !g ? 0 : guestWithSaves === null ? null : g.saves;
  const guestStartedYesterday = !g
    ? 0
    : guestLive === null || tooFew(Math.abs(g.startedYesterday - g.live))
      ? null
      : heldBack(g.startedYesterday);

  const dailyNewAllowed =
    newWeek !== null &&
    split.yesterday !== null &&
    split.earlier !== null &&
    !rawDaily.some((point) => tooFew(point.newAccounts));
  const dailySavesAllowed =
    activeWeek !== null &&
    heldBack(saversWeekRaw, raw.activeWeek, activeMonthRaw, totalRaw) !== null &&
    !tooFew(earlierWeekSaversRaw) &&
    heldBack(yesterdaySaversRaw, saversWeekRaw, raw.activeYesterday, raw.activeWeek, totalRaw) !== null &&
    rawDaily.every((point) => heldBack(point.savers, saversWeekRaw) !== null);
  const daily: AdminDailyPoint[] = rawDaily.map((point) => ({
    day: point.day,
    activeUsers: activeWeek === null ? null : heldBack(point.activeUsers, raw.activeWeek, activeMonthRaw, totalRaw),
    newAccounts: dailyNewAllowed ? heldBack(point.newAccounts, weekRaw, totalRaw) : null,
    savedInspirations: dailySavesAllowed ? point.savedInspirations : null,
  }));

  return {
    totalAccounts,
    newAccounts: {
      yesterday: split.yesterday,
      earlier: split.earlier,
      week: newWeek,
    },
    firstDay: {
      saved: firstDaySaved,
      gotLine: firstDayGotLine,
    },
    active: {
      yesterday: activeYesterday,
      week: activeWeek,
      month: activeMonth,
    },
    returningWeek,
    guests: {
      live: guestLive,
      withSaves: guestWithSaves,
      saves: guestSaves,
      startedYesterday: guestStartedYesterday,
    },
    daily,
  };
}

/** Pure suppression for the Memory section. */
export function suppressMemoryCounts(raw: {
  totalAccounts?: number;
  activeYesterday?: number;
  activeWeek: number;
  savers: number;
  countsPerSaver: readonly number[];
  inspirations?: {
    total: number;
    allTimeSavers: number;
    priorSavers?: number;
    week: number;
    weekSavers: number;
    earlierWeekSavers?: number;
    yesterday: number;
    yesterdaySavers: number;
    ownWeek: number;
    ownWeekSavers: number;
    fromListsWeek: number;
    fromListsWeekSavers: number;
  };
  layers?: {
    peopleWithInspirations: number;
    peopleWithSignals: number;
    activeSignals: number;
    peopleWithTopOfMind: number;
    peopleWithPrinciples: number;
    heldPrinciples: number;
  };
  chats?: {
    peopleWeek: number;
    messagesWeek: number;
    allTimePeople: number;
    priorPeople?: number;
    totalMessages: number;
  };
  mcp?: {
    peopleMonth: number;
    readsMonth: number;
  };
  waysToSave: Record<'words' | 'link' | 'photo' | 'voice' | 'file' | 'chat', number>;
  fromSharedLists: number;
  answers: { trueEvents: number; partlyEvents: number; notTrueEvents: number; truePeople: number; partlyPeople: number; notTruePeople: number };
  weekReadingsGiven: number;
  weekReadingsAnswered: number;
  putRight: number;
}): AdminMemorySection {
  const totalAccounts = raw.totalAccounts ?? raw.activeWeek;
  const activeYesterday = raw.activeYesterday ?? raw.activeWeek;
  const totalAccountsOk = heldBack(totalAccounts) !== null;
  const activeWeekOk = totalAccountsOk && heldBack(raw.activeWeek, totalAccounts) !== null;
  const lay = raw.layers;
  const peopleWithInspirations = !lay ? 0 : !totalAccountsOk ? null : heldBack(lay.peopleWithInspirations, totalAccounts);
  const saversBase = !activeWeekOk ? null : heldBack(raw.savers, raw.activeWeek, totalAccounts);
  // Guard Layer 1 minus weekly own savers (e.g. 22 all-time vs 20 this week exposes 2 people).
  const savers =
    saversBase === null || (lay && peopleWithInspirations !== null && tooFew(lay.peopleWithInspirations - raw.savers))
      ? null
      : saversBase;
  const rawMedian = savers === null ? null : median(raw.countsPerSaver);
  const fromSharedLists = !activeWeekOk ? null : heldBack(raw.fromSharedLists, raw.activeWeek, totalAccounts);

  // Grouped waysToSave: when savers is held back or ANY save type is held back, hide all six (zeros included).
  const wayKeys = ['words', 'link', 'photo', 'voice', 'file', 'chat'] as const;
  const waysSuppressed =
    savers === null ||
    wayKeys.some((key) => heldBack(raw.waysToSave[key], raw.savers, raw.activeWeek, totalAccounts) === null);
  const waysToSave: AdminMemorySection['waysToSave'] = waysSuppressed
    ? { words: null, link: null, photo: null, voice: null, file: null, chat: null }
    : { ...raw.waysToSave };

  const answers = allOrNone(
    {
      true: raw.answers.trueEvents,
      partly: raw.answers.partlyEvents,
      notTrue: raw.answers.notTrueEvents,
    },
    raw.answers.truePeople,
    raw.answers.partlyPeople,
    raw.answers.notTruePeople,
  );

  const insp = raw.inspirations;
  const inspWeekAllowed = insp ? activeWeekOk && heldBack(insp.weekSavers, raw.activeWeek, totalAccounts) !== null : true;
  const inspTotalAllowed = insp
    ? totalAccountsOk &&
      heldBack(insp.allTimeSavers, totalAccounts) !== null &&
      (!inspWeekAllowed || (!tooFew(insp.priorSavers ?? 0) && !tooFew(insp.total - insp.week)))
    : true;
  const inspYesterdayAllowed = insp
    ? inspWeekAllowed &&
      !tooFew(insp.earlierWeekSavers ?? 0) &&
      !tooFew(insp.week - insp.yesterday) &&
      heldBack(insp.yesterdaySavers, insp.weekSavers, activeYesterday, raw.activeWeek, totalAccounts) !== null
    : true;
  const inspWeekSplit = insp
    ? inspWeekAllowed &&
      savers !== null &&
      fromSharedLists !== null &&
      heldBack(insp.ownWeekSavers, insp.weekSavers) !== null &&
      heldBack(insp.fromListsWeekSavers, insp.weekSavers) !== null
      ? allOrNone(
          { ownWeek: insp.ownWeek, fromListsWeek: insp.fromListsWeek },
          insp.ownWeekSavers,
          insp.fromListsWeekSavers,
        )
      : { ownWeek: null, fromListsWeek: null }
    : { ownWeek: 0, fromListsWeek: 0 };

  // Four-layer progression: suppress whenever a parent layer is held back or an adjacent layer gap is 1..4.
  const peopleWithSignals =
    !lay ? 0 : peopleWithInspirations === null ? null : heldBack(lay.peopleWithSignals, lay.peopleWithInspirations, totalAccounts);
  const peopleWithTopOfMind =
    !lay
      ? 0
      : peopleWithSignals === null || tooFew(Math.abs(lay.peopleWithSignals - lay.peopleWithTopOfMind))
        ? null
        : heldBack(lay.peopleWithTopOfMind, lay.peopleWithSignals, lay.peopleWithInspirations, totalAccounts);
  const peopleWithPrinciples =
    !lay
      ? 0
      : peopleWithTopOfMind === null || tooFew(Math.abs(lay.peopleWithTopOfMind - lay.peopleWithPrinciples))
        ? null
        : heldBack(
            lay.peopleWithPrinciples,
            lay.peopleWithTopOfMind,
            lay.peopleWithSignals,
            lay.peopleWithInspirations,
            totalAccounts,
          );

  const ch = raw.chats;
  const chatPeopleWeek = !ch
    ? 0
    : !activeWeekOk
      ? null
      : heldBack(ch.peopleWeek, ch.allTimePeople, raw.activeWeek, totalAccounts);
  const chatMessagesWeek = !ch ? 0 : chatPeopleWeek === null ? null : ch.messagesWeek;
  const chatAllTimeAllowed = !ch
    ? true
    : totalAccountsOk &&
      heldBack(ch.allTimePeople, totalAccounts) !== null &&
      (chatMessagesWeek === null || (!tooFew(ch.priorPeople ?? 0) && !tooFew(ch.totalMessages - ch.messagesWeek)));

  const mcp = raw.mcp;
  const mcpPeopleMonth = !mcp ? 0 : !totalAccountsOk ? null : heldBack(mcp.peopleMonth, totalAccounts);

  const weekReadingsGiven = !totalAccountsOk ? null : heldBack(raw.weekReadingsGiven, totalAccounts);
  const weekReadingsAnswered =
    weekReadingsGiven === null ? null : heldBack(raw.weekReadingsAnswered, raw.weekReadingsGiven);

  return {
    inspirations: {
      total: insp ? (inspTotalAllowed ? insp.total : null) : 0,
      week: insp ? (inspWeekAllowed ? insp.week : null) : 0,
      yesterday: insp ? (inspYesterdayAllowed ? insp.yesterday : null) : 0,
      ownWeek: inspWeekSplit.ownWeek,
      fromListsWeek: inspWeekSplit.fromListsWeek,
    },
    layers: {
      peopleWithInspirations,
      peopleWithSignals,
      activeSignals: lay ? (peopleWithSignals === null ? null : lay.activeSignals) : 0,
      peopleWithTopOfMind,
      peopleWithPrinciples,
      heldPrinciples: lay ? (peopleWithPrinciples === null ? null : lay.heldPrinciples) : 0,
    },
    chats: {
      peopleWeek: chatPeopleWeek,
      messagesWeek: chatMessagesWeek,
      totalMessages: ch ? (chatAllTimeAllowed ? ch.totalMessages : null) : 0,
    },
    mcp: {
      peopleMonth: mcpPeopleMonth,
      readsMonth: mcp ? (mcpPeopleMonth === null ? null : mcp.readsMonth) : 0,
    },
    savers,
    medianPerSaver: rawMedian === null ? null : Math.round(rawMedian * 10) / 10,
    waysToSave,
    fromSharedLists,
    answers,
    weekReadings: {
      given: weekReadingsGiven,
      answered: weekReadingsAnswered,
    },
    putRight: !activeWeekOk ? null : heldBack(raw.putRight, raw.activeWeek, totalAccounts),
  };
}

/** Pure suppression for the shared-list follow-on funnel. */
export function suppressAfterSavingCounts(raw: {
  savers: number;
  withThought: number;
  settled: number;
  ownSaveWithin7Days: number;
  fromSharedListsWeek?: number;
}): AdminSharedListsSection['afterSaving'] {
  const saversBase = heldBack(raw.savers);
  // Guard all-time shared-list savers minus this week's shared-list savers (e.g. 12 vs 10 exposes 2 people).
  const savers =
    saversBase === null || (raw.fromSharedListsWeek !== undefined && tooFew(raw.savers - raw.fromSharedListsWeek))
      ? null
      : saversBase;
  const withThought = savers === null ? null : heldBack(raw.withThought, raw.savers);
  const settled = savers === null ? null : heldBack(raw.settled, raw.savers);
  return {
    savers,
    withThought,
    settled,
    ownSaveWithin7Days: settled === null ? null : heldBack(raw.ownSaveWithin7Days, raw.settled, raw.savers),
  };
}

function eligibleAccountsCte(adminEmails: readonly string[]) {
  const emailExclude =
    adminEmails.length > 0
      ? sql`AND lower(btrim(coalesce(a.email, ''))) NOT IN (${sql.join(
          adminEmails.map((email) => sql`${email}`),
          sql`, `,
        )})`
      : sql``;
  return sql`
    SELECT a.id AS account_id, p.id AS profile_id, a.created_at
    FROM accounts a
    JOIN profiles p ON p.account_id = a.id AND p.type = 'human'
    WHERE a.guest_expires_at IS NULL
      ${emailExclude}
      AND NOT EXISTS (
        SELECT 1
        FROM group_members gm
        JOIN groups g ON g.id = gm.group_id
        WHERE gm.profile_id = p.id AND gm.role = 'owner' AND g.kind = 'cohort'
      )
  `;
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
  tx: Tx,
  opts: { now: Date; cohortsOn: boolean; adminEmails: readonly string[]; signupConfig?: SignupConfig },
): Promise<AdminRunningSection> {
  const nowIso = opts.now.toISOString();
  const since24hIso = new Date(opts.now.getTime() - DAY_MS).toISOString();
  const since48hIso = new Date(opts.now.getTime() - 2 * DAY_MS).toISOString();
  const eligible = eligibleAccountsCte(opts.adminEmails);

  const recovery = await readBackgroundJobRecoveryState(tx, opts.now);
  const waiting = {
    overdue: recovery.overdue,
    oldestMs: recovery.oldestOverdueMs,
    stuck: recovery.exhaustedLeases,
  };

  const failedRows = rowsOf<{ type: BackgroundJobType; jobs: number }>(
    await tx.execute(sql`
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
    await tx.execute(sql`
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
    await tx.execute(sql`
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
    if (people < OUTCOMES_FLOOR || row?.median_ms == null || row?.p90_ms == null) {
      return { medianMs: null, p90Ms: null };
    }
    return { medianMs: Math.round(Number(row.median_ms)), p90Ms: Math.round(Number(row.p90_ms)) };
  };

  const [limitRow] = rowsOf<{ people: number }>(
    await tx.execute(sql`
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
  const atHourlyLimit = heldBack(Number(limitRow?.people ?? 0));

  const signupInfo = signupLimitInfo(opts.signupConfig ?? signupConfiguration());
  const stageFilter = signupInfo.stage ? sql`AND stage = ${signupInfo.stage}` : sql``;
  // When signup admission gating is off (`unlimited`), `signup_admissions` is not populated;
  // fall back to non-guest account creations so the 24h peak reflects actual signups.
  const [signupRow] =
    signupInfo.mode === 'unlimited'
      ? rowsOf<{ busiest: number }>(
          await tx.execute(sql`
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
          await tx.execute(sql`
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
    busiestHour: heldBack(Number(signupRow?.busiest ?? 0)),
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
      await tx.execute(sql`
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

async function readPeopleSection(
  tx: Tx,
  opts: { bounds: SeoulDayBounds; adminEmails: readonly string[] },
): Promise<AdminPeopleSection> {
  const { weekStart, yesterdayStart, todayStart, fromDay, monthFromDay, toDay, days } = opts.bounds;
  const eligible = eligibleAccountsCte(opts.adminEmails);

  const [newRow] = rowsOf<{
    total_accounts: number;
    new_yesterday: number;
    new_earlier: number;
    first_day_saved: number;
    first_day_got_line: number;
  }>(
    await tx.execute(sql`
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

  const [activeRow] = rowsOf<{
    active_yesterday: number;
    active_week: number;
    active_month: number;
    returning_week: number;
    new_active_week: number;
    dormant_returned_week: number;
  }>(
    await tx.execute(sql`
      WITH eligible AS (${eligible}),
      month_days AS (
        SELECT aad.account_id, aad.day
        FROM account_activity_days aad
        JOIN eligible e ON e.account_id = aad.account_id
        WHERE aad.day >= ${monthFromDay}::date AND aad.day <= ${toDay}::date
      ),
      week_active AS (
        SELECT DISTINCT m.account_id, e.created_at
        FROM month_days m
        JOIN eligible e ON e.account_id = m.account_id
        WHERE m.day >= ${fromDay}::date
      ),
      prior_active AS (
        SELECT DISTINCT account_id FROM month_days WHERE day < ${fromDay}::date
      )
      SELECT
        (SELECT count(DISTINCT account_id)::int FROM month_days WHERE day = ${toDay}::date) AS active_yesterday,
        (SELECT count(*)::int FROM week_active) AS active_week,
        (SELECT count(DISTINCT account_id)::int FROM month_days) AS active_month,
        (SELECT count(*)::int FROM week_active w JOIN prior_active p ON p.account_id = w.account_id) AS returning_week,
        (SELECT count(*)::int FROM week_active w WHERE w.created_at >= ${weekStart.toISOString()}::timestamptz AND w.created_at < ${todayStart.toISOString()}::timestamptz) AS new_active_week,
        (SELECT count(*)::int FROM week_active w
          WHERE w.created_at < ${weekStart.toISOString()}::timestamptz
            AND NOT EXISTS (SELECT 1 FROM prior_active p WHERE p.account_id = w.account_id)) AS dormant_returned_week
    `),
  );

  const dailyActiveRows = rowsOf<{ day: string; people: number }>(
    await tx.execute(sql`
      WITH eligible AS (${eligible})
      SELECT to_char(aad.day, 'YYYY-MM-DD') AS day, count(DISTINCT aad.account_id)::int AS people
      FROM account_activity_days aad
      JOIN eligible e ON e.account_id = aad.account_id
      WHERE aad.day >= ${fromDay}::date AND aad.day <= ${toDay}::date
      GROUP BY aad.day
    `),
  );
  const dailyNewRows = rowsOf<{ day: string; people: number }>(
    await tx.execute(sql`
      WITH eligible AS (${eligible})
      SELECT to_char((e.created_at AT TIME ZONE 'Asia/Seoul')::date, 'YYYY-MM-DD') AS day,
        count(*)::int AS people
      FROM eligible e
      WHERE e.created_at >= ${weekStart.toISOString()}::timestamptz
        AND e.created_at < ${todayStart.toISOString()}::timestamptz
      GROUP BY (e.created_at AT TIME ZONE 'Asia/Seoul')::date
    `),
  );
  const dailySaveRows = rowsOf<{ day: string; saves: number; savers: number }>(
    await tx.execute(sql`
      WITH eligible AS (${eligible})
      SELECT to_char((i.created_at AT TIME ZONE 'Asia/Seoul')::date, 'YYYY-MM-DD') AS day,
        count(*)::int AS saves,
        count(DISTINCT i.profile_id)::int AS savers
      FROM inspirations i
      JOIN eligible e ON e.profile_id = i.profile_id
      WHERE i.source = 'app'
        AND (i.arrived_via IS NULL OR i.arrived_via <> 'import')
        AND i.created_at >= ${weekStart.toISOString()}::timestamptz
        AND i.created_at < ${todayStart.toISOString()}::timestamptz
      GROUP BY (i.created_at AT TIME ZONE 'Asia/Seoul')::date
    `),
  );
  const [weekSaversRow] = rowsOf<{ savers: number; earlier_week_savers: number; yesterday_savers: number }>(
    await tx.execute(sql`
      WITH eligible AS (${eligible})
      SELECT
        count(DISTINCT i.profile_id)::int AS savers,
        count(DISTINCT i.profile_id) FILTER (WHERE i.created_at < ${yesterdayStart.toISOString()}::timestamptz)::int AS earlier_week_savers,
        count(DISTINCT i.profile_id) FILTER (WHERE i.created_at >= ${yesterdayStart.toISOString()}::timestamptz)::int AS yesterday_savers
      FROM inspirations i
      JOIN eligible e ON e.profile_id = i.profile_id
      WHERE i.source = 'app'
        AND (i.arrived_via IS NULL OR i.arrived_via <> 'import')
        AND i.created_at >= ${weekStart.toISOString()}::timestamptz
        AND i.created_at < ${todayStart.toISOString()}::timestamptz
    `),
  );

  const guestStage =
    process.env.WAKA_STAGE && ['development', 'dev', 'production', 'local'].includes(process.env.WAKA_STAGE)
      ? process.env.WAKA_STAGE
      : null;
  const guestStageFilter = guestStage ? sql`AND gs.stage = ${guestStage}` : sql``;

  const [guestRow] = rowsOf<{
    live: number;
    with_saves: number;
    saves: number;
    started_yesterday: number;
  }>(
    await tx.execute(sql`
      WITH live_guests AS (
        SELECT a.id AS account_id, p.id AS profile_id
        FROM accounts a
        JOIN profiles p ON p.account_id = a.id AND p.type = 'human'
        WHERE a.guest_expires_at IS NOT NULL
          AND a.guest_expires_at > ${todayStart.toISOString()}::timestamptz
          AND a.created_at < ${todayStart.toISOString()}::timestamptz
      ),
      guest_saves AS (
        SELECT i.profile_id
        FROM inspirations i
        JOIN live_guests lg ON lg.profile_id = i.profile_id
        WHERE i.created_at < ${todayStart.toISOString()}::timestamptz
      )
      SELECT
        (SELECT count(*)::int FROM live_guests) AS live,
        (SELECT count(DISTINCT profile_id)::int FROM guest_saves) AS with_saves,
        (SELECT count(*)::int FROM guest_saves) AS saves,
        (SELECT count(*)::int
          FROM guest_starts gs
          WHERE gs.created_at >= ${yesterdayStart.toISOString()}::timestamptz
            AND gs.created_at < ${todayStart.toISOString()}::timestamptz
            ${guestStageFilter}) AS started_yesterday
    `),
  );

  const activeByDay = new Map(dailyActiveRows.map((r) => [r.day, Number(r.people ?? 0)]));
  const newByDay = new Map(dailyNewRows.map((r) => [r.day, Number(r.people ?? 0)]));
  const savesByDay = new Map(
    dailySaveRows.map((r) => [r.day, { saves: Number(r.saves ?? 0), savers: Number(r.savers ?? 0) }]),
  );

  return suppressPeopleCounts({
    totalAccounts: Number(newRow?.total_accounts ?? 0),
    newYesterday: Number(newRow?.new_yesterday ?? 0),
    newEarlier: Number(newRow?.new_earlier ?? 0),
    firstDaySaved: Number(newRow?.first_day_saved ?? 0),
    firstDayGotLine: Number(newRow?.first_day_got_line ?? 0),
    activeYesterday: Number(activeRow?.active_yesterday ?? 0),
    activeWeek: Number(activeRow?.active_week ?? 0),
    activeMonth: Number(activeRow?.active_month ?? 0),
    returningWeek: Number(activeRow?.returning_week ?? 0),
    newActiveWeek: Number(activeRow?.new_active_week ?? 0),
    dormantReturnedWeek: Number(activeRow?.dormant_returned_week ?? 0),
    saversWeek: Number(weekSaversRow?.savers ?? 0),
    earlierWeekSavers: Number(weekSaversRow?.earlier_week_savers ?? 0),
    yesterdaySavers: Number(weekSaversRow?.yesterday_savers ?? 0),
    guests: {
      live: Number(guestRow?.live ?? 0),
      withSaves: Number(guestRow?.with_saves ?? 0),
      saves: Number(guestRow?.saves ?? 0),
      startedYesterday: Number(guestRow?.started_yesterday ?? 0),
    },
    daily: days.map((day) => ({
      day,
      activeUsers: activeByDay.get(day) ?? 0,
      newAccounts: newByDay.get(day) ?? 0,
      savedInspirations: savesByDay.get(day)?.saves ?? 0,
      savers: savesByDay.get(day)?.savers ?? 0,
    })),
  });
}

async function readMemorySection(
  tx: Tx,
  opts: { bounds: SeoulDayBounds; adminEmails: readonly string[] },
): Promise<AdminMemorySection> {
  const { weekStart, yesterdayStart, todayStart, monthStart, fromDay, toDay } = opts.bounds;
  const fromIso = weekStart.toISOString();
  const yesterdayIso = yesterdayStart.toISOString();
  const toIso = todayStart.toISOString();
  const monthIso = monthStart.toISOString();
  const eligible = eligibleAccountsCte(opts.adminEmails);

  const [baseRow] = rowsOf<{ total_accounts: number; active_yesterday: number; active_week: number }>(
    await tx.execute(sql`
      WITH eligible AS (${eligible})
      SELECT
        (SELECT count(*)::int FROM eligible WHERE created_at < ${toIso}::timestamptz) AS total_accounts,
        (SELECT count(DISTINCT aad.account_id)::int
          FROM account_activity_days aad
          JOIN eligible e ON e.account_id = aad.account_id
          WHERE aad.day = ${toDay}::date) AS active_yesterday,
        (SELECT count(DISTINCT aad.account_id)::int
          FROM account_activity_days aad
          JOIN eligible e ON e.account_id = aad.account_id
          WHERE aad.day >= ${fromDay}::date AND aad.day <= ${toDay}::date) AS active_week
    `),
  );

  const [inspRow] = rowsOf<{
    total: number;
    all_time_savers: number;
    prior_savers: number;
    week: number;
    week_savers: number;
    earlier_week_savers: number;
    yesterday: number;
    yesterday_savers: number;
    own_week: number;
    own_week_savers: number;
    from_lists_week: number;
    from_lists_week_savers: number;
  }>(
    await tx.execute(sql`
      WITH eligible AS (${eligible}),
      non_import AS (
        SELECT i.profile_id, i.arrived_via, i.created_at
        FROM inspirations i
        JOIN eligible e ON e.profile_id = i.profile_id
        WHERE i.source = 'app'
          AND (i.arrived_via IS NULL OR i.arrived_via <> 'import')
          AND i.created_at < ${toIso}::timestamptz
      )
      SELECT
        count(*)::int AS total,
        count(DISTINCT profile_id)::int AS all_time_savers,
        count(DISTINCT profile_id) FILTER (WHERE created_at < ${fromIso}::timestamptz)::int AS prior_savers,
        count(*) FILTER (WHERE created_at >= ${fromIso}::timestamptz)::int AS week,
        count(DISTINCT profile_id) FILTER (WHERE created_at >= ${fromIso}::timestamptz)::int AS week_savers,
        count(DISTINCT profile_id) FILTER (WHERE created_at >= ${fromIso}::timestamptz AND created_at < ${yesterdayIso}::timestamptz)::int AS earlier_week_savers,
        count(*) FILTER (WHERE created_at >= ${yesterdayIso}::timestamptz)::int AS yesterday,
        count(DISTINCT profile_id) FILTER (WHERE created_at >= ${yesterdayIso}::timestamptz)::int AS yesterday_savers,
        count(*) FILTER (WHERE created_at >= ${fromIso}::timestamptz AND (arrived_via IS NULL OR arrived_via <> 'list'))::int AS own_week,
        count(DISTINCT profile_id) FILTER (WHERE created_at >= ${fromIso}::timestamptz AND (arrived_via IS NULL OR arrived_via <> 'list'))::int AS own_week_savers,
        count(*) FILTER (WHERE created_at >= ${fromIso}::timestamptz AND arrived_via = 'list')::int AS from_lists_week,
        count(DISTINCT profile_id) FILTER (WHERE created_at >= ${fromIso}::timestamptz AND arrived_via = 'list')::int AS from_lists_week_savers
      FROM non_import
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
    await tx.execute(sql`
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
        -- Do not require status = 'live' on historical rows: a refresh after Seoul midnight supersedes the earlier version.
        (SELECT count(DISTINCT tom.profile_id)::int
          FROM top_of_minds tom
          JOIN eligible e ON e.profile_id = tom.profile_id
          WHERE tom.profile_id IS NOT NULL AND tom.created_at < ${toIso}::timestamptz) AS people_with_top_of_mind,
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

  const [chatRow] = rowsOf<{
    people_week: number;
    messages_week: number;
    all_time_people: number;
    prior_people: number;
    total_messages: number;
  }>(
    await tx.execute(sql`
      WITH eligible AS (${eligible})
      SELECT
        count(DISTINCT m.profile_id) FILTER (WHERE m.created_at >= ${fromIso}::timestamptz)::int AS people_week,
        count(*) FILTER (WHERE m.created_at >= ${fromIso}::timestamptz)::int AS messages_week,
        count(DISTINCT m.profile_id)::int AS all_time_people,
        count(DISTINCT m.profile_id) FILTER (WHERE m.created_at < ${fromIso}::timestamptz)::int AS prior_people,
        count(*)::int AS total_messages
      FROM conversation_messages m
      JOIN conversations c ON c.id = m.conversation_id AND c.profile_id = m.profile_id AND c.deleted_at IS NULL
      JOIN eligible e ON e.profile_id = m.profile_id
      WHERE m.role = 'user'
        AND m.created_at < ${toIso}::timestamptz
    `),
  );

  const [mcpRow] = rowsOf<{ people_month: number; reads_month: number }>(
    await tx.execute(sql`
      WITH eligible AS (${eligible})
      SELECT
        count(DISTINCT mr.profile_id)::int AS people_month,
        count(*)::int AS reads_month
      FROM mcp_reads mr
      JOIN eligible e ON e.profile_id = mr.profile_id
      WHERE mr.read_at >= ${monthIso}::timestamptz
        AND mr.read_at < ${toIso}::timestamptz
    `),
  );

  const saverCounts = rowsOf<{ saves: number }>(
    await tx.execute(sql`
      WITH eligible AS (${eligible})
      SELECT count(*)::int AS saves
      FROM inspirations i
      JOIN eligible e ON e.profile_id = i.profile_id
      WHERE i.source = 'app'
        AND (i.arrived_via IS NULL OR i.arrived_via NOT IN ('list', 'import'))
        AND i.created_at >= ${fromIso}::timestamptz
        AND i.created_at < ${toIso}::timestamptz
      GROUP BY i.profile_id
    `),
  );

  const wayRows = rowsOf<{ way: 'words' | 'link' | 'photo' | 'voice' | 'file' | 'chat'; people: number }>(
    await tx.execute(sql`
      WITH eligible AS (${eligible})
      SELECT way, count(DISTINCT profile_id)::int AS people
      FROM (
        SELECT i.profile_id,
          CASE
            WHEN i.arrived_via = 'chat' OR i.text ~ '(^|\n)>' THEN 'chat'
            WHEN EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id AND a.type = 'link') THEN 'link'
            WHEN EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id AND a.type = 'image') THEN 'photo'
            WHEN EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id AND a.type = 'audio') THEN 'voice'
            WHEN EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id AND a.type = 'file') THEN 'file'
            ELSE 'words'
          END AS way
        FROM inspirations i
        JOIN eligible e ON e.profile_id = i.profile_id
        WHERE i.source = 'app'
          AND (i.arrived_via IS NULL OR i.arrived_via NOT IN ('list', 'import'))
          AND i.created_at >= ${fromIso}::timestamptz
          AND i.created_at < ${toIso}::timestamptz
      ) AS shaped
      GROUP BY way
    `),
  );
  const waysToSave = { words: 0, link: 0, photo: 0, voice: 0, file: 0, chat: 0 };
  for (const row of wayRows) {
    waysToSave[row.way] = Number(row.people ?? 0);
  }

  const [answerRow] = rowsOf<{
    true_events: number;
    partly_events: number;
    not_true_events: number;
    true_people: number;
    partly_people: number;
    not_true_people: number;
  }>(
    await tx.execute(sql`
      WITH eligible AS (${eligible}),
      all_verdicts AS (
        SELECT f.profile_id, f.value::text AS verdict
        FROM feedback f
        JOIN eligible e ON e.profile_id = f.profile_id
        WHERE f.created_at >= ${fromIso}::timestamptz AND f.created_at < ${toIso}::timestamptz
        UNION ALL
        SELECT w.profile_id, w.verdict
        FROM week_readings w
        JOIN eligible e ON e.profile_id = w.profile_id
        WHERE w.verdict IS NOT NULL
          AND w.answered_at >= ${fromIso}::timestamptz AND w.answered_at < ${toIso}::timestamptz
        UNION ALL
        SELECT t.profile_id, t.verdict
        FROM tonight_lines t
        JOIN eligible e ON e.profile_id = t.profile_id
        WHERE t.verdict IS NOT NULL
          AND t.answered_at >= ${fromIso}::timestamptz AND t.answered_at < ${toIso}::timestamptz
      )
      SELECT
        count(*) FILTER (WHERE verdict = 'true')::int AS true_events,
        count(*) FILTER (WHERE verdict = 'partly')::int AS partly_events,
        count(*) FILTER (WHERE verdict = 'not_true')::int AS not_true_events,
        count(DISTINCT profile_id) FILTER (WHERE verdict = 'true')::int AS true_people,
        count(DISTINCT profile_id) FILTER (WHERE verdict = 'partly')::int AS partly_people,
        count(DISTINCT profile_id) FILTER (WHERE verdict = 'not_true')::int AS not_true_people
      FROM all_verdicts
    `),
  );

  const [weekReadRow] = rowsOf<{ given: number; answered: number }>(
    await tx.execute(sql`
      WITH eligible AS (${eligible})
      SELECT
        count(DISTINCT w.profile_id)::int AS given,
        count(DISTINCT w.profile_id) FILTER (
          WHERE w.verdict IS NOT NULL
            AND w.answered_at >= ${fromIso}::timestamptz
            AND w.answered_at < ${toIso}::timestamptz
        )::int AS answered
      FROM week_readings w
      JOIN eligible e ON e.profile_id = w.profile_id
      WHERE w.written_at >= ${fromIso}::timestamptz
        AND w.written_at < ${toIso}::timestamptz
    `),
  );

  const [putRightRow] = rowsOf<{ people: number }>(
    await tx.execute(sql`
      WITH eligible AS (${eligible}),
      corrected AS (
        SELECT f.profile_id
        FROM feedback f
        JOIN eligible e ON e.profile_id = f.profile_id
        WHERE f.correction_text IS NOT NULL
          AND btrim(f.correction_text) <> ''
          AND f.created_at >= ${fromIso}::timestamptz
          AND f.created_at < ${toIso}::timestamptz
        UNION
        SELECT m.profile_id
        FROM conversation_messages m
        JOIN eligible e ON e.profile_id = m.profile_id
        WHERE m.corrects_message_id IS NOT NULL
          AND m.created_at >= ${fromIso}::timestamptz
          AND m.created_at < ${toIso}::timestamptz
      )
      SELECT count(DISTINCT profile_id)::int AS people FROM corrected
    `),
  );

  return suppressMemoryCounts({
    totalAccounts: Number(baseRow?.total_accounts ?? 0),
    activeYesterday: Number(baseRow?.active_yesterday ?? 0),
    activeWeek: Number(baseRow?.active_week ?? 0),
    savers: saverCounts.length,
    countsPerSaver: saverCounts.map((row) => Number(row.saves ?? 0)),
    inspirations: {
      total: Number(inspRow?.total ?? 0),
      allTimeSavers: Number(inspRow?.all_time_savers ?? 0),
      priorSavers: Number(inspRow?.prior_savers ?? 0),
      week: Number(inspRow?.week ?? 0),
      weekSavers: Number(inspRow?.week_savers ?? 0),
      earlierWeekSavers: Number(inspRow?.earlier_week_savers ?? 0),
      yesterday: Number(inspRow?.yesterday ?? 0),
      yesterdaySavers: Number(inspRow?.yesterday_savers ?? 0),
      ownWeek: Number(inspRow?.own_week ?? 0),
      ownWeekSavers: Number(inspRow?.own_week_savers ?? 0),
      fromListsWeek: Number(inspRow?.from_lists_week ?? 0),
      fromListsWeekSavers: Number(inspRow?.from_lists_week_savers ?? 0),
    },
    layers: {
      peopleWithInspirations: Number(layerRow?.people_with_inspirations ?? 0),
      peopleWithSignals: Number(layerRow?.people_with_signals ?? 0),
      activeSignals: Number(layerRow?.active_signals ?? 0),
      peopleWithTopOfMind: Number(layerRow?.people_with_top_of_mind ?? 0),
      peopleWithPrinciples: Number(layerRow?.people_with_principles ?? 0),
      heldPrinciples: Number(layerRow?.held_principles ?? 0),
    },
    chats: {
      peopleWeek: Number(chatRow?.people_week ?? 0),
      messagesWeek: Number(chatRow?.messages_week ?? 0),
      allTimePeople: Number(chatRow?.all_time_people ?? 0),
      priorPeople: Number(chatRow?.prior_people ?? 0),
      totalMessages: Number(chatRow?.total_messages ?? 0),
    },
    mcp: {
      peopleMonth: Number(mcpRow?.people_month ?? 0),
      readsMonth: Number(mcpRow?.reads_month ?? 0),
    },
    waysToSave,
    fromSharedLists: Number(inspRow?.from_lists_week_savers ?? 0),
    answers: {
      trueEvents: Number(answerRow?.true_events ?? 0),
      partlyEvents: Number(answerRow?.partly_events ?? 0),
      notTrueEvents: Number(answerRow?.not_true_events ?? 0),
      truePeople: Number(answerRow?.true_people ?? 0),
      partlyPeople: Number(answerRow?.partly_people ?? 0),
      notTruePeople: Number(answerRow?.not_true_people ?? 0),
    },
    weekReadingsGiven: Number(weekReadRow?.given ?? 0),
    weekReadingsAnswered: Number(weekReadRow?.answered ?? 0),
    putRight: Number(putRightRow?.people ?? 0),
  });
}

async function readSharedListsSection(
  tx: Tx,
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
  const reachByList = listIds.length ? await countListReach(tx, listIds, { before: todayStart }) : new Map();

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
        savers: reach
          ? reach.itemSavers.has(item.id)
            ? reach.itemSavers.get(item.id)!
            : heldBack(0, reach.savedRaw, reach.openedRaw, reach.couldOpenRaw)
          : 0,
      })),
    };
  });

  const [followRow] = rowsOf<{
    savers: number;
    with_thought: number;
    settled: number;
    own_save_within_7d: number;
    list_savers_week: number;
  }>(
    await tx.execute(sql`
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
            AND i.created_at < ${todayStart.toISOString()}::timestamptz) AS own_save_within_7d,
        (SELECT count(DISTINCT i.profile_id)::int
          FROM inspirations i
          JOIN eligible e ON e.profile_id = i.profile_id
          WHERE i.source = 'app'
            AND i.arrived_via = 'list'
            AND i.created_at >= ${weekStart.toISOString()}::timestamptz
            AND i.created_at < ${todayStart.toISOString()}::timestamptz) AS list_savers_week
    `),
  );

  return {
    lists,
    afterSaving: suppressAfterSavingCounts({
      savers: Number(followRow?.savers ?? 0),
      withThought: Number(followRow?.with_thought ?? 0),
      settled: Number(followRow?.settled ?? 0),
      ownSaveWithin7Days: Number(followRow?.own_save_within_7d ?? 0),
      fromSharedListsWeek: Number(followRow?.list_savers_week ?? 0),
    }),
  };
}

async function readProgramsSection(
  tx: Tx,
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
    const outcomes = await readOutcomesReport(tx, cohort.id, {
      excludeAdminEmails: opts.adminEmails,
      requireConsent: true,
      before: opts.bounds.todayStart,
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

const SNAPSHOT_SCHEMA_VERSION = 2;

interface FrozenDailySnapshot {
  version: number;
  people: AnalyticsSection<AdminPeopleSection>;
  memory: AnalyticsSection<AdminMemorySection>;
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
    state: 'ok',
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
  fn: (tx: Tx) => Promise<T>,
  deadline?: { startedAt: number; limitMs: number },
): Promise<AnalyticsSection<T>> {
  const remainingMs = deadline ? deadline.limitMs - (Date.now() - deadline.startedAt) : 3000;
  if (deadline && remainingMs <= 0) {
    console.error('[admin-analytics]', section, 'deadline_exceeded');
    return { state: 'failed' };
  }
  // Cap per-statement timeout to both 3000ms and the remaining overall page budget.
  const stmtTimeoutMs = Math.max(100, Math.min(3000, Math.floor(remainingMs)));
  try {
    const data = await db.transaction(async (tx) => {
      await tx.execute(sql`SET TRANSACTION READ ONLY`);
      await tx.execute(sql.raw(`SET LOCAL statement_timeout = '${stmtTimeoutMs}'`));
      return fn(tx);
    });
    return { state: 'ok', ...data };
  } catch (error) {
    console.error('[admin-analytics]', section, extractErrorCode(error));
    return { state: 'failed' };
  }
}

export interface AdminAnalyticsReaders {
  running?: (tx: Tx) => Promise<AdminRunningSection>;
  people?: (tx: Tx) => Promise<AdminPeopleSection>;
  memory?: (tx: Tx) => Promise<AdminMemorySection>;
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
    opts.runningReader ?? ((tx) => readRunningSection(tx, { now, cohortsOn: opts.cohortsOn, adminEmails, signupConfig: opts.signupConfig })),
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
      ((tx) => readRunningSection(tx, { now, cohortsOn: opts.cohortsOn, adminEmails, signupConfig: opts.signupConfig })),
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

  const cachedPeople = stored.people?.state === 'ok' ? stored.people : null;
  const cachedMemory = stored.memory?.state === 'ok' ? stored.memory : null;
  const cachedSharedLists =
    stored.sharedLists && (stored.sharedLists.state === 'ok' || stored.sharedLists.state === 'off')
      ? stored.sharedLists
      : null;
  const cachedPrograms =
    stored.programs && (stored.programs.state === 'ok' || stored.programs.state === 'off')
      ? stored.programs
      : null;

  let people: AnalyticsSection<AdminPeopleSection> =
    cachedPeople ??
    (await runSection(
      db,
      'people',
      opts.readers?.people ?? ((tx) => readPeopleSection(tx, { bounds, adminEmails })),
      deadline,
    ));

  let memory: AnalyticsSection<AdminMemorySection> =
    cachedMemory ??
    (await runSection(
      db,
      'memory',
      opts.readers?.memory ?? ((tx) => readMemorySection(tx, { bounds, adminEmails })),
      deadline,
    ));

  let sharedLists: AnalyticsCohortSection<AdminSharedListsSection> =
    cachedSharedLists ??
    (opts.cohortsOn
      ? await runSection(
          db,
          'sharedLists',
          opts.readers?.sharedLists ?? ((tx) => readSharedListsSection(tx, { bounds, adminEmails })),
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
            ((tx) => readProgramsSection(tx, { bounds, adminProfileId: opts.adminProfileId, adminEmails, deadline })),
          deadline,
        )
      : { state: 'off' });

  // Persist each finished-day section independently as soon as it succeeds, merging into any existing
  // frozen snapshot with right-side precedence (`EXCLUDED || existing`) so an already-frozen section
  // can never be overwritten and concurrent first loads return the identical stored snapshot.
  const freshPatch: Partial<FrozenDailySnapshot> = {};
  if (!cachedPeople && people.state === 'ok') freshPatch.people = people;
  if (!cachedMemory && memory.state === 'ok') freshPatch.memory = memory;
  if (!cachedSharedLists && (sharedLists.state === 'ok' || sharedLists.state === 'off')) {
    freshPatch.sharedLists = sharedLists;
  }
  if (!cachedPrograms && (programs.state === 'ok' || programs.state === 'off')) {
    freshPatch.programs =
      programs.state === 'ok'
        ? { state: 'ok', rows: programs.rows.map((row) => ({ ...row, runs: false })) }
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
          DO UPDATE SET payload = EXCLUDED.payload || admin_analytics_snapshots.payload
          RETURNING payload
        `),
      );
      const winning = mergedRows[0]?.payload;
      if (winning && winning.version === SNAPSHOT_SCHEMA_VERSION) {
        if (winning.people?.state === 'ok') people = winning.people;
        if (winning.memory?.state === 'ok') memory = winning.memory;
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
    people,
    memory,
    sharedLists,
    programs,
  };
}
