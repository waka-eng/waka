/**
 * THE PROGRAM'S OUTCOMES REPORT (goal `the-week-comes-home`, "What has to be
 * true", assumption 4: WAKA can be paid for without selling the people in
 * it). The candidate thing a program would pay for, so it has to exist and
 * be right: how many of a cohort's students did each thing. COUNTS ONLY. It
 * returns no person, no name, no id but the cohort's own, and no word anyone
 * wrote.
 *
 * THE SMALL-GROUP FLOOR (`OUTCOMES_FLOOR`, the one `--moments` and
 * `--assumptions` use). A figure about fewer than five people could be
 * matched to a face by anyone who knows the group, so it is held back
 * (`null`). Two things follow from that and are both applied:
 *
 *   - a figure is also held back when the people it LEAVES OUT are fewer
 *     than five. "28 of 30 saved" is a figure about the two who did not;
 *   - each figure is measured against the whole cohort AND against the one
 *     it is part of (answered against given, True or Partly against
 *     answered), so taking one printed figure from another, or from the
 *     number of students, never gives a number under five.
 *
 * A cohort with fewer than five students shows nothing at all.
 *
 * Students are the members seated in the cohort now, the organizer left out.
 */
import { sql } from 'drizzle-orm';

import { MOMENT_FLOOR } from './cohort-baseline.js';

type Executor = { execute: (query: ReturnType<typeof sql>) => Promise<unknown> };
const rowsOf = <T>(result: unknown): T[] => (Array.isArray(result) ? result : (result as { rows?: T[] }).rows ?? []) as T[];

export const OUTCOMES_FLOOR = MOMENT_FLOOR;

/** Every figure, with the figure it is a part of (`students` for the whole cohort). */
export const OUTCOME_FIGURES = {
  saved: 'students',
  putInCohort: 'saved',
  givenReading: 'students',
  answeredReading: 'givenReading',
  readingTrueOrPartly: 'answeredReading',
  metSomeone: 'students',
  bothKeepTalking: 'metSomeone',
  inPod: 'students',
  podMetTwice: 'inPod',
  podMadeSomething: 'inPod',
} as const;
export type OutcomeFigure = keyof typeof OUTCOME_FIGURES;

export interface OutcomesReport {
  groupId: string;
  found: boolean;
  /** Fewer students than the floor: nothing else is filled. */
  belowFloor: boolean;
  floor: number;
  students: number | null;
  /** People, or null when held back. */
  figures: Record<OutcomeFigure, number | null> | null;
}

/** A count of people out of each whole in `of`: held back when it, or what it leaves out of any of them, is between one and the floor. */
export function heldBack(count: number, ...of: number[]): number | null {
  const small = (n: number) => n > 0 && n < OUTCOMES_FLOOR;
  return small(count) || of.some((whole) => small(whole - count)) ? null : count;
}

/** Between one and the floor: a number that could be matched to a face. */
export const tooFew = (people: number) => people > 0 && people < OUTCOMES_FLOOR;

/**
 * FIGURES THAT ADD UP TO ONE ANOTHER ARE SHOWN TOGETHER OR NOT AT ALL. With
 * "answered 20, true 11, not true 6" printed and "partly" held back, partly is
 * three. `people` is how many stand in each part, the part that is not printed
 * (silent, not answered) among them. One small part holds back every figure.
 */
export function allOrNone<K extends string>(figures: Record<K, number>, ...people: number[]): Record<K, number | null> {
  return people.some(tooFew) ? Object.fromEntries(Object.keys(figures).map((key) => [key, null])) as Record<K, null> : figures;
}

export async function readOutcomesReport(
  db: Executor,
  groupId: string,
  opts?: { excludeAdminEmails?: readonly string[]; requireConsent?: boolean; before?: Date; floor?: number },
): Promise<OutcomesReport> {
  const floor = opts?.floor ?? OUTCOMES_FLOOR;
  const adminEmails = opts?.excludeAdminEmails;
  const beforeIso = opts?.before?.toISOString() ?? null;
  const beforeCol = (col: ReturnType<typeof sql>) =>
    beforeIso ? sql`AND ${col} < ${beforeIso}::timestamptz` : sql``;
  const consentClause = opts?.requireConsent
    ? sql`AND EXISTS (
            SELECT 1 FROM group_consents gc
            WHERE gc.group_id = cohort.id
              AND gc.profile_id = gm.profile_id
              AND gc.withdrawn_at IS NULL
              ${beforeCol(sql`gc.accepted_at`)}
          )`
    : sql``;
  const studentsCte =
    adminEmails !== undefined
      ? sql`SELECT gm.profile_id, gm.created_at AS joined
          FROM group_members gm
          JOIN cohort ON cohort.id = gm.group_id
          JOIN profiles p ON p.id = gm.profile_id AND p.type = 'human'
          JOIN accounts a ON a.id = p.account_id
          WHERE gm.role <> 'owner'
            AND a.guest_expires_at IS NULL
            ${beforeCol(sql`gm.created_at`)}
            ${consentClause}
            ${
              adminEmails.length > 0
                ? sql`AND lower(btrim(coalesce(a.email, ''))) NOT IN (${sql.join(
                    adminEmails.map((email) => sql`${email}`),
                    sql`, `,
                  )})`
                : sql``
            }`
      : sql`SELECT gm.profile_id, gm.created_at AS joined FROM group_members gm JOIN cohort ON cohort.id = gm.group_id WHERE gm.role <> 'owner' ${beforeCol(sql`gm.created_at`)} ${consentClause}`;
  const [row] = rowsOf<Record<string, unknown>>(await db.execute(sql`
    WITH cohort AS (SELECT id FROM groups WHERE id = ${groupId}::uuid AND kind = 'cohort'),
    students AS (${studentsCte}),
    pods AS (SELECT g.id FROM groups g JOIN cohort ON g.parent_group_id = cohort.id WHERE g.kind = 'pod'),
    seats AS (SELECT gm.group_id, gm.profile_id FROM group_members gm JOIN pods ON pods.id = gm.group_id WHERE gm.profile_id IN (SELECT profile_id FROM students) ${beforeCol(sql`gm.created_at`)}),
    twice AS (SELECT pm.group_id FROM pod_meetings pm JOIN pods ON pods.id = pm.group_id
      WHERE true ${beforeCol(sql`pm.met_at`)}
      GROUP BY pm.group_id HAVING count(DISTINCT (pm.met_at AT TIME ZONE 'UTC')::date) >= 2),
    made AS (SELECT ps.pod_group_id AS group_id FROM pod_steps ps JOIN pods ON pods.id = ps.pod_group_id WHERE ps.answer = 'done' ${beforeCol(sql`coalesce(ps.answered_at, ps.written_at)`)}
      UNION SELECT pl.pod_group_id FROM pod_lasting pl JOIN pods ON pods.id = pl.pod_group_id WHERE pl.made_something_at IS NOT NULL ${beforeCol(sql`pl.made_something_at`)}),
    met AS (SELECT m.id, m.first_profile_id, m.second_profile_id,
        (SELECT count(*) FROM cohort_meeting_answers a WHERE a.meeting_id = m.id AND a.answer = 'keep_talking' ${beforeCol(sql`a.answered_at`)}) = 2 AS both_yes
      FROM cohort_meetings m JOIN cohort ON cohort.id = m.group_id WHERE true ${beforeCol(sql`m.suggested_at`)}),
    per AS (
      SELECT s.profile_id,
        EXISTS (SELECT 1 FROM inspirations i WHERE i.profile_id = s.profile_id AND i.created_at >= s.joined ${beforeCol(sql`i.created_at`)}) AS saved,
        EXISTS (SELECT 1 FROM group_inspirations gi JOIN cohort ON cohort.id = gi.group_id WHERE gi.profile_id = s.profile_id ${beforeCol(sql`gi.created_at`)}) AS put_in,
        EXISTS (SELECT 1 FROM week_readings w JOIN cohort ON cohort.id = w.group_id WHERE w.profile_id = s.profile_id ${beforeCol(sql`w.written_at`)}) AS given,
        EXISTS (SELECT 1 FROM week_readings w JOIN cohort ON cohort.id = w.group_id WHERE w.profile_id = s.profile_id AND w.verdict IS NOT NULL ${beforeCol(sql`coalesce(w.answered_at, w.written_at)`)}) AS answered,
        EXISTS (SELECT 1 FROM week_readings w JOIN cohort ON cohort.id = w.group_id WHERE w.profile_id = s.profile_id AND w.verdict IN ('true', 'partly') ${beforeCol(sql`coalesce(w.answered_at, w.written_at)`)}) AS true_or_partly,
        EXISTS (SELECT 1 FROM met WHERE s.profile_id IN (met.first_profile_id, met.second_profile_id)) AS met_someone,
        EXISTS (SELECT 1 FROM met WHERE met.both_yes AND s.profile_id IN (met.first_profile_id, met.second_profile_id)) AS both_yes,
        EXISTS (SELECT 1 FROM seats WHERE seats.profile_id = s.profile_id) AS in_pod,
        EXISTS (SELECT 1 FROM seats WHERE seats.profile_id = s.profile_id AND seats.group_id IN (SELECT group_id FROM twice)) AS pod_twice,
        EXISTS (SELECT 1 FROM seats WHERE seats.profile_id = s.profile_id AND seats.group_id IN (SELECT group_id FROM made)) AS pod_made
      FROM students s)
    SELECT EXISTS (SELECT 1 FROM cohort) AS found,
      count(*)::int AS students,
      count(*) FILTER (WHERE saved OR put_in)::int AS saved,
      count(*) FILTER (WHERE put_in)::int AS put_in,
      count(*) FILTER (WHERE given)::int AS given,
      count(*) FILTER (WHERE answered)::int AS answered,
      count(*) FILTER (WHERE true_or_partly)::int AS true_or_partly,
      count(*) FILTER (WHERE met_someone)::int AS met_someone,
      count(*) FILTER (WHERE both_yes)::int AS both_yes,
      count(*) FILTER (WHERE in_pod)::int AS in_pod,
      count(*) FILTER (WHERE pod_twice)::int AS pod_twice,
      count(*) FILTER (WHERE pod_made)::int AS pod_made
    FROM per`));
  const n = (key: string) => Number(row?.[key] ?? 0);
  const empty = { groupId, floor, students: null, figures: null };
  if (!row?.found) return { ...empty, found: false, belowFloor: false };
  if (floor > 0 && n('students') < floor) return { ...empty, found: true, belowFloor: true };
  const counts: Record<OutcomeFigure | 'students', number> = {
    students: n('students'), saved: n('saved'), putInCohort: n('put_in'), givenReading: n('given'), answeredReading: n('answered'),
    readingTrueOrPartly: n('true_or_partly'), metSomeone: n('met_someone'), bothKeepTalking: n('both_yes'),
    inPod: n('in_pod'), podMetTwice: n('pod_twice'), podMadeSomething: n('pod_made'),
  };
  const figures = Object.fromEntries((Object.keys(OUTCOME_FIGURES) as OutcomeFigure[])
    .map((key) => [key, floor <= 0 ? counts[key] : heldBack(counts[key], counts.students, counts[OUTCOME_FIGURES[key]])])) as Record<OutcomeFigure, number | null>;
  return { groupId, found: true, belowFloor: false, floor, students: counts.students, figures };
}

const LABELS: Record<OutcomeFigure, string> = {
  saved: 'Saved at least one thing',
  putInCohort: 'Put at least one save in the cohort',
  givenReading: 'Were given a reading of their week',
  answeredReading: 'Answered a reading',
  readingTrueOrPartly: 'Said a reading was True or Partly',
  metSomeone: 'Were introduced to a classmate',
  bothKeepTalking: 'Both said "keep talking" after a meeting',
  inPod: 'Are in a pod',
  podMetTwice: 'Are in a pod that met on two or more days',
  podMadeSomething: 'Are in a pod that made something',
};

export function renderOutcomesReport(report: OutcomesReport, now: Date): string {
  const head = `# Outcomes, ${now.toISOString().slice(0, 10)} (one cohort, counts of students only)`;
  if (!report.found) return `${head}\n\nNo cohort with that id.\n`;
  if (report.belowFloor || !report.figures) return `${head}\n\nFewer than ${report.floor} students: nothing is shown.\n`;
  const figures = report.figures;
  return [
    head,
    '',
    `A figure about fewer than ${report.floor} students, or one that leaves fewer than ${report.floor} out, is printed as "held back".`,
    '',
    '| Students who | Count |',
    '| --- | --- |',
    `| Are in the cohort | ${report.students} |`,
    ...(Object.keys(OUTCOME_FIGURES) as OutcomeFigure[]).map((key) => `| ${LABELS[key]} | ${figures[key] ?? 'held back'} |`),
    '',
  ].join('\n');
}
