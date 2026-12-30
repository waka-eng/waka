/**
 * MEETINGS DURING THE WEEK (goal `the-week-comes-home`, Phase 9; ruling 2).
 *
 *   SUGGEST  The organizer asks for a round (the world moves only when a
 *            person moves it). Each classmate with saves in the cohort gets
 *            at most one new suggestion a round, never someone suggested
 *            before: pairs are taken strongest first by what they share that
 *            the cohort does not (`readCohortAffinity`), so each round is a
 *            different classmate and nobody is everyone's. Names only, from
 *            cohort-visible saves. Where the organizer set up the week's
 *            teams, buses and tours, `nearRound` chooses instead
 *            (`meeting-round.ts`), and the chance to meet that a pair was
 *            chosen for is kept beside it.
 *   ANSWER   After they meet, each presses one thing: keep talking, or not
 *            now. PRIVATE TO THEM.
 *   MUTUAL   Only the fact that BOTH said keep talking ever leaves the
 *            database (`count(*) ... = 2`, computed in SQL). A one-sided yes
 *            and a not now look exactly like no answer at all, to the other
 *            person and to the organizer, who sees only totals. A mutual
 *            keep talking feeds the pod former; a not now feeds nothing, so
 *            it cannot show through who ends up in a pod.
 */
import { and, eq, isNull, or, sql } from 'drizzle-orm';

import { cohortGroupingMembers, cohortGroupings, cohortMeetingAnswers, cohortMeetings, groupMoments, groups, type MeetingAnswer } from '../db/index.js';
import { apartAmong } from './people-apart.js';
import { readCohortAffinity } from './cohort-affinity.js';
import type { getDb } from './db.js';
import { nearRound, strongestRound, type Chance, type ChanceKind, type Week } from './meeting-round.js';
import { allOrNone, heldBack } from './outcomes-report.js';
import { hueOf } from './who-else.js';

type Db = ReturnType<typeof getDb>;

async function holdCohort(tx: Db, groupId: string): Promise<void> {
  await tx.execute(sql`SELECT 1 FROM groups WHERE id = ${groupId} FOR UPDATE`);
}

/** The week as a round reads it, or null where the organizer set up no team, bus or tour. */
async function readWeek(db: Db, groupId: string): Promise<Week | null> {
  const groupings = await db.select({ id: cohortGroupings.id, kind: cohortGroupings.kind }).from(cohortGroupings).where(eq(cohortGroupings.groupId, groupId));
  if (!groupings.length) return null;
  const [group] = await db.select({ zone: groups.timezone }).from(groups).where(eq(groups.id, groupId));
  const moments = await db.select({ id: groupMoments.id, startsAt: groupMoments.startsAt, endsAt: groupMoments.endsAt, groupingId: groupMoments.groupingId })
    .from(groupMoments).where(and(eq(groupMoments.groupId, groupId), isNull(groupMoments.removedAt)));
  const memberOf = new Map<string, Set<string>>();
  for (const row of await db.select({ profileId: cohortGroupingMembers.profileId, groupingId: cohortGroupingMembers.groupingId }).from(cohortGroupingMembers).where(eq(cohortGroupingMembers.groupId, groupId)))
    memberOf.set(row.profileId, (memberOf.get(row.profileId) ?? new Set()).add(row.groupingId));
  return { zone: group?.zone ?? 'Asia/Seoul', moments, groupings: new Map(groupings.map((row) => [row.id, row.kind])), memberOf };
}

/** One round of suggestions. Returns how many were made: none, or a number only
    by the rule of the totals beside it (`heldBack`): null when fewer than five
    people are in it, and when fewer than five are left out of it. */
export async function suggestMeetings(db: Db, groupId: string, now: Date = new Date()): Promise<{ suggested: number | null }> {
  return db.transaction(async (txRaw) => {
    const tx = txRaw as unknown as Db;
    await holdCohort(tx, groupId);
    /* Classmates (not the organizer) with at least one save in the cohort. */
    const seated = await tx.execute(sql`
      SELECT gm.profile_id FROM group_members gm
      JOIN groups g ON g.id = gm.group_id AND g.kind = 'cohort'
      WHERE gm.group_id = ${groupId} AND gm.role = 'member'
        AND EXISTS (SELECT 1 FROM group_inspirations gi WHERE gi.group_id = gm.group_id AND gi.profile_id = gm.profile_id)
      ORDER BY gm.profile_id`) as unknown as Array<{ profile_id: string }>;
    const people = seated.map((row) => row.profile_id);
    if (people.length < 2) return { suggested: 0 };
    const before = await tx.select({ first: cohortMeetings.firstProfileId, second: cohortMeetings.secondProfileId })
      .from(cohortMeetings).where(eq(cohortMeetings.groupId, groupId));
    const affinity = await readCohortAffinity(tx, groupId, people);
    /* Never two of whom one blocked the other, nor anybody beside somebody who was stopped. */
    const apart = await apartAmong(tx, people);
    const input = { people, between: (a: string, b: string) => (apart(a, b) ? 0 : affinity.between(a, b)), before: before.map((row) => [row.first, row.second] as const), round: `${groupId}:${before.length}` };
    const week = await readWeek(tx, groupId);
    const pairs: Array<{ first: string; second: string; chance?: Chance | null }> = week
      ? nearRound({ ...input, week, now, mutual: await readMutualPairs(tx, groupId) }) : strongestRound(input);
    if (pairs.length) {
      await tx.insert(cohortMeetings).values(pairs.map(({ first, second, chance }) => ({ groupId, firstProfileId: first, secondProfileId: second,
        chanceMomentId: chance?.momentId ?? null, chanceEveningAt: chance?.kind === 'evening' ? chance.at : null })))
        .onConflictDoNothing();
    }
    if (!pairs.length) return { suggested: 0 };
    const [all] = await tx.execute(sql`SELECT count(*)::int AS students FROM group_members WHERE group_id = ${groupId} AND role = 'member'`) as unknown as Array<{ students: number }>;
    return { suggested: heldBack(2 * pairs.length, all!.students) === null ? null : pairs.length };
  });
}

export interface MyMeeting {
  id: string;
  with: { profileId: string; name: string; hue: number };
  suggestedAt: string;
  /** My own press, or null. Never the other person's. */
  mine: MeetingAnswer | null;
  /** True only when BOTH pressed keep talking. */
  both: boolean;
}

/** My meetings, newest first: who, when, my own answer, and whether we both said keep talking. One with somebody who is apart from me now is not there any more. */
export async function readMyMeetings(db: Db, groupId: string, profileId: string): Promise<MyMeeting[]> {
  const rows = await db.execute(sql`
    SELECT m.id, m.suggested_at, other.id AS other_id, other.name AS other_name,
      (SELECT a.answer FROM cohort_meeting_answers a WHERE a.meeting_id = m.id AND a.profile_id = ${profileId}) AS mine,
      (SELECT count(*) FROM cohort_meeting_answers a WHERE a.meeting_id = m.id AND a.answer = 'keep_talking') = 2 AS both
    FROM cohort_meetings m
    JOIN profiles other ON other.id = CASE WHEN m.first_profile_id = ${profileId} THEN m.second_profile_id ELSE m.first_profile_id END
    WHERE m.group_id = ${groupId} AND (m.first_profile_id = ${profileId} OR m.second_profile_id = ${profileId})
      AND NOT people_apart(m.first_profile_id, m.second_profile_id)
    ORDER BY m.suggested_at DESC, m.id`) as unknown as Array<{ id: string; suggested_at: string | Date; other_id: string; other_name: string | null; mine: MeetingAnswer | null; both: boolean }>;
  return rows.map((row) => ({
    id: row.id,
    with: { profileId: row.other_id, name: row.other_name ?? '', hue: hueOf(row.other_id) },
    suggestedAt: new Date(row.suggested_at).toISOString(),
    mine: row.mine ?? null,
    both: Boolean(row.both),
  }));
}

/**
 * The chance to meet each of my meetings was chosen for, where it still
 * stands: not once its moment is off the schedule, nor once either of the two
 * is no longer in the tour, bus or team it belonged to. A moment's time is the
 * schedule's now, not the one it had then; an evening is what it was.
 *
 * SERVED TO NOBODY YET. How a match is shown is not decided, and a chance says
 * something of the other person too (the bus they are on), which the notice
 * they said yes to does not speak of.
 */
export async function readMeetingChances(db: Db, groupId: string, profileId: string): Promise<Map<string, Chance | null>> {
  const rows = await db.execute(sql`
    SELECT m.id, gm.id AS moment_id, coalesce(gm.starts_at, m.chance_evening_at) AS at,
      CASE WHEN gm.id IS NULL THEN 'evening' ELSE coalesce(cg.kind, 'everyone') END AS kind
    FROM cohort_meetings m
    LEFT JOIN group_moments gm ON gm.id = m.chance_moment_id AND gm.group_id = m.group_id AND gm.removed_at IS NULL
      AND (gm.grouping_id IS NULL OR (SELECT count(*) FROM cohort_grouping_members p
        WHERE p.grouping_id = gm.grouping_id AND p.profile_id IN (m.first_profile_id, m.second_profile_id)) = 2)
    LEFT JOIN cohort_groupings cg ON cg.id = gm.grouping_id
    WHERE m.group_id = ${groupId} AND (m.first_profile_id = ${profileId} OR m.second_profile_id = ${profileId})`) as unknown as Array<{ id: string; moment_id: string | null; at: string | Date | null; kind: ChanceKind }>;
  return new Map(rows.map((row) => [row.id, row.at === null ? null : { kind: row.kind, momentId: row.moment_id, at: new Date(row.at) }]));
}

/**
 * My one press after a meeting. Pressing the other one changes it, for as long
 * as nobody else has read anything from it.
 *
 * ONCE BOTH SAID YES, IT STANDS (review, 2026-12-29). Both read "you both want
 * to keep talking" then, so a later "not now" would have shown one of them that
 * the other took it back: a one-sided no, the thing the page promises never to
 * show. It is quietly not taken: the answer is accepted (a press kept on a
 * phone since the talk must land and be done), and what is read back is what is
 * true, that both said yes. It obliges nobody to anything; leaving the cohort
 * still takes it all away. The meeting's row is held for the length of the
 * press, so two presses at the same moment are read one after the other.
 */
export async function answerMeeting(db: Db, input: { groupId: string; meetingId: string; profileId: string; answer: MeetingAnswer }): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [meeting] = await tx.select({ id: cohortMeetings.id }).from(cohortMeetings).where(and(
      eq(cohortMeetings.id, input.meetingId), eq(cohortMeetings.groupId, input.groupId),
      or(eq(cohortMeetings.firstProfileId, input.profileId), eq(cohortMeetings.secondProfileId, input.profileId)),
    )).for('update');
    if (!meeting) return false;
    const said = await tx.select({ answer: cohortMeetingAnswers.answer }).from(cohortMeetingAnswers).where(eq(cohortMeetingAnswers.meetingId, meeting.id));
    if (said.length === 2 && said.every((one) => one.answer === 'keep_talking')) return true;
    await tx.insert(cohortMeetingAnswers).values({ meetingId: meeting.id, groupId: input.groupId, profileId: input.profileId, answer: input.answer })
      .onConflictDoUpdate({ target: [cohortMeetingAnswers.meetingId, cohortMeetingAnswers.profileId], set: { answer: input.answer, answeredAt: new Date() } });
    return true;
  });
}

/** Pairs who BOTH said keep talking: the only answers the pod former reads. */
export async function readMutualPairs(db: Db, groupId: string): Promise<Array<[string, string]>> {
  const rows = await db.execute(sql`
    SELECT m.first_profile_id, m.second_profile_id FROM cohort_meetings m
    WHERE m.group_id = ${groupId}
      AND (SELECT count(*) FROM cohort_meeting_answers a WHERE a.meeting_id = m.id AND a.answer = 'keep_talking') = 2
      AND NOT people_apart(m.first_profile_id, m.second_profile_id)`) as unknown as Array<{ first_profile_id: string; second_profile_id: string }>;
  return rows.map((row) => [row.first_profile_id, row.second_profile_id]);
}

/** Everything the organizer's totals are made of, by meetings and by the people in them. Never served: `readMeetingTotals` is. */
export async function countMeetings(db: Db, groupId: string) {
  const [row] = await db.execute(sql`
    WITH met AS (
      SELECT m.first_profile_id, m.second_profile_id,
        CASE WHEN (SELECT count(*) FROM cohort_meeting_answers a WHERE a.meeting_id = m.id AND a.answer = 'keep_talking') = 2 THEN 'mutual'
          WHEN EXISTS (SELECT 1 FROM cohort_meeting_answers a WHERE a.meeting_id = m.id) THEN 'answered' ELSE 'waiting' END AS part
      FROM cohort_meetings m WHERE m.group_id = ${groupId}
    ), who AS (SELECT part, p FROM met, LATERAL (VALUES (first_profile_id), (second_profile_id)) AS v(p))
    SELECT (SELECT count(*) FROM group_members gm WHERE gm.group_id = ${groupId} AND gm.role = 'member')::int AS students,
      (SELECT count(*) FROM met)::int AS suggested,
      (SELECT count(*) FROM met WHERE part <> 'waiting')::int AS answered,
      (SELECT count(*) FROM met WHERE part = 'mutual')::int AS mutual,
      (SELECT count(DISTINCT p) FROM who)::int AS people,
      (SELECT count(DISTINCT p) FROM who WHERE part <> 'waiting')::int AS "peopleAnswered",
      (SELECT count(DISTINCT p) FROM who WHERE part = 'waiting')::int AS "peopleWaiting",
      (SELECT count(DISTINCT p) FROM who WHERE part = 'mutual')::int AS "peopleMutual",
      (SELECT count(DISTINCT p) FROM who WHERE part = 'answered')::int AS "peopleNotMutual"`) as unknown as Array<Record<
      'students' | 'suggested' | 'answered' | 'mutual' | 'people' | 'peopleAnswered' | 'peopleWaiting' | 'peopleMutual' | 'peopleNotMutual', number>>;
  return row!;
}

/**
 * The organizer's totals, for outcome 2: suggested, answered by at least one
 * (the meeting happened), both said keep talking, and how many classmates
 * have had at least one suggestion. Totals only, never a person.
 *
 * AND NONE SMALL ENOUGH TO NAME ONE (review, 2026-12-29): "one meeting, not
 * answered" on a page that also lists six names is about somebody. The rule of
 * the outcomes report (`heldBack`), counted in people, not meetings: null when
 * fewer than five are behind a figure or left out of it, and when one figure
 * taken from another would leave fewer than five.
 */
export async function readMeetingTotals(db: Db, groupId: string) {
  const n = await countMeetings(db, groupId), people = heldBack(n.people, n.students);
  if (people === null) return { suggested: null, answered: null, mutual: null, people };
  return {
    suggested: n.suggested,
    ...allOrNone({ answered: n.answered }, n.peopleAnswered, n.peopleWaiting),
    ...allOrNone({ mutual: n.mutual }, n.peopleMutual, n.peopleNotMutual, n.peopleWaiting),
    people,
  };
}
