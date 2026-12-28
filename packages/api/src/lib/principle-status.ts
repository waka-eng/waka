import {principleMaterialKey} from './principle-material-key.js';
import { and, desc, eq, sql } from "drizzle-orm";
import { backgroundJobs, principles, profiles } from "../db/index.js";
import { together } from './together.js';
import { getDb } from "./db.js";
import { loadPrincipleMaterial } from "./principle-generation.js";
import { enqueueRefreshPrinciples, enqueueTopOfMindRefresh, recoverPendingSignalSupport, STALE_LOCK_SECONDS, wakeCommittedBackgroundJobs } from "./queue.js";
import { FIRST_PRINCIPLE_SIGNAL_COUNT, isDirectFirstPrinciple, deedPrincipleOpen } from './first-principle-evidence.js';
import { personalPrincipleSupportCurrent } from './personal-output.js';
import { PRINCIPLE_MIN_SIGNALS } from './principle-generation.js';
import { loadSignalSupportWorkState } from './signal-support-state.js';

type Database = ReturnType<typeof getDb>;
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
type Db = Database | Transaction;


/**
 * IS THE READING STUCK, AS OPPOSED TO SLOW.
 *
 * When the model provider refuses — out of credit is a 402 and the founder's
 * live case — the job that writes a person's reading fails after its
 * retries, and nothing told the person. Home went on showing the last
 * reading and a save sat unread with no sign that anything was wrong.
 *
 * THE READING JOB ALONE, AND ITS OWN LATEST ROW. The first version took the
 * latest of the reading AND principles jobs, which was wrong both ways: a
 * principles job failing for its own reasons (it has its own `phase:
 * 'failed'` and its own Try again) raised "reading is paused", and a
 * principles success after a failed reading hid the failure. Each type
 * answers for itself now; this one is the reading's. Signal support has
 * its own failed phase too, so it is not folded in here either.
 *
 * Signal derivation is deliberately not here. Each save already reports and
 * retries its own derivation (`/inspirations/:id/processing`).
 */
async function latestReadingJob(db: Db, profileId: string) {
  const [latest] = await db.select({ status: backgroundJobs.status, lastError: backgroundJobs.lastError, updatedAt: backgroundJobs.updatedAt }).from(backgroundJobs)
    .where(and(eq(backgroundJobs.profileId, profileId), eq(backgroundJobs.type, "refresh_top_of_mind")))
    .orderBy(desc(backgroundJobs.updatedAt)).limit(1);
  return latest ?? null;
}

/**
 * "READING IS PAUSED" IS A CLAIM ABOUT THE PROVIDER, SO IT NEEDS ITS EVIDENCE.
 * Only the latest reading job (so nothing newer succeeded or is queued),
 * only when it failed with a provider refusal — out of credit is HTTP 402,
 * recorded in `last_error` as "… HTTP 402 Payment Required" — and only when
 * that failure is under a day old. Any other failure is the reading's own
 * error, not a pause, and a refusal from last week is history, not news.
 */
const PAUSE_FRESH_MS = 24 * 60 * 60_000;
/* The provider clients (`openrouter-http.ts`, `gemini-http.ts`) throw
   `formatSafeGeminiError`: "<label> failed: HTTP <status> <statusText>[ providerCode=…]",
   which the queue records as `last_error`. A refusal is that marker with 402
   (statusText "Payment Required"), or the provider's own credit code — never
   a bare "402" that might be a position, a duration or an id. */
const PROVIDER_REFUSAL = /: HTTP 402(?:\s|$)|providerCode=(?:insufficient_credits|insufficient_quota|payment_required)\b/i;
function readingPausedFrom(latest: { status: string; lastError: string | null; updatedAt: Date } | null, now = new Date()): boolean {
  return latest?.status === "failed" && (latest.lastError === "provider_credit_refused" || PROVIDER_REFUSAL.test(latest.lastError ?? ""))
    && now.getTime() - latest.updatedAt.getTime() < PAUSE_FRESH_MS;
}

export async function loadPrincipleStatus(db: Db, profileId: string) {
  const [material, support, latest] = await together(() => loadPrincipleMaterial(db, profileId),
    () => loadSignalSupportWorkState(db, profileId), () => latestReadingJob(db, profileId));
  const key = principleMaterialKey(material);
  const [[job],[servedFirst]] = await together(() => db.select({ status: backgroundJobs.status, lockedAt: backgroundJobs.lockedAt }).from(backgroundJobs)
    .where(eq(backgroundJobs.idempotencyKey, `refresh_principles:${profileId}:${key}`)).limit(1),
    ()=>!material.mode&&material.firstPrincipleId
    ?db.select({direct:isDirectFirstPrinciple()}).from(principles)
      .where(and(eq(principles.profileId,profileId),eq(principles.id,material.firstPrincipleId),
        personalPrincipleSupportCurrent(profileId,PRINCIPLE_MIN_SIGNALS)))
    :[]);
  const liveSince = Date.now() - STALE_LOCK_SECONDS * 1000;
  const phase = support.active ? support.latestClaimAt >= liveSince ? 'processing' : 'pending' : support.failed ? 'failed' : servedFirst ? 'ready' : !material.eligibility.eligible ? "waiting"
    : job?.status === "failed" ? "failed"
    : job?.status === "succeeded" ? "ready"
    : job?.status === "running" && job.lockedAt && job.lockedAt.getTime() >= liveSince ? "processing" : "pending";
  const readingPaused = readingPausedFrom(latest);
  return { phase, eligible: Boolean(servedFirst)||material.eligibility.eligible,
    readingPaused,
    supportPending: support.pending,
    supportActive: support.active,
    signalCount: servedFirst?(servedFirst.direct?1:FIRST_PRINCIPLE_SIGNAL_COUNT):material.eligibility.distinctSignals,
    topOfMindCount: material.eligibility.tomAppearances };
}

/* NO SERVER-SIDE RETRY COOLDOWN. One stood here (a 429 inside three
   minutes of a retry) and every review round found another way round it. A
   provider refusal (402) costs nothing per press, so the guard against a
   button pressed repeatedly is the client's: Retry disables itself and says
   "Retrying…" until its request answers. */
export async function requestPrincipleRefresh(db: Db, profileId: string, retry = false) {
  await db.transaction(async (tx) => {
    const supportQueued = await recoverPendingSignalSupport(tx, profileId);
    /* Evidence waiting on its review was found and re-queued: the reading
       must follow it, but nobody touched the reading. This function runs
       for every eligible profile from the NIGHTLY sweep (`principle-refresh.ts`)
       and on a plain visit to the principles page, and it asked for a
       `manual` refresh, which skips the day's floor and always rewrites the
       line (audit, 2026-12-26: "the world never moves unless the user moved
       it"). Only the person's own "Try again" is theirs; anything else joins
       the day's refresh. */
    if (supportQueued) await enqueueTopOfMindRefresh(profileId, retry ? 'manual' : 'signals_changed', tx);
    /* A RETRY ALSO RESTARTS A READING THAT FAILED. Before, it re-enqueued
       principles and pending support only, so "Try again" under a paused
       reading asked for the one job that was not the problem. Only on an
       explicit retry, and only when the latest reading job did fail — a
       plain refresh still never buys a synthesis nobody asked for. */
    if (retry && !supportQueued) {
      if ((await latestReadingJob(tx, profileId))?.status === "failed") await enqueueTopOfMindRefresh(profileId, 'manual', tx);
    }
    await enqueueEligiblePrinciples(tx, profileId, retry, tx);
  });
  await wakeCommittedBackgroundJobs();
  return loadPrincipleStatus(db, profileId);
}

/** Reading publication and its next job commit together. No wake or model call
 * may escape this transaction; the existing worker drains the committed tail. */
export async function enqueuePrinciplesAfterReading(tx: Transaction, profileId: string) {
  await enqueueEligiblePrinciples(tx, profileId, false, tx);
}

/** Called from the current save's derivation transaction, before any reading. */
export async function enqueueFirstPrincipleAfterSave(tx: Transaction, profileId: string) {
  const [unserved]=await tx.select({id:profiles.id}).from(profiles)
    .where(and(eq(profiles.id,profileId),eq(profiles.type,'human'),deedPrincipleOpen(sql`${profileId}::uuid`)));
  if(!unserved)return;
  await enqueueEligiblePrinciples(tx,profileId,false,tx);
}

async function enqueueEligiblePrinciples(db: Db, profileId: string, retry: boolean, transaction?: Transaction) {
  // A room mind's material comes back empty from its profile read (room
  // principles retired with the room engine); never enqueue for one.
  const material = await loadPrincipleMaterial(db, profileId);
  if (!material.groupProfile && material.eligibility.eligible) {
    await enqueueRefreshPrinciples(profileId, principleMaterialKey(material), retry, transaction);
  }
}
