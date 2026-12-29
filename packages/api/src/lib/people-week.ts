/**
 * WHERE TWO PEOPLE OF ONE PROGRAM WILL BOTH BE ANYWAY (docs/goals/people-you-share-it-with.md).
 *
 * WAKA names a place to meet only when each of the two is already going to be there:
 * a tour, a bus or a team's hour both said they are in, or a moment of the whole
 * program. An evening that only looks free is not a place, so the week's own round
 * (`meeting-round.ts`) counts one and this does not. It never says why these two.
 *
 * THE SCHEDULE'S OWN WORD, EACH TIME. A suggestion keeps which moment it was, and is
 * read against the week whenever it is shown: moved, it says the new time; off the
 * schedule, or one of the two no longer in it, it is not there any more.
 */
import { sql } from "drizzle-orm";

import { CHANCE_LEAD_MS } from "./meeting-round.js";
import type { ChanceFor, MeetingChance } from "./people-answers.js";
import { iso, one, uuids, type Reader } from "./people-base.js";

/** No further ahead than this is a suggestion. */
export const CHANCE_HOURS = 36;
/** `gm`: a moment both of these are at. */
const BOTH_AT = (people: ReturnType<typeof sql>) => sql`gm.removed_at IS NULL
  AND (SELECT count(*) FROM group_members seat WHERE seat.group_id = gm.group_id AND seat.profile_id = ANY(${people})) = 2
  AND (gm.grouping_id IS NULL OR (SELECT count(*) FROM cohort_grouping_members of_it WHERE of_it.grouping_id = gm.grouping_id AND of_it.profile_id = ANY(${people})) = 2)`;

/** The next one: a small place before a full hall, and of each the soonest. */
export const weekChance: ChanceFor = async (db, { programId, first, second, now }) => {
  const row = one<{ id: string; at: string | Date; kind: MeetingChance["kind"]; label: string }>(await db.execute(sql`SELECT gm.id, gm.starts_at AS at, coalesce(cg.kind, 'everyone') AS kind, coalesce(cg.label, gm.title) AS label
    FROM group_moments gm LEFT JOIN cohort_groupings cg ON cg.id = gm.grouping_id
    WHERE gm.group_id = ${programId}::uuid AND gm.starts_at > ${new Date(now.getTime() + CHANCE_LEAD_MS).toISOString()}::timestamptz AND gm.starts_at <= ${new Date(now.getTime() + CHANCE_HOURS * 3_600_000).toISOString()}::timestamptz
      AND ${BOTH_AT(uuids([first, second]))} ORDER BY gm.grouping_id IS NULL, gm.starts_at, gm.id LIMIT 1`));
  return row ? { kind: row.kind, momentId: row.id, at: new Date(row.at), label: row.label } : null;
};
/** When that moment is now and what the program calls it now, or null when these two will not both be at it. */
export async function whenTogether(db: Reader, momentId: string, people: readonly string[]): Promise<{ at: string; label: string } | null> {
  const row = people.length === 2 ? one<{ at: string | Date; label: string }>(await db.execute(sql`SELECT gm.starts_at AS at, coalesce(cg.label, gm.title) AS label FROM group_moments gm LEFT JOIN cohort_groupings cg ON cg.id = gm.grouping_id WHERE gm.id = ${momentId}::uuid AND ${BOTH_AT(uuids(people))}`)) : undefined;
  return row ? { at: iso(row.at), label: row.label } : null;
}
/** The day of `w` (a waiting "today") is still the day of what they agreed on. */
export const DAY_STANDS = sql`EXISTS (SELECT 1 FROM people_asks ask WHERE ask.chat_id = w.chat_id AND ask.met_at IS NOT NULL AND ask.done IS NULL AND ask.outcome ->> 'day' = w.day::text
  AND (ask.about -> 'chance' ->> 'momentId' IS NULL OR EXISTS (SELECT 1 FROM group_moments gm JOIN groups g ON g.id = gm.group_id
    WHERE gm.id::text = ask.about -> 'chance' ->> 'momentId' AND (gm.starts_at AT TIME ZONE coalesce(g.timezone, 'Asia/Seoul'))::date = w.day
      AND ${BOTH_AT(sql`ARRAY(SELECT m.profile_id FROM people_chat_members m WHERE m.chat_id = w.chat_id AND m.left_at IS NULL)`)})))`;
