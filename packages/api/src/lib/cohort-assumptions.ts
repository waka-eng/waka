/**
 * WHAT HAS TO BE TRUE, COUNTED (goal `the-week-comes-home`, "What has to be
 * true"). Read-only, from stored rows, per cohort. Counts only: nothing here
 * returns a person, a name or a word anyone wrote.
 */
import { sql } from 'drizzle-orm';

type Executor = { execute: (query: ReturnType<typeof sql>) => Promise<unknown> };
const rowsOf = <T>(result: unknown): T[] => (Array.isArray(result) ? result : (result as { rows?: T[] }).rows ?? []) as T[];

/** How many saves a reading was written from, in the goal's four steps. */
export const SAVES_READ_BUCKETS = ['3-4', '5-7', '8-14', '15+'] as const;
export type SavesReadBucket = typeof SAVES_READ_BUCKETS[number] | 'under-3';

export interface ReadingAccuracyRow {
  kind: 'week' | 'tonight'; bucket: SavesReadBucket; locale: string;
  written: number; answered: number; trueOrPartly: number; notTrue: number; hadNotSeen: number;
}

/**
 * Assumption 1: of the readings a cohort's students were given, how many
 * were answered True or Partly, by the saves each was written from and by
 * language. Every reading counts, not only a student's latest. A line that
 * stayed silent (no body) is not a reading. `unknown` is a reading older
 * than the language column.
 */
export async function readReadingAccuracy(db: Executor, groupId: string): Promise<ReadingAccuracyRow[]> {
  const rows = rowsOf<{ kind: 'week' | 'tonight'; bucket: SavesReadBucket; locale: string; written: number; answered: number; true_or_partly: number; not_true: number; had_not_seen: number }>(await db.execute(sql`
    WITH readings AS (
      SELECT 'week' AS kind, w.saves_read AS saves, w.locale, w.verdict, w.novelty
      FROM week_readings w JOIN groups g ON g.id = w.group_id AND g.kind = 'cohort' WHERE w.group_id = ${groupId}::uuid
      UNION ALL
      SELECT 'tonight', jsonb_array_length(coalesce(t.trace->'read', '[]'::jsonb)), t.locale, t.verdict, t.novelty
      FROM tonight_lines t JOIN groups g ON g.id = t.group_id AND g.kind = 'cohort' WHERE t.group_id = ${groupId}::uuid AND t.body IS NOT NULL
    )
    SELECT kind,
      CASE WHEN saves >= 15 THEN '15+' WHEN saves >= 8 THEN '8-14' WHEN saves >= 5 THEN '5-7' WHEN saves >= 3 THEN '3-4' ELSE 'under-3' END AS bucket,
      coalesce(locale, 'unknown') AS locale,
      count(*)::int AS written,
      count(verdict)::int AS answered,
      count(*) FILTER (WHERE verdict IN ('true', 'partly'))::int AS true_or_partly,
      count(*) FILTER (WHERE verdict = 'not_true')::int AS not_true,
      count(*) FILTER (WHERE novelty = 'new')::int AS had_not_seen
    FROM readings GROUP BY 1, 2, 3 ORDER BY 1, min(saves), 3
  `));
  return rows.map((row) => ({ kind: row.kind, bucket: row.bucket, locale: row.locale, written: row.written, answered: row.answered,
    trueOrPartly: row.true_or_partly, notTrue: row.not_true, hadNotSeen: row.had_not_seen }));
}
