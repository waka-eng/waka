/**
 * Nightly recovery for principle generation and the signal garden.
 *
 * Fires once per day at midnight PST (fixed 08:00 UTC; EventBridge crons do
 * not shift with daylight saving, so summer runs land at 01:00 Pacific —
 * documented, not hidden). Normal material changes also request principles;
 * the material fingerprint makes this recovery pass free for completed inputs.
 *
 * The handler enqueues one job per profile that could possibly clear the
 * longevity bar (a cheap count — the real bar arithmetic runs inside the
 * job), then drains its own queue to completion the same way the background
 * worker does: nothing polls behind it, so leaving the jobs pending would
 * mean they wait a day.
 */

import { and, desc, eq, inArray, lt, ne, sql } from "drizzle-orm";

import { profilePrincipleHistory, profiles, signals, topOfMinds } from "./db/index.js";
import { getDb } from "./lib/db.js";
import { safeErrorDiagnostic } from "./lib/error-diagnostics.js";
import { FIRST_PRINCIPLE_SIGNAL_COUNT, deedPrincipleOpen } from "./lib/first-principle-evidence.js";
import { LINE_BAR_SINCE } from "./lib/line-bar.js";
import { PRINCIPLE_MIN_SIGNALS } from "./lib/principle-generation.js";
import {
  enqueueTendSignalGarden,
  enqueueTopOfMindRefresh,
  runBackgroundJobWorker,
} from "./lib/queue.js";
import { requestPrincipleRefresh } from "./lib/principle-status.js";

const MAX_DRAIN_PASSES = 12;
const DRAIN_LIMIT = 25;
/** Standing leads written before the line bar, rewritten a night, and for how
    long after the bar began. */
export const OLD_LEADS_PER_NIGHT = 25;
export const OLD_LEAD_SWEEP_DAYS = 14;

/**
 * THE LINE ALREADY ON SOMEONE'S HOME (founder, 2026-12-28). A person who
 * saves nothing keeps the lead written by the old rule for good: nothing new
 * arrives, so nothing refreshes. For two weeks the nightly run asks for an
 * ordinary refresh for a few of them, newest first. The same job, queue,
 * per-account limits and spending ceilings as any other; no mass run. Asked
 * once: a refresh that has already succeeded since the bar began, whatever
 * it wrote, is not asked for again. What the person kept is never changed
 * (the refresh reproduces it).
 */
export async function requestOldLeadRefreshes(now = new Date(), since = LINE_BAR_SINCE): Promise<number> {
  if (now < since || now.getTime() >= since.getTime() + OLD_LEAD_SWEEP_DAYS * 86_400_000) return 0;
  const rows = await getDb().select({ profileId: profiles.id }).from(topOfMinds)
    .innerJoin(profiles, eq(profiles.id, topOfMinds.profileId))
    .where(and(eq(topOfMinds.status, "live"), eq(profiles.type, "human"), lt(topOfMinds.createdAt, since),
      sql`NOT EXISTS (SELECT 1 FROM background_jobs j WHERE j.profile_id = ${profiles.id} AND j.type = 'refresh_top_of_mind'
        AND (j.status IN ('pending', 'running') OR j.status = 'succeeded' AND j.updated_at >= ${since.toISOString()}::timestamptz))`))
    .orderBy(desc(topOfMinds.createdAt)).limit(OLD_LEADS_PER_NIGHT);
  for (const row of rows) await enqueueTopOfMindRefresh(row.profileId, "signals_changed");
  return rows.length;
}

export async function handler() {
  try {
    return await runNightlyRefresh();
  } catch (error) {
    throw new Error(JSON.stringify(safeErrorDiagnostic(error)));
  }
}

async function runNightlyRefresh() {
  const db = getDb();
  const dayKey = new Date().toISOString().slice(0, 10);

  // Screen once during the existing sweep. The generation job verifies original
  // evidence and its owner before a first or subsequent Principle can be published.
  const eligible = await db
    .select({
      profileId: signals.profileId,
      firstAvailable: sql<boolean>`${profiles.type} = 'human' AND ${deedPrincipleOpen(sql`${signals.profileId}`)}`,
      actives: sql<number>`count(*) FILTER (WHERE ${signals.status} = 'active')`,
      standing: sql<number>`count(*) FILTER (WHERE ${signals.dismissedAt} IS NULL)`,
    })
    .from(signals)
    .innerJoin(profiles, eq(profiles.id, signals.profileId))
    .leftJoin(profilePrincipleHistory, eq(profilePrincipleHistory.profileId, profiles.id))
    /* room minds still hold active signals, but the room engine is retired
       (2026-10-17): neither principles nor the gardener tend them any more */
    .where(and(inArray(signals.status, ["active", "emerging"]), ne(profiles.type, "group")))
    .groupBy(signals.profileId, profiles.type, profilePrincipleHistory.profileId);

  /* the garden pass rides the same night, keyed per ISO week — six of the
     seven nightly enqueues collapse into the row already there, so each
     profile's standing set is tended once a week. Two standing signals is
     the smallest set that can hold a duplicate. */
  const weekKey = isoWeekKey(new Date());

  let enqueued = 0;
  for (const row of eligible) {
    if (Number(row.standing) >= 2) {
      await enqueueTendSignalGarden(row.profileId, weekKey);
    }
    const firstPossible = row.firstAvailable && Number(row.standing) >= FIRST_PRINCIPLE_SIGNAL_COUNT;
    if (!firstPossible && Number(row.actives) < PRINCIPLE_MIN_SIGNALS) continue;
    await requestPrincipleRefresh(db, row.profileId);
    enqueued += 1;
  }

  const oldLeads = await requestOldLeadRefreshes();

  const total = { claimed: 0, succeeded: 0, retried: 0, failed: 0 };
  let passes = 0;
  while (passes < MAX_DRAIN_PASSES) {
    const result = await runBackgroundJobWorker({ limit: DRAIN_LIMIT });
    passes += 1;
    total.claimed += result.claimed;
    total.succeeded += result.succeeded;
    total.retried += result.retried;
    total.failed += result.failed;
    if (result.claimed === 0) break;
  }

  const summary = { dayKey, profiles: eligible.length, enqueued, oldLeads, ...total, passes };
  console.log("[principle-refresh] nightly run", summary);
  return summary;
}

/** ISO-8601 week key, e.g. "2026-W35" — the gardener's once-a-week lock. */
export function isoWeekKey(at: Date): string {
  const d = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}
