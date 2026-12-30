/**
 * WHAT STAYED OF A PROGRAM, AS FIVE COUNTS OF STUDENTS (goal
 * `end-the-geography-of-ambition`; 2026-12-29). Whether anything somebody wanted in that
 * week was still theirs a month later is what a program is for, and nobody could say.
 *
 *   asked      had the question in front of them
 *   answered   pressed
 *   did        did something about the one they picked
 *   still      still want to
 *   quiet      it has gone quiet
 *
 * ALWAYS BESIDE HOW MANY NEVER OPENED WAKA in that time (somebody in a second program since
 * is marked under that one, and did open it): "most of those who answered" is
 * a sentence about the ones who came back, and without the others it would flatter us.
 *
 * COUNTED ONCE. Not before the question has closed for everybody, and then kept as it was
 * (`program_month_on`), so two readings of it a week apart never tell who changed. Nobody
 * is named and no inspiration is. Only somebody who picked one on the last evening is asked.
 *
 * THE FLOOR IS THE REPORT'S (`outcomes-report.ts`): no figure about fewer than five, nor
 * one that leaves fewer than five out. And none where everybody who answered gave the
 * same answer: that would be each one's own.
 */
import { eq, sql } from 'drizzle-orm';

import { programMonthOn } from '../db/index.js';
import { STAYED_UNTIL_DAY } from './brought-back.js';
import type { getDb } from './db.js';
import { allOrNone, heldBack, OUTCOMES_FLOOR } from './outcomes-report.js';

type Db = Pick<ReturnType<typeof getDb>, 'select' | 'insert' | 'execute'>;
type Counts = Record<'asked' | 'answered' | 'did' | 'still' | 'quiet' | 'neverOpened', number | null>;
export type ProgramMonthOn =
  | { state: 'early' | 'too_few' }
  | ({ state: 'counted'; floor: number; countedAt: string } & Counts);

/** The figures that may be told, from who did what. */
export function toldOf(n: { students: number; opened: number; asked: number; answered: number; did: number; still: number; quiet: number }): Counts {
  const figures = { did: n.did, still: n.still, quiet: n.quiet }, parts = Object.values(figures);
  const answered = heldBack(n.answered, n.asked, n.students);
  const same = n.answered > 0 && parts.includes(n.answered);
  return {
    asked: heldBack(n.asked, n.opened, n.students), answered,
    ...(answered === null || same ? { did: null, still: null, quiet: null } : allOrNone(figures, ...parts)),
    neverOpened: heldBack(n.students - n.opened, n.students),
  };
}

export async function readProgramMonthOn(db: Db, groupId: string, now = new Date()): Promise<ProgramMonthOn> {
  const kept = async () => (await db.select().from(programMonthOn).where(eq(programMonthOn.groupId, groupId)).limit(1))[0];
  let row = await kept();
  if (!row) {
    const [found] = await db.execute(sql`
      WITH program AS (SELECT (((max(m.ends_at) - interval '5 hours') AT TIME ZONE coalesce(g.timezone, 'Asia/Seoul'))::date + 1 + time '05:00') AT TIME ZONE coalesce(g.timezone, 'Asia/Seoul') AS home
        FROM groups g JOIN group_moments m ON m.group_id = g.id AND m.removed_at IS NULL WHERE g.id = ${groupId}::uuid AND g.kind = 'cohort' GROUP BY g.id),
      per AS (SELECT gm.profile_id,
          bool_or(back.kind = 'here') OR EXISTS (SELECT 1 FROM brought_back elsewhere, program WHERE elsewhere.profile_id = gm.profile_id
            AND elsewhere.shown_at >= program.home AND elsewhere.shown_at < program.home + ${STAYED_UNTIL_DAY} * interval '1 day') AS opened, bool_or(back.kind = 'stayed') AS asked, bool_or(back.kind = 'stayed' AND back.answer IS NOT NULL) AS answered,
          max(back.answer) FILTER (WHERE back.kind = 'stayed') AS said
        FROM group_members gm LEFT JOIN brought_back back ON back.group_id = gm.group_id AND back.profile_id = gm.profile_id
        WHERE gm.group_id = ${groupId}::uuid AND gm.role = 'member' GROUP BY gm.profile_id)
      SELECT (SELECT home FROM program) + ${STAYED_UNTIL_DAY} * interval '1 day' <= ${now.toISOString()}::timestamptz AS closed, count(*)::int AS students,
        count(*) FILTER (WHERE opened OR asked)::int AS opened, count(*) FILTER (WHERE asked)::int AS asked, count(*) FILTER (WHERE answered)::int AS answered,
        count(*) FILTER (WHERE said = 'did')::int AS did, count(*) FILTER (WHERE said = 'still')::int AS still, count(*) FILTER (WHERE said = 'gone_quiet')::int AS quiet
      FROM per`) as unknown as Array<{ closed: boolean | null } & Parameters<typeof toldOf>[0]>;
    if (!found?.closed) return { state: 'early' };
    if (found.students < OUTCOMES_FLOOR) return { state: 'too_few' };
    /* Only what may be told is kept: the exact numbers are never written down. */
    await db.insert(programMonthOn).values({ groupId, counts: toldOf(found), publishedAt: now }).onConflictDoNothing();
    row = await kept();
  }
  return { state: 'counted', floor: OUTCOMES_FLOOR, countedAt: row!.publishedAt.toISOString(), ...row!.counts as Counts };
}
