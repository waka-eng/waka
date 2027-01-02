/**
 * Client for `/api/admin/analytics` and `/api/admin/analytics/status`
 * — mirrors `packages/api/src/lib/admin-analytics.ts` (goal `admin-console`).
 */
import { apiPath, getJson } from "./http";
import { cachedRead } from "./read-cache";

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

export type JourneyWay = "words" | "photo" | "link" | "voice" | "file" | "chat" | "share" | "list";
export type JourneyHabit = "answered" | "savedThree" | "chatted" | "share" | "photo" | "voice";
export type AnswerAbout = "save" | "guess" | "home" | "week";
export type AnswerSaid = "me" | "moved" | "think" | "try" | "partly" | "no";

export interface JourneyWeek {
  /** People who saved, wrote or answered: stayed + fresh + back. */
  took: number;
  stayed: number;
  fresh: number;
  back: number;
  /** Took part the week before, and nothing this week. */
  quiet: number;
  /** On one day of the week, on two, up to seven. */
  days: number[];
  ways: Record<JourneyWay, number>;
  answers: Record<AnswerAbout, Record<AnswerSaid, number>>;
  /** Monday to Sunday, each in eight parts of three hours. */
  times: number[];
}
export interface JourneyStop {
  people: number;
  saves: number;
  did: Record<JourneyHabit, number>;
  /** Null until everybody who joined that week has had two whole weeks. */
  cameBack: number | null;
  didAndCameBack: Record<JourneyHabit, number> | null;
}
export interface JourneyJoiners {
  joined: number;
  /** Still here in their own first week, second, and on. */
  kept: number[];
  /** Saved nothing, saw no line, answered nothing, answered. */
  stops: JourneyStop[] | null;
}
export interface JourneyGroup { weeks: JourneyWeek[]; joiners: JourneyJoiners[] }
/** Two groups that share nobody; the newest week first. */
export interface ApiAdminJourney { weeks: Array<{ from: string; to: string }>; groups: Record<"program" | "other", JourneyGroup> }

export interface ApiAdminWorkDay { day: string; lineMedianMs: AnalyticsCount; saves: number; noLine: number; replies: number; failedReplies: number; failedWork: number }
/** One finished day, or one whole week of them. */
export interface ApiAdminActivityPoint { from: string; to: string; opened: AnalyticsCount; tookPart: number; joined: number; saved: number }
export interface ApiAdminTotals {
  accounts: number;
  newAccounts: { yesterday: number; week: number };
  /** Of those who joined this week and have had their first 24 hours. */
  firstDay: { joined: number; saved: number; gotLine: number };
  /** Opened it this week and in the three weeks before. */
  returning: AnalyticsCount;
  tookPart: number;
  /** Seven days, and twelve whole weeks; the oldest first. */
  daily: ApiAdminActivityPoint[];
  weekly: ApiAdminActivityPoint[];
  opened: { yesterday: AnalyticsCount; week: AnalyticsCount; month: AnalyticsCount };
  /** The first day an opening was written down. */
  openedSince: string | null;
  /** Null while nobody can use WAKA without an account. */
  guests: { live: number; withSaves: number; saves: number; startedYesterday: number } | null;
  inspirations: { total: number; week: number; yesterday: number; ownWeek: number; fromListsWeek: number };
  /** People who saved one of their own this week, and how many the one in the middle saved. */
  savers: { people: number; middle: AnalyticsCount };
  /** What people have now. */
  layers: { inspirations: number; signals: number; activeSignals: number; topOfMind: number; principles: number; heldPrinciples: number };
  chats: { peopleWeek: number; messagesWeek: number; medianPerPerson: AnalyticsCount; totalMessages: number };
  mcp: { peopleMonth: number; readsMonth: number };
  weekReadings: { given: number; answered: number };
  putRight: number;
  work: { lineMedianMs: AnalyticsCount; lineP90Ms: AnalyticsCount; days: ApiAdminWorkDay[] };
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
  journey: AnalyticsSection<ApiAdminJourney>;
  totals: AnalyticsSection<ApiAdminTotals>;
  sharedLists: AnalyticsCohortSection<ApiAdminSharedListsSection>;
  programs: AnalyticsCohortSection<ApiAdminProgramsSection>;
}

export interface ApiAdminAnalyticsStatus {
  asOf: string;
  cohorts: boolean;
  running: AnalyticsSection<ApiAdminRunningSection>;
}

export async function fetchAdminAnalyticsStatus(signal?: AbortSignal): Promise<ApiAdminAnalyticsStatus> {
  return cachedRead(
    "admin:analytics:status",
    () =>
      getJson<ApiAdminAnalyticsStatus>(
        apiPath("/admin/analytics/status"),
        "Failed to load admin status",
      ),
    { ttlMs: 15_000, signal },
  );
}

export async function fetchAdminAnalytics(signal?: AbortSignal): Promise<ApiAdminAnalytics> {
  return getJson<ApiAdminAnalytics>(
    apiPath("/admin/analytics"),
    "Failed to load analytics",
    signal,
  );
}
