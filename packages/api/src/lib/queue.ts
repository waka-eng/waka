import { profileIsGuest } from "./guest-profile.js";
import {indexEmbeddingSource,EmbeddingIndexNeedsRetry} from './embedding-indexer.js';
import {readEmbeddingIndexPolicy} from './embedding-index-coordination.js';
import {EMBEDDING_2_SPACE} from './embedding-2-space.js';
import {EmbeddingPolicyWait,embeddingPolicyWaitBlocked} from './embedding-policy-wait.js';
import {EmbeddingProviderUnavailableError,configuredEmbeddingClient} from './embedding-provider.js';
/**
 * Postgres is the queue.
 *
 * There is no broker. Work is a row in `background_jobs`, claimed with an
 * atomic `UPDATE … FOR UPDATE SKIP LOCKED`, retried with exponential backoff,
 * and swept by two things: an in-process timer for the single-process case
 * (local dev, the monolith) and a cron-driven Lambda for the deployed case.
 *
 * Keeping the queue in the same transaction-capable store as the data is what
 * makes it correct: a job can never reference a row that was rolled back, and
 * an enqueue that participates in the caller's transaction is atomic with the
 * write that motivated it.
 *
 * Four mechanics carry the weight, and all four are worth keeping in mind
 * when changing anything here:
 *
 *   - **Idempotency keys.** A unique partial index on `idempotency_key`
 *     collapses duplicate enqueues of the same work into one row, so a route
 *     that fires on every save does not need to know whether it already did.
 *   - **Stale-lock reclaim.** A worker that dies mid-job leaves a `running`
 *     row locked. Anything locked longer than `STALE_LOCK_SECONDS` is
 *     claimable again — without it, one crashed Lambda strands the job.
 *   - **Backoff to a terminal state.** Attempts are counted at claim time;
 *     once they exceed `maxAttempts` the row becomes `failed` and stays put,
 *     with its sanitized error, rather than looping forever.
 *   - **A per-account model budget.** Every job type ends in a call against
 *     one shared Gemini key, and this loop used to drain strictly oldest-first
 *     regardless of whose work it was. An account past its rolling-hour budget
 *     has its due backlog pushed out by `run_after` — the same mechanism as
 *     retry backoff — and the loop moves on to somebody else's work instead of
 *     spending the key on one tenant. See lib/model-budget.ts for the rule.
 *
 * Four of the job types are the pipeline:
 *   enrich_attachment          → read what was saved (page body, image text)
 *   derive_signals             → extract → embed → match-or-mint (layer 2)
 *   refresh_top_of_mind        → re-synthesize a profile's artifact (layer 3)
 *   refresh_group_top_of_mind  → RETIRED with the room engine (2026-10-17);
 *                                the worker settles any queued row unrun
 *
 * The fifth, `reembed_signal`, is here for the budget rather than for the
 * pipeline. It is the one model call a person's own request used to make
 * inline — the edit route re-embedding a rewritten statement — and a call made
 * inside a Hono handler is a call the drain never sees. The rule this file now
 * holds to is flat: if it spends the shared key, it is a row in this table.
 *
 *
 * WHAT IS WHERE
 *
 * The banner comments below are the file's table of contents, in this order:
 *
 *   Enqueue            putting work on the queue, and coalescing duplicates
 *   Drain scheduling   how something wakes up to take it
 *   Drain              the loop: peek, price the account, claim, run, settle
 *   The job router     what each of the five job types actually does
 *   Claim / complete   the SQL, including the predicate the loop depends on
 *   Small helpers      dates, backoff arithmetic, error sanitizing
 *
 *
 * WHY THIS FILE IS LONG, AND STAYS THAT WAY
 *
 * `docs/goals/a-codebase-you-can-navigate.md` asks every file over 800 lines
 * to either split or say plainly why it is one thing. This one is one thing.
 * That was measured before it was claimed, and here is the measurement.
 *
 * Enqueueing, the wake-up, the drain loop and the job router are not four
 * neighbours sharing a file. They are a closed loop: enqueueing schedules a
 * drain, the drain runs the router, and the router enqueues the next step —
 * which is what the generation pipeline *is*. A save becomes a signal becomes
 * a top of mind because each stage puts the following stage back on this
 * queue. Seven functions sit inside that loop: `enqueueKeyedJob`,
 * `enqueueDeriveSignals`, `enqueueTopOfMindRefresh`,
 * `scheduleBackgroundJobDrain`, `scheduleNextPendingBackgroundJobDrain`,
 * `drainBackgroundJobs` and `processBackgroundJob`. Any file boundary drawn
 * between them is an import cycle. That is not a style opinion; it is the
 * module graph saying the same thing this paragraph says.
 *
 * Three parts could move without a cycle — the SQL below, the payload
 * parsers, and the date and backoff helpers. Taking all three out lands this
 * file near 770 lines at the cost of a 52-line file and a 31-line file, and
 * the reason not to is the budget.
 *
 * The per-account budget is a guard, and what it guards is the claim. It
 * reads as policy in `drainBackgroundJobs` — peek the head, price the
 * account, defer or claim — but it is only *correct* because of three facts
 * that live in the SQL at the bottom of this file, and not one of the three
 * is expressed in a type:
 *
 *   1. `readBackgroundJobQueueHead` and `claimNextBackgroundJob` must choose
 *      the same row, and they do only because they share
 *      `runnableBackgroundJobPredicate` and `RUNNABLE_JOB_ORDER`. Were those
 *      to drift apart, the loop would price one account's budget and then run
 *      a different account's job, and nothing anywhere would fail.
 *   2. The meter the budget counts is `started_at`, and the only writer of it
 *      is the claim. A claim that stopped stamping it would leave every
 *      account reading zero spend forever: the cap would vanish in silence,
 *      with no compile error and no red test, because a test that substitutes
 *      the store never executes this SQL at all.
 *   3. Deferral moves `run_after`, and `run_after` is one arm of the runnable
 *      predicate. If the predicate stopped reading it, deferring would move
 *      nothing and the loop would spin on the same head forever.
 *
 * `BackgroundJobStore` looks like the seam to split on. It is not; it is a
 * test seam. Six method signatures, none of which can state any of the three
 * facts above. Putting the SQL behind it in a second file would leave the
 * guard here and the reasons it works one hop away, which is exactly how a
 * guard stops guarding without anyone noticing. This budget has already been
 * incomplete once: it shipped while `PATCH /api/signals/:id` still embedded
 * inline, one model call per request, on a route any account holder can drive
 * as fast as their connection allows — the door beside the metered one. That
 * is why `enqueueSignalReembed` exists and why
 * `routes/model-spend-stays-on-the-queue.test.ts` exists. A rule that has
 * been incomplete once is a rule to keep somewhere it can be read whole.
 *
 * One thing this file's length is NOT hiding: every database call it makes is
 * a single statement, so each is atomic on its own. The claim in particular
 * is one `UPDATE` whose `SELECT … FOR UPDATE SKIP LOCKED` is its own
 * subquery, so choosing the row, locking it, and marking it started cannot
 * come apart. The one gap that does exist is deliberate and documented at the
 * top of the drain loop: the head peek is a separate statement from the
 * claim, so two workers racing can let one over-budget job through per race.
 * Bounded, self-correcting on the next pass, and far cheaper than a lock
 * across the whole queue.
 *
 * If this file grows again, the thing to extract is the SQL — but only
 * together with the budget policy it serves, into one file that holds both.
 * Splitting the guard from the claim is the one move that must not be made.
 */

import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import {AsyncLocalStorage} from 'node:async_hooks';

import {
  type BackgroundJob,
  type BackgroundJobResult,
  backgroundJobs,
  backgroundJobTypeValues,
  type BackgroundJobStatus,
  type DeriveSignalsPayload,
  type ReviewSignalSupportPayload,
  type AssessSignalSupportPayload,
  type EnrichAttachmentPayload,
  type GenerateReflectionQuestionPayload,
  type GenerateReviewQuestionPayload,
  type ReembedSignalPayload,
  type RefreshTopOfMindPayload,
  profiles,
  inspirations,
  generationRevisions,
  signalEvidence,
  attachments,
  hunches,
  reviewSessions,
} from "../db/index.js";
import { getDb } from "./db.js";
import { databaseSqlState, safeErrorDiagnostic } from './error-diagnostics.js';
import { InputsMovedError } from './generation-revision.js';
import { derivationRetryDispatchState } from './job-failure-recovery.js';
import { deliverTerminalJobNotices } from './job-failure-notices.js';
import { OpenRouterHttpError } from './openrouter-http.js';
import { OpenAiHttpError } from './openai-http.js';
import { AnthropicHttpError } from './anthropic-http.js';
import { ModelConfigurationError } from './model-routing.js';
import {recordPerformanceStage} from './performance-stages.js';
import { z } from 'zod';
import { BackgroundJobHeldError } from './background-job-hold.js';
import { chargeCohortSpend, cohortSpendHold, type CohortSpendHold } from './cohort-spend.js';
import { meterModelSpend } from './model-spend-meter.js';
import { recordOperationalFault } from './operational-fault.js';
import {QUEUE_RECOVERY_LIMITS,type QueueRecoveryState} from './queue-recovery.js';
import { loadPendingSignalSupportSources } from './signal-support-state.js';
import { reviewSignalSupport, SUPPORT_REVIEW_BATCH_SIZE } from './signal-support-review.js';
import { applySignalSupportReview } from './signal-support-apply.js';
import { SupportSourceUnavailableError } from './signal-support-review.js';
import { isRetiredGroupWork, retiredGroupWork, withoutLegacyGroupDestination } from './retired-group-work.js';
import { bindInspirationSupportReading } from './inspiration-processing.js';
import { getDefaultModelProvider, MalformedModelOutputError, ModelDidNotAnswerError } from "./model-provider.js";
import { InspirationProcessingUnavailableError, recordInspirationProcessingRequest, recordInspirationReadingResult, type InspirationProcessingReceipt } from "./inspiration-processing.js";
import {
  type AccountModelUsage,
  assessModelBudget,
  modelBudgetStarts,
  modelBudgetWindowStart,
} from "./model-budget.js";
import { enrichAttachment } from "./signal-enrichment.js";
import {
  describeSignalDerivation,
  deriveSignalsForInspiration,
  reembedSignal,
} from "./signal-derivation.js";
import { isSupportedLocale } from "./locales.js";
import { loadReflectionQuestionContext } from './reflection-question-context.js';
import { hasLiveReading, hunchWindowIds, writeHunchForProfile } from './hunches.js';
import { cohortsAvailable, loadCohortMembership } from './cohorts.js';
import { momentIsTheirs } from './moment-notes.js';
import { hearPassage, sayInKorean } from './talk-passage.js';
import { quoteMarks, talkStore, TalkSoundUnavailableError } from './talk-recordings.js';
import { koreanForQuotes } from './talk-transcript.js';
import { tonightDue, writeTonightLine } from './tonight-line.js';
import { weekReadingJobKey, writeWeekReading } from './week-reading.js';
import { writePodSteps } from './pod-steps.js';
import { LATE_THOUGHT_MS, lateThoughtIsDue, writeSaveReaction } from './save-reactions.js';
import { lookForAskedAnswer, writeAskedAnswer } from './asked-before.js';
import { anythingSaid, recordSaveMoment } from './save-moment.js';
import { homeIsStill } from './still-days.js';
import { beingRead, clearOfTender, notTender } from './tender.js';
import { embeddingEchoes } from './save-echoes.js';
import { together } from './together.js';
import { checkTwinRelation, recordWhyTwin } from './save-twins.js';
import { peopleAvailable } from './people-base.js';
import { clearPeople, lookForPeople, sweepPeople } from './people-found.js';
import { takeDueTurns } from './people-answers.js';
import { dropFallenLines } from './people-lines.js';
import { weekChance } from './people-week.js';
import { introductionsAvailable, matchIntroductionsForProfile, sweepIntroductionPasses, type FollowUp, type SweepResult } from './introductions.js';
import { loadReviewQuestionContext } from './review-dialogue-context.js';
import { reconcilePrinciplesAfterSignalLoss, refreshPrinciplesForProfile } from "./principle-generation.js";
import { tendSignalGarden } from "./signal-gardener.js";
import {
  refreshTopOfMindForProfile,
  TopOfMindPublicationError,
  type TopOfMindRefreshDependencies,
} from "./top-of-mind-synthesis.js";

const DEFAULT_MAX_ATTEMPTS = 3;
const LOCK_DEFERRAL_DELAYS_MS = [15_000, 30_000, 60_000, 120_000, 240_000] as const;
export const STALE_LOCK_SECONDS = 15 * 60;
const HOSTED_LIVE_CLAIM_LIMIT = 4;

let drainScheduled = false;
let drainTimer: ReturnType<typeof setTimeout> | null = null;
let drainDueAt = 0;

export interface EnqueueResult {
  jobId: string;
  requestVersion: string;
  /**
   * False when an equivalent job was already waiting and this request joined
   * it. Callers surface it so a second "refresh" click can say the pass is
   * already coming rather than implying it started a new one.
   */
  created: boolean;
}

export interface DrainBackgroundJobsOptions {
  limit?: number;
  now?: Date;
  /** Recovery observes only work past grace; ordinary wake-ups remain immediate. */
  overdueOnly?:boolean;
  /** Invocation budget. Consult before reading the head and again before an attempt is acquired. */
  canClaim?: () => boolean;
  processor?: (job: BackgroundJob) => Promise<BackgroundJobResult | void>;
  /** Internal wake hint, never permission to claim. Rechecked after the drain
   * against the exact failed transition so later holds/deferrals invalidate it. */
  onTransientRetry?: (retry: BackgroundJobRetryWake) => void;
  onClaimed?: (job: BackgroundJob) => Promise<void>;
  onSettled?: (job: BackgroundJob) => Promise<void>;
  /**
   * Where the loop reads and writes its rows. Defaults to Postgres; a test
   * hands it a queue it can hold in memory, which is what makes the budget
   * rule below observable at all — see `BackgroundJobStore`.
   */
  store?: BackgroundJobStore;
}

export interface BackgroundJobRetryWake {
  id: string;
  profileId: string;
  attempts: number;
  updatedAt: Date;
  runAfter: Date;
}

export interface DrainBackgroundJobsResult {
  deadlineLimited?: true;
  claimed: number;
  succeeded: number;
  retried: number;
  failed: number;
  /**
   * Rows pushed past the head of the queue because their account had spent
   * its model budget. Deferred, never dropped: each one is still pending,
   * with a `run_after` naming the moment the window frees a slot.
   */
  deferred: number;
  /**
   * Jobs put back to sleep while waiting for cadence, support or a database
   * lock. The attempt is handed back.
   */
  held: number;
}

/**
 * The head of the queue, read without claiming it.
 *
 * The budget is per account and a job is owned by a profile, so the account
 * has to be resolved before the decision can be made — and it has to be made
 * before the claim, or a job would be started (and charged) only to be put
 * back.
 */
export interface RunnableJobHead {
  jobId: string;
  accountId: string;
  /** A person is looking at the screen for it, so the starts held back are for it too. */
  waited?: boolean;
  /** Retired room work: settled at the head, before any budget decision. */
  retired?: boolean;
  /**
   * True when this head is a `running` row being reclaimed from a worker that
   * died rather than a `pending` row waiting its turn.
   *
   * The budget governs *starting* work, and a reclaim is finishing work whose
   * start was already gated and already counted. It also cannot be deferred:
   * `run_after` is not what makes a stale row claimable, so pushing it would
   * move nothing and leave the same head in place forever — one abandoned job
   * would stop the queue for every account on the deployment.
   */
  reclaimed: boolean;
}

export interface DeferAccountBacklogInput {
  accountId: string;
  /** When the budget frees a slot; becomes the rows' `run_after`. */
  until: Date;
  now: Date;
  /** Only the work of this kind: what somebody waits on, or everything else. Left out: both. */
  waited?: boolean;
}

/**
 * Everything the drain loop asks its store for, in one place.
 *
 * This is a seam, not a portability layer: Postgres *is* the queue and there
 * will never be a second implementation in production. What it buys is a drain
 * loop that a unit test can run end to end against a queue it holds in memory.
 * The budget rule decides whether a person's work runs now or in an hour, and
 * a rule that has only ever executed against a live database is a rule nobody
 * has watched hold — the api unit suite runs on a bare checkout with no
 * database at all, so without this seam the cap would ship untested.
 */
export interface BackgroundJobStore {
  /** Whose work is next, without taking it. Null when nothing is runnable. */
  headOfQueue(now: Date,overdueBefore?:Date): Promise<RunnableJobHead | null>;
  /** Take the next runnable job and mark it started. */
  claimNext(now: Date, overdueBefore?: Date, canClaim?: () => boolean): Promise<ClaimedBackgroundJob | null>;
  /** What this account has already started since `since`. */
  usageForAccount(accountId: string, since: Date): Promise<AccountModelUsage>;
  /** Set when a cohort's monthly model ceiling is reached: whose work waits,
      and until when. Optional so in-memory stores need not model cohorts. */
  cohortSpendHold?(accountId: string, now: Date): Promise<CohortSpendHold | null>;
  /** Add what a job cost to its cohort's month. */
  chargeCohortSpend?(profileId: string, micros: number, now: Date): Promise<void>;
  /** Push this account's due, unstarted work out to `until`. Returns rows moved. */
  deferAccountBacklog(input: DeferAccountBacklogInput): Promise<number>;
  /** Settle a retired room-work head without claiming it. Optional so
   * in-memory stores need not model room work. */
  settleRetiredGroupWork?(jobId: string, now: Date): Promise<boolean>;
  /** Before waiting work is put off: words of dying, or of being hurt, are answered without a model (`care-now.ts`). */
  careBeforePuttingOff?(accountIds: readonly string[], now: Date): Promise<number>;
  markSucceeded(job: BackgroundJob, result: BackgroundJobResult | null): Promise<boolean>;
  markFailedOrPending(
    job: BackgroundJob,
    err: unknown,
    exhausted: boolean,
    now: Date,
    lockDeferral?: LockDeferral,
  ): Promise<void>;
  /** Put a claimed job back to sleep until `until` — a hold, not a failure:
      the claim's attempt is handed back and no error is recorded. */
  holdJob(job: BackgroundJob, until: Date, reason?: 'support' | 'cadence'): Promise<void>;
  holdForEmbeddingPolicy?(job: ClaimedBackgroundJob, retainClaimMeter: boolean): Promise<void>;
}

// ---------------------------------------------------------------------------
// Enqueue
// ---------------------------------------------------------------------------

/**
 * An idempotency key coalesces work that is *still in flight*. It does not
 * mean "this was done once, never again": a capture edited twice needs
 * distilling twice, and a job row that already succeeded is a record of the
 * previous edit, not a reason to skip the current one.
 *
 * Three cases, not two. A `pending` row is work not yet started, so a second
 * enqueue is the same work arriving twice and is absorbed — the debounce a
 * burst of saves depends on. A terminal row (`succeeded`/`failed`) means the
 * key now names new work, so it resets to pending with the fresh payload, a
 * cleared error, and a zeroed attempt count.
 *
 * A `running` row is the subtle one: the pass already read its inputs, so
 * absorbing a request that arrived after it started would lose that request
 * — the edit made mid-derivation would never re-derive. So a running row is
 * flagged `rerun_requested` instead, and the worker turns a flagged job back
 * to pending on completion. The trailing edge is kept, once, however many
 * enqueues land during the run.
 */
const TERMINAL_JOB_STATUS = sql`background_jobs.status IN ('succeeded'::background_job_status, 'failed'::background_job_status)`;
const RUNNING_JOB_STATUS = sql`background_jobs.status = 'running'::background_job_status`;
/**
 * THE CHOSEN RERUN TIME, ONE HELPER FOR EVERY PATH (code review, 2026-11-29).
 * Only the hunch job's asks choose one (`rerunAfterMs` stores
 * `payload.rerunAfter`); every other type is untouched. Every path that
 * clears `rerun_requested` (a settle on success or failure, a lock deferral,
 * a hold, an embedding policy hold, an abandoned lease, a claim) clears the
 * stored time with it, and every path that turns a flag into a pending run
 * starts it no sooner than that time, so a flagged rerun never fires back to
 * back and a stale time never outlives its flag.
 */
const RERUN_AFTER = sql`CASE WHEN type = 'generate_hunch'::background_job_type AND jsonb_typeof(payload) = 'object'
  THEN (payload->>'rerunAfter')::timestamptz END`;
/** When a flagged rerun may start: `base`, or the chosen time if later. */
export function rerunRunAfter(base: SQL): SQL {
  return sql`GREATEST(${base}, coalesce(${RERUN_AFTER}, ${base}))`;
}
/** The payload with the chosen rerun time cleared. */
export const WITHOUT_RERUN_AFTER = sql`CASE WHEN type = 'generate_hunch'::background_job_type AND jsonb_typeof(payload) = 'object'
  THEN payload - 'rerunAfter' ELSE payload END`;

/**
 * One enqueue path for every keyed job type, so the ON CONFLICT clause and
 * the drain scheduling cannot drift between call sites.
 */
async function enqueueKeyedJob(input: {
  profileId: string;
  type:
    | "enrich_attachment"
    | "derive_signals"
    | "review_signal_support"
    | "assess_signal_support"
    | "refresh_principles"
    | "reembed_signal"
    | "tend_signal_garden"
    | "generate_reflection_question"
    | "generate_review_question"
    | "generate_conversation_reply"
    | "derive_review_answer"
    | "generate_hunch"
    | "match_introductions"
    | "react_to_save"
    | "draw_save"
    | "answer_asked"
    | "write_week_reading"
    | "write_pod_steps"
    | "write_tonight_line"
    | "quote_marks";
  payload:
    | EnrichAttachmentPayload
    | DeriveSignalsPayload
    | ReviewSignalSupportPayload
    | AssessSignalSupportPayload
    | { profileId: string }
    | { profileId: string; reconcile: true; principleIds: string[] }
    | ReembedSignalPayload
    | GenerateReflectionQuestionPayload
    | GenerateReviewQuestionPayload
    | {conversationId:string;replyRequestId:string}
    | {answerId:string;sessionId:string;signalIds?:string[]}
    | GenerateHunchPayload
    | { inspirationId: string }
    | { conversationId: string; messageId: string }
    | { inspirationId: string; entryId: string }
    | { groupId: string }
    | { groupId: string; evening: string; due: string }
    | { momentId: string }
    | { reason: string };
  idempotencyKey: string;
  /** Not before this moment (default now). Used for an introduction's quiet lapse. */
  runAfter?: Date;
  /** One try only where a late or repeated answer is worth less than its cost. */
  maxAttempts?: number;
  /** An ask landing mid-run schedules the run it flags this long after the
   * ask (`payload.rerunAfter`, read when the run settles), so a steady
   * stream gets one run per window, never runs back to back. The first such
   * ask fixes the time; a later `pullEarlier` ask only moves it sooner. */
  rerunAfterMs?: number;
  /** A pending row's run moves to this ask's `runAfter` if that is sooner;
   * otherwise a pending row's time never moves, so no ask pulls it earlier
   * than a retry backoff, a hold or a budget deferral. */
  pullEarlier?: boolean;
}, transaction?: Pick<ReturnType<typeof getDb>, "execute">): Promise<EnqueueResult> {
  const rerunAt = input.rerunAfterMs === undefined ? null
    : sql`now() + (${input.pullEarlier ? 0 : input.rerunAfterMs} || ' milliseconds')::interval`;
  /* A guess from what was read before (`enqueueAnotherHunch`) is one no longer once something new is asked: what waits
     or runs again for that ask reads the new save as any guess does. */
  const payload = input.type === 'generate_hunch'
    ? sql`CASE WHEN jsonb_typeof(background_jobs.payload) = 'object' AND EXCLUDED.payload->'another' IS NULL THEN background_jobs.payload - 'another' ELSE background_jobs.payload END`
    : sql`background_jobs.payload`;
  const rows = await (transaction ?? getDb()).execute(sql<{ id: string }>`
    INSERT INTO background_jobs (profile_id, type, payload, max_attempts, idempotency_key, run_after)
    VALUES (
      ${input.profileId}::uuid,
      ${input.type}::background_job_type,
      ${JSON.stringify(input.payload)}::jsonb,
      ${input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS},
      ${input.idempotencyKey},
      coalesce(${input.runAfter?.toISOString() ?? null}::timestamptz, now())
    )
    ON CONFLICT (idempotency_key)
    WHERE idempotency_key IS NOT NULL
    DO UPDATE SET
      request_version = background_jobs.request_version + 1,
      status = CASE
        WHEN ${TERMINAL_JOB_STATUS} THEN 'pending'::background_job_status
        ELSE background_jobs.status
      END,
      payload = CASE
        WHEN ${TERMINAL_JOB_STATUS} THEN EXCLUDED.payload
        ${rerunAt ? sql`WHEN ${RUNNING_JOB_STATUS} AND jsonb_typeof(background_jobs.payload) = 'object' THEN jsonb_set(${payload}, '{rerunAfter}',
          to_jsonb(LEAST(coalesce((background_jobs.payload->>'rerunAfter')::timestamptz, ${rerunAt}), ${rerunAt})::text))` : sql``}
        ELSE ${payload}
      END,
      attempts = CASE WHEN ${TERMINAL_JOB_STATUS} THEN 0 ELSE background_jobs.attempts END,
      run_after = CASE
        WHEN ${TERMINAL_JOB_STATUS} THEN EXCLUDED.run_after
        ${input.pullEarlier ? sql`WHEN background_jobs.status = 'pending'::background_job_status THEN LEAST(background_jobs.run_after, EXCLUDED.run_after)` : sql``}
        ELSE background_jobs.run_after
      END,
      locked_at = CASE WHEN ${TERMINAL_JOB_STATUS} THEN NULL ELSE background_jobs.locked_at END,
      last_error = CASE WHEN ${TERMINAL_JOB_STATUS} THEN NULL ELSE background_jobs.last_error END,
      rerun_requested = CASE
        WHEN ${RUNNING_JOB_STATUS} THEN true
        WHEN ${TERMINAL_JOB_STATUS} THEN false
        ELSE background_jobs.rerun_requested
      END,
      max_attempts = GREATEST(background_jobs.max_attempts, EXCLUDED.max_attempts),
      updated_at = now()
    RETURNING id, request_version::text AS "requestVersion", (xmax = 0) AS created
  `);
  const [job] = rows as unknown as Array<{ id: string; requestVersion: string; created: boolean }>;
  if (!job) throw new Error(`Failed to enqueue ${input.type} job`);

  // A transaction caller persists atomically and leaves waking to the normal
  // post-commit worker tick. Never publish a wake for uncommitted job rows.
  if (!transaction) {
    if (shouldAutoDrainBackgroundJobs()) scheduleBackgroundJobDrain();
    else await wakeBackgroundWorker();
  }
  return { jobId: job.id, requestVersion: job.requestVersion, created: job.created };
}

/**
 * Principle generation keyed by eligible material, shared by the pipeline,
 * the page's missing-work request, and scheduled recovery. Completed keys
 * stay complete; failed keys require an explicit retry after worker retries.
 */
export async function enqueueRefreshPrinciples(
  profileId: string,
  materialKey: string,
  retry = false,
  transaction?: Pick<ReturnType<typeof getDb>, "select" | "execute">,
): Promise<EnqueueResult> {
  const db = transaction ?? getDb();
  const key = `refresh_principles:${profileId}:${materialKey}`;
  // Principles are billed to the profile they are for. (A room mind's were
  // billed to a member; that branch retired with the room engine.)
  if (transaction) {
    // Never wait back on a billing profile that is being erased.
    const [owner] = await db.select({ id: profiles.id }).from(profiles)
      .where(eq(profiles.id, profileId)).for("key share", { noWait: true });
    if (!owner) throw new Error("Principle request owner is no longer available");
  }
  const rows = await db.execute(sql<{ id: string }>`
    INSERT INTO background_jobs (profile_id, type, payload, max_attempts, idempotency_key)
    VALUES (${profileId}::uuid, 'refresh_principles', ${JSON.stringify({ profileId })}::jsonb,
      ${DEFAULT_MAX_ATTEMPTS}, ${key})
    ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL
    DO UPDATE SET status = 'pending', attempts = 0, locked_at = NULL,
      request_version = background_jobs.request_version + 1,
      profile_id = EXCLUDED.profile_id,
      run_after = now(), last_error = NULL, updated_at = now()
    WHERE background_jobs.status = 'failed' AND ${retry}
    RETURNING id, request_version::text AS "requestVersion"
  `);
  const [changed] = rows as unknown as Array<{ id: string; requestVersion: string }>;
  const [existing] = changed ? [changed] : await db.select({ id: backgroundJobs.id, requestVersion: backgroundJobs.requestVersion })
    .from(backgroundJobs).where(eq(backgroundJobs.idempotencyKey, key)).limit(1);
  if (!existing) throw new Error("Failed to enqueue principles");
  // Also wake an existing pending/stale job; claim-time locks bound retries.
  if (!transaction) {
    if (shouldAutoDrainBackgroundJobs()) scheduleBackgroundJobDrain();
    else await wakeBackgroundWorker();
  }
  return { jobId: existing.id, requestVersion: existing.requestVersion.toString(), created: Boolean(changed) };
}

/**
 * A forced principles reconcile of exactly the principles that cited a
 * deleted signal, regardless of generation eligibility: the fallback when the
 * inline reconcile failed after the delete had already committed, so a
 * principle left without support is always revisited. Never the profile's
 * other principles. It rides the `refresh_principles` type (no new enum value)
 * with `reconcile: true`, keyed per deleted signal so two failures never
 * collapse into one row carrying only the first one's ids.
 */
export async function enqueuePrinciplesReconcile(
  profileId: string,
  signalId: string,
  principleIds: string[],
): Promise<EnqueueResult> {
  return enqueueKeyedJob({
    profileId,
    type: "refresh_principles",
    payload: { profileId, reconcile: true, principleIds },
    idempotencyKey: `refresh_principles:${profileId}:reconcile:${signalId}`,
  });
}

/**
 * Read a link's page body or describe an image, so extraction can see what
 * the person saved and not only what they typed.
 *
 * Keyed on the attachment: an attachment is enriched once, and a second
 * enqueue for the same one is the same work.
 */
/**
 * The weekly garden pass for one profile — enqueued nightly beside the
 * principles cron, keyed per ISO week so six of the seven enqueues collapse
 * into the row already there.
 */
export async function enqueueTendSignalGarden(
  profileId: string,
  weekKey: string,
): Promise<EnqueueResult> {
  return enqueueKeyedJob({
    profileId,
    type: "tend_signal_garden",
    payload: { profileId },
    idempotencyKey: `tend_signal_garden:${profileId}:${weekKey}`,
  });
}

export async function enqueueEnrichAttachment(
  profileId: string,
  attachmentId: string,
  inspirationId: string,
  transaction?: Pick<ReturnType<typeof getDb>, "execute">,
): Promise<EnqueueResult> {
  return enqueueKeyedJob({
    profileId,
    type: "enrich_attachment",
    payload: { attachmentId, inspirationId },
    idempotencyKey: `enrich_attachment:${attachmentId}`,
  }, transaction);
}

/**
 * Distill one capture into signals.
 *
 * One live request per source/destination. A change arriving during work sets
 * rerun_requested, so creation and edits can coalesce without losing the tail.
 */
export async function enqueueDeriveSignals(
  profileId: string,
  inspirationId: string,
  reason: DeriveSignalsPayload["reason"],
  transaction?: Pick<ReturnType<typeof getDb>, "execute">,
): Promise<EnqueueResult & { receipt: InspirationProcessingReceipt }> {
  const persist = async (tx: Pick<ReturnType<typeof getDb>, "execute">) => {
    // Source deletion locks its parent before cancelling jobs. Take the same
    // order before binding a new receipt.
    const [, job] = await together(async () => {
      const source = await tx.execute(sql`SELECT id FROM inspirations WHERE id = ${inspirationId}::uuid
        AND profile_id = ${profileId}::uuid FOR KEY SHARE`);
      if (!source.length) throw new InspirationProcessingUnavailableError();
    }, () => enqueueKeyedJob({
      profileId,
      type: "derive_signals",
      payload: { inspirationId, reason },
      idempotencyKey: `derive_signals:${inspirationId}`,
    }, tx));
    const receipt = await recordInspirationProcessingRequest(tx, { ownerProfileId: profileId, inspirationId,
      profileId, job });
    return { ...job, receipt };
  };
  if (transaction) return persist(transaction);
  const result = await getDb().transaction(persist);
  await wakeCommittedBackgroundJobs();
  return result;
}

/** Existing-claim review does not discover candidates or certify a saved
 * source's full derivation. Its key cannot absorb ordinary capture work. */
export async function enqueueSignalSupportReview(profileId: string, inspirationId: string,
  transaction: Pick<ReturnType<typeof getDb>, 'execute'>,
): Promise<EnqueueResult> {
  return enqueueKeyedJob({ profileId, type: 'review_signal_support',
    payload: { inspirationId }, idempotencyKey: `review_signal_support:${inspirationId}` }, transaction);
}

export async function enqueueSignalSupportBatch(profileId: string, payload: AssessSignalSupportPayload,
  key: string, transaction: Pick<ReturnType<typeof getDb>, 'execute'>) {
  return enqueueKeyedJob({ profileId, type: 'assess_signal_support', payload, idempotencyKey: key }, transaction);
}

/** Explicit reads can recover missing/failed checks. Active checks are left
 * alone; succeeded uncertainty asks for more context, not an automatic loop. */
export async function recoverPendingSignalSupport(db: Pick<ReturnType<typeof getDb>, 'execute'>, profileId: string) {
  const sources = await loadPendingSignalSupportSources(db, profileId);
  let queued = false;
  for (const source of sources) {
    // Sources are the profile's own (loadPendingSignalSupportSources reads
    // owned evidence only since the room engine retired), so the review is
    // always the personal one.
    const key = `review_signal_support:${source.inspirationId}`;
    const [job] = await db.execute<{ status: string }>(sql`SELECT status::text FROM background_jobs
      WHERE idempotency_key = ${key} AND profile_id = ${source.ownerProfileId}::uuid`);
    if (!job || job.status === 'failed') {
      await enqueueSignalSupportReview(source.ownerProfileId, source.inspirationId, db);
      queued = true;
    }
    const retried = await db.execute(sql`UPDATE background_jobs SET status = 'pending', attempts = 0, locked_at = NULL,
      request_version = request_version + 1, run_after = now(), last_error = NULL, result = NULL, rerun_requested = false
      WHERE type::text = 'assess_signal_support' AND status::text = 'failed'
        AND profile_id = ${profileId}::uuid AND payload->>'inspirationId' = ${source.inspirationId}
        AND ${withoutLegacyGroupDestination(sql`payload`)}
        AND payload->>'materialRevision' = (SELECT personal_revision::text FROM inspiration_revisions
          WHERE inspiration_id = ${source.inspirationId}::uuid AND profile_id = ${profileId}::uuid)
      RETURNING id`);
    if (retried.length > 0) queued = true;
  }
  return queued;
}

/**
 * Re-synthesize a profile's top of mind.
 *
 * Debounced by the database rather than by a key: a partial unique index
 * permits one pending-or-running refresh per profile, so a burst of captures
 * collapses into a single synthesis instead of paying for one per capture.
 * The conflict target below mirrors that index predicate exactly.
 */
export async function enqueueTopOfMindRefresh(
  profileId: string,
  reason: RefreshTopOfMindPayload["reason"],
  transaction?: Pick<ReturnType<typeof getDb>, "execute">,
): Promise<EnqueueResult> {
  if (reason === 'manual' && !transaction) {
    const result = await getDb().transaction((tx) => enqueueTopOfMindRefresh(profileId, reason, tx));
    await wakeCommittedBackgroundJobs([{id:result.jobId,profileId,requestVersion:result.requestVersion.toString()}]); return result;
  }
  if (reason === 'manual' && transaction) await recoverPendingSignalSupport(transaction, profileId);
  const payload: RefreshTopOfMindPayload = { reason };
  const rows = await (transaction ?? getDb()).execute(sql<{ id: string }>`
    INSERT INTO background_jobs (profile_id, type, payload, max_attempts)
    VALUES (
      ${profileId}::uuid,
      'refresh_top_of_mind'::background_job_type,
      ${JSON.stringify(payload)}::jsonb,
      ${DEFAULT_MAX_ATTEMPTS}
    )
    ON CONFLICT (profile_id, type)
    WHERE type = 'refresh_top_of_mind'::background_job_type
      AND status IN ('pending'::background_job_status, 'running'::background_job_status)
    DO UPDATE SET
      -- Landing on a running refresh means the signals changed after it began
      -- reading them; flag a re-run so the artifact reflects the change rather
      -- than staying stale until some unrelated later event.
      request_version = background_jobs.request_version + 1,
      rerun_requested = CASE WHEN ${RUNNING_JOB_STATUS} THEN true ELSE background_jobs.rerun_requested END,
      payload = CASE
        WHEN ${RUNNING_JOB_STATUS} AND NOT background_jobs.rerun_requested THEN EXCLUDED.payload
        WHEN EXCLUDED.payload->>'reason' = 'manual' THEN EXCLUDED.payload
        -- One that nothing of theirs asked for, waiting for tomorrow (lib/new-from-old.ts),
        -- gives its place to one that something did, and does not make it wait.
        WHEN background_jobs.payload->>'reason' = 'all_read' THEN EXCLUDED.payload
        ELSE background_jobs.payload
      END,
      run_after = CASE WHEN EXCLUDED.payload->>'reason' = 'manual' OR background_jobs.payload->>'reason' = 'all_read' AND NOT ${RUNNING_JOB_STATUS}
        THEN LEAST(background_jobs.run_after, now()) ELSE background_jobs.run_after END,
      result = NULL,
      updated_at = now()
    RETURNING id, request_version::text AS "requestVersion", (xmax = 0) AS created
  `);
  const [job] = rows as unknown as Array<{ id: string; requestVersion: string; created: boolean }>;
  if (!job) throw new Error("Failed to enqueue refresh_top_of_mind job");
  rememberReadingWake({id:job.id,profileId,requestVersion:job.requestVersion});

  if (!transaction) {
    if (shouldAutoDrainBackgroundJobs()) scheduleBackgroundJobDrain();
    else await wakeBackgroundWorker([{id:job.id,profileId,requestVersion:job.requestVersion}]);
  }
  return { jobId: job.id, requestVersion: job.requestVersion, created: job.created };
}

/** The profile's one hunch job; the per-save shapes are jobs queued before
 * round 4, collapsed when claimed. */
export type GenerateHunchPayload = { burst: true; another?: true } | { inspirationId: string } | { afterHunchId: string };

/** A burst of saves is read once, this long after its first ask: every ask
 * inside the window joins the same run. Kept inside the half minute the home
 * screen polls for a hunch after a save. */
export const HUNCH_BURST_MS = 15_000;

/** The profile's hunch job key: one per profile, never per save. */
export function hunchJobKey(profileId: string): string {
  return `generate_hunch:${profileId}`;
}

/**
 * ONE HUNCH JOB PER PROFILE, ONE RUN PER WINDOW (code review rounds 4 and 5,
 * 2026-11-29). Every ask (a save, a read landing, a Not quite) upserts the
 * same keyed job. A settled job starts a burst due `HUNCH_BURST_MS` from now
 * with fresh attempts; a pending one keeps its time, so a burst's later asks
 * join it and no ask pulls it earlier than a retry backoff (its run time is
 * set once, so its wake is armed once); a running one is flagged to run once
 * more, a window after the first mid-run ask. `immediate` (a Not quite: the
 * person is waiting) runs it now, or as soon as a run in progress ends. When
 * it runs it reads the profile's newest saves, so the hunch is always for
 * the newest save. Only while no reading is live.
 */
export async function enqueueProfileHunch(profileId: string,
  transaction?: Pick<ReturnType<typeof getDb>, "execute" | "select">, options: { immediate?: boolean } = {}): Promise<EnqueueResult | null> {
  return askForProfileHunch(profileId, transaction ?? getDb(), options);
}

/* THE ONE PATH every hunch ask takes, cheapest refusal first: never for a
   first visit not yet kept (`guest-profile.ts`), then not while a reading
   is live, then (after an attachment read) only for a save the hunch would
   read. */
async function askForProfileHunch(profileId: string, db: Pick<ReturnType<typeof getDb>, "execute" | "select">,
  options: { immediate?: boolean; forSave?: string } = {}): Promise<EnqueueResult | null> {
  const [guest, reading] = await together(() => profileIsGuest(db, profileId), () => hasLiveReading(db, profileId));
  if (guest || reading) return null;
  if (options.forSave && !(await hunchWindowIds(db as ReturnType<typeof getDb>, profileId)).includes(options.forSave)) return null;
  return upsertProfileHunch(profileId, db, options);
}

/** At most one guess is asked for with nothing new saved in this long. */
export const ANOTHER_HUNCH_DAYS = 7;
/** No sooner than this after the last one was written: what was written yesterday has not had its days. */
const HUNCH_STANDS_DAYS = 2;

/**
 * ANOTHER GUESS, FROM SAVES IT HAS READ BEFORE (2026-12-30): home has said every one it
 * has, and nothing new was saved. The same job and the same writer, inside the same
 * limits, and once in `ANOTHER_HUNCH_DAYS`, whether or not it found anything to say.
 */
export async function enqueueAnotherHunch(profileId: string, db: Pick<ReturnType<typeof getDb>, "execute" | "select"> = getDb()): Promise<EnqueueResult | null> {
  const [last] = await db.select({ status: backgroundJobs.status, at: backgroundJobs.updatedAt, payload: backgroundJobs.payload }).from(backgroundJobs).where(eq(backgroundJobs.idempotencyKey, hunchJobKey(profileId))).limit(1);
  const [written] = await db.select({ at: hunches.createdAt }).from(hunches).where(and(eq(hunches.profileId, profileId), eq(hunches.status, "pending"))).orderBy(desc(hunches.createdAt)).limit(1);
  const within = (at: Date | undefined, days: number) => at !== undefined && Date.now() - at.getTime() < days * 86_400_000;
  if (last?.status === "pending" || last?.status === "running" || within(written?.at, HUNCH_STANDS_DAYS)) return null;
  if ((last?.payload as Record<string, unknown> | undefined)?.another === true && within(last!.at, ANOTHER_HUNCH_DAYS)) return null;
  const [guest, reading] = await together(() => profileIsGuest(db, profileId), () => hasLiveReading(db, profileId));
  if (guest || reading) return null;
  /* While WAKA rests it would only wait, and take this week's turn when nothing was written. */
  const [theirs] = await db.select({ accountId: profiles.accountId }).from(profiles).where(eq(profiles.id, profileId)).limit(1);
  if (!theirs?.accountId || await cohortSpendHold(db as ReturnType<typeof getDb>, theirs.accountId, new Date())) return null;
  return upsertProfileHunch(profileId, db, { immediate: true, another: true });
}

function upsertProfileHunch(profileId: string, transaction?: Pick<ReturnType<typeof getDb>, "execute">,
  options: { immediate?: boolean; another?: boolean } = {}): Promise<EnqueueResult> {
  return enqueueKeyedJob({ profileId, type: "generate_hunch", payload: { burst: true, ...(options.another ? { another: true as const } : {}) }, idempotencyKey: hunchJobKey(profileId),
    runAfter: new Date(Date.now() + (options.immediate ? 0 : HUNCH_BURST_MS)), rerunAfterMs: HUNCH_BURST_MS,
    ...(options.immediate ? { pullEarlier: true } : {}) }, transaction);
}

/** A student's week reading (goal `the-week-comes-home`, plan F2), asked from
 * /week. One job per student and cohort: asking again while one waits joins
 * it. The model call is made by the drain, where the budget counts it. */
export async function enqueueWeekReading(profileId: string, groupId: string,
  transaction?: Pick<ReturnType<typeof getDb>, "execute">): Promise<EnqueueResult> {
  return enqueueKeyedJob({ profileId, type: "write_week_reading", payload: { groupId },
    idempotencyKey: weekReadingJobKey(profileId, groupId), maxAttempts: 1 }, transaction);
}

/** The pods' steps (plan F5), asked by the organizer: one job per cohort;
 * asking again while it waits joins it. Queued under the organizer's
 * profile, whose budget counts the calls. */
export async function enqueuePodSteps(organizerProfileId: string, groupId: string,
  transaction?: Pick<ReturnType<typeof getDb>, "execute">): Promise<EnqueueResult> {
  return enqueueKeyedJob({ profileId: organizerProfileId, type: "write_pod_steps", payload: { groupId },
    idempotencyKey: `write_pod_steps:${groupId}`, maxAttempts: 1 }, transaction);
}

/** Tonight's line (plan F1), asked for by a save: one job an evening, due at
 * that evening where the cohort is, however many saves ask. */
export async function enqueueTonightLine(profileId: string, savedAt = new Date()): Promise<void> {
  for (const { groupId, evening, due } of await tonightDue(getDb(), profileId, savedAt)) {
    await enqueueKeyedJob({ profileId, type: "write_tonight_line", payload: { groupId, evening, due: due.toISOString() },
      idempotencyKey: `write_tonight_line:${profileId}:${groupId}:${evening}`, runAfter: due, maxAttempts: 1 });
  }
}

/** The speaker's words for one student's marks under one talk (plan F3): when
 * the recording lands, and for a mark that reaches us after it. */
export async function enqueueMarkQuotes(profileId: string, momentId: string): Promise<void> {
  await enqueueKeyedJob({ profileId, type: "quote_marks", payload: { momentId }, idempotencyKey: `quote_marks:${profileId}:${momentId}`, maxAttempts: 3 });
}

/** A hunch after a save, while the profile has no reading yet (insight goal,
 * phase 3): the profile's one job. */
export async function enqueueHunchAfterSave(profileId: string,
  transaction?: Pick<ReturnType<typeof getDb>, "execute" | "select">): Promise<EnqueueResult | null> {
  return enqueueProfileHunch(profileId, transaction);
}

/**
 * A hunch for a save that had no typed words, once an attachment reading is
 * ready: it joins (or starts) the profile's window, but only while the hunch
 * would read that save (`hunchWindowIds`, the window `loadHunchInput`
 * reads). A re-read of a recent save may cost one extra run; a re-read of an
 * old one asks nothing.
 */
export async function enqueueHunchAfterEnrichment(profileId: string, inspirationId: string): Promise<EnqueueResult | null> {
  return askForProfileHunch(profileId, getDb(), { forSave: inspirationId });
}

/** The one job a save's reaction is, by save. */
export function saveReactionJobKey(profileId: string, inspirationId: string): string {
  return `react_to_save:${profileId}:${inspirationId}`;
}

/** How long a save's reaction waits for its attachments to be read: the
 * same day the late line may still be said (`LATE_LINE_WINDOW_MS`). A wait
 * that runs out wakes the job past its staleness, so it settles unspent. */
const SAVE_REACTION_READ_WAIT_MS = 24 * 60 * 60 * 1000;

/** One line back to a save (founder, 2026-11-28), decided ONCE, at save
 * time, by the caller (code review round 3): the person at the app, on
 * their own wall. A save with something still to read is enqueued WAITING
 * for that read (`waitingForRead`, due a day out) and woken by
 * `enqueueSaveReactionAfterRead`; nothing else may start one. A single
 * attempt: a retry minutes later would spend a second call on a line
 * nobody is waiting for. */
export async function enqueueSaveReaction(profileId: string, inspirationId: string,
  transaction: Pick<ReturnType<typeof getDb>, "execute">, options: { waitingForRead?: boolean } = {}): Promise<EnqueueResult> {
  return enqueueKeyedJob({ profileId, type: "react_to_save", payload: { inspirationId, ...(options.waitingForRead ? { waitingForRead: true } : {}) },
    idempotencyKey: saveReactionJobKey(profileId, inspirationId), maxAttempts: 1,
    ...(options.waitingForRead ? { runAfter: new Date(Date.now() + SAVE_REACTION_READ_WAIT_MS) } : {}) }, transaction);
}

/** Whether this inspiration answers that question of months ago (`asked-before.ts`): one job a pair, one attempt. Nobody waits for it. */
export const enqueueAskedAnswer = (profileId: string, inspirationId: string, entryId: string, transaction: Pick<ReturnType<typeof getDb>, "execute">): Promise<EnqueueResult> =>
  enqueueKeyedJob({ profileId, type: "answer_asked", payload: { inspirationId, entryId }, idempotencyKey: `answer_asked:${profileId}:${entryId}:${inspirationId}`, maxAttempts: 1 }, transaction);

/** The read a waiting reaction was waiting for has landed: wake it, once
 * nothing of the save is still being read. Only a job the save itself
 * decided on (`waitingForRead`) is woken, so an agent's save, a keeper
 * key's, a backfill or a re-read of an old save never starts one; a job
 * already woken or run is never touched again. Called inside the enrichment
 * commit; the commit's own wake starts the worker. */
export async function enqueueSaveReactionAfterRead(profileId: string, inspirationId: string,
  transaction: Pick<ReturnType<typeof getDb>, "execute">): Promise<boolean> {
  const rows = await transaction.execute(sql`
    UPDATE background_jobs AS j
    SET run_after = now(), payload = j.payload - 'waitingForRead', request_version = j.request_version + 1, updated_at = now()
    WHERE j.idempotency_key = ${saveReactionJobKey(profileId, inspirationId)} AND j.profile_id = ${profileId}::uuid
      AND j.status = 'pending'::background_job_status AND j.payload->>'waitingForRead' = 'true'
      -- a save of the last day, still in memory: never a re-read of an old one
      AND EXISTS (SELECT 1 FROM inspirations i WHERE i.profile_id = j.profile_id AND i.id = ${inspirationId}::uuid
        AND i.memory_excluded_at IS NULL AND i.created_at > now() - (${SAVE_REACTION_READ_WAIT_MS / 1000} || ' seconds')::interval)
      -- nothing still being read: pending, or failed with its read job still
      -- to retry (a terminal failure wakes it from the drain)
      AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.profile_id = j.profile_id AND a.inspiration_id = ${inspirationId}::uuid
        AND (a.enrichment_status = 'pending'::attachment_enrichment_status
          OR (a.enrichment_status = 'failed'::attachment_enrichment_status AND EXISTS (SELECT 1 FROM background_jobs b
            WHERE b.profile_id = a.profile_id AND b.type = 'enrich_attachment'::background_job_type AND b.payload->>'attachmentId' = a.id::text
              AND b.status IN ('pending'::background_job_status, 'running'::background_job_status)))))
    RETURNING j.id`);
  return (rows as unknown as unknown[]).length > 0;
}

/** A read that failed for good still ends the wait: the waiting reaction is
 * woken to react on what is readable (or end with none), so the bubble's
 * route reports "none" rather than "pending" forever. Never throws. */
export async function settleReactionAfterFailedRead(job: Pick<BackgroundJob, "profileId" | "payload">): Promise<void> {
  const inspirationId = readString(job.payload, "inspirationId");
  if (!inspirationId) return;
  try {
    if (await enqueueSaveReactionAfterRead(job.profileId, inspirationId, getDb())) await wakeCommittedBackgroundJobs();
  } catch (error) {
    console.warn("[save-reaction] could not wake after a failed read", { reason: error instanceof Error ? error.name : "unknown" });
  }
}

/** A new hunch that must honour the Not quite on a hunch: the profile's one
 * job, run now (the person is waiting). The correction is read with the saves. */
export async function enqueueHunchAfterCorrection(profileId: string,
  transaction?: Pick<ReturnType<typeof getDb>, "execute" | "select">): Promise<EnqueueResult | null> {
  return enqueueProfileHunch(profileId, transaction, { immediate: true });
}

/** A guess that ran this lately is not brought forward again: at most one more run for one burst. */
const HUNCH_SOONER_AFTER_MS = 2 * HUNCH_BURST_MS;

/**
 * NOTHING ELSE IS COMING, SO THE GUESS NEED NOT WAIT (2026-12-30). Five people save one thing each and look at the
 * page. When the line about it was refused, or is one that is kept and not said, the burst's fifteen seconds were waited out for a second save that nobody
 * was making. The guess ALREADY queued is made due now: no job is made, so one save costs what it did.
 * Only when this is still their newest (faster saves stay one run, for the last of them), a reader said it is nothing
 * to leave alone, home is not still, and the job waits for its burst: a retry carries its attempt and its error, one put
 * off for a lock carries that. One HELD with under a burst left looks like any other and may be brought forward: a hold
 * comes before the call, so it costs one more claim, which the same reason holds again. An hour that is used up is counted
 * again at the claim too. `request_version` is every ask's own count: a save that
 * asked while this waited for the row has moved it, and then this does nothing.
 * Nor while a reader still has another of theirs that nobody has judged: the guess reads their newest ten, and that one may be a yes.
 * One statement, after the line's own end. If the worker dies before it, the burst's time stands.
 */
export async function bringHunchForward(profileId: string, inspirationId: string): Promise<boolean> {
  const db = getDb();
  if (await homeIsStill(db, profileId)) return false;
  /* By the worker's clock, like every ask that is due at once: by the database's it could be a moment ahead of the
     worker's next look, which would then end and leave the guess to an alarm that keeps time to the minute. */
  const now = new Date(), at = (ms: number) => sql`${new Date(now.getTime() + ms).toISOString()}::timestamptz`;
  const rows = await db.execute(sql`
    UPDATE background_jobs AS job SET run_after = ${at(0)}, updated_at = now()
    WHERE job.idempotency_key = ${hunchJobKey(profileId)} AND job.profile_id = ${profileId}::uuid
      AND job.status = 'pending'::background_job_status AND job.attempts = 0 AND job.last_error IS NULL AND NOT (job.payload ? 'lockDeferral')
      AND job.run_after > ${at(0)} AND job.run_after <= ${at(HUNCH_BURST_MS)}
      AND (job.started_at IS NULL OR job.started_at < ${at(-HUNCH_SOONER_AFTER_MS)})
      AND job.request_version = (SELECT asked.request_version FROM background_jobs AS asked WHERE asked.idempotency_key = ${hunchJobKey(profileId)})
      AND EXISTS (SELECT 1 FROM inspirations AS own WHERE own.id = ${inspirationId}::uuid AND own.profile_id = job.profile_id
        AND own.memory_excluded_at IS NULL AND ${clearOfTender('own')}
        AND NOT EXISTS (SELECT 1 FROM inspirations AS newer WHERE newer.profile_id = own.profile_id AND (newer.created_at, newer.id) > (own.created_at, own.id)))
      AND NOT EXISTS (SELECT 1 FROM inspirations AS unread WHERE unread.profile_id = job.profile_id AND unread.memory_excluded_at IS NULL AND ${beingRead('unread')})
    RETURNING job.id`);
  return (rows as unknown as unknown[]).length > 0;
}

/** Written on the run's own job, so that the end of a reading finds it (`guessAfterReading`). */
async function keepLeftOut(job: BackgroundJob, ids: readonly string[], nothingElse: boolean): Promise<void> {
  if (!ids.length && !(job.payload as Record<string, unknown> | null)?.leftOut) return;
  await getDb().execute(sql`UPDATE background_jobs SET payload = ${ids.length ? sql`(payload - 'leftOut') || ${JSON.stringify({ leftOut: { ids, nothingElse } })}::jsonb` : sql`payload - 'leftOut'`}
    WHERE id = ${job.id}::uuid AND profile_id = ${job.profileId}::uuid AND status = 'running'::background_job_status AND attempts = ${job.attempts}`);
}

/**
 * A READING IS OVER THAT A GUESS DID NOT WAIT FOR (2026-12-30). The guess left the inspiration out (`beingRead`). Now
 * that one may be said of, it is written once more: when nothing else was there, at the first such end; else once, when
 * the last of them is over. Never for a yes, and never when a run is waiting anyway, which reads it. Only speed and
 * one guess are at stake, so it is never the reading's problem.
 */
async function guessAfterReading(job: Pick<BackgroundJob, "type" | "profileId" | "payload">): Promise<void> {
  if (job.type !== "react_to_save" && job.type !== "derive_signals" && job.type !== "enrich_attachment") return;
  const id = readString(job.payload, "inspirationId");
  if (!id) return;
  try {
    /* Taken off in the ask's own transaction: of two readings that end together, one asks. */
    const asked = await getDb().transaction(async tx => (await tx.execute(sql`UPDATE background_jobs AS guess SET payload = guess.payload - 'leftOut'
      WHERE guess.idempotency_key = ${hunchJobKey(job.profileId)} AND guess.profile_id = ${job.profileId}::uuid
        AND guess.status IN ('running'::background_job_status, 'succeeded'::background_job_status) AND NOT guess.rerun_requested
        AND guess.payload->'leftOut'->'ids' ? ${id}
        AND EXISTS (SELECT 1 FROM inspirations AS own WHERE own.profile_id = guess.profile_id AND guess.payload->'leftOut'->'ids' ? own.id::text
          AND own.memory_excluded_at IS NULL AND ${notTender('own')} AND NOT ${beingRead('own')})
        AND (guess.payload->'leftOut'->>'nothingElse' = 'true' OR NOT EXISTS (SELECT 1 FROM inspirations AS other WHERE other.profile_id = guess.profile_id
          AND guess.payload->'leftOut'->'ids' ? other.id::text AND ${beingRead('other')})) RETURNING guess.id`)).length > 0
      && Boolean(await enqueueProfileHunch(job.profileId, tx, { immediate: true })));
    if (asked) await wakeCommittedBackgroundJobs();
  } catch (error) {
    console.warn('[hunch] not asked again after a reading', { reason: error instanceof Error ? error.name : 'unknown' });
  }
}

/** A match pass for a person who is free now, or will be at `runAfter` (an
 * ask or a waiting yes lapsing quietly). Only where `WAKA_INTRODUCTIONS=1`;
 * otherwise nothing is enqueued. Keyed per person and reason, so a burst
 * asks once and a delayed lapse is never absorbed by an immediate pass. */
export async function enqueueIntroductionMatch(followUp: FollowUp,
  transaction?: Pick<ReturnType<typeof getDb>, "execute">): Promise<EnqueueResult | null> {
  if (!introductionsAvailable()) return null;
  const { profileId, key, runAfter } = followUp;
  return enqueueKeyedJob({ profileId, type: "match_introductions", payload: { reason: key },
    idempotencyKey: `match_introductions:${profileId}:${key}`, ...(runAfter ? { runAfter } : {}) }, transaction);
}


/** Somebody turned finding on, or is due a look (goal `people-you-share-it-with`).
 * The same job as an introduction's pass: it looks through whichever door is open.
 * Only where `WAKA_PEOPLE=1`; otherwise nothing is queued. */
export async function enqueueLookForPeople(profileId: string, key: "on" | "sweep", transaction?: Pick<ReturnType<typeof getDb>, "execute">): Promise<EnqueueResult | null> {
  if (!peopleAvailable()) return null;
  return enqueueKeyedJob({ profileId, type: "match_introductions", payload: { reason: `people:${key}` }, idempotencyKey: `match_introductions:${profileId}:people:${key}` }, transaction);
}
/** The daily run for people: lines whose thought fell, what has passed, and who is due a look. With the switch off, or a setting of it lost, only the looking stops: what is held still goes when it was said to. */
export async function sweepPeopleScheduled(db = getDb()): Promise<{ queued: number; gone: number; fell: number }> {
  const fell = await dropFallenLines(db);
  if (!peopleAvailable()) return { queued: 0, gone: await clearPeople(db), fell };
  return { ...await sweepPeople(db, (profileId, tx) => enqueueLookForPeople(profileId, "sweep", tx)), fell };
}
/** WAKA's turns that night put off. Apart from the sweep above, whose hour nobody chose: this one has to come by day (`principle-refresh.ts`, 17:00 in Seoul). */
export async function takePeopleTurnsScheduled(now = new Date()): Promise<number | null> {
  return peopleAvailable() ? takeDueTurns(getDb(), { now, chanceFor: weekChance }) : null;
}

/** The scheduled run's readiness sweep: match passes for every consenting
 * person whose meaning is ready. Flag gated. A failure of the sweep itself
 * reaches `runScheduledSweeps`; a person who could not be queued is counted
 * in `failed`, which it records as a maintenance fault. */
export async function sweepIntroductionPassesScheduled(): Promise<SweepResult> {
  /* Where people are found the newer way, the older one starts nothing: one door at a time. */
  if (!introductionsAvailable() || peopleAvailable()) return { queued: 0, skipped: 0, failed: 0 };
  return sweepIntroductionPasses(getDb(), (followUp, tx) => enqueueIntroductionMatch(followUp, tx));
}

/* The after-save question (AFTER_SAVE_REFLECTION_ID, 2026-11-26) went when
   the save reaction took its place (2026-11-28); nothing asks it. A
   follow-up is asked only after a saved answer. */

/** One generated follow-up per saved answer, even across repeated opens. */
export function reflectionQuestionJobKey(profileId: string, inspirationId: string, afterReflectionId: string): string {
  return `generate_reflection_question:${profileId}:${inspirationId}:${afterReflectionId}`;
}

export async function enqueueReflectionQuestion(
  profileId: string,
  inspirationId: string,
  afterReflectionId: string,
): Promise<EnqueueResult> {
  return enqueueKeyedJob({
    profileId,
    type: "generate_reflection_question",
    payload: { inspirationId, afterReflectionId },
    idempotencyKey: reflectionQuestionJobKey(profileId, inspirationId, afterReflectionId),
  });
}

export function reviewQuestionJobPrefix(profileId:string,sessionId:string,afterAnswerId:string|null,contextHash:string){return `generate_review_question:${profileId}:${sessionId}:${afterAnswerId??'initial'}:${contextHash}:`;}
export async function enqueueConversationReply(profileId:string,conversationId:string,replyRequestId:string,transaction:Pick<ReturnType<typeof getDb>,'execute'>,memoryHash?:string,unread?:readonly string[]){
  return enqueueKeyedJob({profileId,type:'generate_conversation_reply',payload:{conversationId,replyRequestId,...(memoryHash?{memoryHash}:{}),...(unread?{unread}:{})},idempotencyKey:`generate_conversation_reply:${profileId}:${replyRequestId}`},transaction);
}
export async function enqueueReviewAnswerDerivation(profileId:string,sessionId:string,answerId:string,transaction:Pick<ReturnType<typeof getDb>,'execute'>){
  const [row]=await transaction.execute<{jobId:string;requestVersion:string;created:boolean}>(sql`
    SELECT job_id AS "jobId",request_version::text AS "requestVersion",created
    FROM request_review_answer_work(${profileId}::uuid,${sessionId}::uuid,${answerId}::uuid)`);
  if(!row)throw new Error('Review owner is unavailable');return row;
}
export async function enqueueReviewQuestion(input:{profileId:string;sessionId:string;afterAnswerId:string|null;inspirationIds:string[];contextHash:string;requestId:string},transaction?:Pick<ReturnType<typeof getDb>,'execute'>){
  const {profileId,sessionId,afterAnswerId,inspirationIds,contextHash}=input;
  return enqueueKeyedJob({profileId,type:'generate_review_question',payload:{sessionId,afterAnswerId,inspirationIds,contextHash},
    idempotencyKey:reviewQuestionJobPrefix(profileId,sessionId,afterAnswerId,contextHash)+input.requestId},transaction);
}

/**
 * Re-vector a statement its owner rewrote.
 *
 * This is here because embedding costs a call on the shared key, and the edit
 * route used to make that call itself, inside the request. Everything else in
 * the pipeline was already metered by the drain's per-account budget; an edit
 * was not, so PATCHing a statement in a loop spent the key at HTTP speed while
 * the queue politely waited its turn. Enqueuing costs nothing and the drain
 * decides when — and whether this hour — the call is affordable.
 *
 * Keyed on the signal, so editing the same statement five times while the job
 * waits is one re-embedding of the final wording rather than five of the
 * intermediate ones. A signal belongs to exactly one profile, so the owner
 * this row is charged to cannot change under the conflict clause.
 */
export async function enqueueSignalReembed(
  profileId: string,
  signalId: string,
  transaction?: Pick<ReturnType<typeof getDb>, "select" | "execute">,
): Promise<EnqueueResult> {
  return enqueueKeyedJob({
    profileId,
    type: "reembed_signal",
    payload: { signalId },
    idempotencyKey: `reembed_signal:${signalId}`,
  }, transaction);
}

// ---------------------------------------------------------------------------
// Drain scheduling
// ---------------------------------------------------------------------------

/**
 * The in-process drain is for processes that stay alive. Under vitest it
 * would leave timers running past the test that created them, and on Lambda
 * the container is frozen the moment the response is returned, so the timer
 * fires late or never — there, the worker is woken directly instead.
 */
function shouldAutoDrainBackgroundJobs(): boolean {
  if (process.env.WAKA_BACKGROUND_JOB_AUTODRAIN === "1") return true;
  if (process.env.WAKA_BACKGROUND_JOB_AUTODRAIN === "0") return false;
  return process.env.NODE_ENV !== "test" && !process.env.AWS_LAMBDA_FUNCTION_NAME;
}

/** Call only after the data/job transaction commits. Wake failure cannot
 * turn a successful save into a retry; the durable job remains recoverable. */
export async function wakeCommittedBackgroundJobs(wakes: BackgroundJobWakeReference[] = []): Promise<void> {
  if (shouldAutoDrainBackgroundJobs()) scheduleBackgroundJobDrain();
  else await wakeBackgroundWorker(wakes);
}

/**
 * True when this process *is* the background worker. The worker enqueues as
 * it goes — a finished derivation asks for a synthesis — and a worker that
 * woke itself for that would start a fresh invocation per job, chaining
 * indefinitely. Its own drain loop picks the work up instead.
 */
function isBackgroundWorkerProcess(): boolean {
  const self = process.env.AWS_LAMBDA_FUNCTION_NAME;
  const worker = process.env.WAKA_BACKGROUND_WORKER_FUNCTION;
  return Boolean(self && worker && self === worker);
}

/**
 * Wake the worker for freshly-enqueued work.
 *
 * `InvocationType: "Event"` hands the invocation to Lambda and returns; the
 * worker runs on its own clock, so a capture's response is not waiting on
 * extraction. It *is* awaited, briefly, because the calling container freezes
 * the moment it responds — an un-awaited request might never leave.
 *
 * Failure is survivable by construction: the job is already committed to
 * Postgres, so a wake-up that never lands costs latency (until the daily
 * sweep) and never work. That is why this can never throw into a user's write.
 */
async function wakeBackgroundWorker(wakes: BackgroundJobWakeReference[] = []): Promise<void> {
  const functionName = process.env.WAKA_BACKGROUND_WORKER_FUNCTION;
  if (!functionName || isBackgroundWorkerProcess()) return;

  try {
    const { InvokeCommand, LambdaClient } = await import("@aws-sdk/client-lambda");
    lambdaClient ??= new LambdaClient({});
    await lambdaClient.send(
      new InvokeCommand({ FunctionName: functionName, InvocationType: "Event", Payload: new TextEncoder().encode(JSON.stringify({ mode: 'enqueue', ...(wakes.length?{wakes}: {}) })) }),
    );
  } catch (err) {
    recordOperationalFault('worker_wake');
    console.warn("[background-jobs] could not wake the worker; the sweep will catch it", {
      error: jobFailureDiagnostic(err),
    });
  }
}

/**
 * SOMEONE IS OPENING A CHAT: START THE WORKER BEFORE THEY ASK (2026-12-28).
 *
 * After a quiet spell the first reply also waited for a container to start and
 * for its code to load. That can happen while the person is still reading or
 * typing. The worker is asked to load and return (`mode: 'warm'`): it claims
 * nothing, calls no model and writes nothing. At most once in WARM_EVERY_MS
 * from one API container. A failure is silence: the reply then starts as before.
 */
const WARM_EVERY_MS = 4 * 60_000;
let warmedAt = 0;
export async function warmReplyWorker(now = Date.now()): Promise<void> {
  const functionName = process.env.WAKA_BACKGROUND_WORKER_FUNCTION;
  if (!functionName || isBackgroundWorkerProcess() || now - warmedAt < WARM_EVERY_MS) return;
  warmedAt = now;
  try {
    const { InvokeCommand, LambdaClient } = await import("@aws-sdk/client-lambda");
    lambdaClient ??= new LambdaClient({});
    await lambdaClient.send(new InvokeCommand({ FunctionName: functionName, InvocationType: "Event", Payload: new TextEncoder().encode('{"mode":"warm"}') }));
  } catch { /* Only speed was at stake. */ }
}

/** Reused across invocations of a warm container. */
let lambdaClient: import("@aws-sdk/client-lambda").LambdaClient | null = null;

export function scheduleBackgroundJobDrain(delayMs = 0): void {
  const normalizedDelay = Math.max(0, Math.trunc(delayMs));
  const dueAt = Date.now() + normalizedDelay;
  if (drainScheduled && drainDueAt <= dueAt) return;
  if (drainTimer) clearTimeout(drainTimer);
  drainScheduled = true;
  drainDueAt = dueAt;
  drainTimer = setTimeout(() => {
    drainScheduled = false;
    drainTimer = null;
    drainDueAt = 0;
    drainBackgroundJobs().catch((err) => {
      console.error("[background-jobs] drain tick failed", { error: jobFailureDiagnostic(err) });
    });
  }, normalizedDelay);
}

/**
 * Derive the next local wake-up from Postgres rather than from the batch that
 * happened to run. That preserves both cases at once: a ready eleventh job is
 * drained immediately, while a job that just failed stays scheduled for its
 * backoff even when the batch was full.
 */
async function scheduleNextPendingBackgroundJobDrain(): Promise<void> {
  const [next] = await getDb()
    .select({ runAfter: backgroundJobs.runAfter })
    .from(backgroundJobs)
    // Include future deadlines, but only for work this worker can run.
    // An unsupported/exhausted row must not create an immediate idle loop.
    .where(and(eq(backgroundJobs.status, "pending"),
      runnableBackgroundJobPredicate('infinity', undefined, 'background_jobs')))
    .orderBy(asc(backgroundJobs.runAfter))
    .limit(1);
  if (!next) return;
  const runAfter = coerceDate(next.runAfter);
  scheduleBackgroundJobDrain(Math.max(0, runAfter.getTime() - Date.now() + 25));
}

// ---------------------------------------------------------------------------
// Drain
// ---------------------------------------------------------------------------

/**
 * How many accounts one drain will step over before giving up.
 *
 * Each deferral moves an entire account's due backlog out of the way in one
 * statement, so the loop normally needs at most one per over-budget account
 * and then reaches somebody who can run. The ceiling is for the case that
 * cannot be reasoned about locally: another worker enqueuing while this one
 * defers, which could otherwise keep handing this loop a fresh over-budget
 * head forever. Stopping is safe — the rows are pending with a `run_after`,
 * and the next wake-up starts from a queue that has already moved.
 */
const MAX_BUDGET_DEFERRALS_PER_DRAIN = 25;

/** With this many starts left or fewer, a claim that came back empty may have lost the last one to another worker. */
const CLOSE_STARTS = 5;
/** How often one drain looks again for that reason. */
const MAX_OUTRUN_PER_DRAIN = 3;

/** Due this long before anyone took it is a queue falling behind (task H3). */
const QUEUE_LATE_MS = 10 * 60 * 1_000;

export async function drainBackgroundJobs(
  options: DrainBackgroundJobsOptions = {},
): Promise<DrainBackgroundJobsResult> {
  const limit = Math.max(0, Math.min(Math.trunc(options.limit ?? 10), 100));
  const store = options.store ?? postgresBackgroundJobStore;
  // Read the clock per step rather than once: an injected `now` pins the whole
  // drain for a test, while a live drain whose jobs each take a model call
  // must not do its stale-lock arithmetic against a clock from ten minutes ago.
  const clock = () => options.now ?? new Date();
  const result: DrainBackgroundJobsResult = {
    claimed: 0,
    held: 0,
    succeeded: 0,
    retried: 0,
    failed: 0,
    deferred: 0,
  };

  let deferrals = 0;
  let outrun = 0;
  let saidLate = false;
  let processed = 0;
  const stopForDeadline = () => {
    if (!options.canClaim || options.canClaim()) return false;
    result.deadlineLimited = true;
    return true;
  };
  while (processed < limit) {
    if (stopForDeadline()) break;
    const now = clock();
    const overdueBefore=options.overdueOnly?new Date(now.getTime()-QUEUE_RECOVERY_LIMITS.overdueMs):undefined;

    /*
     * Ask whose job is next before taking it.
     *
     * The order matters. Claiming first and putting the job back if the
     * account is over budget would mean recording a start that never spent
     * anything, and the budget is measured in starts — an account would be
     * charged for the deferrals themselves and never recover. So the head is
     * read, the account decided on, and only then is the row taken.
     *
     * The read costs one indexed query per drained job on top of the claim.
     * Against a job whose body is a multi-second call to Gemini that is noise,
     * and it is what keeps the decision honest.
     *
     * Two workers racing here can each peek the same head and then claim
     * different rows. So the claim counts the account again, one claim at a
     * time (`claimNextBackgroundJob`): of two that saw one start left, one
     * takes it, and the other comes back here and looks again.
     */
    const head = overdueBefore?await store.headOfQueue(now,overdueBefore):await store.headOfQueue(now);
    if (!head) break;

    // Retired room work never meets the budget: settled where it stands,
    // unclaimed and uncounted (see the retirement note in this file).
    if (head.retired && store.settleRetiredGroupWork) {
      processed += 1;
      if (await store.settleRetiredGroupWork(head.jobId, now)) {
        result.succeeded += 1;
        console.info("[background-jobs] settling retired room job without running it", { jobId: head.jobId });
      }
      continue;
    }

    let startsLeft = Number.POSITIVE_INFINITY;
    if (!head.reclaimed) {
      /* Neither ceiling needs the other's answer; both are read before the claim. */
      const [usage, hold] = await together(() => store.usageForAccount(head.accountId, modelBudgetWindowStart(now)),
        () => store.cohortSpendHold?.(head.accountId, now));
      const verdict = assessModelBudget(usage, now, head.waited === true);
      startsLeft = verdict.withinBudget ? verdict.remaining : 0;
      if (!verdict.withinBudget || hold) {
        try { await store.careBeforePuttingOff?.(verdict.withinBudget && hold ? hold.accountIds : [head.accountId], now); } catch { recordOperationalFault('maintenance'); }
      }
      if (!verdict.withinBudget) {
        if (deferrals >= MAX_BUDGET_DEFERRALS_PER_DRAIN) break;
        deferrals += 1;

        // The whole due backlog of its kind (what somebody waits on may still
        // go when the rest may not), not just the head: deferring one row at a
        // time would step through ten thousand of them before reaching the
        // next account, which is the starvation this is here to end.
        const moved = await store.deferAccountBacklog({
          accountId: head.accountId,
          until: verdict.retryAfter,
          now,
          waited: head.waited === true,
        });
        result.deferred += moved;
        console.log("[background-jobs] account is over its model budget; deferred", {
          accountId: head.accountId,
          startedInWindow: usage.startedInWindow,
          deferred: moved,
          retryAfter: verdict.retryAfter.toISOString(),
        });
        continue;
      }
      /* The cohort's month (task H2). The save behind this work is already
         kept; at the ceiling only the model's part of it waits. */
      if (hold) {
        if (deferrals >= MAX_BUDGET_DEFERRALS_PER_DRAIN) break;
        deferrals += 1;
        for (const accountId of hold.accountIds) result.deferred += await store.deferAccountBacklog({ accountId, until: hold.until, now });
        console.log("[background-jobs] cohort model ceiling reached; deferred", { accounts: hold.accountIds.length, retryAfter: hold.until.toISOString() });
        continue;
      }
    }

    if (stopForDeadline()) break;
    const job = await store.claimNext(now, overdueBefore, options.canClaim);
    if (!job) {
      if (stopForDeadline()) break;
      /* Another worker may have taken the last start, or the row, between the look and the claim. */
      if (outrun < (startsLeft <= CLOSE_STARTS ? MAX_OUTRUN_PER_DRAIN : 1)) { outrun += 1; continue; }
      break;
    }
    processed += 1;
    result.claimed += 1;
    /* Work that was due long ago is only now being taken: said once a drain. */
    if (!head.reclaimed && !saidLate && now.getTime() - coerceDate(job.runAfter).getTime() > QUEUE_LATE_MS) {
      saidLate = true;
      recordOperationalFault('queue_late');
    }

    let processorEntered = false;
    try {
      await options.onClaimed?.(job);
      processorEntered = true;
      const completion = await meterModelSpend(() => (options.processor ?? processBackgroundJob)(job),
        /* never the job's problem: a charge that fails is an operator's */
        async (micros) => { try { await store.chargeCohortSpend?.(job.profileId, micros, clock()); } catch { recordOperationalFault('maintenance'); } });
      if (await store.markSucceeded(job, completion ?? null)) result.succeeded += 1;
      if (!options.store) await guessAfterReading(job);
    } catch (err) {
      const recovered = job.terminalRecoveryVersion === job.requestVersion.toString();
      if (err instanceof EmbeddingPolicyWait && store.holdForEmbeddingPolicy) {
        await store.holdForEmbeddingPolicy(job, err.retainClaimMeter);
        result.held += 1;
        continue;
      }
      if (err instanceof BackgroundJobHeldError && !(recovered && processorEntered)) {
        if (err.reason === 'support') await store.holdJob(job, err.heldUntil, 'support');
        else await store.holdJob(job, err.heldUntil);
        result.held += 1;
        console.log("[background-jobs] refresh waits", {
          jobId: job.id,
          profileId: job.profileId,
          heldUntil: err.heldUntil.toISOString(),
        });
        continue;
      }
      // Malformed output gets one retry per request version, then is terminal:
      // a second identical temperature-0 answer is not worth a third call.
      // Keyed to request_version (not last_error), so new input earns its own
      // retry and an unrelated failure in between changes nothing.
      const malformedRetrySpent = err instanceof MalformedModelOutputError
        && job.malformedRetryVersion !== null && job.malformedRetryVersion === job.requestVersion;
      const failedAt = clock();
      const lockDeferral = planLockDeferral(job, err, failedAt);
      const budgetSpent = lockDeferral
        ? lockDeferral.runAfter === null
        : job.attempts >= job.maxAttempts || malformedRetrySpent;
      const terminal = failureDisposition(err, budgetSpent, job.type) !== 'retryable';
      await store.markFailedOrPending(job, err, terminal, failedAt, lockDeferral);
      if (terminal && job.type === "enrich_attachment" && !options.store) await settleReactionAfterFailedRead(job);
      if (terminal) result.failed += 1;
      else {
        if (lockDeferral) result.held += 1;
        else result.retried += 1;
        options.onTransientRetry?.({
          id: job.id,
          profileId: job.profileId,
          attempts: lockDeferral ? job.attempts - 1 : job.attempts,
          updatedAt: failedAt,
          runAfter: lockDeferral?.runAfter ?? calculateBackoffRunAfter(job, failedAt, err),
        });
      }
    } finally {
      await options.onSettled?.(job);
    }
  }

  if (shouldAutoDrainBackgroundJobs()) {
    await scheduleNextPendingBackgroundJobDrain();
  }

  return result;
}

/** The cron entry point. Named separately so the Lambda reads as a worker. */
export async function runBackgroundJobWorker(
  options: DrainBackgroundJobsOptions = {},
): Promise<DrainBackgroundJobsResult> {
  return drainBackgroundJobs(options);
}

// ---------------------------------------------------------------------------
// The job router
// ---------------------------------------------------------------------------

type JobLockLocation = 'profile_revision' | 'job_lease';
const jobLockLocations = new WeakMap<object, JobLockLocation>();

async function readJobLock<T>(lock: JobLockLocation, query: PromiseLike<T>): Promise<T> {
  try {
    return await query;
  } catch (error) {
    // Preserve the driver's exception and cause chain for its callers.
    if (error && typeof error === 'object' && databaseSqlState(error) === '55P03') {
      jobLockLocations.set(error, lock);
    }
    throw error;
  }
}

/** Settlement fencing alone is too late: a reclaimed worker must not write
 * an artifact first and only discover its lost claim when marking success. */
async function assertBackgroundJobOwnership(tx: Pick<ReturnType<typeof getDb>, "select">, job: BackgroundJob, noWait = false) {
  const lockedAt = coerceNullableDate(job.lockedAt);
  if (!lockedAt) throw new Error("Background job ownership changed before commit");
  const lease = () => readJobLock('job_lease', tx.select({ id: backgroundJobs.id }).from(backgroundJobs)
    .where(and(eq(backgroundJobs.id, job.id), eq(backgroundJobs.profileId, job.profileId),
      eq(backgroundJobs.type, job.type), eq(backgroundJobs.status, "running"),
      eq(backgroundJobs.lockedAt, lockedAt), eq(backgroundJobs.attempts, job.attempts))).for("update", noWait ? { noWait: true } : {}));
  if (noWait) {
    // Mutation triggers advance revisions before source routes enqueue work.
    // Taking the job first and then waiting for such a revision would invert
    // that order. Lock every revision this stage may write before its claim;
    // a busy human transaction wins instead of becoming a deadlock victim.
    const owners = new Set([job.profileId]);
    /* KEPT UNTIL THE ROOM DATA IS DROPPED. Enrichment changes a source that
       room minds' evidence may still cite, and migration 0038's trigger
       still advances those minds' generation revisions when it does. A
       member's own public save takes the same rows in the same sorted
       order; locking only the tenant here would invert that order and make
       the save a deadlock victim. So every citing destination is locked up
       front, sorted, NOWAIT — exactly as before the room engine retired. */
    if (job.type === "enrich_attachment") {
      const inspirationId = readString(job.payload, "inspirationId");
      if (inspirationId) {
        const destinations = await tx.select({ profileId: signalEvidence.profileId }).from(signalEvidence)
          .where(and(eq(signalEvidence.ownerProfileId, job.profileId), eq(signalEvidence.inspirationId, inspirationId)));
        for (const row of destinations) owners.add(row.profileId);
      }
    }
    const revisions = () => readJobLock('profile_revision', tx.select({ id: generationRevisions.profileId }).from(generationRevisions)
      .where(inArray(generationRevisions.profileId, [...owners])).orderBy(asc(generationRevisions.profileId))
      .for("update", { noWait: true }));
    /* One trip, revisions first: the lease is asked for only behind them. */
    const [, [owned]] = await together(revisions, lease);
    if (!owned) throw new Error("Background job ownership changed before commit");
    return;
  }
  const [owned] = await lease();
  if (!owned) throw new Error("Background job ownership changed before commit");
}

/** A claimed row, carrying what the claim learned about its tenant. */
export type ClaimedBackgroundJob = BackgroundJob & {
  /** True when the tenant is a room's mind (retired room work). Absent on rows
   * not produced by the claim, which then rely on the payload checks alone. */
  tenantIsGroup?: boolean;
  /** Queue metadata, separate from the payload passed to job processors. */
  lockDeferral?: unknown;
  terminalRecoveryVersion?: string | null;
};

/** WHAT IS WRITTEN AHEAD GIVES WAY (2026-12-30, 150 people in one hour). The few
    places are everybody's. A thought was said in five seconds and its job kept
    the place for ten more, answering questions nobody had pressed: 150 first
    saves in ten minutes filled every place, and 4 of the 150 had been read into
    signals. While somebody else's work is due and has no place, nothing is
    written ahead: the press asks the writer, as it does for any question that
    has no answer ready, and home's lines get theirs with the next save.
    Work that a place could be given to, by the claim's own rule: what is held
    for its search policy stays due for as long as that lasts, and one such row
    would end writing ahead for everybody. */
export async function somebodyElseWaits(profileId: string): Promise<boolean> {
  const rows = await getDb().execute(sql`SELECT 1 FROM background_jobs AS candidate WHERE candidate.profile_id<>${profileId}::uuid AND ${runnableBackgroundJobPredicate(new Date().toISOString())} LIMIT 1`);
  return rows.length > 0;
}

/* WHAT A CHAT ON HOME'S LINES OPENS WITH, WRITTEN AHEAD (founder, 2026-12-28:
   "체팅 경험 너무 느리고"), so a press waits for nothing (`chat-openings.ts`). */
async function writeOpeningsAhead(profileId: string): Promise<void> {
  try {
    if (await somebodyElseWaits(profileId)) return;
    const [{ writeChatOpenings }, { openerSavesFor, openerWork }, { getDefaultModelProvider }] = await Promise.all([
      import('./chat-openings.js'), import('./conversation-replies.js'), import('./model-provider.js')]);
    await writeChatOpenings(getDb(), profileId, { provider: await getDefaultModelProvider(), openerSavesFor, openerWork });
  } catch (error) { console.warn("[background-jobs] chat openings not written", safeErrorDiagnostic(error)); }
}

/** A new inspiration has its vector: is it close to something asked months ago? Arithmetic only, and never able to fail the job. */
async function lookBackAtQuestions(profileId: string, inspirationId: string): Promise<void> {
  try {
    if (await lookForAskedAnswer(getDb(), profileId, inspirationId, entryId => enqueueAskedAnswer(profileId, inspirationId, entryId, getDb())))
      await wakeCommittedBackgroundJobs();
  } catch (error) { console.warn("[background-jobs] old questions not looked at", safeErrorDiagnostic(error)); }
}

/** The same for the questions under a save's reaction, once it is on the screen. */
async function answerSaveAhead(profileId: string, inspirationId: string): Promise<void> {
  try {
    if (await somebodyElseWaits(profileId)) return;
    const [{ answerReactionAsks }, { openerWork }, { getDefaultModelProvider }] = await Promise.all([
      import('./chat-openings.js'), import('./conversation-replies.js'), import('./model-provider.js')]);
    await answerReactionAsks(getDb(), profileId, inspirationId, { provider: await getDefaultModelProvider(), openerWork });
  } catch (error) { console.warn("[background-jobs] save answers not written", safeErrorDiagnostic(error)); }
}

export async function processBackgroundJob(job: ClaimedBackgroundJob): Promise<BackgroundJobResult | void> {
  if (isRetiredGroupWork(job)) return settleRetiredGroupJob(job);
  if(job.type==='refresh_top_of_mind'&&readingWakeContext.getStore())rememberReadingWake({id:job.id,profileId:job.profileId,requestVersion:job.requestVersion.toString()});
  const claimed=coerceNullableDate(job.lockedAt)?.getTime();
  if(claimed!==undefined)recordPerformanceStage('queue_wait',job.type,claimed-Math.max(coerceDate(job.runAfter).getTime(),coerceDate(job.createdAt).getTime()));
  const onReadingPublished: NonNullable<TopOfMindRefreshDependencies['onPublished']> = async (tx, publication) => {
    await recordInspirationReadingResult(tx, { ...publication, jobId: job.id, requestVersion: job.requestVersion.toString() });
    if(job.type==='refresh_top_of_mind')await (await import('./review-processing.js')).recordReviewReadingResult(tx,{...publication,jobId:job.id,requestVersion:job.requestVersion.toString()});
    await (await import('./principle-status.js')).enqueuePrinciplesAfterReading(tx, publication.profileId);
  };
  switch (job.type) {
    case 'assess_signal_support': {
      const payload = parseAssessSignalSupportPayload(job.payload);
      if (!payload) return dropPoisonPayload(job);
      const db = getDb();
      const [source] = await db.select({ id: inspirations.id }).from(inspirations)
        .where(and(eq(inspirations.id, payload.inspirationId), eq(inspirations.profileId, job.profileId))).limit(1);
      if (!source) return dropPoisonPayload(job);
      try {
        if (!await (await import('./signal-support-batches.js')).supportBatchInputsCurrent(db, job.profileId, payload)) return dropPoisonPayload(job);
      } catch (error) {
        if (error instanceof SupportSourceUnavailableError) return dropPoisonPayload(job);
        throw error;
      }
      const report = await reviewSignalSupport(db, { ownerProfileId: job.profileId, inspirationId: payload.inspirationId,
        signalIds: payload.signalIds,
        expectedInputs: payload,
        maxCalls: 1, reuseCurrentAssessments: true, provider: await getDefaultModelProvider() });
      if (report.status !== 'current') throw new Error('Support batch inputs changed');
      await applySignalSupportReview(db, report, { beforeCommit: (tx) => assertBackgroundJobOwnership(tx, job, true),
        onReadingRequested: (tx, reading) => bindInspirationSupportReading(tx, {
          ownerProfileId: job.profileId, profileId: job.profileId,
          inspirationId: payload.inspirationId, materialRevision: report.material.revision!,
        }, reading),
      });
      if (report.items.some((item) => item.issue !== undefined)) throw new Error('Support batch could not be fully assessed');
      return;
    }
    case 'derive_review_answer': {
      const answerId=readString(job.payload,'answerId'),sessionId=readString(job.payload,'sessionId');
      if(!answerId||!sessionId)return dropPoisonPayload(job);
      const {deriveSignalsForReviewAnswer}=await import('./review-answer-derivation.js');
      const hints=(job.payload as {signalIds?:unknown}).signalIds;
      await deriveSignalsForReviewAnswer({profileId:job.profileId,answerId,sessionId,signalIds:Array.isArray(hints)?hints.filter((id):id is string=>typeof id==='string'&&/^[0-9a-f-]{36}$/i.test(id)):[]},{job,beforeCommit:tx=>assertBackgroundJobOwnership(tx,job,true)});
      return;
    }
    case 'generate_conversation_reply': {
      const conversationId=readString(job.payload,'conversationId'),replyRequestId=readString(job.payload,'replyRequestId');
      if(!conversationId||!replyRequestId)return dropPoisonPayload(job);
      const {processConversationReply}=await import('./conversation-replies.js');
      await processConversationReply(getDb(),job,conversationId,replyRequestId,tx=>assertBackgroundJobOwnership(tx,job,true));return;
    }
    case 'generate_review_question': {
      const sessionId=readString(job.payload,'sessionId');
      const raw=job.payload as Partial<GenerateReviewQuestionPayload>;
      if(!sessionId||!(raw.afterAnswerId===null||typeof raw.afterAnswerId==='string'))return dropPoisonPayload(job);
      const db=getDb(),context=await db.transaction(tx=>loadReviewQuestionContext(tx,job.profileId,sessionId),{isolationLevel:'repeatable read'});
      if(!context||context.latestAnswerId!==raw.afterAnswerId||context.hash!==raw.contextHash)return dropPoisonPayload(job);
      await db.transaction(tx=>assertBackgroundJobOwnership(tx,job,true));
      // A worker may have saved its result and died before queue settlement.
      // Revalidate the saved words/citations against current owned inputs.
      if(typeof raw.question==='string'&&Array.isArray(raw.sourceIds)&&raw.sourceIds.every(id=>typeof id==='string')){
        const {parseReviewQuestion}=await import('../queue/gemini.js');
        try{
          const cached=parseReviewQuestion({question:raw.question,connection:raw.connection,
            sourceNumbers:raw.sourceIds.map(id=>context.sourceIdentities.findIndex(source=>source.id===id)+1)},context.input);
          if(cached.question===raw.question&&cached.connection===raw.connection)return;
        }catch{/* Invalid cached output requires fresh owned generation. */}
      }
      const provider=await getDefaultModelProvider(),result=await provider.askReviewQuestion(context.input);
      await db.transaction(async tx=>{
        const [session]=await tx.select({id:reviewSessions.id}).from(reviewSessions).where(and(eq(reviewSessions.profileId,job.profileId),eq(reviewSessions.id,sessionId))).for('update',{noWait:true});
        const [owner]=await tx.select({id:generationRevisions.profileId}).from(generationRevisions).where(eq(generationRevisions.profileId,job.profileId)).for('update',{noWait:true});
        const current=await loadReviewQuestionContext(tx,job.profileId,sessionId,{includeMaterial:false});
        if(!session||!owner||!current||current.hash!==context.hash)throw new Error('Review question inputs changed before commit');
        await assertBackgroundJobOwnership(tx,job,true);
        const payload:GenerateReviewQuestionPayload={sessionId,afterAnswerId:context.latestAnswerId,inspirationIds:context.sourceIdentities.map(row=>row.id),
          contextHash:context.hash,question:result.question,connection:result.connection,sourceIds:result.sourceNumbers.map(number=>context.sourceIdentities[number-1]!.id)};
        await tx.update(backgroundJobs).set({payload}).where(and(eq(backgroundJobs.id,job.id),eq(backgroundJobs.profileId,job.profileId)));
      });return;
    }
    case "generate_hunch": {
      /* A per-save job queued before round 4 makes no call: it asks the
         profile's one job (now, since it already waited) and settles. */
      if (readString(job.payload, "inspirationId") || readString(job.payload, "afterHunchId")) {
        await enqueueProfileHunch(job.profileId, undefined, { immediate: true });
        return;
      }
      if ((job.payload as Record<string, unknown> | null)?.burst !== true) return dropPoisonPayload(job);
      const provider = await getDefaultModelProvider();
      const { openerWork } = await import('./conversation-replies.js');
      await writeHunchForProfile(getDb(), provider, { profileId: job.profileId, openerWork, another: (job.payload as Record<string, unknown>).another === true,
        leavesOut: (ids, nothingElse) => keepLeftOut(job, ids, nothingElse),
        beforeCommit: (tx) => assertBackgroundJobOwnership(tx, job, true) });
      return;
    }
    case "write_week_reading": {
      const groupId = readString(job.payload, "groupId");
      if (!groupId) return dropPoisonPayload(job);
      /* The flag and the seat are read again here: a job queued before the
         flag went off, or before the student left, makes no call. */
      if (!cohortsAvailable()) return;
      const seat = await loadCohortMembership(getDb(), groupId, job.profileId);
      if (!seat || seat.role === "owner") return;
      await writeWeekReading(getDb(), await getDefaultModelProvider(), { profileId: job.profileId, groupId });
      return;
    }
    case "write_tonight_line": {
      const groupId = readString(job.payload, "groupId"), evening = readString(job.payload, "evening"), due = readString(job.payload, "due");
      if (!groupId || !evening || !due) return dropPoisonPayload(job);
      /* Still the flag, and still this cohort's student, when it runs. */
      if (!cohortsAvailable()) return;
      if ((await loadCohortMembership(getDb(), groupId, job.profileId))?.role !== "member") return;
      await writeTonightLine(getDb(), await getDefaultModelProvider(), { profileId: job.profileId, groupId, evening, due: new Date(due) });
      return;
    }
    case "quote_marks": {
      const momentId = readString(job.payload, "momentId");
      if (!momentId) return dropPoisonPayload(job);
      if (!cohortsAvailable() || !await momentIsTheirs(getDb(), job.profileId, momentId)) return;
      await quoteMarks(getDb(), { store: talkStore, hear: hearPassage }, { profileId: job.profileId, momentId });
      await koreanForQuotes(getDb(), sayInKorean, { profileId: job.profileId, momentId });
      return;
    }
    case "write_pod_steps": {
      const groupId = readString(job.payload, "groupId");
      if (!groupId) return dropPoisonPayload(job);
      /* Still the flag, and still this cohort's organizer, when it runs. */
      if (!cohortsAvailable()) return;
      const seat = await loadCohortMembership(getDb(), groupId, job.profileId);
      if (seat?.role !== "owner") return;
      await writePodSteps(getDb(), await getDefaultModelProvider(), groupId);
      return;
    }
    case "react_to_save": {
      const save = readString(job.payload, "inspirationId");
      if (!save) return dropPoisonPayload(job);
      /* What the moment comes to is kept for the save however this ends
         (`save-moment.ts`, `save_moments`): with a line, with none (the call
         failed, the line was refused, nothing to write from) or never asked
         (too late). A first-of-its-kind save was told so by the cheap check,
         not by the line, and must know it when a later save comes back to
         it. Never in the line's way. */
      const keepMoment = () => recordSaveMoment(getDb(), job.profileId, save).then(() => undefined, (error: unknown) => {
        console.warn('[save-reaction] the moment was not kept', { reason: error instanceof Error ? error.name : 'unknown' });
      });
      /* Nobody watches for a line this late (a hall that saved in one minute, a
         backlog after an outage): it is written for their next visit, and past an
         hour for their last save alone (`lateThoughtIsDue`). Measured from when it
         became due, so a job woken by its read is fresh. */
      if ((job.payload as Record<string, unknown> | null)?.waitingForRead === true) return keepMoment();
      const waited = Date.now() - Math.max(coerceDate(job.createdAt).getTime(), coerceDate(job.runAfter).getTime()), late = waited > SAVE_REACTION_STALE_MS;
      if (late && !await lateThoughtIsDue(getDb(), job.profileId, save, waited)) return keepMoment();
      let provider: Awaited<ReturnType<typeof getDefaultModelProvider>>, outcome: Awaited<ReturnType<typeof writeSaveReaction>>;
      try {
        provider = await getDefaultModelProvider();
        outcome = await writeSaveReaction(getDb(), provider, { profileId: job.profileId, inspirationId: save, findEchoes: embeddingEchoes(getDb()),
          beforeCommit: (tx) => assertBackgroundJobOwnership(tx, job, true) });
      } finally { await keepMoment(); }
      /* No line, or one that is kept and not said: the guess is what there is to say of it. Only speed is at stake. */
      if (outcome === 'refused' || outcome === 'written') await (async () => {
        if (!await anythingSaid(getDb(), job.profileId, save)) await bringHunchForward(job.profileId, save);
      })().catch((error: unknown) => {
        console.warn('[save-reaction] the guess keeps its time', { reason: error instanceof Error ? error.name : 'unknown' });
      });
      /* The questions under it, answered while the line is being read. */
      if (outcome === 'written' && !late) await answerSaveAhead(job.profileId, save);
      /* After the line is committed, so it never waits on this: the save's
         why is embedded and its hidden twin looked for, in shadow. */
      if (outcome === 'written' && await recordWhyTwin(getDb(), { profileId: job.profileId, inspirationId: save })) {
        /* A twin found: its relation is named and held to random pairs of
           the person's own saves (gate G3), still in shadow. */
        await checkTwinRelation(getDb(), provider, { profileId: job.profileId, inspirationId: save });
      }
      return;
    }
    /* NOTHING IS DRAWN ANY MORE (founder, 2026-12-29). One still waiting when that shipped ends
       here as done: no model is asked and nothing is written. The type stays: rows name it. */
    case "draw_save":
      return;
    case "answer_asked": {
      const inspirationId = readString(job.payload, "inspirationId"), entryId = readString(job.payload, "entryId");
      if (!inspirationId || !entryId) return dropPoisonPayload(job);
      await writeAskedAnswer(getDb(), await getDefaultModelProvider(), { profileId: job.profileId, inspirationId, entryId,
        beforeCommit: (tx) => assertBackgroundJobOwnership(tx, job, true) });
      return;
    }
    case "match_introductions": {
      /* Meaning only: Embedding2 signal vectors, read as numbers. The one
         model call is embedding WAKA's own theme phrases when one is missing
         (never a person's words), through the policy bound client, so it is
         metered like every other queue embedding. The flag is read again
         here, so a job queued before it was turned off does nothing. */
      const policy = await readEmbeddingIndexPolicy(getDb(), job.profileId);
      const { client } = configuredEmbeddingClient({ timeoutMs: 10_000, exchangeTimeoutMs: 12_000 }, policy);
      if (peopleAvailable()) {
        await lookForPeople(getDb(), job.profileId, { themeEmbedder: client ? { model: client.model, embed: (input) => client.embed(input, "RETRIEVAL_DOCUMENT") } : null,
          beforeCommit: (tx) => assertBackgroundJobOwnership(tx, job, true) });
        return;
      }
      await matchIntroductionsForProfile(getDb(), job.profileId, {
        themeEmbedder: client ? { model: client.model, embed: (input) => client.embed(input, "RETRIEVAL_DOCUMENT") } : null,
        beforeCommit: (tx) => assertBackgroundJobOwnership(tx, job, true),
        onMatched: async (tx, followUps) => { for (const followUp of followUps) await enqueueIntroductionMatch(followUp, tx); },
        onLater: async (followUp) => { await enqueueIntroductionMatch(followUp); },
      });
      return;
    }
    case "generate_reflection_question": {
      const payload = parseGenerateReflectionQuestionPayload(job.payload);
      if (!payload) return dropPoisonPayload(job);
      const db = getDb();
      const context = await loadReflectionQuestionContext(db, job.profileId, payload.inspirationId);
      if (!context || !context.latestId || context.latestId !== payload.afterReflectionId) return dropPoisonPayload(job);
      await db.transaction(tx=>assertBackgroundJobOwnership(tx,job,true));
      const savedHash=readString(job.payload,'contextHash'),savedQuestion=readString(job.payload,'question');
      if(savedHash===context.hash&&savedQuestion){
        const {parseReflectionQuestion}=await import('../queue/gemini.js');
        try{if(parseReflectionQuestion({question:savedQuestion},context.input).question===savedQuestion)return;}
        catch{/* Invalid cached output requires fresh owned generation. */}
      }
      const provider = await getDefaultModelProvider();
      const result = await provider.askReflectionQuestion(context.input);
      await db.transaction(async (tx) => {
        // Source/answer/locale mutation triggers take this same row before
        // committing. Re-read after the lock under READ COMMITTED, so the
        // question is tied to one current context without locking across AI.
        const [owner] = await tx.select({ id: generationRevisions.profileId }).from(generationRevisions)
          .where(eq(generationRevisions.profileId, job.profileId)).for("update");
        if (!owner || JSON.stringify(await loadReflectionQuestionContext(tx, job.profileId, payload.inspirationId)) !== JSON.stringify(context)) {
          throw new Error("Reflection question inputs changed before commit");
        }
        // Source edits can already hold the job row while redacting its old
        // payload. Do not wait back on that human transaction and deadlock it.
        await assertBackgroundJobOwnership(tx, job, true);
        await tx.update(backgroundJobs).set({ payload: { ...payload, question: result.question, contextHash: context.hash } })
          .where(and(eq(backgroundJobs.id, job.id), eq(backgroundJobs.profileId, job.profileId)));
      });
      return;
    }
    case "refresh_principles": {
      // A payload naming another profile was a room mind's; retiredGroupJob
      // has already settled it, so the target here is the tenant.
      const profileId = job.profileId;
      const forced = job.payload as { reconcile?: unknown; principleIds?: unknown } | null;
      if (forced?.reconcile === true) {
        // The forced reconcile (enqueuePrinciplesReconcile): state maintenance
        // only, no model, and only the principle ids the job carries — the
        // reconcile itself scopes each one to this profile.
        const principleIds = Array.isArray(forced.principleIds)
          ? forced.principleIds.filter((id): id is string => typeof id === "string")
          : [];
        await reconcilePrinciplesAfterSignalLoss(getDb(), { profileId, signalIds: [], principleIds });
        return;
      }
      await refreshPrinciplesForProfile({ profileId }, {jobId:job.id,billingProfileId:job.profileId,
        expectedMaterialKey:job.idempotencyKey?.startsWith(`refresh_principles:${profileId}:`)?job.idempotencyKey.slice(`refresh_principles:${profileId}:`.length):undefined,
        beforeProgress:tx=>assertBackgroundJobOwnership(tx,job,true),beforeCommit:tx=>assertBackgroundJobOwnership(tx,job,true)});
      return;
    }
    case "enrich_attachment": {
      const payload = parseEnrichAttachmentPayload(job.payload);
      if (!payload) return dropPoisonPayload(job);

      const [source] = await getDb().select({ id: attachments.id }).from(attachments)
        .where(and(eq(attachments.id, payload.attachmentId), eq(attachments.profileId, job.profileId),
          eq(attachments.inspirationId, payload.inspirationId))).limit(1);
      if (!source) return dropPoisonPayload(job);
      const enrichment = await enrichAttachment(payload.attachmentId, {
        beforeCommit: (tx) => assertBackgroundJobOwnership(tx, job, true),
      });

      // A login wall or an unreadable page is an ordinary outcome. Source
      // races and failed transactional handoffs throw for retry. Among
      // ordinary fetch verdicts, one is worth another attempt:
      // `failed` means the page was never reached. Throwing here is what
      // hands that case to the backoff already built into the drain — without
      // it, one timed-out fetch leaves the attachment unenriched forever and
      // the job row claims it succeeded.
      if (enrichment.status === "failed") {
        throw new Error(
          `Attachment enrichment failed for ${payload.attachmentId}: ${enrichment.reason}`,
        );
      }

      /* A SAVE WITHOUT TYPED WORDS STILL COUNTS (2026-11-28). An image, link
         or recording saved alone asked for no hunch, because at capture there
         was nothing to read yet. Once its reading is ready, it asks, keyed by
         the save as the capture would have been, while no reading is live. */
      if (enrichment.status === 'ready') {
        const [owner] = await getDb().select({ source: inspirations.source, text: inspirations.text, at: inspirations.createdAt }).from(inspirations)
          .where(and(eq(inspirations.id, payload.inspirationId), eq(inspirations.profileId, job.profileId))).limit(1);
        // Only a save with no typed words: a typed save already asked at capture.
        // And only one of the last day, as for its line: an old one read at last is old.
        if (owner?.source === 'app' && !owner.text.trim() && owner.at.getTime() > Date.now() - SAVE_REACTION_READ_WAIT_MS) await enqueueHunchAfterEnrichment(job.profileId, payload.inspirationId);
      }

      // The enrichment writer already committed scope-correct derivation
      // requests with the new cached material. Missing parents need no job.
      return;
    }

    case "review_signal_support":
    case "derive_signals": {
      const payload = job.type === 'review_signal_support'
        ? parseDeriveSignalsPayload({ ...(typeof job.payload === 'object' && job.payload ? job.payload : {}), reason: 'edited' })
        : parseDeriveSignalsPayload(job.payload);
      if (!payload) return dropPoisonPayload(job);

      const [source] = await getDb().select({ id: inspirations.id }).from(inspirations)
        .where(and(eq(inspirations.id, payload.inspirationId), eq(inspirations.profileId, job.profileId))).limit(1);
      if (!source) return dropPoisonPayload(job);
      if (job.type === 'derive_signals' && (job.lastError !== null || job.terminalRecoveryVersion === job.requestVersion.toString())) {
        const dispatch = await derivationRetryDispatchState(getDb(), {
          jobId: job.id, profileId: job.profileId, requestVersion: job.requestVersion.toString(),
          attempts: job.attempts, lockedAt: coerceNullableDate(job.lockedAt),
        });
        if (dispatch === 'stale') return;
        if (dispatch === 'blocked') throw new EmbeddingIndexNeedsRetry('outcome_unknown');
      }
      const supportOnly = job.type === 'review_signal_support';
      const result = await deriveSignalsForInspiration({ ...payload, supportOnly }, {
        beforeCommit: (tx) => assertBackgroundJobOwnership(tx, job, true),
        ...(supportOnly ? {} : { processingRequest: { jobId: job.id, requestVersion: job.requestVersion.toString() } }),
      });
      if (result.supportReview?.retryable) {
        throw new Error("Existing support could not be fully assessed; retry current material");
      }
      console.log("[background-jobs] derived signals", {
        jobId: job.id,
        inspirationId: payload.inspirationId,
        summary: describeSignalDerivation(result),
      });

      // Changed evidence and its reading request were committed together.
      /* A line from before openings were written, or one whose questions were
         refused, gets them here; with every line written this asks nothing. */
      await writeOpeningsAhead(job.profileId);
      if (!supportOnly) await lookBackAtQuestions(job.profileId, payload.inspirationId);
      return;
    }

    case "refresh_top_of_mind": {
      const payload = parseRefreshTopOfMindPayload(job.payload);
      if (!payload) return dropPoisonPayload(job);
      if (payload.reason === "all_read") {
        const { newFromOldAvailable, NEW_FROM_OLD_LATE_MS } = await import("./new-from-old.js");
        /* Turned off since, or so late that they may have opened that day already. */
        if (!newFromOldAvailable() || !(Date.now() <= Date.parse(payload.day ?? "") + NEW_FROM_OLD_LATE_MS)) return;
      }

      const result = await refreshTopOfMindForProfile({
        profileId: job.profileId,
        reason: payload.reason,
      }, { beforeCommit: (tx) => assertBackgroundJobOwnership(tx, job),
        onPublished: onReadingPublished,
        /* A retry after a failed attempt writes once: the candidate harness
           already spent its calls on THIS request (code review, 2026-11-28).
           Keyed by request version, so a new save or signal coalesced onto a
           failed pending row (which keeps its last_error) gets the full
           harness again: a new request never rides a cheap retry. */
        harness: await claimReadingHarness(job),
      });
      /* After the reading is committed, and never able to fail it. */
      if (result.status !== "kept") await writeOpeningsAhead(job.profileId);
      console.log("[background-jobs] refreshed top of mind", {
        jobId: job.id,
        profileId: job.profileId,
        status: result.status,
        version: result.version,
        reason: result.reason,
        entryCount: result.entryCount,
      });
      return {
        kind: "top_of_mind", topOfMindId: result.topOfMindId, version: result.version,
        outcome: result.status === "kept" ? "unchanged" : result.entryCount === 0 ? "empty"
          : result.reason === "no_change" ? "unchanged" : "changed",
      };
    }

    case "index_embedding": {
      const payload=job.payload;
      if(!payload||typeof payload!=='object'||Array.isArray(payload))return dropPoisonPayload(job);
      // Wakes travel on the queue row for cancellation; they are not source input.
      const {pendingWake,leaseWake,...row}=payload as Record<string,unknown>;
      if(Object.keys(row).sort().join('|')!=='sourceId|sourceKind|space'||!['inspiration','signal'].includes(String(row.sourceKind))||typeof row.sourceId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.sourceId)||row.space!==EMBEDDING_2_SPACE.id)return dropPoisonPayload(job);
      const db=getDb();
      const indexed=await indexEmbeddingSource(db,{profileId:job.profileId,sourceKind:row.sourceKind as 'inspiration'|'signal',sourceId:row.sourceId,space:row.space},{beforeCommit:tx=>assertBackgroundJobOwnership(tx,job,true)});
      if(indexed.status==='inactive')throw new EmbeddingPolicyWait();
      // A public source has two scoped cells. One bounded call per claim;
      // remaining current work earns a normal metered rerun, not a loop here.
      await db.transaction(async tx=>{
        await assertBackgroundJobOwnership(tx,job,true);
        await tx.execute(sql`UPDATE background_jobs SET rerun_requested=true WHERE id=${job.id}::uuid AND profile_id=${job.profileId}::uuid AND EXISTS(SELECT 1 FROM embedding_index_work w JOIN profile_embedding_indexes p ON p.profile_id=w.profile_id WHERE w.profile_id=${job.profileId}::uuid AND w.source_kind=${row.sourceKind as string} AND w.source_id=${row.sourceId as string}::uuid AND w.space=${EMBEDDING_2_SPACE.id} AND p.active_space=w.space AND w.requested_version>w.completed_version)`);
      });
      return;
    }

    case "reembed_signal": {
      const payload = parseReembedSignalPayload(job.payload);
      if (!payload) return dropPoisonPayload(job);

      // Scoped by the job's own profile, not by the payload alone: the row's
      // `profile_id` is written by the route from the resolved session scope,
      // so an id that arrived in a payload can never reach another tenant's
      // signal even if a payload were ever forged.
      await reembedSignal({ profileId: job.profileId, signalId: payload.signalId }, {
        beforeCommit: (tx) => assertBackgroundJobOwnership(tx, job, true),
      });
      return;
    }

    case "tend_signal_garden": {
      const [profileRow] = await getDb()
        .select({ preferredLocale: profiles.preferredLocale })
        .from(profiles)
        .where(eq(profiles.id, job.profileId))
        .limit(1);
      const summary = await tendSignalGarden(getDb(), {
        profileId: job.profileId,
        beforeCommit: (tx) => assertBackgroundJobOwnership(tx, job, true),
        preferredLocale: isSupportedLocale(profileRow?.preferredLocale)
          ? profileRow.preferredLocale
          : "en-US",
      });
      console.log("[background-jobs] tended the signal garden", {
        jobId: job.id,
        profileId: job.profileId,
        ...summary,
      });
      return;
    }

    case "refresh_group_top_of_mind":
      // Exhaustiveness only: isRetiredGroupWork settled every such row above.
      throw new Error("refresh_group_top_of_mind reached dispatch past the retirement rule");

    default: {
      // Exhaustive over the enum: adding a job type without a branch is a
      // compile error rather than a runtime surprise on a Friday.
      const unhandled: never = job.type;
      throw new Error(`Unsupported background job type: ${String(unhandled)}`);
    }
  }
}

/**
 * THE ROOM ENGINE IS RETIRED, AND ITS QUEUED WORK SETTLES UNRUN (2026-10-17).
 *
 * Rooms left the product on 2026-10-15 (every door, `/api/groups` included)
 * and nothing enqueues room work any more. But rows enqueued before that are
 * still sitting in dev and prod `background_jobs`, and a worker meeting one
 * must neither run it nor throw: running it would keep regenerating rooms
 * nobody can see, and throwing would burn three attempts and leave a `failed`
 * row for every room, or spend an account's model budget. So each is marked
 * done with no work.
 *
 * One rule decides it — `isRetiredGroupWork` / `retiredGroupWork` in
 * `retired-group-work.ts`, JS and SQL twins — applied in three places:
 *   - at the HEAD of the queue, before the budget is consulted: a retired
 *     head is settled in place (`settleRetiredGroupWork`) without being
 *     claimed, so it never stamps `started_at`, never counts as a model
 *     start, and is never deferred by or for an over-budget account;
 *   - in the budget meter and the budget deferral, which exclude it;
 *   - at dispatch, for any row that is claimed anyway (a race with another
 *     worker's head): the claim returns `tenantIsGroup` in the same UPDATE,
 *     so even a mind-owned row is settled before any handler runs.
 * The enum value `refresh_group_top_of_mind` stays — removing it is an
 * `ALTER TYPE` migration, and the data-dropping phase has not been decided.
 * Personal and agent jobs never carry these shapes, so they run unchanged.
 */
function settleRetiredGroupJob(job: BackgroundJob): void {
  console.info("[background-jobs] settling retired room job without running it", {
    jobId: job.id,
    type: job.type,
  });
}

/**
 * A payload that cannot be parsed will not parse on retry either. Marking the
 * job succeeded stops the loop; the sanitized warning is what makes the drop
 * visible.
 */
function dropPoisonPayload(job: BackgroundJob): void {
  console.warn("[background-jobs] dropping malformed job payload", {
    jobId: job.id,
    type: job.type,
  });
}

function readString(payload: unknown, key: string): string | null {
  if (!payload || typeof payload !== "object") return null;
  const value = (payload as Record<string, unknown>)[key];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseEnrichAttachmentPayload(payload: unknown): EnrichAttachmentPayload | null {
  const attachmentId = readString(payload, "attachmentId");
  const inspirationId = readString(payload, "inspirationId");
  if (!attachmentId || !inspirationId) return null;
  return { attachmentId, inspirationId };
}

function parseGenerateReflectionQuestionPayload(payload: unknown): GenerateReflectionQuestionPayload | null {
  const inspirationId = readString(payload, "inspirationId");
  const afterReflectionId = readString(payload, "afterReflectionId");
  if (!inspirationId || !afterReflectionId) return null;
  return { inspirationId, afterReflectionId };
}

function parseDeriveSignalsPayload(payload: unknown): DeriveSignalsPayload | null {
  const inspirationId = readString(payload, "inspirationId");
  const reason = readString(payload, "reason");
  if (!inspirationId) return null;
  if (reason !== "created" && reason !== "edited") return null;
  return { inspirationId, reason };
}

function parseAssessSignalSupportPayload(payload: unknown): AssessSignalSupportPayload | null {
  const revision = z.string().regex(/^[1-9]\d*$/), hash = z.string().regex(/^[a-f0-9]{64}$/), uuid = z.string().uuid();
  // `membershipId` left the payload with rooms; rows queued before that carry
  // `membershipId: null` and still parse (a non-null one was room work).
  const parsed = z.object({ inspirationId: uuid,
    signalIds: z.array(uuid).min(1).max(SUPPORT_REVIEW_BATCH_SIZE), materialRevision: revision,
    materialHash: hash, membershipId: z.null().optional(),
    statements: z.array(z.object({ id: uuid, revision, hash }).strict()).min(1).max(SUPPORT_REVIEW_BATCH_SIZE),
  }).strict().safeParse(payload);
  if (!parsed.success || new Set(parsed.data.signalIds).size !== parsed.data.signalIds.length ||
    new Set(parsed.data.statements.map((item) => item.id)).size !== parsed.data.signalIds.length ||
    parsed.data.statements.some((item) => !parsed.data.signalIds.includes(item.id))) return null;
  const { membershipId: _legacy, ...current } = parsed.data;
  return current;
}

/** True when this request version has not yet run the candidate harness;
 * records that it now has. A retry of the same version after a failure
 * (last_error set) writes once instead. */
export async function claimReadingHarness(job: Pick<ClaimedBackgroundJob, "id" | "requestVersion" | "lastError" | "payload">): Promise<boolean> {
  const version = job.requestVersion.toString();
  if (job.lastError != null && readString(job.payload, 'harnessRequestVersion') === version) return false;
  await getDb().execute(sql`UPDATE background_jobs
    SET payload = payload || jsonb_build_object('harnessRequestVersion', ${version}::text)
    WHERE id = ${job.id}::uuid AND request_version = ${version}::bigint`);
  return true;
}

function parseRefreshTopOfMindPayload(payload: unknown): RefreshTopOfMindPayload | null {
  const reason = readString(payload, "reason");
  if (reason === "all_read") return { reason, day: readString(payload, "day") ?? undefined };
  if (reason !== "signals_changed" && reason !== "manual") return null;
  return { reason };
}

function parseReembedSignalPayload(payload: unknown): ReembedSignalPayload | null {
  const signalId = readString(payload, "signalId");
  if (!signalId) return null;
  return { signalId };
}

// ---------------------------------------------------------------------------
// Claim / complete
// ---------------------------------------------------------------------------

/**
 * What "runnable right now" means, written once.
 *
 * Two readers need it — the head peek that decides whose budget to check, and
 * the claim that takes the row — and a peek that disagreed with the claim
 * would check one account's budget and then run another account's job. Sharing
 * the fragment is what makes that impossible rather than merely unlikely. Both
 * readers alias the table `candidate` so the fragment drops into either.
 *
 * Parenthesized as a whole because it is an OR being pasted into somebody
 * else's WHERE: the day a caller adds one AND beside it, unparenthesized
 * precedence would quietly claim rows that are not runnable.
 */
function backgroundJobDueTime(alias='candidate'){
  const row=sql.identifier(alias);
  return sql`CASE WHEN ${row}.status='pending'::background_job_status THEN ${row}.run_after
    ELSE ${row}.locked_at+(${STALE_LOCK_SECONDS}||' seconds')::interval END`;
}

/** Hosted claims already serialize their short claim transaction. Derivation
 * for one profile can wait in the queue while other profiles and job types
 * remain runnable. An expired lease does not take a slot. `many`: asked of every
 * due job at once, so who is being derived for is read once. */
export function signalDerivationSlotAvailable(at: ReturnType<typeof sql>, alias: string, many = false) {
  const job = sql.identifier(alias);
  return sql`(${job}.type <> 'derive_signals'::background_job_type OR ${many ? sql`${job}.profile_id NOT IN (SELECT active_derivation.profile_id` : sql`NOT EXISTS (SELECT 1`}
    FROM background_jobs active_derivation
    WHERE ${many ? sql`` : sql`active_derivation.profile_id = ${job}.profile_id AND`}
      active_derivation.type = 'derive_signals'::background_job_type
      AND active_derivation.status = 'running'::background_job_status
      AND active_derivation.locked_at >= ${at} - (${STALE_LOCK_SECONDS} || ' seconds')::interval
  ))`;
}

function runnableBackgroundJobPredicate(nowIso: string,overdueBeforeIso?:string,alias='candidate',many=false) {
  const row=sql.identifier(alias);
  return sql`
    (
      (
        ${row}.status = 'pending'::background_job_status
        AND ${row}.run_after <= ${nowIso}::timestamptz
        AND ${row}.attempts < ${row}.max_attempts
      )
      OR (
        ${row}.status = 'running'::background_job_status
        AND ${row}.locked_at < ${nowIso}::timestamptz - (${STALE_LOCK_SECONDS} || ' seconds')::interval
        -- A job that crashes the worker (rather than throwing) never runs
        -- its own failure path, so only the reclaim bounds it. Without this
        -- ceiling a poison job is reclaimed every stale-lock interval
        -- forever; with it, a job that has already been attempted its full
        -- budget is left where it is rather than taking the worker down again.
        AND ${row}.attempts < ${row}.max_attempts
      )
    )
    -- A migrated database can contain work from a newer API build. An older
    -- worker must leave it queued, not claim it and spend unsupported retries.
    -- Peek and claim share this predicate, including stale-lease reclamation.
    AND ${row}.type::text IN (${sql.join(backgroundJobTypeValues.map((type) => sql`${type}`), sql`, `)})
    AND NOT ${embeddingPolicyWaitBlocked(alias,many)}
    ${process.env.AWS_LAMBDA_FUNCTION_NAME ? sql`AND ${signalDerivationSlotAvailable(sql`${nowIso}::timestamptz`,alias,many)}` : sql``}
    ${overdueBeforeIso?sql`AND ${backgroundJobDueTime(alias)}<=${overdueBeforeIso}::timestamptz`:sql``}
  `;
}

/** One counts-only read. The exact claim predicate defines eligibility; grace
 * is measured from run_after or lease expiry, never from capture creation. */
export async function readBackgroundJobRecoveryState(database:Pick<ReturnType<typeof getDb>,'execute'>=getDb(),now=new Date()):Promise<QueueRecoveryState>{
  const nowIso=now.toISOString(),cutoff=new Date(now.getTime()-QUEUE_RECOVERY_LIMITS.overdueMs).toISOString();
  const due=backgroundJobDueTime(),eligible=runnableBackgroundJobPredicate(nowIso,cutoff);
  const rows=await database.execute(sql`
    SELECT count(*) FILTER(WHERE ${eligible})::int AS overdue,
      COALESCE(extract(epoch FROM (${nowIso}::timestamptz-min(${due}) FILTER(WHERE ${eligible})))*1000,0)::float8 AS "oldestOverdueMs",
      count(*) FILTER(WHERE candidate.status='running'::background_job_status
        AND candidate.locked_at<${nowIso}::timestamptz-(${STALE_LOCK_SECONDS}||' seconds')::interval
        AND candidate.attempts>=candidate.max_attempts)::int AS "exhaustedLeases"
    FROM background_jobs candidate WHERE candidate.status IN ('pending'::background_job_status,'running'::background_job_status)
      AND candidate.type::text IN (${sql.join(backgroundJobTypeValues.map(type=>sql`${type}`),sql`, `)})`);
  const [row]=rows as unknown as QueueRecoveryState[];
  if(!row||!Number.isSafeInteger(row.overdue)||row.overdue<0||!Number.isSafeInteger(row.exhaustedLeases)||row.exhaustedLeases<0||
    !Number.isFinite(row.oldestOverdueMs)||row.oldestOverdueMs<0)throw new Error('Invalid queue recovery counts');
  return row;
}

/**
 * How long a final-attempt lease must sit before the daily sweep may settle
 * it. The claim's attempt ceiling stops an exhausted lease being reclaimed,
 * so a final attempt whose worker died (rather than threw) would stay
 * `running` forever. The worker Lambda times out at 14 minutes (AWS caps it at
 * 15), and in-process drains never receive the scheduled event — a lease this
 * old has no live holder, so settling it cannot fail work still being done.
 */
export const ABANDONED_LEASE_SECONDS = 24 * 60 * 60;
const MAX_ABANDONED_LEASES_PER_SWEEP = 100;

/** Retain operational claim history for two days. Called only by the existing
 * daily maintenance event, never an idle timer or an ordinary enqueue. */
export async function sweepBackgroundJobRuns(database: Pick<ReturnType<typeof getDb>, 'execute'> = getDb(), now = new Date()): Promise<number> {
  const [row] = await database.execute<{ removed: number }>(sql`
    WITH removed AS (DELETE FROM background_job_runs
      WHERE started_at < ${new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString()}::timestamptz RETURNING 1)
    SELECT count(*)::int AS removed FROM removed`);
  return row?.removed ?? 0;
}

/**
 * Daily housekeeping only — never on the drain path. An abandoned final
 * attempt goes `failed` (visible, explicitly re-runnable), attempts untouched.
 * A row whose `rerun_requested` was set by a newer enqueue (which already
 * bumped `request_version`) becomes that newer request instead — pending, a
 * normal attempt budget — exactly as `markJobFailedOrPending` treats a flagged
 * job whose last attempt threw. Returns rows settled.
 */
export async function settleAbandonedExhaustedLeases(database:Pick<ReturnType<typeof getDb>,'execute'>=getDb(),now=new Date()):Promise<number>{
  const nowIso=now.toISOString();
  const rows=await database.execute(sql`
    UPDATE background_jobs AS job
    SET status=CASE WHEN job.rerun_requested THEN 'pending'::background_job_status ELSE 'failed'::background_job_status END,
        locked_at=CASE WHEN job.rerun_requested THEN NULL ELSE job.locked_at END,
        run_after=CASE WHEN job.rerun_requested THEN ${rerunRunAfter(sql`${nowIso}::timestamptz`)} ELSE job.run_after END,
        attempts=CASE WHEN job.rerun_requested THEN 0 ELSE job.attempts END,
        last_error=CASE WHEN job.rerun_requested THEN NULL
          ELSE 'abandoned_lease: the final attempt''s worker never finished it' END,
        payload=${WITHOUT_RERUN_AFTER},
        rerun_requested=false,
        result=NULL,
        updated_at=${nowIso}::timestamptz
    WHERE job.id IN (
      SELECT candidate.id FROM background_jobs candidate
      WHERE candidate.status='running'::background_job_status
        AND candidate.attempts>=candidate.max_attempts
        AND candidate.locked_at<${nowIso}::timestamptz-(${ABANDONED_LEASE_SECONDS}||' seconds')::interval
        AND candidate.type::text IN (${sql.join(backgroundJobTypeValues.map(type=>sql`${type}`),sql`, `)})
      ORDER BY candidate.locked_at
      LIMIT ${MAX_ABANDONED_LEASES_PER_SWEEP}
      FOR UPDATE SKIP LOCKED)
      AND job.status='running'::background_job_status AND job.attempts>=job.max_attempts
    RETURNING job.id`);
  return (rows as unknown as unknown[]).length;
}

/**
 * Rank by longest-unserved profile/kind, never-served first, then oldest due
 * and created. Claim and budget peek share both order and eligibility.
 * `started_at` survives completion so a just-served kind steps behind another
 * instead of its next row immediately becoming first again. That fairness
 * fixes the measured August bulk-derivation starvation without changing caps.
 *
 * WHY WINDOWS AND NOT A JOIN (2026-12-30). A join of the due jobs to their lines is a little quicker while Postgres
 * knows how many are due. When everybody comes at once it does not yet, takes them for one or two, and the join
 * took 300 ms where this took 25. The order did not change: `queue-order.db.test.ts` holds it to the older question.
 */
function rankedRunnableJobs(nowIso: string,overdueBeforeIso?:string) {
  return sql`
    SELECT due.id, due.profile_id, due.reclaimed, due.waited_on, due.run_after, due.created_at,
      -- When this kind of work last started for this profile, whatever became of it: asked once for each line, at its
      -- first row, and never by reading every job there has ever been (background_jobs_turn_idx).
      max(CASE WHEN due.lap = 1 THEN (SELECT max(prior.started_at) FROM background_jobs AS prior
        WHERE prior.profile_id = due.profile_id AND prior.type = due.type) END)
        OVER (PARTITION BY due.profile_id, due.type) AS last_started
    FROM (
      SELECT
        candidate.id,
        candidate.profile_id,
        candidate.type,
        (candidate.status = 'running'::background_job_status) AS reclaimed,
        -- 5: a chat reply someone is waiting on; 4: a save's answer, then 3: a new account's first read, while they may be
        -- looking; 2: the evening's line, and that answer for ten minutes; 1: that first read a while longer, and an
        -- answer nobody watches for any more (behind 450 readings the hour it has was over first), and beside it the
        -- picture just saved, whose own answer waits for that reading; 0: everything else.
        (CASE WHEN ${waitedReply(sql`candidate`, nowIso)} THEN 5
        WHEN ${answersSave(sql`candidate`, nowIso, WATCHED_SECONDS)} THEN 4
        WHEN ${firstRead(sql`candidate`, nowIso, WATCHED_SECONDS)} THEN 3
        WHEN candidate.type = 'write_tonight_line'::background_job_type OR ${answersSave(sql`candidate`, nowIso)} THEN 2
        WHEN ${firstRead(sql`candidate`, nowIso)} OR ${answersSave(sql`candidate`, nowIso, LATE_THOUGHT_MS / 1000)} OR ${readsForAnswer(sql`candidate`, nowIso)} THEN 1
        ELSE 0 END) AS waited_on,
        candidate.run_after,
        candidate.created_at,
        row_number() OVER (PARTITION BY candidate.profile_id, candidate.type) AS lap
      FROM background_jobs AS candidate
      WHERE ${runnableBackgroundJobPredicate(nowIso,overdueBeforeIso,'candidate',true)}
    ) AS due
  `;
}

/** A PERSON WAITING ON A REPLY WAITS BEHIND NOTHING (founder, 2026-12-28: "답변
    속도도 너무너무너무 느리고"). It took its turn behind every derivation and
    refresh a save sets off. Twenty replies an hour per account (chat's own
    limit), so it starves nothing. Past this many seconds it is any other job. */
const WAITED_REPLY_FRESH_SECONDS = 120;
/** Beyond HOSTED_LIVE_CLAIM_LIMIT, for replies alone: four slow reads of
    saves never hold every seat while someone looks at the lights. */
const WAITED_REPLY_CLAIMS = 2;
const waitedReply = (job: SQL, nowIso: string) => sql`(${job}.type = 'generate_conversation_reply'::background_job_type
  AND GREATEST(${job}.created_at, ${job}.run_after) > ${nowIso}::timestamptz - (${WAITED_REPLY_FRESH_SECONDS} || ' seconds')::interval)`;

/** Past this nobody is waiting: it is written when there is room, for their next visit (`lateThoughtIsDue`). */
export const SAVE_REACTION_STALE_MS = 10 * 60 * 1000;
/** The answer to a save, for as long as it would still be written. It had its place for one
    minute only, and ten pictures take longer than that to be read (2026-12-30). */
const answersSave = (job: SQL, nowIso: string, seconds = SAVE_REACTION_STALE_MS / 1000) => sql`(${job}.type = 'react_to_save'::background_job_type
  AND GREATEST(${job}.created_at, ${job}.run_after) > ${nowIso}::timestamptz - (${seconds} || ' seconds')::interval)`;
/** A picture saved now is answered once it was read: not after every late thought of everybody (2026-12-31). Only one
    whose answer waits for that reading (`waitingForRead`), so never what was brought in or what an agent kept. */
const readsForAnswer = (job: SQL, nowIso: string) => sql`(${job}.type = 'enrich_attachment'::background_job_type
  AND GREATEST(${job}.created_at, ${job}.run_after) > ${nowIso}::timestamptz - (${SAVE_REACTION_STALE_MS / 1000} || ' seconds')::interval
  AND EXISTS (SELECT 1 FROM background_jobs AS answer WHERE answer.idempotency_key = 'react_to_save:' || ${job}.profile_id || ':' || (${job}.payload->>'inspirationId')
    AND answer.status = 'pending'::background_job_status AND answer.payload->>'waitingForRead' = 'true'))`;
/** While they may still be looking, this and a new account's first read go before the evening's lines: a hundred
    and fifty are due at nine at once, and a line some minutes later is still that evening's. */
const WATCHED_SECONDS = 60;

/**
 * WHO THE STARTS HELD BACK ARE FOR (`MODEL_BUDGET_STARTS_HELD_BACK`): work a person is
 * looking at the screen for. A chat reply, however long it has waited; their week in one
 * sentence, which they pressed for; the evening's line, which is due at nine and is one an
 * evening (ten pictures at ten to nine moved it to ten, January 10 walked); and the thought
 * about the NEWEST inspiration, while it would still be written. The newest alone: ten pictures
 * at once would otherwise ask for ten of these and leave nothing for what is said next.
 * Reading a picture, patterns, the reading, search and the rest of the night's work are
 * everything else.
 */
const someoneIsWaiting = (job: SQL, nowIso: string) => sql`COALESCE(CASE ${job}.type
  WHEN 'generate_conversation_reply'::background_job_type THEN true
  WHEN 'write_week_reading'::background_job_type THEN true
  WHEN 'write_tonight_line'::background_job_type THEN true
  WHEN 'react_to_save'::background_job_type THEN ${answersSave(job, nowIso)}
    AND ${job}.payload->>'inspirationId' = (SELECT newest.id::text FROM inspirations newest
      WHERE newest.profile_id = ${job}.profile_id ORDER BY newest.created_at DESC, newest.id DESC LIMIT 1)
  ELSE false END, false)`;

/** THE FIRST READ IS WATCHED FOR TOO (journeys audit M4, 2026-12-06). An
    account still in onboarding is on a screen that waits about twenty
    seconds for its first read, and that read waits on each answer's
    enrichment and derivation and then a reading refresh. Those jobs jump the
    queue like a watched reaction, but only for an account made within the
    last FIRST_READ_NEW_ACCOUNT_MINUTES, and only while each job is fresh:
    three answers' worth of work, never a bulk import's (the August starvation this queue's fairness exists to stop).
    FINISHED ONBOARDING OR NOT (2026-12-28): it asked for an account still in
    onboarding, and since onboarding asks nothing (2026-12-15) every first
    save is made after it, so no new person ever had this place. The guess
    from their first few is the same first read, so it has it too. */
const FIRST_READ_FRESH_SECONDS = 180;
const FIRST_READ_NEW_ACCOUNT_MINUTES = 30;
/** Security audit (2026-12-10): "three answers' worth, never a bulk import's"
    was a comment, not a rule. A new account could post saves for half an
    hour and keep every one of their jobs ahead of everyone else's. Onboarding makes about three saves and the day-one
    import waits for the first read, so past this many saves nothing jumps. */
const FIRST_READ_MAX_SAVES = 6;
const firstRead = (job: SQL, nowIso: string, seconds = FIRST_READ_FRESH_SECONDS) => sql`(${job}.type IN ('enrich_attachment'::background_job_type, 'derive_signals'::background_job_type, 'generate_hunch'::background_job_type, 'refresh_top_of_mind'::background_job_type)
  AND GREATEST(${job}.created_at, ${job}.run_after) > ${nowIso}::timestamptz - (${seconds} || ' seconds')::interval
  -- The new accounts are found once, not once for each job.
  AND ${job}.profile_id IN (
    SELECT owner.id FROM profiles AS owner JOIN accounts AS account ON account.id = owner.account_id
    WHERE account.created_at <= ${nowIso}::timestamptz
      AND account.created_at > ${nowIso}::timestamptz - (${FIRST_READ_NEW_ACCOUNT_MINUTES} || ' minutes')::interval
      AND NOT EXISTS (SELECT 1 FROM inspirations AS kept WHERE kept.profile_id = owner.id
        OFFSET ${FIRST_READ_MAX_SAVES} LIMIT 1)))`;
/** The same order the claim takes rows in: a fresh job someone is watching for
    first (a chat's reply, a save's reaction and a new account's first read, the evening's line), then longest-unserved kind (never-served first of all), then
    oldest due, then oldest made.

    WATCHED FOR: a save's reaction (founder, 2026-11-28). The bubble looks
    for it for three seconds, so it cannot wait behind the derivation the
    same save asked for. One single-attempt job per save with words, so it
    cannot starve the kinds behind it. */
const RUNNABLE_JOB_ORDER = sql`ORDER BY fair.waited_on DESC, fair.last_started ASC NULLS FIRST, fair.run_after ASC, fair.created_at ASC, fair.id ASC`;

/**
 * Read the head of the queue and whose account owns it, taking nothing.
 *
 * The join is to `profiles` because jobs are owned by a profile and the budget
 * is per account — an account holds its human profile and its agents, and a
 * cap that counted per profile would be lifted by creating another agent.
 */
async function readBackgroundJobQueueHead(now: Date,overdueBefore?:Date): Promise<RunnableJobHead | null> {
  const nowIso = now.toISOString();
  const rows = await getDb().execute(sql<RunnableJobHead>`
    SELECT
      fair.id AS "jobId",
      profile.account_id AS "accountId",
      fair.reclaimed AS "reclaimed",
      ${someoneIsWaiting(sql`headjob`, nowIso)} AS "waited",
      ${retiredGroupWork(sql`headjob`)} AS "retired"
    FROM (SELECT * FROM (${rankedRunnableJobs(nowIso,overdueBefore?.toISOString())}) AS fair ${RUNNABLE_JOB_ORDER}) AS fair
    JOIN profiles AS profile ON profile.id = fair.profile_id
    JOIN background_jobs AS headjob ON headjob.id = fair.id
    ${RUNNABLE_JOB_ORDER}
    LIMIT 1
  `);

  const result = rows as unknown as RunnableJobHead[];
  return result[0] ?? null;
}

/**
 * How much of the shared key this account has spent since `since`.
 *
 * Counted across every profile the account owns, and over `started_at` rather
 * than `created_at`: what costs the key is a job running, not a job being
 * asked for. A thousand enqueues that are still waiting have spent nothing.
 */
async function readAccountModelUsage(
  accountId: string,
  since: Date,
  database:Pick<ReturnType<typeof getDb>,'execute'>=getDb(),
): Promise<AccountModelUsage> {
  const rows = await database.execute(sql`
    SELECT
      count(*)::int AS started,min(meter.started_at) AS oldest,
      (array_agg(meter.started_at ORDER BY meter.started_at))[GREATEST(1,count(*)-${modelBudgetStarts(false)}::int+1)] AS release
    ${startsOf(sql`${accountId}::uuid`, since)}
  `);

  const [row] = rows as unknown as Array<{ started: number | string; oldest: Date | string | null; release: Date | string | null }>;
  if (!row) return { startedInWindow: 0, oldestStartInWindow: null };
  return {
    startedInWindow: Number(row.started ?? 0),
    oldestStartInWindow: coerceNullableDate(row.oldest),
    unattendedReleaseStart: coerceNullableDate(row.release),
  };
}

/** Every start an account is charged for since then. One place, so what is read before a
 * claim and what the claim counts again are the same starts. */
function startsOf(account: SQL, since: Date) {
  return sql`FROM (
      SELECT run.account_id,run.started_at FROM background_job_runs run
      UNION ALL
      -- Legacy/older-worker snapshots remain counted until their window closes.
      -- A recorded claim is counted once, even when its source row is reused.
      SELECT profile.account_id,job.started_at FROM background_jobs job JOIN profiles profile ON profile.id=job.profile_id
        WHERE job.type::text NOT IN ('derive_review_answer','generate_conversation_reply')
        AND NOT ${retiredGroupWork(sql`job`)}
        AND NOT EXISTS (SELECT 1 FROM background_job_runs run WHERE run.job_id=job.id AND run.started_at=job.started_at)
      UNION ALL SELECT profile.account_id,r.started_at FROM review_model_runs r JOIN profiles profile ON profile.id=r.profile_id
      UNION ALL SELECT profile.account_id,c.dispatched_at FROM conversation_reply_requests c JOIN profiles profile ON profile.id=c.profile_id WHERE c.dispatched_at IS NOT NULL
      -- A reply is charged when it is sent; one claimed and not sent yet holds its place.
      UNION ALL SELECT profile.account_id,job.locked_at FROM background_jobs job JOIN profiles profile ON profile.id=job.profile_id
        WHERE job.type='generate_conversation_reply'::background_job_type AND job.status='running'::background_job_status
        AND NOT EXISTS (SELECT 1 FROM conversation_reply_requests sent WHERE sent.id::text=job.payload->>'replyRequestId' AND sent.dispatched_at IS NOT NULL)
    ) meter
    WHERE meter.account_id=${account} AND meter.started_at>=${since.toISOString()}::timestamptz`;
}

/** Postgres compiles a statement it thinks is long, and it thought so of this one at 7,500 due: 190 ms of compiling for
 * 16 of choosing, while every other worker waits at the fence. It is priced far below that now (`many`); this is so it
 * stays off at any size. For this transaction only. */
const PLAIN_PLAN = sql`SELECT set_config('jit', 'off', true)`;

/** One start is counted at a time, for every account and worker of a stage. */
const CLAIM_FENCE = sql`SELECT pg_advisory_xact_lock(hashtextextended('waka.background-job-claims', 0))`;

/** Called immediately before a review attempt's first model request. Cached
 * recovery/cleanup is free; later keyed reruns retain earlier metered starts. */
export async function reserveReviewModelRun(job:BackgroundJob){
  if(job.type!=='derive_review_answer'||!job.lockedAt)throw new Error('Review model work needs a claim');
  await getDb().transaction(async tx=>{
    await assertBackgroundJobOwnership(tx,job,true);
    const [owner]=await tx.select({accountId:profiles.accountId}).from(profiles).where(eq(profiles.id,job.profileId));
    if(!owner?.accountId)throw new Error('Review model owner is unavailable');
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${'waka.review-budget:'+owner.accountId},0))`);
    /* And after any claim being counted now, so the two never take the same start. */
    await tx.execute(CLAIM_FENCE);
    const [recorded]=await tx.execute(sql`SELECT id FROM review_model_runs WHERE job_id=${job.id}::uuid AND lease_at=${coerceNullableDate(job.lockedAt)!.toISOString()}::timestamptz`);
    if(recorded)return;
    const now=new Date(),usage=await readAccountModelUsage(owner.accountId,modelBudgetWindowStart(now),tx),budget=assessModelBudget(usage,now,false);
    if(!budget.withinBudget)throw new BackgroundJobHeldError(budget.retryAfter,'Review model budget waits','support');
    await tx.execute(sql`INSERT INTO review_model_runs(profile_id,job_id,lease_at)
      VALUES(${job.profileId}::uuid,${job.id}::uuid,${coerceNullableDate(job.lockedAt)!.toISOString()}::timestamptz)
      ON CONFLICT(job_id,lease_at) DO NOTHING`);
  });
}

/**
 * Push an over-budget account's due work out to the moment its window frees.
 *
 * `run_after` is deliberately the only thing touched. It is what retry backoff
 * already moves, what the claim already orders by, and what the local
 * scheduler already wakes on, so a deferred job is not a new state anything
 * downstream has to learn — it is a pending job whose turn is later. Nothing
 * is dropped, no attempt is spent, and no error is written on a row that has
 * not failed at anything.
 *
 * The whole due backlog moves at once. One row at a time would be correct and
 * useless: an account with ten thousand due jobs would sit at the head of the
 * queue for ten thousand iterations while everybody else waited.
 */
async function deferAccountBacklogForBudget(
  input: DeferAccountBacklogInput,
): Promise<number> {
  const rows = await getDb().execute(sql<{ deferred: number }>`
    WITH moved AS (
      UPDATE background_jobs AS job
      SET run_after = ${input.until.toISOString()}::timestamptz,
          updated_at = ${input.now.toISOString()}::timestamptz
      FROM profiles AS profile
      WHERE profile.id = job.profile_id
        AND profile.account_id = ${input.accountId}::uuid
        AND job.status = 'pending'::background_job_status
        AND job.run_after <= ${input.now.toISOString()}::timestamptz
        AND NOT ${embeddingPolicyWaitBlocked('job')}
        ${input.waited === undefined ? sql`` : sql`AND ${someoneIsWaiting(sql`job`, input.now.toISOString())} = ${input.waited}`}
        -- retired room work is settled at the head, never pushed back
        AND NOT ${retiredGroupWork(sql`job`)}
      RETURNING job.id
    )
    SELECT count(*)::int AS deferred FROM moved
  `);

  const [row] = rows as unknown as Array<{ deferred: number | string }>;
  return Number(row?.deferred ?? 0);
}

/**
 * Settle a retired head in place (see the retirement note at retiredGroupWork
 * use in processBackgroundJob). Not a claim: no attempt, no `started_at`, so
 * nothing reaches the model budget's meter. Rechecks both the runnable and
 * the retired predicate on the row it updates.
 */
async function settleRetiredGroupWorkInPlace(jobId: string, now: Date): Promise<boolean> {
  const nowIso = now.toISOString();
  const rows = await getDb().execute(sql`
    UPDATE background_jobs AS job
    SET status = 'succeeded'::background_job_status, locked_at = NULL, rerun_requested = false,
      updated_at = ${nowIso}::timestamptz
    WHERE job.id = ${jobId}::uuid
      AND ${runnableBackgroundJobPredicate(nowIso, undefined, 'job')}
      AND ${retiredGroupWork(sql`job`)}
    RETURNING job.id`);
  return (rows as unknown as unknown[]).length > 0;
}

/**
 * Claim one job atomically.
 *
 * `FOR UPDATE SKIP LOCKED` is what lets several workers drain the same table
 * without coordination: each takes a different row instead of blocking on the
 * same one. The second arm of the shared predicate is the stale-lock reclaim —
 * a `running` row whose lock has aged past the ceiling belongs to a worker
 * that is not coming back.
 *
 * `started_at` is stamped here and never cleared afterwards, unlike
 * `locked_at`. It is the meter the per-account budget reads, and a meter that
 * a successful job erases measures nothing.
 */
async function claimNextBackgroundJob(now = new Date(), overdueBefore?: Date, canClaim?: () => boolean): Promise<ClaimedBackgroundJob | null> {
  const nowIso = now.toISOString();
  const hosted = Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
  const db = getDb();
  const claim = (connection: Pick<typeof db, 'execute'>) => connection.execute(sql<BackgroundJob>`
    WITH claimed AS (
    UPDATE background_jobs AS job
    SET
      status = 'running'::background_job_status,
      -- A claimed run reads everything: a flag and its stored time both go.
      payload = CASE WHEN jsonb_typeof(job.payload) = 'object' THEN ${WITHOUT_RERUN_AFTER} - 'embeddingPolicyWaitVersion' ELSE job.payload END,
      attempts = job.attempts + 1,
      rerun_requested = false,
      result = NULL,
      locked_at = ${nowIso}::timestamptz,
      started_at = ${nowIso}::timestamptz,
      updated_at = ${nowIso}::timestamptz
    WHERE job.id = (
      -- The aggregate that ranks fairness cannot sit in a FOR UPDATE
      -- query, so the ranking is a derived table and the lock lands on the
      -- base row it joins back to. Same snapshot, same predicate, same
      -- order as the head peek — the coherence fact the header relies on.
      SELECT locked.id
      FROM (SELECT * FROM (${rankedRunnableJobs(nowIso,overdueBefore?.toISOString())}) AS fair ${RUNNABLE_JOB_ORDER}) AS fair
      JOIN background_jobs AS locked ON locked.id = fair.id
      -- Ranking can retain an older MVCC tuple. Recheck eligibility on the
      -- locked base row so EvalPlanQual cannot claim completed/active work.
      WHERE ${runnableBackgroundJobPredicate(nowIso,overdueBefore?.toISOString(),'locked')}
      ${RUNNABLE_JOB_ORDER}
      LIMIT 1
      FOR UPDATE OF locked SKIP LOCKED
    )
    AND ${runnableBackgroundJobPredicate(nowIso,overdueBefore?.toISOString(),'job')}
    -- The hour, counted again under the fence. Work being taken back from a dead worker was counted when it began.
    AND (job.status = 'running'::background_job_status OR ${retiredGroupWork(sql`job`)}
      OR (SELECT count(*) ${startsOf(sql`(SELECT owner.account_id FROM profiles owner WHERE owner.id = job.profile_id)`, modelBudgetWindowStart(now))})
        < CASE WHEN ${someoneIsWaiting(sql`job`, nowIso)} THEN ${modelBudgetStarts(true)}::int ELSE ${modelBudgetStarts(false)}::int END)
    ${hosted ? sql`AND (
      SELECT count(*) FROM background_jobs live
      WHERE live.status = 'running'::background_job_status
        AND live.locked_at >= ${nowIso}::timestamptz - (${STALE_LOCK_SECONDS} || ' seconds')::interval
    ) < ${HOSTED_LIVE_CLAIM_LIMIT}::int + CASE WHEN ${waitedReply(sql`job`, nowIso)} THEN ${WAITED_REPLY_CLAIMS}::int ELSE 0 END` : sql``}
    RETURNING
      job.id,
      job.profile_id AS "profileId",
      job.type,
      CASE WHEN jsonb_typeof(job.payload) = 'object'
        THEN job.payload - ARRAY['lockDeferral','failureDisposition','terminalRecoveryVersion','sweptAgain']
           ELSE job.payload END AS payload,
      job.payload->'lockDeferral' AS "lockDeferral",
      job.payload->>'terminalRecoveryVersion' AS "terminalRecoveryVersion",
      job.result,
      job.request_version AS "requestVersion",
      job.completed_version AS "completedVersion",
      job.rerun_requested AS "rerunRequested",
      job.malformed_retry_version::text AS "malformedRetryVersion",
      job.status,
      job.attempts,
      job.max_attempts AS "maxAttempts",
      job.run_after AS "runAfter",
      job.locked_at AS "lockedAt",
      job.started_at AS "startedAt",
      job.last_error AS "lastError",
      job.terminal_notice_sent_for AS "terminalNoticeSentFor",
      job.idempotency_key AS "idempotencyKey",
      job.created_at AS "createdAt",
      job.updated_at AS "updatedAt",
      -- Retired room work is recognised at claim time (see retiredGroupJob).
      COALESCE((SELECT tenant.type::text = 'group' FROM profiles tenant
        WHERE tenant.id = job.profile_id), false) AS "tenantIsGroup"
    ), recorded AS (
      INSERT INTO background_job_runs(account_id,job_id,request_version,attempt,started_at)
      SELECT profile.account_id,claimed.id,claimed."requestVersion",claimed.attempts,claimed."startedAt"
      FROM claimed JOIN profiles profile ON profile.id=claimed."profileId"
      WHERE profile.account_id IS NOT NULL
        AND claimed.type::text NOT IN ('derive_review_answer','generate_conversation_reply')
    )
    SELECT * FROM claimed
  `);
  // Each stage uses its own database. All drain entry points share this fence,
  // and the second statement observes the previous claim's commit, so two
  // workers never both take an account's last start. The transaction ends
  // before a lease is armed or work runs.
  const rows = await db.transaction(async tx => {
    await together(() => tx.setTransaction({ isolationLevel: 'read committed' }),
      () => tx.execute(PLAIN_PLAN), () => tx.execute(CLAIM_FENCE));
    if (canClaim && !canClaim()) return [];
    return claim(tx);
  });

  const result = rows as unknown as ClaimedBackgroundJob[];
  const job = result[0];
  return job ? { ...job, requestVersion: BigInt(job.requestVersion), completedVersion: BigInt(job.completedVersion),
    malformedRetryVersion: job.malformedRetryVersion === null ? null : BigInt(job.malformedRetryVersion) } : null;
}

async function markJobSucceeded(job: BackgroundJob, completion: BackgroundJobResult | null): Promise<boolean> {
  // A job flagged mid-run goes back to pending, its flag cleared and its
  // attempts zeroed — the trailing edge the running pass could not see, run
  // exactly once no matter how many requests arrived while it worked. An
  // unflagged job simply succeeds.
  const rows = await getDb().execute(sql`
    UPDATE background_jobs
    SET status = CASE
          WHEN rerun_requested THEN 'pending'::background_job_status
          ELSE 'succeeded'::background_job_status
        END,
        result = CASE WHEN rerun_requested THEN NULL ELSE ${completion ? JSON.stringify(completion) : null}::jsonb END,
        completed_version = GREATEST(completed_version, ${job.requestVersion.toString()}::bigint),
        rerun_requested = false,
        attempts = CASE WHEN rerun_requested THEN 0 ELSE attempts END,
        -- A flagged run waits for the window its ask chose (\`rerunAfter\`).
        run_after = CASE WHEN rerun_requested THEN ${rerunRunAfter(sql`now()`)} ELSE run_after END,
        payload = ${WITHOUT_RERUN_AFTER},
        locked_at = NULL,
        last_error = NULL,
        updated_at = now()
    WHERE id = ${job.id}::uuid AND status = 'running'
      AND locked_at = ${coerceNullableDate(job.lockedAt)?.toISOString() ?? null}::timestamptz
      AND attempts = ${job.attempts}
    RETURNING id
  `);
  return rows.length > 0;
}

/**
 * A hold is not a failure: status returns to pending, `run_after` names the
 * moment the floor opens, the claim's attempt is handed back (a job held
 * for days must not exhaust itself into `failed` without ever failing), and
 * `last_error` stays clean — there is no error to record.
 */
async function holdBackgroundJob(job: BackgroundJob, until: Date, reason: 'support' | 'cadence' = 'cadence'): Promise<void> {
  await getDb().execute(sql`
    WITH held AS (
    UPDATE background_jobs
    SET status = 'pending'::background_job_status,
        locked_at = NULL,
        started_at = NULL,
        attempts = GREATEST(attempts - 1, 0),
        last_error = NULL,
        -- A flagged rerun keeps the window its ask chose, never sooner.
        run_after = GREATEST(CASE WHEN ${reason} = 'cadence' AND payload->>'reason' = 'manual' THEN now()
          WHEN ${reason} = 'support' AND rerun_requested THEN LEAST(${until.toISOString()}::timestamptz, now() + interval '5 seconds')
          ELSE ${until.toISOString()}::timestamptz END, CASE WHEN rerun_requested THEN ${rerunRunAfter(sql`now()`)} END),
        payload = ${WITHOUT_RERUN_AFTER},
        result = NULL,
        rerun_requested = false,
        updated_at = now()
    WHERE id = ${job.id}::uuid AND status = 'running'
      AND locked_at = ${coerceNullableDate(job.lockedAt)?.toISOString() ?? null}::timestamptz
      AND attempts = ${job.attempts}
    RETURNING id
    )
    DELETE FROM background_job_runs run WHERE run.job_id IN (SELECT id FROM held)
      AND run.request_version=${job.requestVersion.toString()}::bigint
      AND run.attempt=${job.attempts}
      AND run.started_at=${coerceNullableDate(job.lockedAt)?.toISOString() ?? null}::timestamptz
  `);
}

/** Hand the fenced attempt back. Keep any earlier runs and also this run
 * if a save already assessed support. Review model spends are metered
 * separately at dispatch and are never deleted by this transition. */
async function holdForEmbeddingPolicy(job: ClaimedBackgroundJob, retainClaimMeter: boolean): Promise<void> {
  const lockedAt = coerceNullableDate(job.lockedAt)?.toISOString() ?? null;
  await getDb().execute(sql`
    WITH held AS (
      UPDATE background_jobs SET status = 'pending', locked_at = NULL, started_at = NULL,
        attempts = attempts - 1, rerun_requested = false, updated_at = now(),
        run_after = CASE WHEN rerun_requested THEN ${rerunRunAfter(sql`run_after`)} ELSE run_after END,
        payload = ${WITHOUT_RERUN_AFTER} || jsonb_build_object('embeddingPolicyWaitVersion', ${job.requestVersion.toString()}::text)
      WHERE id = ${job.id}::uuid AND profile_id = ${job.profileId}::uuid AND status = 'running'
        AND locked_at = ${lockedAt}::timestamptz AND attempts = ${job.attempts}
        AND request_version >= ${job.requestVersion.toString()}::bigint
      RETURNING id
    )
    DELETE FROM background_job_runs run WHERE run.job_id IN (SELECT id FROM held)
      AND NOT ${retainClaimMeter}
      AND run.request_version = ${job.requestVersion.toString()}::bigint
      AND run.attempt = ${job.attempts} AND run.started_at = ${lockedAt}::timestamptz
  `);
}

async function markJobFailedOrPending(
  job: BackgroundJob,
  err: unknown,
  exhausted: boolean,
  now: Date,
  lockDeferral?: LockDeferral,
): Promise<void> {
  const status: BackgroundJobStatus = exhausted ? "failed" : "pending";
  const lockedAt = exhausted ? (coerceNullableDate(job.lockedAt)?.toISOString() ?? null) : null;
  const runAfter = (
    lockDeferral?.runAfter ?? (exhausted ? coerceDate(job.runAfter) : calculateBackoffRunAfter(job, now, err))
  ).toISOString();
  const diagnostic = jobFailureDiagnostic(err);
  const disposition = failureDisposition(err, exhausted, job.type);
  const [settled] = await getDb().execute<{ status: 'failed' | 'pending'; runAfter: Date | string; currentFailure: boolean }>(sql`
    UPDATE background_jobs
    SET status = CASE WHEN rerun_requested THEN 'pending'::background_job_status ELSE ${status}::background_job_status END,
        locked_at = CASE WHEN rerun_requested THEN NULL ELSE ${lockedAt}::timestamptz END,
        run_after = CASE WHEN rerun_requested THEN ${rerunRunAfter(sql`${now.toISOString()}::timestamptz`)} ELSE ${runAfter}::timestamptz END,
        last_error = CASE WHEN rerun_requested THEN NULL ELSE ${diagnostic} END,
        attempts = CASE WHEN rerun_requested THEN 0 WHEN ${Boolean(lockDeferral)} THEN attempts - 1 ELSE attempts END,
        -- Return the retry attempt while keeping the job run in the model
        -- budget ledger. A lock can occur after a provider call.
        -- A stored rerun time goes with every settle, flagged or not.
        payload = CASE WHEN jsonb_typeof(payload) <> 'object' THEN payload
          WHEN rerun_requested THEN ${WITHOUT_RERUN_AFTER} - 'failureDisposition'
          ELSE ${WITHOUT_RERUN_AFTER} || jsonb_build_object('failureDisposition', ${disposition}::text)
            || CASE WHEN ${Boolean(lockDeferral?.runAfter)}
              AND request_version = ${job.requestVersion.toString()}::bigint
              THEN jsonb_build_object('lockDeferral', ${JSON.stringify(lockDeferral?.checkpoint ?? null)}::jsonb)
              ELSE '{}'::jsonb END
          END,
        rerun_requested = false,
        -- The version this attempt read has now spent its one malformed retry.
        -- A newer request (rerun flag, or any later enqueue) carries a higher
        -- request_version, so it is not charged for this one.
        malformed_retry_version = CASE WHEN ${err instanceof MalformedModelOutputError}
          THEN ${job.requestVersion.toString()}::bigint ELSE malformed_retry_version END,
        result = NULL,
        updated_at = ${now.toISOString()}::timestamptz
    WHERE id = ${job.id}::uuid AND status = 'running'
      AND locked_at = ${coerceNullableDate(job.lockedAt)?.toISOString() ?? null}::timestamptz
      AND attempts = ${job.attempts}
    RETURNING status, run_after AS "runAfter", last_error IS NOT NULL AS "currentFailure"
  `);
  if (!settled) return;
  if (settled.status === 'failed') recordOperationalFault('job_terminal');
  let action = settled.status === 'pending' ? 'retry_queued' : 'failed';
  if (!settled.currentFailure) action = 'newer_request_queued';
  else if (lockDeferral) action = settled.status === 'pending' ? 'lock_deferred' : 'lock_deferral_limit';
  const lock = err && typeof err === 'object' ? jobLockLocations.get(err) : undefined;
  console.warn('[background-jobs] attempt settled', {
    jobId: job.id, type: job.type, requestVersion: job.requestVersion.toString(),
    attempt: job.attempts, maxAttempts: job.maxAttempts, diagnostic,
    ...(lock ? { lock } : {}),
    ...(err instanceof EmbeddingIndexNeedsRetry ? {
      embeddingRecovery: err.code,
      ...(err.cause ? { embeddingPublicationDiagnostic: safeErrorDiagnostic(err.cause) } : {}),
    } : {}),
    action,
    ...(lockDeferral && settled.currentFailure ? { lockDeferrals: lockDeferral.checkpoint.count } : {}),
    ...(settled.status === 'pending' ? { runAfter: coerceDate(settled.runAfter).toISOString() } : {}),
  });
  if (settled.status === 'failed') {
    // The fenced UPDATE has committed. Notice transport cannot alter settlement.
    try { await deliverTerminalJobNotices(getDb(), job.id); }
    catch { console.warn('[background-jobs] terminal notice deferred'); }
  }
}

/** Only failures from this drain can request a near-term async wake. A later
 * success, claim, source rerun, cadence hold or account-budget deferral makes
 * the hint stale. No broad queue scan and no new claim/model invocation here.
 * Lambda's two native retries wait about one then two minutes; longer backoff
 * remains the recovery sweep's responsibility. */
export async function hasNearTermBackgroundJobRetry(
  retries: BackgroundJobRetryWake[],
  db: Pick<ReturnType<typeof getDb>, 'execute'> = getDb(),
  now = new Date(),
): Promise<boolean> {
  if (!retries.length) return false;
  const hints = JSON.stringify(retries.map(retry => ({id:retry.id,profile_id:retry.profileId,attempts:retry.attempts,updated_at:retry.updatedAt.toISOString(),run_after:retry.runAfter.toISOString()})));
  const [row] = await db.execute<{pending:boolean}>(sql`
    SELECT EXISTS (
      SELECT 1 FROM background_jobs job
      JOIN jsonb_to_recordset(${hints}::jsonb)
        AS hint(id uuid, profile_id uuid, attempts integer, updated_at timestamptz, run_after timestamptz)
        ON job.id=hint.id AND job.profile_id=hint.profile_id
      WHERE job.status='pending' AND job.locked_at IS NULL AND job.last_error IS NOT NULL
        AND NOT ${embeddingPolicyWaitBlocked('job')}
        AND job.attempts=hint.attempts AND job.attempts<job.max_attempts
        AND (job.attempts>0 OR job.payload->'lockDeferral'->>'requestVersion'=job.request_version::text)
        AND job.updated_at=hint.updated_at AND job.run_after=hint.run_after
        AND job.run_after<=${new Date(now.getTime()+120000).toISOString()}::timestamptz
    ) AS pending
  `);
  return row?.pending === true;
}

export interface BackgroundJobWakeReference { id:string; profileId:string; requestVersion:string }
const readingWakeContext=new AsyncLocalStorage<Map<string,BackgroundJobWakeReference>>();
function rememberReadingWake(wake:BackgroundJobWakeReference){
  const current=readingWakeContext.getStore();if(current&&(current.has(wake.id)||current.size<50))current.set(wake.id,wake);
}
export async function collectReadingWakeReferences<T>(work:()=>Promise<T>):Promise<{result:T;wakes:BackgroundJobWakeReference[]}>{
  const current=new Map<string,BackgroundJobWakeReference>();const result=await readingWakeContext.run(current,work);
  return {result,wakes:[...current.values()]};
}
/** Only a reading requested, claimed or enqueued in this drain can carry a wake beyond debounce.
 * No broad queue scan, claim, model call or account-budget bypass. */
export function readBackgroundJobWakeReferences(value:unknown):BackgroundJobWakeReference[]{
  if(!Array.isArray(value)||value.length>50)return [];
  const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  return value.filter((row):row is BackgroundJobWakeReference=>Boolean(row&&typeof row==='object'&&
    typeof row.id==='string'&&uuid.test(row.id)&&typeof row.profileId==='string'&&uuid.test(row.profileId)&&
    typeof row.requestVersion==='string'&&/^[1-9]\d{0,18}$/.test(row.requestVersion)&&BigInt(row.requestVersion)<=9223372036854775807n))
    .map(row=>({id:row.id,profileId:row.profileId,requestVersion:row.requestVersion}));
}
export async function hasNearTermRequestedReading(wakes:BackgroundJobWakeReference[],db:Pick<ReturnType<typeof getDb>,'execute'>=getDb(),now=new Date()):Promise<boolean>{
  const valid=readBackgroundJobWakeReferences(wakes);if(!valid.length)return false;
  const hints=JSON.stringify(valid.map(row=>({id:row.id,profile_id:row.profileId,request_version:row.requestVersion})));
  const [row]=await db.execute<{pending:boolean}>(sql`SELECT EXISTS(
    SELECT 1 FROM background_jobs job JOIN jsonb_to_recordset(${hints}::jsonb)
      AS hint(id uuid,profile_id uuid,request_version bigint) ON job.id=hint.id AND job.profile_id=hint.profile_id
    WHERE job.type::text='refresh_top_of_mind' AND job.status='pending' AND job.locked_at IS NULL
      AND NOT ${embeddingPolicyWaitBlocked('job')}
      AND job.attempts<job.max_attempts AND job.request_version>=hint.request_version AND job.completed_version<job.request_version
      AND job.run_after<=${new Date(now.getTime()+120000).toISOString()}::timestamptz
  ) AS pending`);
  return row?.pending===true;
}

/**
 * The real store: Postgres, which is the queue.
 *
 * A plain object of the functions above rather than a class — there is one
 * instance, it holds no state, and the connection it uses is already a
 * process-wide singleton.
 */
export const postgresBackgroundJobStore: BackgroundJobStore = {
  holdForEmbeddingPolicy,
  headOfQueue: readBackgroundJobQueueHead,
  claimNext: claimNextBackgroundJob,
  usageForAccount: readAccountModelUsage,
  cohortSpendHold: (accountId, now) => cohortSpendHold(getDb(), accountId, now),
  careBeforePuttingOff: async (accountIds, now) => (await import('./care-now.js')).careBeforePuttingOff(getDb(), accountIds, now),
  chargeCohortSpend: (profileId, micros, now) => chargeCohortSpend(getDb(), profileId, micros, now),
  deferAccountBacklog: deferAccountBacklogForBudget,
  settleRetiredGroupWork: settleRetiredGroupWorkInPlace,
  markSucceeded: markJobSucceeded,
  markFailedOrPending: markJobFailedOrPending,
  holdJob: holdBackgroundJob,
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function coerceDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function coerceNullableDate(value: Date | string | null): Date | null {
  return value === null ? null : coerceDate(value);
}

type LockDeferral = {
  checkpoint: { requestVersion: string; count: number };
  runAfter: Date | null;
};

function planLockDeferral(job: ClaimedBackgroundJob, error: unknown, now: Date): LockDeferral | undefined {
  if (error instanceof EmbeddingIndexNeedsRetry && error.code !== 'publication_pending') return;
  if (job.terminalRecoveryVersion === job.requestVersion.toString()) return;
  const state = databaseSqlState(error);
  if (state !== '55P03' && state !== '40P01') return;
  // The checkpoint is stored in the queue's JSON object, never the work input.
  if (!job.payload || typeof job.payload !== 'object' || Array.isArray(job.payload)) return;

  const requestVersion = job.requestVersion.toString();
  let count = 0;
  const previous = job.lockDeferral as Partial<LockDeferral['checkpoint']> | null | undefined;
  if (previous?.requestVersion === requestVersion) {
    const saved = previous.count;
    count = typeof saved === 'number' && Number.isInteger(saved) && saved >= 0
      ? saved : LOCK_DEFERRAL_DELAYS_MS.length;
  }
  const delay = LOCK_DEFERRAL_DELAYS_MS[count];
  if (delay === undefined) return { checkpoint: { requestVersion, count }, runAfter: null };
  const jitter = Number.parseInt(job.id.slice(0, 4), 16) % 5_001;
  return {
    checkpoint: { requestVersion, count: count + 1 },
    runAfter: new Date(now.getTime() + delay + jitter),
  };
}

/** 30s, 60s, 120s, … capped at 15 minutes. */
function calculateBackoffRunAfter(job: Pick<BackgroundJob, 'attempts'>, now: Date, error: unknown): Date {
  // An explicit provider-side outage gets wider spacing within the same
  // attempt budget.
  const unavailable = isRetryableProviderResponse(error);
  const delaySeconds = Math.min(15 * 60, (unavailable ? 300 : 30) * 2 ** Math.max(0, job.attempts - 1));
  return new Date(now.getTime() + delaySeconds * 1_000);
}

function isRetryableProviderResponse(error: unknown): boolean {
  return (error instanceof OpenRouterHttpError || error instanceof OpenAiHttpError || error instanceof AnthropicHttpError)
    && (error.status === 429 || (error.status >= 500 && error.status <= 599));
}

/** Persist decision-relevant categories and HTTP status, never messages. */
function jobFailureDiagnostic(error: unknown): string {
  if (error instanceof EmbeddingProviderUnavailableError && error.code === 'invalid_configuration') return 'model_configuration';
  if (error instanceof MalformedModelOutputError) return 'malformed_model_output';
  if (error instanceof EmbeddingIndexNeedsRetry) return `embedding_${error.code}`;
  if (error instanceof BackgroundJobHeldError) return 'recovered_work_held';
  if (error instanceof OpenRouterHttpError && error.creditRefused) return 'provider_credit_refused';
  if (error instanceof OpenRouterHttpError || error instanceof OpenAiHttpError || error instanceof AnthropicHttpError) {
    const status = error.status;
    if (status === 402) return 'provider_credit_refused';
    return Number.isInteger(status) && status >= 400 && status <= 599 ? `provider_http_${status}` : 'provider_http_failure';
  }
  if (error instanceof InputsMovedError) return 'inputs_moved';
  if (error instanceof TopOfMindPublicationError) return 'reading_publication_checks';
  if (error instanceof ModelDidNotAnswerError) return 'model_unusable_output';
  if (error instanceof ModelConfigurationError) return 'model_configuration';
  return JSON.stringify(safeErrorDiagnostic(error));
}

/** Work that only reads what a person saved or answered. Asked again, it writes nobody a line twice. */
const READS_ONLY: ReadonlySet<string> = new Set(['derive_signals', 'derive_review_answer', 'review_signal_support']);

function failureDisposition(error: unknown, budgetSpent: boolean, type: string): 'retryable' | 'exhausted' | 'permanent' | 'ambiguous' {
  if (error instanceof EmbeddingProviderUnavailableError && error.code === 'invalid_configuration') return 'permanent';
  if (error instanceof EmbeddingIndexNeedsRetry) {
    if (error.code === 'publication_pending') {
      const state = databaseSqlState(error);
      if (state && /^(22|23|42)/.test(state)) return 'permanent';
      return budgetSpent ? 'exhausted' : 'retryable';
    }
    return error.code === 'provider_refused' || error.code === 'input_too_large' ? 'permanent' : 'ambiguous';
  }
  if (error instanceof ModelConfigurationError || (error instanceof OpenRouterHttpError && error.creditRefused)) return 'permanent';
  const bounded = budgetSpent ? 'exhausted' : 'retryable';
  if (error instanceof InputsMovedError && READS_ONLY.has(type)) return bounded;
  if (error instanceof OpenAiHttpError || error instanceof OpenRouterHttpError || error instanceof AnthropicHttpError) {
    if (isRetryableProviderResponse(error)) return bounded;
    if (error.status >= 400 && error.status < 500 && ![408, 409, 429].includes(error.status)) return 'permanent';
    return 'ambiguous';
  }
  const state = databaseSqlState(error);
  if (state && ['40001', '40P01', '55P03'].includes(state)) return bounded;
  if (state && /^(22|23|42)/.test(state)) return 'permanent';
  if (error instanceof TalkSoundUnavailableError || error instanceof MalformedModelOutputError || error instanceof TopOfMindPublicationError
    || (error instanceof ModelDidNotAnswerError && !error.cause)) return bounded;
  // An untyped error cannot prove where it occurred relative to paid work.
  return 'ambiguous';
}
