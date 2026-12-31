/**
 * THE DAILY SWEEP FOR WHAT WAS NEVER READ (`docs/data-model.md`, "An uncertain
 * request ends in one more try, never in silence").
 */
import { sql } from 'drizzle-orm';
import { recoverAttachmentAnalysis } from './attachment-analysis-retry.js';
import type { getDb } from './db.js';
import { databaseSqlState } from './error-diagnostics.js';
import { ownedCurrentSource, stagedCanonicalEmbedding } from './job-failure-recovery.js';
import { withoutLegacyGroupDestination } from './retired-group-work.js';

const TRIES = 3, DAYS_BACK = 30, NOT_READ_DAYS = 14, ASKS_WHETHER_IT_ANSWERS = 3, A_PERSON_A_DAY = 10, DAY = 86_400_000, TEN_MINUTES = 600_000;
/** A recording can be sixty days back: the voice model was gone from December 1. Five of one
 * person's a day at most: half of the hour of sound they have a day (`transcription-allowance.ts`). */
const RECORDINGS_BACK = 60, RECORDINGS_A_DAY = 5;
/** The day ends for the sweep at half a dollar, each counted high and not
 * measured: a reading at three times the estimate for an ordinary one, a
 * vector, and the longest recording (US$0.36 an hour) with its reading. */
const DAY_MICROS = 500_000, READING_MICROS = 10_000, PLACE_MICROS = 2_000, RECORDING_MICROS = 40_000;
/** Past every step of `LOCK_DEFERRAL_DELAYS_MS`: a held row ends this try, and the next is tomorrow's. */
const NO_MORE_WAITS = 99;
const at = (now: Date, before: number) => sql`${new Date(now.getTime() - before).toISOString()}::timestamptz`;
const abandoned = sql`coalesce(j.last_error LIKE 'abandoned_lease:%', false)`;
/** NEVER READ AT ALL (2026-12-31): the provider was out of credit, over its limit, down, or did not take our key or our
 * model. That says nothing about the words. A request for a vector keeps its status beside it, not in the job's ending.
 * Any other refusal (400, 403, 413, 422) may be of the words themselves, and is not asked again: the same number is
 * also given for a key at its own limit (403), and nothing kept tells the two apart. */
const NOT_ASKED = sql.raw('401,402,404,408,409,410,429');
const notRead = sql`coalesce(j.last_error IN ('provider_credit_refused','model_configuration')
  OR j.last_error ~ '^provider_http_(401|402|404|408|409|410|429|5[0-9][0-9])$'
  OR j.last_error ~ '"category":"transport","code":"(ECONNREFUSED|ENOTFOUND|EAI_AGAIN)"'
  OR j.last_error = 'embedding_provider_refused' AND (SELECT e.status = 'http_failed' AND (e.http_status IN (${NOT_ASKED}) OR e.http_status >= 500) FROM embedding_index_attempts e
    WHERE e.profile_id = j.profile_id AND e.purpose = 'live' AND e.source_id::text = coalesce(j.payload->>'inspirationId', j.payload->>'answerId', j.payload->>'sourceId')
    ORDER BY e.started_at DESC, e.id LIMIT 1), false)`;
/** An answer came and could not be used, or the last try was spent. */
const spent = sql`(NOT ${abandoned} AND coalesce(j.payload->>'failureDisposition' = 'exhausted', false))`;
/** Ten minutes old, so no request of it can still be under way; a dead worker's is older than that already. */
const endedUnread = (now: Date) => sql`
  j.status = 'failed' AND NOT j.rerun_requested AND j.completed_version < j.request_version AND jsonb_typeof(j.payload) = 'object'
  AND j.updated_at >= ${at(now, DAYS_BACK * DAY)} AND (${abandoned} OR j.updated_at <= ${at(now, TEN_MINUTES)} AND (${notRead}
    OR CASE WHEN j.payload ? 'failureDisposition' THEN j.payload->>'failureDisposition' IN ('ambiguous','exhausted') ELSE
      j.last_error IN ('embedding_outcome_unknown','embedding_commit_unconfirmed','embedding_current_vector_unavailable',
        '{"category":"database","code":"55P03"}','{"category":"database","code":"40P01"}') END))`;
const swept = (field: string) => sql`CASE WHEN j.payload->'sweptAgain'->>'requestVersion' = j.request_version::text THEN j.payload->'sweptAgain'->>${field} END`;
/** Tries that ended with the provider not answering are not among them. */
const triedBefore = sql`coalesce((${swept('times')})::int, 0)`;
const notReadSince = sql`coalesce((${swept('since')})::timestamptz, j.updated_at)`;
/** Never read: each day for two weeks. Its tries spent: once more. Nobody knows how it ended: on three days for what
 * is new, once for what was already lost when it was a week old. */
const mayAgain = (now: Date) => sql`CASE WHEN ${notRead} THEN ${notReadSince} >= ${at(now, NOT_READ_DAYS * DAY)}
  ELSE ${triedBefore} < CASE WHEN ${spent} THEN 1 WHEN j.created_at > ${at(now, 7 * DAY)} THEN ${TRIES} ELSE 1 END END`;
/** It answers again: something of the same kind was read since. The last one of each kind is looked for once, not once for each that failed. */
const lastRead = (type: string) => sql`WHEN ${type} THEN (SELECT max(a.updated_at) FROM background_jobs a WHERE a.type = ${type}::background_job_type AND a.status = 'succeeded')`;
const answersAgain = sql`coalesce(CASE j.type::text ${lastRead('derive_signals')} ${lastRead('derive_review_answer')} ${lastRead('index_embedding')} END > j.updated_at, false)`;
const broughtBackDue = (now: Date) => sql`${endedUnread(now)} AND ${mayAgain(now)} AND ${withoutLegacyGroupDestination(sql`j.payload`)} AND CASE j.type
  WHEN 'derive_signals' THEN EXISTS (SELECT 1 ${ownedCurrentSource})
  WHEN 'derive_review_answer' THEN EXISTS (SELECT 1 FROM review_answers r WHERE r.id::text = j.payload->>'answerId' AND r.profile_id = j.profile_id AND r.deleted_at IS NULL)
  WHEN 'index_embedding' THEN EXISTS (SELECT 1 FROM embedding_index_work w WHERE w.profile_id = j.profile_id AND w.source_kind = j.payload->>'sourceKind'
    AND w.source_id::text = j.payload->>'sourceId' AND w.space = j.payload->>'space' AND w.completed_version < w.requested_version)
  ELSE false END`;

/** A recording that met a voice model that was gone, still as it was: not
 * deleted, not left out of memory, its words not given by hand. Once; again on
 * another day only when that try ended with no answer. */
const recordingBefore = sql`coalesce((j.payload->'sweptAgain'->>'times')::int, 0)`;
const recordingDue = (now: Date) => sql`FROM attachments a JOIN inspirations i ON i.id = a.inspiration_id AND i.profile_id = a.profile_id
  LEFT JOIN background_jobs j ON j.profile_id = a.profile_id AND j.idempotency_key = 'enrich_attachment:' || a.id::text
  WHERE a.type = 'audio' AND a.s3_key IS NOT NULL AND a.transcript_correction IS NULL AND i.memory_excluded_at IS NULL
    AND a.created_at >= ${at(now, RECORDINGS_BACK * DAY)} AND (j.id IS NULL OR j.status IN ('succeeded','failed'))
    AND (${recordingBefore} = 0 AND a.enrichment_status = 'unavailable' AND a.enrichment_error_reason IN ('transcription_http_404','transcription_http_410')
      OR ${recordingBefore} BETWEEN 1 AND ${TRIES - 1} AND j.status = 'failed' AND a.enrichment_status IN ('pending','failed'))`;

type Kind = 'place' | 'reading' | 'recording';
const COST: Record<Kind, number> = { place: PLACE_MICROS, reading: READING_MICROS, recording: RECORDING_MICROS };

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Once a day, each person's newest first, and nobody's second before everybody's first (an outage is everybody's): what a person saved or answered is read again when
 * its reading ended in silence or never began, a save or a pattern with no place in the index,
 * which nothing finds by meaning, asks for it again, and a recording that met a
 * voice model that was gone is written out. One reading each a day, at most ten
 * things of one person, until the day's money is used. While the provider still
 * refuses everybody, three a day ask whether it answers, and the rest wait. What its requests left
 * behind is given up first (uncertain ones, and an outage's refusals, which
 * would fill the limit of three): a small request for a vector may be paid
 * twice, and a save that is never read costs more. No line is written here or
 * asked for again (`react_to_save` and the chat's reply are not touched). The
 * ceilings hold as for any job. */
export async function bringBackUnread(db: Db, now = new Date(), dayMicros = DAY_MICROS): Promise<number> {
  const due = await db.execute<{ id: string; profile_id: string; kind: Kind; waits: boolean }>(sql`SELECT id, profile_id, kind, waits FROM (
      SELECT *, row_number() OVER (PARTITION BY profile_id ORDER BY created_at DESC, id) AS nth FROM (
        SELECT j.id, j.profile_id, j.created_at, CASE j.type WHEN 'index_embedding' THEN 'place' ELSE 'reading' END AS kind, ${notRead} AND NOT ${answersAgain} AS waits FROM background_jobs j WHERE ${broughtBackDue(now)}
        UNION ALL SELECT a.id, a.profile_id, a.created_at, 'recording', false ${recordingDue(now)}) one) due
    WHERE nth <= ${A_PERSON_A_DAY + RECORDINGS_A_DAY} ORDER BY nth + (SELECT count(*) FROM background_jobs had WHERE had.profile_id = due.profile_id AND had.payload ? 'sweptAgain'
      AND had.updated_at > ${at(now, NOT_READ_DAYS * DAY)}), created_at DESC, id LIMIT 500`);
  let today = await takenToday(db, now), back = 0;
  const asking = { place: 0, reading: 0, recording: 0 };
  for (const { id, profile_id: person, kind, waits } of due) {
    if (waits && asking[kind] >= ASKS_WHETHER_IT_ANSWERS || !mayTake(today, person, kind, dayMicros)) continue;
    const did = await oneAtATime(db, async tx => {
      today = await takenToday(tx, now);
      return mayTake(today, person, kind, dayMicros) && (kind === 'recording' ? bringBackRecording(tx, id, now) : bringBack(tx, id, now));
    });
    if (did === 'another') break;
    if (did) { back += 1; if (waits) asking[kind] += 1; }
  }
  return back;
}

/** TWO SWEEPS AT ONCE SPEND ONE DAY. Each thing is taken in a transaction of
 * its own, under one lock, and the day is counted again inside it: a run that
 * finds the lock held leaves quietly, for the one that holds it goes on. */
async function oneAtATime(db: Db, take: (tx: Tx) => Promise<boolean>): Promise<boolean | 'another'> {
  try {
    return await db.transaction(async tx => {
      const [turn] = await tx.execute<{ mine: boolean }>(sql`SELECT pg_try_advisory_xact_lock(hashtextextended('waka.unread-sweep', 0)) AS mine`);
      return turn?.mine ? take(tx) : 'another';
    });
  } catch (error) {
    if (databaseSqlState(error) === '55P03') return false; // Being read, or their own "try again" was quicker.
    throw error;
  }
}

type Taken = { profile_id: string; kind: Kind; n: number }[];
/** What the last twenty hours brought back, by person. A save's place in the index, asked for with its reading, is part of that reading. */
const takenToday = async (db: Pick<Db, 'execute'>, now: Date): Promise<Taken> => [...await db.execute<Taken[number]>(sql`SELECT j.profile_id, count(*)::int AS n,
    CASE j.type WHEN 'index_embedding' THEN 'place' WHEN 'enrich_attachment' THEN 'recording' ELSE 'reading' END AS kind
  FROM background_jobs j WHERE j.type IN ('derive_signals','derive_review_answer','index_embedding','enrich_attachment') AND jsonb_typeof(j.payload) = 'object'
    AND (j.payload->'sweptAgain'->>'at')::timestamptz > ${at(now, 20 * 3_600_000)} AND NOT coalesce((j.payload->'sweptAgain'->>'along')::boolean, false) GROUP BY 1, 3`)];
function mayTake(taken: Taken, person: string, kind: Kind, dayMicros: number): boolean {
  const theirs = taken.filter(row => row.profile_id === person), sum = (rows: Taken) => rows.reduce((all, row) => all + row.n, 0);
  return sum(theirs) < A_PERSON_A_DAY && (kind !== 'recording' || sum(theirs.filter(row => row.kind === kind)) < RECORDINGS_A_DAY)
    && taken.reduce((all, row) => all + COST[row.kind] * row.n, COST[kind]) <= dayMicros;
}

/** By the same door as the person's own "try again". */
async function bringBackRecording(tx: Tx, id: string, now: Date): Promise<boolean> {
  const [still] = await tx.execute<{ profile_id: string; times: number }>(sql`SELECT a.profile_id, ${recordingBefore} + 1 AS times ${recordingDue(now)} AND a.id = ${id}::uuid FOR UPDATE OF i`);
  if (!still) return false;
  const saved = await recoverAttachmentAnalysis(tx, { profileId: still.profile_id, attachmentId: id, expectedType: 'audio' });
  if (!saved || typeof saved === 'string' || saved.enrichmentStatus !== 'pending' || saved.transcriptCorrection !== null) return false;
  const marked = await tx.execute(sql`UPDATE background_jobs j SET ${oneTry(now, still.times)}
    WHERE j.profile_id = ${still.profile_id}::uuid AND j.idempotency_key = ${'enrich_attachment:' + id} AND j.status = 'pending' RETURNING j.id`);
  return marked.length > 0;
}

/** Due now, for one try, and it says that it was brought back. */
const oneTry = (now: Date, times: number, along = sql`false`, since: string | null = null) => sql`attempts = greatest(j.max_attempts - 1, 0), locked_at = NULL, last_error = NULL,
  run_after = ${now.toISOString()}::timestamptz, updated_at = ${now.toISOString()}::timestamptz,
  payload = (j.payload - ARRAY['failureDisposition','terminalRecoveryVersion','leaseWake','pendingWake'])
    || jsonb_build_object('lockDeferral', jsonb_build_object('requestVersion', j.request_version::text, 'count', ${NO_MORE_WAITS}::int),
      'sweptAgain', jsonb_build_object('requestVersion', j.request_version::text, 'times', ${times}::int, 'at', ${now.toISOString()}::text, 'along', ${along}, 'since', ${since}::text))`;

async function bringBack(tx: Tx, id: string, now: Date): Promise<boolean> {
  const [job] = await tx.execute<{ kind: string; source_id: string; profile_id: string; indexes: boolean; times: number; since: string | null }>(sql`SELECT j.profile_id, j.type = 'index_embedding' AS indexes, ${triedBefore} + CASE WHEN ${notRead} THEN 0 ELSE 1 END AS times,
      CASE WHEN ${notRead} THEN ${notReadSince}::text ELSE ${swept('since')} END AS since,
      CASE j.type WHEN 'derive_signals' THEN 'inspiration' WHEN 'derive_review_answer' THEN 'review_answer' ELSE j.payload->>'sourceKind' END AS kind,
      coalesce(j.payload->>'inspirationId', j.payload->>'answerId', j.payload->>'sourceId') AS source_id
    FROM background_jobs j WHERE j.id = ${id}::uuid AND ${broughtBackDue(now)} FOR UPDATE OF j SKIP LOCKED`);
  if (!job) return false;
  const mine = sql`profile_id = ${job.profile_id}::uuid AND source_id = ${job.source_id}::uuid AND source_kind = ${job.kind}`;
  const given = await tx.execute<{ dispatch_family: string }>(sql`UPDATE embedding_index_attempts e SET status = 'stale', finished_at = clock_timestamp()
    WHERE ${mine} AND e.purpose = 'live' AND NOT (${stagedCanonicalEmbedding}) AND (e.status IN ('reserved','received','unknown')
      OR e.status = 'http_failed' AND (e.http_status IN (${NOT_ASKED}) OR e.http_status >= 500)) RETURNING e.dispatch_family`);
  const [held] = await tx.execute(sql`SELECT 1 FROM embedding_index_work WHERE ${mine} AND completed_version < requested_version AND failure_code IS NOT NULL`);
  // Its place in the index asks under a new version, as after a person's own Retry.
  const asks = job.indexes || Boolean(held) || given.some(row => row.dispatch_family === 'index');
  if (asks) await tx.execute(sql`SELECT embedding_index_request(w.profile_id, w.source_kind, w.source_id, w.input_scope)
    FROM (SELECT * FROM embedding_index_work WHERE ${mine} AND completed_version < requested_version FOR UPDATE) w`);
  /* One try. Its place in the index counts with it: asked for under a new
     version, it would begin its own three days. */
  await tx.execute(sql`UPDATE background_jobs j SET status = 'pending', ${oneTry(now, job.times, sql`j.id <> ${id}::uuid`, job.since)}
    WHERE j.id = ${id}::uuid OR ${asks} AND j.status = 'pending' AND j.id IN (SELECT job_id FROM embedding_index_work WHERE ${mine} AND completed_version < requested_version)`);
  return true;
}
