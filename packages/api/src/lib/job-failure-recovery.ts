import { sql, type SQL } from 'drizzle-orm';
import type { getDb } from './db.js';
import { EMBEDDING_2_SPACE } from './embedding-2-space.js';
import { withoutLegacyGroupDestination } from './retired-group-work.js';

type Database = Pick<ReturnType<typeof getDb>, 'execute'>;

// The indexer checks current canonical hash and vector geometry before consuming
// these private bytes. This exception is only for a live derivation claim.
const stagedCanonicalEmbedding = sql`
  e.status='received' AND e.dispatch_family='index' AND e.purpose='live' AND e.space=${EMBEDDING_2_SPACE.id}
  AND EXISTS (SELECT 1 FROM embedding_index_work w
    JOIN profile_embedding_indexes p ON p.profile_id=w.profile_id AND p.active_space=w.space
    WHERE w.profile_id=e.profile_id AND w.space=e.space AND w.source_kind=e.source_kind
      AND w.source_id=e.source_id AND w.input_scope=e.input_scope AND w.requested_version>w.completed_version
      AND w.pending_embedding->>'attemptId'=e.id::text
      AND e.request_key IN (
        'index:live:'||w.id||':'||w.requested_version||':'||p.active_epoch||':1',
        'index:live:'||w.id||':'||w.requested_version||':'||p.active_epoch||':2',
        'index:live:'||w.id||':'||w.requested_version||':'||p.active_epoch||':3'))`;

const unresolvedEmbedding = (profile: SQL, source: SQL, account: SQL, allowStaged=false) => sql`
  EXISTS (SELECT 1 FROM embedding_index_attempts e
    WHERE e.account_id = ${account} AND e.profile_id = ${profile} AND e.source_id = ${source}
      AND e.source_kind = 'inspiration' AND e.input_scope = 'personal'
      AND e.status IN ('reserved','received','unknown')
      ${allowStaged ? sql`AND NOT (${stagedCanonicalEmbedding})` : sql``})
  OR EXISTS (SELECT 1 FROM embedding_index_work w
    WHERE w.profile_id = ${profile} AND w.source_id = ${source}
      AND w.source_kind = 'inspiration' AND w.input_scope = 'personal'
      AND w.completed_version < w.requested_version
      AND w.failure_code IN ('outcome_unknown','commit_unconfirmed','current_vector_unavailable'))`;

const ownedCurrentSource = sql`
  FROM inspiration_processing p
  JOIN inspirations i ON i.id = p.inspiration_id AND i.profile_id = p.owner_profile_id
  JOIN inspiration_revisions r ON r.inspiration_id = i.id AND r.profile_id = i.profile_id
  JOIN profiles owner ON owner.id = i.profile_id
  WHERE p.derivation_job_id = j.id AND p.derivation_request_version = j.request_version
    AND p.profile_id = j.profile_id AND p.owner_profile_id = j.profile_id
    AND p.material_revision = r.personal_revision AND p.completed_at IS NULL
    AND i.id::text = j.payload->>'inspirationId' AND i.memory_excluded_at IS NULL
    AND owner.type::text IN ('human','agent') AND owner.account_id IS NOT NULL`;
const sourceHasUnresolvedEmbedding = unresolvedEmbedding(sql`i.profile_id`, sql`i.id`, sql`owner.account_id`);
const sourceBlocksDerivationRetry = unresolvedEmbedding(sql`i.profile_id`, sql`i.id`, sql`owner.account_id`, true);

/** Distinguishes an old embedding-related ambiguous failure in notice scans. */
export const legacyDerivationEmbeddingHeld = sql`
  j.status = 'failed' AND j.type = 'derive_signals'
  AND jsonb_typeof(j.payload) = 'object' AND ${withoutLegacyGroupDestination(sql`j.payload`)}
  AND EXISTS (SELECT 1 ${ownedCurrentSource} AND (${sourceHasUnresolvedEmbedding}))`;

/** Shared with terminal notices. Alias the background job as j. A bounded or
 * contended sweep leaves the other eligible rows for the next existing sweep. */
export const legacyDerivationRecoveryEligible = sql`
  j.status = 'failed' AND j.type = 'derive_signals'
  AND j.last_error IS NOT DISTINCT FROM '{"category":"database","code":"55P03"}'
  AND j.attempts = 3 AND j.max_attempts = 3 AND j.completed_version < j.request_version
  AND j.malformed_retry_version IS DISTINCT FROM j.request_version
  AND NOT j.rerun_requested AND j.result IS NULL
  AND jsonb_typeof(j.payload) = 'object' AND ${withoutLegacyGroupDestination(sql`j.payload`)}
  AND (j.payload->>'reason' IN ('created','edited')) IS TRUE
  AND j.idempotency_key IS NOT DISTINCT FROM 'derive_signals:' || (j.payload->>'inspirationId')
  AND NOT (j.payload ?| ARRAY['lockDeferral','failureDisposition','terminalRecoveryVersion'])
  AND EXISTS (SELECT 1 ${ownedCurrentSource} AND NOT (${sourceHasUnresolvedEmbedding}))`;

/** A one-time extension of the queue budget. Earlier actual starts remain in
 * background_job_runs, and a new source request keeps its usual max_attempts. */
export async function reconcileLegacyDerivationFailures(db: Database, now = new Date()): Promise<number> {
  const rows = await db.execute(sql`
    WITH candidates AS (
      SELECT j.id FROM background_jobs j WHERE ${legacyDerivationRecoveryEligible}
      ORDER BY j.updated_at, j.id LIMIT 8 FOR UPDATE OF j SKIP LOCKED
    ), ready AS MATERIALIZED (
      SELECT j.id FROM candidates c JOIN background_jobs j ON j.id = c.id
      WHERE EXISTS (SELECT 1 ${ownedCurrentSource}
        AND NOT (${sourceHasUnresolvedEmbedding}) FOR SHARE OF i, r SKIP LOCKED)
    )
    UPDATE background_jobs j
    SET status = 'pending', attempts = j.attempts - 1, locked_at = NULL,
      run_after = ${new Date(now.getTime() + 30_000).toISOString()}::timestamptz,
      updated_at = ${now.toISOString()}::timestamptz,
      payload = (j.payload - ARRAY['leaseWake','pendingWake'])
        || jsonb_build_object('terminalRecoveryVersion', j.request_version::text)
    FROM ready WHERE j.id = ready.id AND ${legacyDerivationRecoveryEligible}
    RETURNING j.id`);
  return rows.length;
}

/** Re-check just before the worker calls the derivation, since material can
 * change and embedding work can start between the sweep and this claim. */
export async function derivationRetryDispatchState(db: Database, input: {
  jobId: string; profileId: string; requestVersion: string; attempts: number; lockedAt: Date | null;
}): Promise<'stale' | 'blocked' | 'ready'> {
  const [row] = await db.execute<{ blocked: boolean }>(sql`
    SELECT source.blocked FROM background_jobs j
    JOIN LATERAL (SELECT (${sourceBlocksDerivationRetry}) AS blocked ${ownedCurrentSource} LIMIT 1) source ON true
    WHERE j.id = ${input.jobId}::uuid AND j.profile_id = ${input.profileId}::uuid
      AND j.status = 'running' AND j.request_version = ${input.requestVersion}::bigint
      AND j.locked_at = ${input.lockedAt?.toISOString() ?? null}::timestamptz AND j.attempts = ${input.attempts}`);
  return row ? row.blocked ? 'blocked' : 'ready' : 'stale';
}

const TRIES = 3, DAYS_BACK = 30, A_PERSON_A_DAY = 10, DAY = 86_400_000, TEN_MINUTES = 600_000;
/** The day ends for the sweep at half a dollar, counted at the most each can
 * cost: a long save read once with all its questions, and one vector. */
const DAY_MICROS = 500_000, READING_MICROS = 10_000, PLACE_MICROS = 2_000;
/** Past every step of `LOCK_DEFERRAL_DELAYS_MS`: a held row ends this try, and the next is tomorrow's. */
const NO_MORE_WAITS = 99;
const at = (now: Date, before: number) => sql`${new Date(now.getTime() - before).toISOString()}::timestamptz`;
/** It ended without anybody knowing how, its worker died, or it ran out of
 * tries. A provider's refusal and a second malformed answer are answers, and
 * stay. Ten minutes old, so no request of it can still be under way; a dead
 * worker's is older than that already. */
const abandoned = sql`coalesce(j.last_error LIKE 'abandoned_lease:%', false)`;
const endedUnknown = (now: Date) => sql`
  j.status = 'failed' AND NOT j.rerun_requested AND j.completed_version < j.request_version
  AND j.malformed_retry_version IS DISTINCT FROM j.request_version AND jsonb_typeof(j.payload) = 'object'
  AND j.updated_at >= ${at(now, DAYS_BACK * DAY)} AND (${abandoned} OR j.updated_at <= ${at(now, TEN_MINUTES)}
    AND CASE WHEN j.payload ? 'failureDisposition' THEN j.payload->>'failureDisposition' IN ('ambiguous','exhausted') ELSE
      j.last_error IN ('embedding_outcome_unknown','embedding_commit_unconfirmed','embedding_current_vector_unavailable',
        '{"category":"database","code":"55P03"}','{"category":"database","code":"40P01"}') END)`;
/** On three days for what is new; once for what was already lost when it was a week old. */
const triesFor = (now: Date) => sql`CASE WHEN j.created_at > ${at(now, 7 * DAY)} THEN ${TRIES} ELSE 1 END`;
const triedBefore = sql`CASE WHEN j.payload->'broughtBack'->>'requestVersion' = j.request_version::text THEN (j.payload->'broughtBack'->>'times')::int ELSE 0 END`;
const broughtBackDue = (now: Date) => sql`${endedUnknown(now)} AND ${triedBefore} < ${triesFor(now)} AND ${withoutLegacyGroupDestination(sql`j.payload`)} AND CASE j.type
  WHEN 'derive_signals' THEN EXISTS (SELECT 1 ${ownedCurrentSource})
  WHEN 'derive_review_answer' THEN EXISTS (SELECT 1 FROM review_answers r WHERE r.id::text = j.payload->>'answerId' AND r.profile_id = j.profile_id AND r.deleted_at IS NULL)
  WHEN 'index_embedding' THEN EXISTS (SELECT 1 FROM embedding_index_work w WHERE w.profile_id = j.profile_id AND w.source_kind = j.payload->>'sourceKind'
    AND w.source_id::text = j.payload->>'sourceId' AND w.space = j.payload->>'space' AND w.completed_version < w.requested_version)
  ELSE false END`;

/** Once a day, newest first: what a person saved or answered is read again when
 * its reading ended in silence, and a save or a pattern with no place in the
 * index, which nothing finds by meaning, asks for it again. One reading each a
 * day, at most ten things of one person, until the day's money is used. What
 * its requests left behind is given up first (uncertain ones, and an outage's
 * refusals, which would fill the limit of three): a small request for a vector
 * may be paid twice, and a save that is never read costs more. No line is
 * written here or asked for again (`react_to_save` and the chat's reply are not
 * touched). The ceilings hold as for any job. */
export async function bringBackUnread(db: ReturnType<typeof getDb>, now = new Date(), dayMicros = DAY_MICROS): Promise<number> {
  const today = await db.execute<{ profile_id: string; places: number; readings: number }>(sql`SELECT j.profile_id, count(*) FILTER (WHERE j.type = 'index_embedding')::int AS places,
      count(*) FILTER (WHERE j.type <> 'index_embedding')::int AS readings
    FROM background_jobs j WHERE j.type IN ('derive_signals','derive_review_answer','index_embedding') AND jsonb_typeof(j.payload) = 'object'
      AND (j.payload->'broughtBack'->>'at')::timestamptz > ${at(now, 20 * 3_600_000)} GROUP BY j.profile_id`);
  const persons = new Map(today.map(row => [row.profile_id, row.places + row.readings]));
  let left = dayMicros - today.reduce((sum, row) => sum + row.places * PLACE_MICROS + row.readings * READING_MICROS, 0), back = 0;
  const due = await db.execute<{ id: string; profile_id: string; indexes: boolean }>(sql`SELECT id, profile_id, indexes FROM (
      SELECT j.id, j.profile_id, j.created_at, j.type = 'index_embedding' AS indexes, row_number() OVER (PARTITION BY j.profile_id ORDER BY j.created_at DESC, j.id) AS nth
      FROM background_jobs j WHERE ${broughtBackDue(now)}) due
    WHERE nth <= ${A_PERSON_A_DAY} ORDER BY created_at DESC, id LIMIT 500`);
  for (const { id, profile_id: person, indexes } of due) {
    const cost = indexes ? PLACE_MICROS : READING_MICROS;
    if ((persons.get(person) ?? 0) >= A_PERSON_A_DAY || cost > left) continue;
    if (!await bringBack(db, id, now)) continue;
    persons.set(person, (persons.get(person) ?? 0) + 1); left -= cost; back += 1;
  }
  return back;
}

async function bringBack(db: ReturnType<typeof getDb>, id: string, now: Date): Promise<boolean> {
  return db.transaction(async tx => {
    const [job] = await tx.execute<{ kind: string; source_id: string; profile_id: string; indexes: boolean; times: number }>(sql`SELECT j.profile_id, j.type = 'index_embedding' AS indexes, ${triedBefore} + 1 AS times,
        CASE j.type WHEN 'derive_signals' THEN 'inspiration' WHEN 'derive_review_answer' THEN 'review_answer' ELSE j.payload->>'sourceKind' END AS kind,
        coalesce(j.payload->>'inspirationId', j.payload->>'answerId', j.payload->>'sourceId') AS source_id
      FROM background_jobs j WHERE j.id = ${id}::uuid AND ${broughtBackDue(now)} FOR UPDATE OF j SKIP LOCKED`);
    if (!job) return false;
    const mine = sql`profile_id = ${job.profile_id}::uuid AND source_id = ${job.source_id}::uuid AND source_kind = ${job.kind}`;
    const given = await tx.execute<{ dispatch_family: string }>(sql`UPDATE embedding_index_attempts e SET status = 'stale', finished_at = clock_timestamp()
      WHERE ${mine} AND e.purpose = 'live' AND NOT (${stagedCanonicalEmbedding}) AND (e.status IN ('reserved','received','unknown')
        OR e.status = 'http_failed' AND (e.http_status = 429 OR e.http_status >= 500)) RETURNING e.dispatch_family`);
    const [held] = await tx.execute(sql`SELECT 1 FROM embedding_index_work WHERE ${mine} AND completed_version < requested_version AND failure_code IS NOT NULL`);
    // Its place in the index asks under a new version, as after a person's own Retry.
    const asks = job.indexes || Boolean(held) || given.some(row => row.dispatch_family === 'index');
    if (asks) await tx.execute(sql`SELECT embedding_index_request(w.profile_id, w.source_kind, w.source_id, w.input_scope)
      FROM (SELECT * FROM embedding_index_work WHERE ${mine} AND completed_version < requested_version FOR UPDATE) w`);
    /* One try. Its place in the index counts with it: asked for under a new
       version, it would begin its own three days. */
    await tx.execute(sql`UPDATE background_jobs j SET status = 'pending', attempts = greatest(j.max_attempts - 1, 0), locked_at = NULL, last_error = NULL,
      run_after = ${now.toISOString()}::timestamptz, updated_at = ${now.toISOString()}::timestamptz,
      payload = (j.payload - ARRAY['failureDisposition','terminalRecoveryVersion','leaseWake','pendingWake'])
        || jsonb_build_object('lockDeferral', jsonb_build_object('requestVersion', j.request_version::text, 'count', ${NO_MORE_WAITS}::int),
          'broughtBack', jsonb_build_object('requestVersion', j.request_version::text, 'times', ${job.times}::int, 'at', ${now.toISOString()}::text))
      WHERE j.id = ${id}::uuid OR ${asks} AND j.status = 'pending' AND j.id IN (SELECT job_id FROM embedding_index_work WHERE ${mine} AND completed_version < requested_version)`);
    return true;
  });
}
