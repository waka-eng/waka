/**
 * THE ONE LINE OTHERS MAY SEE, AND WHETHER IT STILL STANDS.
 *
 * The line is words the person saw and approved. It came from a thought of theirs
 * or from their own hand. When it came from a thought it stands only while that
 * thought does, asked each time it is read by anybody else, so there is no moment
 * in which a refused thought is still shown:
 *
 *   the thought was not dismissed, and their latest answer to those words is not a
 *   no (answered on this row or on a later one that says the same);
 *   no pattern it cites is one they said no to;
 *   every inspiration it was written from is there and in memory. Where the row
 *   does not say which those were, every pattern it cites still has one, and none of
 *   theirs under those patterns is judged one WAKA leaves alone.
 *
 * A line of their own hand, with no thought under it, is theirs to change.
 */
import { sql } from "drizzle-orm";

import { all, uuids, type Reader } from "./people-base.js";
import { signalRefused } from "./signal-refusal.js";

/** `f` is the `people_finding` row in the surrounding query. */
const THOUGHT_STANDS = sql`EXISTS (SELECT 1 FROM top_of_mind_entries e JOIN top_of_minds tm ON tm.id = e.top_of_mind_id
  WHERE e.id = f.entry_id AND tm.profile_id = f.profile_id
    AND NOT EXISTS (SELECT 1 FROM top_of_mind_entries same JOIN top_of_minds held ON held.id = same.top_of_mind_id
      WHERE held.profile_id = f.profile_id AND same.body = e.body AND held.version >= tm.version AND same.dismissed_at IS NOT NULL)
    AND coalesce((SELECT v.value <> 'not_true' FROM feedback v JOIN top_of_mind_entries said ON said.id = v.target_id JOIN top_of_minds held ON held.id = said.top_of_mind_id
      WHERE v.profile_id = f.profile_id AND held.profile_id = f.profile_id AND v.target_type = 'top_of_mind_entry' AND said.body = e.body
      ORDER BY v.created_at DESC, v.id DESC LIMIT 1), true)
    AND NOT EXISTS (SELECT 1 FROM top_of_mind_entry_signals c JOIN signals s ON s.id = c.signal_id WHERE c.entry_id = e.id AND (s.dismissed_at IS NOT NULL OR ${signalRefused("s")}))
    AND CASE WHEN jsonb_typeof(e.ground_save_ids) = 'array' AND jsonb_array_length(e.ground_save_ids) > 0 THEN
      NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(e.ground_save_ids) g(id) WHERE NOT EXISTS (SELECT 1 FROM inspirations i
        WHERE i.id::text = g.id AND i.profile_id = f.profile_id AND i.memory_excluded_at IS NULL AND i.tender IS NOT TRUE))
    ELSE NOT EXISTS (SELECT 1 FROM top_of_mind_entry_signals c JOIN signal_evidence ev ON ev.signal_id = c.signal_id JOIN inspirations i ON i.id = ev.inspiration_id
        WHERE c.entry_id = e.id AND i.profile_id = f.profile_id AND i.tender IS TRUE)
      AND NOT EXISTS (SELECT 1 FROM top_of_mind_entry_signals c WHERE c.entry_id = e.id AND NOT EXISTS (SELECT 1 FROM signal_evidence ev JOIN inspirations i ON i.id = ev.inspiration_id
        WHERE ev.signal_id = c.signal_id AND i.profile_id = f.profile_id AND i.memory_excluded_at IS NULL AND i.tender IS NOT TRUE)) END)`;
const STANDS = sql`(f.line IS NOT NULL AND (f.entry_id IS NULL OR ${THOUGHT_STANDS}))`;

/** The lines that may be shown to somebody else now. Somebody with none is not in it. */
export async function standingLines(db: Reader, profileIds: readonly string[]): Promise<Map<string, string>> {
  if (!profileIds.length) return new Map();
  return new Map(all<{ id: string; line: string }>(await db.execute(sql`SELECT f.profile_id AS id, f.line FROM people_finding f WHERE f.profile_id = ANY(${uuids(profileIds)}) AND ${STANDS}`))
    .map((row) => [row.id, row.line]));
}

/** The daily run: a line that no longer stands is erased, not only unseen. */
export async function dropFallenLines(db: Reader): Promise<number> {
  return all(await db.execute(sql`UPDATE people_finding f SET line = NULL, entry_id = NULL, line_fell = true, line_revision = f.line_revision + 1, updated_at = now()
    WHERE f.line IS NOT NULL AND NOT ${STANDS} RETURNING f.profile_id`)).length;
}
