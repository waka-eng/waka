/**
 * MEETINGS DURING THE WEEK (goal `the-week-comes-home`, Phase 9; ruling 2).
 *
 *   SUGGEST  The organizer asks for a round (the world moves only when a
 *            person moves it). Each classmate with saves in the cohort gets
 *            at most one new suggestion a round, never someone suggested
 *            before: pairs are taken strongest first by what they share that
 *            the cohort does not (`readCohortAffinity`), so each round is a
 *            different classmate and nobody is everyone's. Names only, from
 *            cohort-visible saves.
 *   ANSWER   After they meet, each presses one thing: keep talking, or not
 *            now. PRIVATE TO THEM.
 *   MUTUAL   Only the fact that BOTH said keep talking ever leaves the
 *            database (`count(*) ... = 2`, computed in SQL). A one-sided yes
 *            and a not now look exactly like no answer at all, to the other
 *            person and to the organizer, who sees only totals. A mutual
 *            keep talking feeds the pod former; a not now feeds nothing, so
 *            it cannot show through who ends up in a pod.
 */
import { createHash } from 'node:crypto';
import { and, eq, or, sql } from 'drizzle-orm';

import { cohortMeetingAnswers, cohortMeetings, type MeetingAnswer } from '../db/index.js';
import { readCohortAffinity } from './cohort-affinity.js';
import type { getDb } from './db.js';
import { hueOf } from './who-else.js';

type Db = ReturnType<typeof getDb>;

/** Below this pull two people share nothing rare enough to be worth a meeting. */
export const MEETING_MIN_PULL = 0.3;

const draw = (round: string, id: string) => parseInt(createHash('sha256').update(`${round}:${id}`).digest('hex').slice(0, 8), 16);

async function holdCohort(tx: Db, groupId: string): Promise<void> {
  await tx.execute(sql`SELECT 1 FROM groups WHERE id = ${groupId} FOR UPDATE`);
}

/** One round of suggestions. Returns how many were made. */
export async function suggestMeetings(db: Db, groupId: string): Promise<{ suggested: number }> {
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
    const met = new Set(before.map((row) => `${row.first}:${row.second}`));
    const count = new Map<string, number>();
    for (const row of before) for (const id of [row.first, row.second]) count.set(id, (count.get(id) ?? 0) + 1);
    const affinity = await readCohortAffinity(tx, groupId, people);

    /* Strongest pairs first; a person already matched this round waits for
       the next. Among equal pulls, whoever has had fewer suggestions first,
       then a draw, so nobody is left out by the alphabet or the clock. */
    const round = `${groupId}:${before.length}`;
    const candidates: Array<{ first: string; second: string; pull: number; fewest: number; draw: number }> = [];
    for (let i = 0; i < people.length; i += 1) {
      for (let j = i + 1; j < people.length; j += 1) {
        const first = people[i]!; const second = people[j]!;
        if (met.has(`${first}:${second}`)) continue;
        const pull = affinity.between(first, second);
        if (pull < MEETING_MIN_PULL) continue;
        candidates.push({ first, second, pull, fewest: (count.get(first) ?? 0) + (count.get(second) ?? 0), draw: draw(round, `${first}:${second}`) });
      }
    }
    candidates.sort((a, b) => b.pull - a.pull || a.fewest - b.fewest || a.draw - b.draw);
    const taken = new Set<string>();
    const pairs: Array<[string, string]> = [];
    for (const pair of candidates) {
      if (taken.has(pair.first) || taken.has(pair.second)) continue;
      taken.add(pair.first); taken.add(pair.second);
      pairs.push([pair.first, pair.second]);
    }
    if (pairs.length) {
      await tx.insert(cohortMeetings).values(pairs.map(([first, second]) => ({ groupId, firstProfileId: first, secondProfileId: second })))
        .onConflictDoNothing();
    }
    return { suggested: pairs.length };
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

/** My meetings, newest first: who, when, my own answer, and whether we both said keep talking. */
export async function readMyMeetings(db: Db, groupId: string, profileId: string): Promise<MyMeeting[]> {
  const rows = await db.execute(sql`
    SELECT m.id, m.suggested_at, other.id AS other_id, other.name AS other_name,
      (SELECT a.answer FROM cohort_meeting_answers a WHERE a.meeting_id = m.id AND a.profile_id = ${profileId}) AS mine,
      (SELECT count(*) FROM cohort_meeting_answers a WHERE a.meeting_id = m.id AND a.answer = 'keep_talking') = 2 AS both
    FROM cohort_meetings m
    JOIN profiles other ON other.id = CASE WHEN m.first_profile_id = ${profileId} THEN m.second_profile_id ELSE m.first_profile_id END
    WHERE m.group_id = ${groupId} AND (m.first_profile_id = ${profileId} OR m.second_profile_id = ${profileId})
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
      AND (SELECT count(*) FROM cohort_meeting_answers a WHERE a.meeting_id = m.id AND a.answer = 'keep_talking') = 2`) as unknown as Array<{ first_profile_id: string; second_profile_id: string }>;
  return rows.map((row) => [row.first_profile_id, row.second_profile_id]);
}

/**
 * The organizer's totals, for outcome 2: suggested, answered by at least one
 * (the meeting happened), both said keep talking, and how many classmates
 * have had at least one suggestion. Totals only, never a person.
 */
export async function readMeetingTotals(db: Db, groupId: string) {
  const [row] = await db.execute(sql`
    SELECT
      (SELECT count(*) FROM cohort_meetings m WHERE m.group_id = ${groupId})::int AS suggested,
      (SELECT count(*) FROM cohort_meetings m WHERE m.group_id = ${groupId}
        AND EXISTS (SELECT 1 FROM cohort_meeting_answers a WHERE a.meeting_id = m.id))::int AS answered,
      (SELECT count(*) FROM cohort_meetings m WHERE m.group_id = ${groupId}
        AND (SELECT count(*) FROM cohort_meeting_answers a WHERE a.meeting_id = m.id AND a.answer = 'keep_talking') = 2)::int AS mutual,
      (SELECT count(DISTINCT p) FROM cohort_meetings m, LATERAL (VALUES (m.first_profile_id), (m.second_profile_id)) AS v(p)
        WHERE m.group_id = ${groupId})::int AS people`) as unknown as Array<{ suggested: number; answered: number; mutual: number; people: number }>;
  return { suggested: row?.suggested ?? 0, answered: row?.answered ?? 0, mutual: row?.mutual ?? 0, people: row?.people ?? 0 };
}
