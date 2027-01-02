import { safeErrorDiagnostic } from './lib/error-diagnostics.js';
import { getModelExchangeTimeoutMs } from './lib/gemini-http.js';
import { BackgroundJobHeldError } from './lib/background-job-hold.js';
import { armBackgroundJobLease, cancelBackgroundJobLease, cancelBackgroundJobWakes, backgroundJobWakesEnabled, prepareBackgroundJobWake, recoverBackgroundJobWakes, readBackgroundJobWake, retireBackgroundJobWake } from './lib/background-job-wake.js';
/**
 * The background queue's worker.
 *
 * Normally the API invokes it the moment work is enqueued, so a capture starts
 * deriving immediately. Short transient failures request bounded native async
 * redelivery, without sleeping here. Once a day a cron invokes it
 * as a safety net, for the error paths a push cannot cover: a job whose
 * backoff outlived the invocation that failed it, a row still locked by a
 * worker that died, an enqueue whose wake-up call never landed.
 * An explicitly invoked recovery event can inspect overdue work and take one
 * normal pass of five claims after grace. No periodic recovery poll is deployed.
 *
 * Because no continuous poller drives normal work, this drains until the queue is *dry*
 * rather than running a single batch. The pipeline enqueues as it goes — a
 * finished derivation asks for a synthesis — so stopping after one batch
 * would leave the second half of a person's pipeline waiting for tomorrow's
 * sweep. The passes are bounded: an unbounded loop plus a job that keeps
 * re-arming itself is a Lambda that runs until its timeout, every time.
 */

import { runBackgroundJobWorker,sweepIntroductionPassesScheduled, sweepPeopleScheduled,readBackgroundJobRecoveryState,settleAbandonedExhaustedLeases,sweepBackgroundJobRuns,hasNearTermBackgroundJobRetry,readBackgroundJobWakeReferences,hasNearTermRequestedReading,collectReadingWakeReferences,hostedLiveClaimsAtCapacity,type BackgroundJobRetryWake } from "./lib/queue.js";
import {QUEUE_RECOVERY_LIMITS,recordQueueRecovery} from './lib/queue-recovery.js';
import {sweepDeletedShelf} from './lib/deleted-shelf.js';
import {sweepMcpReads} from './lib/mcp-reads.js';
import {sweepStaleStagedAttachments} from './lib/conversation-attachments.js';
import {sweepTalkTranscripts} from './lib/talk-transcript.js';
import {sweepAttachmentObjects,drainAttachmentObjects} from './lib/attachment-sweep.js';
import {pruneGuestKeepAttempts,sweepExpiredGuests} from './lib/first-visit.js';
import {pruneUsedAppleNonces} from './lib/apple-sign-in.js';
import {cleanupOAuthArtifacts} from './lib/oauth.js';
import {eraseAccount} from './lib/account-erasure.js';
import { getDb } from './lib/db.js';
import { JOB_SILENT_MS } from './lib/postgres-answers.js';
import {peopleSettingsProblem} from './lib/people-base.js';
import {sql} from 'drizzle-orm';
import {reconcileLegacyDerivationFailures} from './lib/job-failure-recovery.js';
import {letGoOfListed} from './lib/tender.js';
import {bringBackUnread} from './lib/unread-sweep.js';
import {deliverModelGoneNotice,deliverTerminalJobNotices} from './lib/job-failure-notices.js';
import {recordOperationalFault,recordDailySweep} from './lib/operational-fault.js';

const DEFAULT_CRON_LIMIT = 5;
const MAX_CRON_LIMIT = 25;

/**
 * Enough passes for the deepest real chain (enrich → derive → synthesize,
 * plus a group refresh) across a burst of captures, and few enough that a
 * pathological re-arming job cannot hold the invocation open indefinitely.
 */
const MAX_DRAIN_PASSES = 12;

function parseCronLimit(raw: string | undefined): number {
  if (!raw) return DEFAULT_CRON_LIMIT;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_CRON_LIMIT;
  return Math.min(parsed, MAX_CRON_LIMIT);
}

/** The daily cron's EventBridge event, and nothing else. */
export function isScheduledEvent(event:unknown):boolean{
  return Boolean(event&&typeof event==='object'&&(event as {source?:unknown}).source==='aws.events'&&(event as {'detail-type'?:unknown})['detail-type']==='Scheduled Event');
}

async function reconcileJobFailures(now = new Date()) {
  try {
    const requeued = await reconcileLegacyDerivationFailures(getDb(), now);
    if (requeued) console.info('[job-failure-recovery]', { requeued });
  } catch (error) {
    recordOperationalFault('maintenance');
    console.warn('[job-failure-recovery] deferred', safeErrorDiagnostic(error));
  }
  try { await deliverTerminalJobNotices(getDb()); }
  catch { console.warn('[background-jobs] terminal notices deferred'); }
}

/**
 * The daily run's housekeeping: final-attempt leases whose worker died
 * (`settleAbandonedExhaustedLeases` — here, once a day, never on the drain
 * path), the deleted shelf's expired copies, for the people who never open it
 * again (`sweepDeletedShelf`), and chat uploads staged for a message never
 * sent, past their week (`sweepStaleStagedAttachments`). Each sweep's failure
 * is logged and swallowed — one never stops another, and none costs the
 * queue its pass.
 */
async function runScheduledSweeps(now=new Date()){
  try{await sweepBackgroundJobRuns(getDb(),now);}
  catch(error){recordOperationalFault('maintenance');console.warn('[background-job-runs-sweep] failed',safeErrorDiagnostic(error));}
  try{const settled=await settleAbandonedExhaustedLeases(getDb(),now);if(settled)console.info('[abandoned-lease-sweep]',JSON.stringify({settled}));}
  catch(error){recordOperationalFault('maintenance');console.warn('[abandoned-lease-sweep] failed',safeErrorDiagnostic(error));}
  await reconcileJobFailures(now);
  try{await deliverModelGoneNotice(getDb(),now);}
  catch(error){recordOperationalFault('maintenance');console.warn('[model-gone] notice deferred',safeErrorDiagnostic(error));}
  /* A yes that was only our own list's goes when the list no longer hears it (`tender.ts`); no model is asked. */
  try{const freed=await letGoOfListed(getDb());if(freed)console.info('[listed-marks]',JSON.stringify({freed}));}
  catch(error){recordOperationalFault('maintenance');console.warn('[listed-marks] failed',safeErrorDiagnostic(error));}
  /* A save whose reading ended without anybody knowing how is read again. */
  try{const back=await bringBackUnread(getDb(),now);if(back)console.info('[unread-sweep]',JSON.stringify({back}));}
  catch(error){recordOperationalFault('maintenance');console.warn('[unread-sweep] failed',safeErrorDiagnostic(error));}
  try{const swept=await sweepDeletedShelf(getDb(),now);if(swept)console.info('[deleted-shelf-sweep]',JSON.stringify({swept}));}
  catch(error){recordOperationalFault('maintenance');console.warn('[deleted-shelf-sweep] failed',safeErrorDiagnostic(error));}
  /* Talk transcripts past their week (plan F3); the sound of a recording goes with the other objects below. */
  try{const swept=await sweepTalkTranscripts(getDb(),now);if(swept)console.info('[talk-transcript-sweep]',JSON.stringify({swept}));}
  catch(error){recordOperationalFault('maintenance');console.warn('[talk-transcript-sweep] failed',safeErrorDiagnostic(error));}
  try{const swept=await sweepMcpReads(getDb(),now);if(swept)console.info('[mcp-read-sweep]',JSON.stringify({swept}));}
  catch(error){recordOperationalFault('maintenance');console.warn('[mcp-read-sweep] failed',safeErrorDiagnostic(error));}
  /* Introductions: match passes for consenting people whose meaning became
     ready (flag gated; nothing runs while introductions are off). */
  try{const swept=await sweepIntroductionPassesScheduled();if(swept.queued||swept.skipped||swept.failed)console.info('[introductions-sweep]',JSON.stringify(swept));
    if(swept.failed)recordOperationalFault('maintenance');}
  catch(error){recordOperationalFault('maintenance');console.warn('[introductions-sweep] failed',safeErrorDiagnostic(error));}
  /* People who find each other (`WAKA_PEOPLE`; while it is off nobody is looked for, and what is held still goes in its time). */
  try{const swept=await sweepPeopleScheduled();if(swept.queued||swept.gone||swept.fell)console.info('[people-sweep]',JSON.stringify(swept));}
  catch(error){recordOperationalFault('maintenance');console.warn('[people-sweep] failed',safeErrorDiagnostic(error));}
  try{const swept=await sweepStaleStagedAttachments(getDb(),now,sweepAttachmentObjects);if(swept)console.info('[staged-attachment-sweep]',JSON.stringify({swept}));}
  catch(error){recordOperationalFault('maintenance');console.warn('[staged-attachment-sweep] failed',safeErrorDiagnostic(error));}
  /* A first visit's asks to keep with a password, past their hour. */
  try{const pruned=await pruneGuestKeepAttempts(getDb());if(pruned)console.info('[guest-keep-attempts-sweep]',JSON.stringify({pruned}));}
  catch(error){recordOperationalFault('maintenance');console.warn('[guest-keep-attempts-sweep] failed',safeErrorDiagnostic(error));}
  /* Sign in with Apple nonces marked used, past the expiry that ends them anyway. */
  try{const pruned=await pruneUsedAppleNonces(getDb(),now);if(pruned)console.info('[apple-nonce-sweep]',JSON.stringify({pruned}));}
  catch(error){recordOperationalFault('maintenance');console.warn('[apple-nonce-sweep] failed',safeErrorDiagnostic(error));}
  /* Expired OAuth 2.1 auth requests, codes, tokens, unused DCR clients, and stale rate-limit windows. */
  try{const cleaned=await cleanupOAuthArtifacts(getDb(),now);if(cleaned.authRequests||cleaned.codes||cleaned.tokens||cleaned.clients||cleaned.rateLimits)console.info('[oauth-artifact-sweep]',JSON.stringify(cleaned));}
  catch(error){recordOperationalFault('maintenance');console.warn('[oauth-artifact-sweep] failed',safeErrorDiagnostic(error));}
  /* A first visit never kept is erased after its week, whether or not the
     flag is still on: a guest made while it was on must not outlive it. */
  try{const swept=await sweepExpiredGuests(getDb(),now,(accountId,eligible)=>eraseAccount(accountId,{eligible}));if(swept)console.info('[guest-sweep]',JSON.stringify({swept}));}
  catch(error){recordOperationalFault('maintenance');console.warn('[guest-sweep] failed',safeErrorDiagnostic(error));}
  try {
    for (let pass=0;pass<10;pass++) {
      const result=await drainAttachmentObjects(getDb());
      if(result.selected) console.info('[attachment-object-cleanup]',JSON.stringify(result));
      if(result.selected<100) break;
      if(pass===9) recordOperationalFault('attachment_backlog');
    }
  } catch { recordOperationalFault('attachment_cleanup'); console.warn('[attachment-object-cleanup] deferred'); }
  recordDailySweep();
}

type WorkerContext = { invokedFunctionArn?: string; getRemainingTimeInMillis?: () => number };

{const problem=peopleSettingsProblem();if(problem)console.warn('[people]',problem);}
export async function handler(event?:unknown, context?: WorkerContext) {
  process.env.WAKA_DB_SILENT_MS ??= String(JOB_SILENT_MS);
  try { return await runHandler(event, context); }
  catch (error) {
    if (error instanceof Error && error.message === 'BackgroundJobRetryScheduled') throw new Error('BackgroundJobRetryScheduled');
    recordOperationalFault('worker_execution');
    if (error instanceof Error && error.message === 'BackgroundJobWakeScheduled') throw new Error('BackgroundJobWakeScheduled');
    // Lambda logs thrown error messages and causes.
    throw new Error(JSON.stringify(safeErrorDiagnostic(error)));
  }
}
async function runHandler(event?:unknown, context?: WorkerContext) {
  // Keep room for a full configured provider exchange and settlement. This
  // avoids late claims. A slow multi-call processor can still hit the deadline.
  const canClaim = context?.getRemainingTimeInMillis ? () => {
    const remaining = context.getRemainingTimeInMillis!();
    return Number.isFinite(remaining) && remaining > getModelExchangeTimeoutMs() + 30_000;
  } : undefined;
  const deadline = canClaim ? { canClaim } : {};
  const mode = event && typeof event === 'object' ? (event as { mode?: unknown }).mode : undefined;
  const empty = { claimed: 0, held: 0, succeeded: 0, retried: 0, failed: 0, deferred: 0, passes: 0, exhaustedPasses: false };
  /* Someone opened a chat (`warmReplyWorker`): load what a reply needs, take no work. */
  if (mode === 'warm') { await Promise.allSettled([(async () => getDb().execute(sql`SELECT 1`))(), import('./lib/conversation-replies.js'), import('./lib/model-provider.js').then(module => module.getDefaultModelProvider())]); return empty; }
  if (mode === 'wake_recovery') { await recoverBackgroundJobWakes(context?.invokedFunctionArn); return empty; }
  const deliveredWake = mode === 'job_wake' ? readBackgroundJobWake((event as { wake?: unknown }).wake) : null;
  if (mode === 'job_wake') {
    if (!deliveredWake) return empty;
    if (!await prepareBackgroundJobWake(deliveredWake)) {
      // A failed earlier scheduling attempt may have moved this profile's
      // deadline. Repair only proven work in that profile; never drain here.
      if (backgroundJobWakesEnabled(context?.invokedFunctionArn)) await recoverBackgroundJobWakes(context?.invokedFunctionArn, deliveredWake.profileId);
      return empty;
    }
  }
  const preciseWakes = backgroundJobWakesEnabled(context?.invokedFunctionArn);
  const settledPayloads: unknown[] = [];
  const lifecycle = preciseWakes ? {
    onClaimed: async (job: import('./db/index.js').BackgroundJob) => {
      if (!await armBackgroundJobLease(job, context?.invokedFunctionArn)) throw new BackgroundJobHeldError(new Date(Date.now()+30_000), 'Recovery claim changed', 'support');
    },
    onSettled: async (job: import('./db/index.js').BackgroundJob) => { await cancelBackgroundJobLease(job); settledPayloads.push(job.payload); },
  } : {};


  if(event&&typeof event==='object'&&(event as {mode?:unknown}).mode==='recovery'){
    await reconcileJobFailures();
    const state=await readBackgroundJobRecoveryState();recordQueueRecovery(state);
    if(!state.overdue){await recoverBackgroundJobWakes(context?.invokedFunctionArn);return {...empty,recovery:state};}
    const result=await runBackgroundJobWorker({limit:QUEUE_RECOVERY_LIMITS.claims,overdueOnly:true,...lifecycle,...deadline});
    await recoverBackgroundJobWakes(context?.invokedFunctionArn);
    await cancelBackgroundJobWakes(settledPayloads);
    try{console.info('[queue-recovery-result]',JSON.stringify({claimed:result.claimed,succeeded:result.succeeded,retried:result.retried,failed:result.failed,deferred:result.deferred}));}catch{/* Logging cannot retry completed work. */}
    return {...result,passes:1,exhaustedPasses:false,recovery:state};
  }
  const limit = parseCronLimit(process.env.WAKA_BACKGROUND_JOB_CRON_LIMIT);
  // Only our known asynchronous enqueue event opts into native error retries.
  // Local calls, daily sweeps and recovery must not manufacture Lambda errors.
  const asyncEnqueue = Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME && event && typeof event==='object' && (event as {mode?:unknown}).mode==='enqueue');
  const wakes=asyncEnqueue?readBackgroundJobWakeReferences((event as {wakes?:unknown}).wakes):[];
  /* The daily sweeps (`runScheduledSweeps`) run only on the scheduled event —
     not on an enqueue or a local wake, which are a person's work waiting. */
  if(isScheduledEvent(event))await runScheduledSweeps();
  const retries:BackgroundJobRetryWake[]=[];
  const passWakes: Array<{ id: string; profileId: string; requestVersion: string }> = [];
  const total = { claimed: 0, held: 0, succeeded: 0, retried: 0, failed: 0, deferred: 0 };
  let passes = 0;
  let deadlineLimited = false;

  const drain=async()=>{
  while (passes < MAX_DRAIN_PASSES) {
    if (canClaim && !canClaim()) { deadlineLimited = true; break; }
    const pass = await collectReadingWakeReferences(() => runBackgroundJobWorker({ limit,
      ...lifecycle, ...deadline,
      ...(asyncEnqueue?{onTransientRetry:(retry:BackgroundJobRetryWake)=>{retries.push(retry);}}:{}) }));
    const result = pass.result;
    if (asyncEnqueue) passWakes.push(...pass.wakes);
    passes += 1;
    total.claimed += result.claimed;
    total.held += result.held;
    total.succeeded += result.succeeded;
    total.retried += result.retried;
    total.failed += result.failed;
    // Work pushed out because its account had spent its model budget. Carried
    // into the summary because an invocation that claimed nothing is otherwise
    // indistinguishable from an idle one — "quiet" and "one account is at its
    // cap and everyone else's queue is empty" are very different mornings.
    total.deferred += result.deferred;

    // Nothing was due, *and* nothing was moved out of the way. Both halves
    // matter now. Before the model budget existed, a pass that claimed nothing
    // could only mean the head-of-queue read found nothing runnable, so
    // `claimed === 0` was the whole test. It no longer is: a drain also ends
    // with nothing claimed when it spent its deferral allowance stepping over
    // accounts that are at their cap (`MAX_BUDGET_DEFERRALS_PER_DRAIN` in
    // lib/queue.ts) — and the person waiting behind those accounts has work
    // that is runnable this second. Stopping there handed their generation to
    // the next unrelated enqueue, or to tomorrow's cron.
    //
    // A pass that deferred is a pass that made progress: every row it touched
    // now carries a future `run_after`, so the next pass reads a queue that
    // has genuinely moved and reaches work this one never got to. That is why
    // continuing terminates rather than spinning — and `MAX_DRAIN_PASSES`
    // bounds it regardless.
    //
    // Work scheduled for a future backoff is still deliberately left for the
    // next wake-up rather than slept on: holding the invocation open would
    // also hold a database connection open, which is the cost this whole
    // design is avoiding.
    deadlineLimited = result.deadlineLimited === true;
    if (deadlineLimited) break;
    if (result.claimed === 0 && result.deferred === 0) break;
  }

  return { ...total, passes, exhaustedPasses: passes >= MAX_DRAIN_PASSES, ...(deadlineLimited ? { deadlineLimited: true as const } : {}) };
  };
  const collected=await collectReadingWakeReferences(drain);
  const drained=collected.result;
  const requested=readBackgroundJobWakeReferences([...new Map([...wakes,...collected.wakes,...passWakes].map(row=>[row.id,row])).values()].slice(0,50));
  // This scheduled delivery is one-shot even if capacity or time prevents a
  // claim. Retire it so wake repair can re-arm pending or reclaimable work.
  if (deliveredWake && preciseWakes) await retireBackgroundJobWake(deliveredWake);
  // During a cohort burst, surplus `enqueue` workers exit with 0 claims because
  // all hosted slots are already running. Those active workers drain the queue
  // and run wake repair on exit; skipping redundant repair here prevents dozens
  // of idle workers from storming EventBridge Scheduler simultaneously.
  const skipBurstWakeRepair =
    asyncEnqueue &&
    preciseWakes &&
    !deliveredWake &&
    drained.claimed === 0 &&
    drained.deferred === 0 &&
    !drained.deadlineLimited &&
    await hostedLiveClaimsAtCapacity().catch(() => false);
  if (!skipBurstWakeRepair) {
    await recoverBackgroundJobWakes(context?.invokedFunctionArn);
  }
  await cancelBackgroundJobWakes(settledPayloads);
  console.log("[background-worker] drained background jobs", drained);
  if(!preciseWakes && asyncEnqueue && retries.length && await hasNearTermBackgroundJobRetry(retries)){
    // This error asks Lambda's existing async queue for at most two more
    // deliveries. The next delivery still uses normal due-time, lease and
    // budget checks. Completed work is not replayed. Expected retry signals
    // count in Lambda Errors, not as permanently failed database jobs.
    console.info('[background-worker] transient retry remains; requesting bounded async redelivery');
    throw new Error('BackgroundJobRetryScheduled');
  }
  if(!preciseWakes&&asyncEnqueue&&(drained.deadlineLimited||(requested.length&&await hasNearTermRequestedReading(requested)))){
    console.info('[background-worker] work remains; requesting bounded async redelivery');
    throw new Error('BackgroundJobWakeScheduled');
  }
  return drained;
}
