import { createHash } from 'node:crypto';
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { sql } from 'drizzle-orm';
import type { getDb } from './db.js';
import { legacyDerivationRecoveryEligible, legacyDerivationEmbeddingHeld } from './job-failure-recovery.js';
import { recordOperationalFault } from './operational-fault.js';
import { readJobFailureNotice, type JobFailureNotice } from '../monitoring/job-failure.js';

type Database = Pick<ReturnType<typeof getDb>, 'execute'>;
type Notify = (arn: string, notice: JobFailureNotice) => Promise<void>;

const client = new LambdaClient({ maxAttempts: 1 });
const notifyRelay: Notify = async (arn, notice) => {
  const response = await client.send(new InvokeCommand({
    FunctionName: arn, InvocationType: 'RequestResponse', Payload: Buffer.from(JSON.stringify(notice)),
  }), { abortSignal: AbortSignal.timeout(12_000) });
  if (response.StatusCode !== 200 || response.FunctionError || !response.Payload) throw Error('job_notice_unconfirmed');
  const ack = JSON.parse(Buffer.from(response.Payload).toString('utf8'));
  if (ack?.delivered !== notice.reference) throw Error('job_notice_unconfirmed');
};

function relayArn(): string {
  const arn = process.env.WAKA_JOB_ALERT_RELAY_ARN ?? '';
  if (!/^arn:aws:lambda:us-west-2:\d{12}:function:waka-production-JobFailureAlertFunction-[a-zA-Z0-9_-]+$/.test(arn)) throw Error('job_notice_destination_invalid');
  return arn;
}

/** One notice a day for each kind of work that met a model it cannot reach any
 * more, in words, a person's recordings first. A recording or a picture ends as "unavailable" then, and no job has failed, so
 * no other notice would come. The day is in the reference: the relay sends one
 * reference once. Before the daily sweep, which starts recordings afresh. */
export async function deliverModelGoneNotice(db: Database, now = new Date(), notify: Notify = notifyRelay) {
  if (process.env.WAKA_STAGE !== 'production' || !process.env.AWS_LAMBDA_FUNCTION_NAME) return;
  const since = sql`${new Date(now.getTime() - 86_400_000).toISOString()}::timestamptz`;
  const works = await db.execute<{ work: JobFailureNotice['jobType'] }>(sql`
    SELECT work FROM (SELECT 'enrich_attachment' AS work WHERE EXISTS (SELECT 1 FROM attachments WHERE enrichment_status IN ('unavailable','failed') AND enrichment_updated_at > ${since}
      AND enrichment_error_reason IN ('transcription_http_404','transcription_http_410','Image description failed (HTTP 404)','Image description failed (HTTP 410)'))
    UNION SELECT 'index_embedding' WHERE EXISTS (SELECT 1 FROM embedding_index_attempts WHERE status = 'http_failed' AND http_status IN (404,410) AND finished_at > ${since})
    UNION SELECT type::text FROM background_jobs WHERE status = 'failed' AND last_error IN ('provider_http_404','provider_http_410') AND updated_at > ${since}) met
    ORDER BY work <> 'enrich_attachment', work`);
  for (const { work } of works) {
    const notice = readJobFailureNotice({ source: 'waka.job-failure.v1', reference: createHash('sha256').update(`model_gone/${work}/${now.toISOString().slice(0, 10)}`).digest('hex'),
      jobType: work, disposition: 'permanent', diagnostic: 'model_gone', timestamp: now.getTime() });
    if (!notice) throw Error('job_notice_invalid');
    await notify(relayArn(), notice);
  }
}

/** What the daily sweep brought back, as it was asked for then: anything asked for since is ordinary work. */
const broughtBack = sql`coalesce(jsonb_typeof(j.payload) = 'object' AND j.payload->'broughtBack'->>'requestVersion' = j.request_version::text, false)`;

/** ONE LINE FOR ALL THAT THE SWEEP READ AGAIN IN VAIN. In a long outage up to
 * fifty of them end each day, and each had its ordinary notice when it was
 * first lost. The day is in the reference, as above. */
async function deliverBroughtBackNotice(db: Database, arn: string, notify: Notify, now = new Date()) {
  const unsaid = sql`j.status = 'failed' AND j.terminal_notice_sent_for IS DISTINCT FROM j.updated_at AND ${broughtBack}`;
  const [failed] = await db.execute<{ n: number; last: string | null; work: JobFailureNotice['jobType'] }>(sql`SELECT count(*)::int AS n,
    max(j.updated_at)::text AS last, min(j.type::text) AS work FROM background_jobs j WHERE ${unsaid}`);
  if (!failed?.last) return;
  const notice = readJobFailureNotice({ source: 'waka.job-failure.v1', reference: createHash('sha256').update(`brought_back/${now.toISOString().slice(0, 10)}`).digest('hex'),
    jobType: failed.work, disposition: 'exhausted', diagnostic: 'brought_back', timestamp: now.getTime() });
  if (!notice) throw Error('job_notice_invalid');
  console.info('[unread-sweep] ended badly again', { reference: notice.reference, jobs: failed.n });
  await notify(arn, notice);
  await db.execute(sql`UPDATE background_jobs j SET terminal_notice_sent_for = j.updated_at WHERE ${unsaid} AND j.updated_at <= ${failed.last}::timestamptz`);
}

/** Called after terminal settlement, or by the existing maintenance sweep. A
 * failed row stays eligible until the isolated relay acknowledges its incident.
 * No SQL transaction or row lock spans a network operation. */
export async function deliverTerminalJobNotices(db: Database, jobId?: string, notify: Notify = notifyRelay) {
  if (process.env.WAKA_STAGE !== 'production' || !process.env.AWS_LAMBDA_FUNCTION_NAME) return;
  try {
    const arn = relayArn();
    const rows = await db.execute<{
      id: string; version: string; failedAt: string; jobType: JobFailureNotice['jobType']; disposition: JobFailureNotice['disposition']; diagnostic: JobFailureNotice['diagnostic'];
    }>(sql`SELECT j.id, j.request_version::text AS version, j.type::text AS "jobType",
      to_char(j.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "failedAt",
      CASE WHEN j.last_error IN ('provider_credit_refused','model_configuration') OR j.last_error ~ '^provider_http_[45][0-9]{2}$' THEN j.last_error
        WHEN j.last_error IN ('malformed_model_output','model_unusable_output') THEN 'invalid_model_output'
        WHEN j.last_error IN ('{"category":"database","code":"55P03"}','{"category":"database","code":"40P01"}') THEN 'database_lock'
        WHEN j.last_error IN ('embedding_outcome_unknown','embedding_commit_unconfirmed','embedding_current_vector_unavailable','embedding_publication_pending')
          OR ${legacyDerivationEmbeddingHeld} THEN 'embedding_unresolved'
        ELSE 'other' END AS diagnostic,
      CASE WHEN j.payload->>'failureDisposition' IN ('permanent','ambiguous','exhausted') THEN j.payload->>'failureDisposition'
        WHEN ${legacyDerivationEmbeddingHeld} THEN 'ambiguous' ELSE 'review' END AS disposition
      FROM background_jobs j
      WHERE j.status = 'failed' AND j.terminal_notice_sent_for IS DISTINCT FROM j.updated_at
        ${jobId ? sql`AND j.id = ${jobId}::uuid` : sql``}
        AND NOT ${broughtBack}
        AND (${legacyDerivationRecoveryEligible}) IS NOT TRUE
      ORDER BY j.updated_at, j.id LIMIT 25`);
    if (!jobId) try { await deliverBroughtBackNotice(db, arn, notify); } catch {
      recordOperationalFault('maintenance');
      console.warn('[unread-sweep] notice unconfirmed');
    }
    const deadline = Date.now() + 20_000;
    for (const row of rows) {
      if (Date.now() >= deadline) break;
      const reference = createHash('sha256').update([row.id, row.version, row.failedAt].join('/')).digest('hex');
      try {
        const notice = readJobFailureNotice({ source: 'waka.job-failure.v1', reference, jobType: row.jobType,
          disposition: row.disposition, diagnostic: row.diagnostic, timestamp: Date.parse(row.failedAt) });
        if (!notice) throw Error('job_notice_invalid');
        console.info('[background-jobs] terminal incident', { reference, jobId: row.id, type: row.jobType, disposition: row.disposition });
        await notify(arn, notice);
        await db.execute(sql`UPDATE background_jobs SET terminal_notice_sent_for = updated_at
          WHERE id = ${row.id}::uuid AND status = 'failed' AND request_version = ${row.version}::bigint
            AND updated_at = ${row.failedAt}::timestamptz AND terminal_notice_sent_for IS DISTINCT FROM updated_at`);
      } catch {
        recordOperationalFault('maintenance');
        console.warn('[background-jobs] terminal notice unconfirmed', { reference });
      }
    }
  } catch {
    recordOperationalFault('maintenance');
    console.warn('[background-jobs] terminal notice check deferred');
  }
}
