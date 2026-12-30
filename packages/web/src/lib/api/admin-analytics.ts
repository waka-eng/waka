/**
 * Client for `/api/admin/analytics` and `/api/admin/analytics/status`
 * — mirrors `packages/api/src/lib/admin-analytics.ts` (goal `admin-console`).
 */
import { apiPath, getJson } from "./http";

export type AnalyticsCount = number | null;
export interface ApiAnalyticsQuery { id: string; sql: string }
/** `countedAt` and `queries`: when the numbers were read, and the SQL that read them. */
export interface ApiAnalyticsAsked { countedAt?: string; queries?: ApiAnalyticsQuery[] }
type AnalyticsSection<T> = ({ state: "ok" } & ApiAnalyticsAsked & T) | { state: "failed" };
type AnalyticsCohortSection<T> = AnalyticsSection<T> | { state: "off" };

export type FailedJobKind = "reading" | "replies" | "lines" | "pictures" | "other";
export type NeedsLookReason = "waiting" | "failed" | "signups" | "spend";

interface ApiAdminRunningSection {
  needsLook: NeedsLookReason[];
  waiting: { overdue: number; oldestMs: number; stuck: number };
  failed: Array<{ kind: FailedJobKind; jobs: number }>;
  answerTime: Record<"line" | "reply", { medianMs: AnalyticsCount; p90Ms: AnalyticsCount }>;
  atHourlyLimit: AnalyticsCount;
  signups: { mode: "limited" | "unlimited" | "closed"; busiestHour: AnalyticsCount; limit: number | null };
  spend: Array<{ groupId: string; name: string; usd: AnalyticsCount; paceUsd: AnalyticsCount; ceilingUsd: number }>;
}

export interface ApiAdminDailyPoint {
  day: string;
  /** Null for a day before openings were written down. */
  activeUsers: AnalyticsCount;
  tookPart?: AnalyticsCount;
  newAccounts: AnalyticsCount;
  savedInspirations: AnalyticsCount;
}

export interface ApiAdminWeeklyPoint extends Omit<ApiAdminDailyPoint, "day"> { from: string; to: string }

interface ApiAdminPeopleSection {
  totalAccounts?: AnalyticsCount;
  newAccounts: { yesterday: AnalyticsCount; earlier: AnalyticsCount; week: AnalyticsCount };
  firstDay: { saved: AnalyticsCount; gotLine: AnalyticsCount };
  active: { yesterday: AnalyticsCount; week: AnalyticsCount; month?: AnalyticsCount };
  /** The first day an opening was written down. */
  activeSince?: string | null;
  tookPart?: { yesterday: AnalyticsCount; week: AnalyticsCount; month: AnalyticsCount };
  returningWeek?: AnalyticsCount;
  guests?: {
    live: AnalyticsCount;
    withSaves: AnalyticsCount;
    saves: AnalyticsCount;
    startedYesterday: AnalyticsCount;
  };
  daily?: ApiAdminDailyPoint[];
  /** Twelve whole weeks, the last one the week the cards show. */
  weekly?: ApiAdminWeeklyPoint[];
}

interface ApiAdminMemorySection {
  inspirations?: {
    total: AnalyticsCount;
    week: AnalyticsCount;
    yesterday: AnalyticsCount;
    ownWeek: AnalyticsCount;
    fromListsWeek: AnalyticsCount;
  };
  layers?: {
    peopleWithInspirations: AnalyticsCount;
    peopleWithSignals: AnalyticsCount;
    activeSignals: AnalyticsCount;
    peopleWithTopOfMind: AnalyticsCount;
    peopleWithPrinciples: AnalyticsCount;
    heldPrinciples: AnalyticsCount;
  };
  chats?: {
    peopleWeek: AnalyticsCount;
    messagesWeek: AnalyticsCount;
    totalMessages: AnalyticsCount;
  };
  mcp?: {
    peopleMonth: AnalyticsCount;
    readsMonth: AnalyticsCount;
  };
  savers: AnalyticsCount;
  medianPerSaver: AnalyticsCount;
  waysToSave: Record<"words" | "link" | "photo" | "voice" | "file" | "chat", AnalyticsCount>;
  fromSharedLists: AnalyticsCount;
  answers: Record<"true" | "partly" | "notTrue", AnalyticsCount>;
  weekReadings: { given: AnalyticsCount; answered: AnalyticsCount };
  putRight: AnalyticsCount;
}

interface ApiAdminSharedListsSection {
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

interface ApiAdminProgramOutcomeFigures {
  saved: AnalyticsCount;
  putInCohort: AnalyticsCount;
  givenReading: AnalyticsCount;
  answeredReading: AnalyticsCount;
  readingTrueOrPartly: AnalyticsCount;
  metSomeone: AnalyticsCount;
  bothKeepTalking: AnalyticsCount;
  inPod: AnalyticsCount;
  podMetTwice: AnalyticsCount;
  podMadeSomething: AnalyticsCount;
}

interface ApiAdminProgramsSection {
  rows: Array<{
    id: string;
    name: string;
    runs: boolean;
    belowFloor: boolean;
    students: AnalyticsCount;
    figures: ApiAdminProgramOutcomeFigures | null;
  }>;
}

export interface ApiAdminAnalytics {
  asOf: string;
  days: { from: string; to: string };
  running: AnalyticsSection<ApiAdminRunningSection>;
  people: AnalyticsSection<ApiAdminPeopleSection>;
  memory: AnalyticsSection<ApiAdminMemorySection>;
  sharedLists: AnalyticsCohortSection<ApiAdminSharedListsSection>;
  programs: AnalyticsCohortSection<ApiAdminProgramsSection>;
}

export interface ApiAdminAnalyticsStatus {
  asOf: string;
  cohorts: boolean;
  running: AnalyticsSection<ApiAdminRunningSection>;
}

export async function fetchAdminAnalyticsStatus(signal?: AbortSignal): Promise<ApiAdminAnalyticsStatus> {
  return getJson<ApiAdminAnalyticsStatus>(
    apiPath("/admin/analytics/status"),
    "Failed to load admin status",
    signal,
  );
}

export async function fetchAdminAnalytics(signal?: AbortSignal): Promise<ApiAdminAnalytics> {
  return getJson<ApiAdminAnalytics>(
    apiPath("/admin/analytics"),
    "Failed to load analytics",
    signal,
  );
}
