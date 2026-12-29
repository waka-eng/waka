/**
 * ═══ MANY NOTES BROUGHT IN AT ONCE (2026-12-29) ═══════════════════════════
 *
 * One press can bring in years of notes to oneself. Each is an inspiration of
 * its own, and each used to ask for everything one just written asks for: a
 * thought about it, a guess, its patterns, its place in search. Thirty were
 * thirty thoughts nobody would read, and with the rest they spent the hour's
 * starts (`MODEL_BUDGET_JOBS_PER_ACCOUNT`) before the first pattern was read.
 *
 * SO ONE SPEAKS FOR THEM. All but the last come marked `oneOfMany`: saved like
 * any other, with no thought and no guess asked for. The last is an ordinary
 * save, and the one thought and the one guess it asks for look at the others.
 *
 * AND THE REST ARE READ SLOWLY. The first `BROUGHT_AT_ONCE` of a day are read
 * now; each after that waits its turn, `BROUGHT_EVERY_MINUTES` apart. A note
 * from years ago can wait an evening; the thing they save next cannot, and it
 * still finds most of the hour's starts unspent. No limit is raised and none
 * is lowered: this only says when.
 */
import { and, eq, gt, sql } from 'drizzle-orm';
import { inspirations } from '../db/index.js';
import type { getDb } from './db.js';

/** Read at once; about half an hour's starts, with what each asks for. */
export const BROUGHT_AT_ONCE = 5;
/** Then one this often: six an hour, about twenty-five of the sixty starts. */
export const BROUGHT_EVERY_MINUTES = 10;
/** The run an import is counted in, so a second one the same day goes behind the first. */
const BROUGHT_WINDOW = sql`now() - interval '1 day'`;

/** Minutes until the nth note brought in (counted from one) may be read. */
export const broughtWaits = (nth: number): number => Math.max(0, nth - BROUGHT_AT_ONCE) * BROUGHT_EVERY_MINUTES;

/** Puts off everything this new note has asked for, all of it together, in the save's own transaction. */
export async function readInItsTurn(tx: Pick<ReturnType<typeof getDb>, 'select' | 'execute'>, profileId: string, inspirationId: string): Promise<void> {
  const [row] = await tx.select({ nth: sql<number>`count(*)::int` }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), eq(inspirations.arrivedVia, 'import'), gt(inspirations.createdAt, BROUGHT_WINDOW)));
  const minutes = broughtWaits(row?.nth ?? 1);
  if (!minutes) return;
  await tx.execute(sql`UPDATE background_jobs SET run_after = GREATEST(run_after, now() + ${minutes} * interval '1 minute')
    WHERE profile_id = ${profileId}::uuid AND status = 'pending'::background_job_status
      AND (payload->>'inspirationId' = ${inspirationId} OR payload->>'sourceId' = ${inspirationId})`);
}
