/**
 * ═══ A NEW THOUGHT FROM OLD INSPIRATIONS (2026-12-29) ══════════════════════
 *
 * A reading is written when something changes: an inspiration, an answer, an edit.
 * Someone with hundreds of inspirations who makes none for a while is therefore read
 * once, though code would find another pair of theirs to write from. Home takes turns
 * among what is already true of them (`earlier-statement.ts`); this writes one more.
 *
 * OFF UNLESS `WAKA_NEW_FROM_OLD=1`: it is the one reading nobody's act paid for. What
 * it costs is in docs/generation.md.
 *
 * THE SMALLEST TRIGGER. Only when the person themselves opens home and every line of
 * the live reading that can stand first was read on an earlier day. Their device alone
 * knows that, so it says so (`allReadReports`), after the opening and never in its way.
 *
 * FOR THE NEXT DAY, NEVER THIS ONE. The job is due when their next day begins, so the
 * first line they opened today on is the one they open on tonight. One that could not
 * run within a few hours of that is dropped: they may have opened that day already.
 *
 * AT MOST ONCE A DAY, AND ONCE A READING. One that found nothing better is not tried
 * again over the same reading, or it would be paid for every day and say nothing.
 *
 * It queues; it calls no model. The account's hourly count, a cohort's ceiling and the
 * reading's own bound on calls hold it like any other, and anything new of theirs takes
 * its place in the queue (`enqueueTopOfMindRefresh`).
 */
import { and, desc, eq, gte, ne, or, sql } from 'drizzle-orm';

import { backgroundJobs, topOfMinds } from '../db/index.js';
import type { getDb } from './db.js';
import { profileIsGuest } from './guest-profile.js';
import { enqueueTopOfMindRefresh, wakeCommittedBackgroundJobs } from './queue.js';

const HOUR = 3_600_000, DAY = 24 * HOUR;
/** How long after their day began a late one may still be written. */
export const NEW_FROM_OLD_LATE_MS = 4 * HOUR;

export function newFromOldAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return env.WAKA_NEW_FROM_OLD === '1';
}

/** `tomorrow`: when the person's next day begins, by their own clock. */
export async function askForNewFromOld(db: ReturnType<typeof getDb>, profileId: string, input: { readingId: string; tomorrow: Date }, now = new Date()): Promise<'asked' | 'skipped'> {
  if (!newFromOldAvailable() || await profileIsGuest(db, profileId)) return 'skipped';
  /* A clock that is wrong is not theirs to be woken by. A day is at most 25 hours long. */
  const ahead = input.tomorrow.getTime() - now.getTime();
  if (!(ahead > 0 && ahead <= DAY + HOUR)) return 'skipped';
  const asked = await db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`waka.new-from-old:${profileId}`}, 0))`);
    const [live] = await tx.select({ id: topOfMinds.id }).from(topOfMinds).where(and(eq(topOfMinds.profileId, profileId), eq(topOfMinds.status, 'live'))).limit(1);
    if (live?.id !== input.readingId) return null;
    const [written] = await tx.select({ at: topOfMinds.createdAt }).from(topOfMinds)
      .where(and(eq(topOfMinds.profileId, profileId), ne(topOfMinds.reason, 'no_change'))).orderBy(desc(topOfMinds.version)).limit(1);
    const [job] = await tx.select({ id: backgroundJobs.id }).from(backgroundJobs).where(and(eq(backgroundJobs.profileId, profileId), eq(backgroundJobs.type, 'refresh_top_of_mind'), or(
      /* One is on its way already, for whatever reason. */
      sql`${backgroundJobs.status} IN ('pending', 'running')`,
      and(sql`${backgroundJobs.payload}->>'reason' = 'all_read'`, or(gte(backgroundJobs.createdAt, new Date(now.getTime() - DAY)), written ? gte(backgroundJobs.createdAt, written.at) : undefined))))).limit(1);
    if (job) return null;
    const asked = await enqueueTopOfMindRefresh(profileId, 'all_read', tx);
    await tx.update(backgroundJobs).set({ runAfter: input.tomorrow, payload: { reason: 'all_read', day: input.tomorrow.toISOString() } }).where(eq(backgroundJobs.id, asked.jobId));
    return { id: asked.jobId, profileId, requestVersion: String(asked.requestVersion) };
  });
  if (!asked) return 'skipped';
  /* The worker sets its own alarm for when the job is due. */
  await wakeCommittedBackgroundJobs([asked]);
  return 'asked';
}
