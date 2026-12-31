/**
 * THE NEW LINE IS ASKED FOR WHEN THE PERSON OPENS HOME (founder, 2026-12-28),
 * once, and never again. A line that is no longer said (`hidden-lines.ts`)
 * leaves an empty place until a refresh writes the next one, and the next
 * ordinary refresh may be a day away.
 *
 * AT MOST ONE ASK PER PROFILE AFTER THE BAR BEGAN. A refresh that finds
 * nothing good enough keeps the old line stored and hidden; asking again on
 * every read would then pay for a run per visit. So this asks only when no
 * refresh of the profile was made, started or settled since the bar began,
 * and no version was written since. Two reads at once are one ask: the
 * check and the ask hold one lock.
 *
 * It queues; it never calls a model. The queue's own ceilings (the account's
 * budget, a cohort's) hold the job like any other.
 */
import { and, eq, gte, ne, or, sql } from 'drizzle-orm';

import { backgroundJobs, topOfMinds } from '../db/index.js';
import type { getDb } from './db.js';
import { profileIsGuest } from './guest-profile.js';
import { hiddenLiveLines } from './hidden-lines.js';
import { LINE_BAR_SINCE } from './line-bar.js';
import { enqueueTopOfMindRefresh, wakeCommittedBackgroundJobs } from './queue.js';

export async function askForHiddenLineRewrite(
  db: ReturnType<typeof getDb>,
  profileId: string,
  now = new Date(),
  options?: { hasHidden?: boolean },
): Promise<'asked' | 'skipped'> {
  if (now.getTime() < LINE_BAR_SINCE.getTime()) return 'skipped';
  const hasHidden = options?.hasHidden !== undefined ? options.hasHidden : (await hiddenLiveLines(db, profileId, now)).length > 0;
  if (!hasHidden || await profileIsGuest(db, profileId)) return 'skipped';
  const job = await db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`waka.hidden-line-rewrite:${profileId}`}, 0))`);
    const [written] = await tx.select({ id: topOfMinds.id }).from(topOfMinds)
      .where(and(eq(topOfMinds.profileId, profileId), gte(topOfMinds.createdAt, LINE_BAR_SINCE), ne(topOfMinds.reason, 'human_edit'))).limit(1);
    if (written) return null;
    const refreshes = and(eq(backgroundJobs.profileId, profileId), eq(backgroundJobs.type, 'refresh_top_of_mind'));
    const [since] = await tx.select({ id: backgroundJobs.id }).from(backgroundJobs).where(and(refreshes, or(
      and(gte(backgroundJobs.createdAt, LINE_BAR_SINCE), ne(backgroundJobs.status, 'pending')), gte(backgroundJobs.startedAt, LINE_BAR_SINCE), eq(backgroundJobs.status, 'running'),
      and(sql`${backgroundJobs.status} IN ('succeeded', 'failed')`, gte(backgroundJobs.updatedAt, LINE_BAR_SINCE))))).limit(1);
    if (since) return null;
    /* A refresh may be asleep until the day's shift opens: from before the
       bar, or from a save made after it and before home was opened. It is the ask already: wake it once (marked on its payload, so
       later reads leave it alone) instead of joining it on every read. One
       resting after an error keeps its own backoff. */
    const [asleep] = await tx.execute<{ id: string; requestVersion: string; woken: boolean }>(sql`
      WITH waiting AS (SELECT id, payload ? 'hiddenLineWake' OR last_error IS NOT NULL AS left_alone FROM background_jobs
        WHERE profile_id = ${profileId}::uuid AND type::text = 'refresh_top_of_mind' AND status::text = 'pending' FOR UPDATE),
      woken AS (UPDATE background_jobs job SET run_after = LEAST(job.run_after, now()), updated_at = now(),
          payload = CASE WHEN job.payload->>'reason' = 'all_read' THEN '{"reason": "signals_changed"}'::jsonb ELSE job.payload END || '{"hiddenLineWake": true}'::jsonb
        FROM waiting WHERE job.id = waiting.id AND NOT waiting.left_alone RETURNING job.id, job.request_version)
      SELECT waiting.id, woken.request_version::text AS "requestVersion", woken.id IS NOT NULL AS woken
        FROM waiting LEFT JOIN woken ON woken.id = waiting.id`);
    if (asleep) return asleep.woken ? { id: asleep.id, requestVersion: asleep.requestVersion } : null;
    const asked = await enqueueTopOfMindRefresh(profileId, 'signals_changed', tx);
    /* Its own ask is marked too, so the next read does not wake it again. */
    await tx.update(backgroundJobs).set({ payload: sql`${backgroundJobs.payload} || '{"hiddenLineWake": true}'::jsonb` }).where(eq(backgroundJobs.id, asked.jobId));
    return { id: asked.jobId, requestVersion: asked.requestVersion };
  });
  if (!job) return 'skipped';
  await wakeCommittedBackgroundJobs([{ id: job.id, profileId, requestVersion: String(job.requestVersion) }]);
  return 'asked';
}
