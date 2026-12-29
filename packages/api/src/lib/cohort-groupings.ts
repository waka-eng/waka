/**
 * THE WEEK'S TEAMS, BUSES AND TOURS (goal `the-week-comes-home`, Phase 9).
 *
 *   THE LIST     is the organizer's: which teams, buses and tours there are.
 *                No names in it, and nowhere to put one.
 *   WHO IS WHERE is each student's own word, picked from that list and changed
 *                whenever they like: at most one team and one bus, any number
 *                of tours. No classmate and no organizer is served what one
 *                student picked.
 *   THE TOTALS   how many picked each, for the organizer, to see whether the
 *                students found the list. Held to the small-number floor of
 *                every other total (`outcomes-report.ts`): these add up to the
 *                cohort, so a team of three hides every team's number.
 *
 * Read for two things: choosing who might meet (`meeting-round.ts`), and which of
 * several moments at one time a student's save was made in (`moment-clock.ts`).
 * The rows go when their student leaves or is erased.
 */
import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';

import { cohortGroupingMembers, cohortGroupings, groupMembers, groupMoments, groups, type CohortGroupingKind } from '../db/index.js';
import type { getDb } from './db.js';
import type { Mine } from './moment-clock.js';
import { heldBack, tooFew } from './outcomes-report.js';

type Db = ReturnType<typeof getDb>;

export interface GroupingInput { id?: string; kind: CohortGroupingKind; label: string }
export interface GroupingSeen { id: string; kind: CohortGroupingKind; label: string }

const KIND_ORDER: Record<CohortGroupingKind, number> = { team: 0, bus: 1, tour: 2 };
/** Team 2 before team 10, in either language. */
const inOrder = <T extends GroupingSeen>(rows: T[]): T[] => rows.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
  || a.label.localeCompare(b.label, 'ko', { numeric: true }) || (a.id < b.id ? -1 : 1));

/** The organizer's list, and which of it is mine. Never whose else. */
export async function listGroupings(db: Pick<Db, 'select'>, groupId: string, profileId: string): Promise<Array<GroupingSeen & { mine: boolean }>> {
  const rows = await db.select({ id: cohortGroupings.id, kind: cohortGroupings.kind, label: cohortGroupings.label, mine: isNotNull(cohortGroupingMembers.profileId).mapWith(Boolean) })
    .from(cohortGroupings).leftJoin(cohortGroupingMembers, and(eq(cohortGroupingMembers.groupingId, cohortGroupings.id), eq(cohortGroupingMembers.profileId, profileId)))
    .where(eq(cohortGroupings.groupId, groupId));
  return inOrder(rows);
}

/** For a schedule read with somebody in mind: is this team's, bus's or tour's moment theirs (`moment-clock.ts`)? */
export async function whoseMoments(db: Pick<Db, 'select'>, groupId: string, profileId: string): Promise<(groupingId: string) => Mine> {
  const every = await listGroupings(db, groupId, profileId), said = new Set(every.filter((one) => one.mine && one.kind !== 'tour').map((one) => one.kind));
  const known = new Map(every.map((one) => [one.id, one.mine || (said.has(one.kind) ? false : null)]));
  return (groupingId) => known.get(groupingId) ?? null;
}

/**
 * Replace the list: one with an id keeps its students and may be renamed, one
 * without is new, one left out goes and takes what students picked of it. One
 * that a moment on the schedule belongs to is not removed, or that moment
 * would silently become everybody's; and none turns from a team into a bus.
 */
export async function replaceGroupings(db: Db, groupId: string, asked: readonly GroupingInput[]): Promise<{ ok: true } | { ok: false; reason: 'unknown_grouping' | 'grouping_has_moments'; ids: string[] }> {
  return db.transaction(async (tx) => {
    /* the same hold a round of meetings takes (`suggestMeetings`): neither reads the other half done */
    await tx.select({ id: groups.id }).from(groups).where(eq(groups.id, groupId)).for('update');
    const known = new Map((await tx.select({ id: cohortGroupings.id, kind: cohortGroupings.kind }).from(cohortGroupings).where(eq(cohortGroupings.groupId, groupId))).map((row) => [row.id, row.kind]));
    const unknown = asked.filter((one) => one.id && known.get(one.id) !== one.kind).map((one) => one.id!);
    if (unknown.length) return { ok: false as const, reason: 'unknown_grouping' as const, ids: unknown };
    const kept = new Set(asked.flatMap((one) => one.id ?? [])), dropped = [...known.keys()].filter((id) => !kept.has(id));
    if (dropped.length) {
      const here = and(eq(groupMoments.groupId, groupId), inArray(groupMoments.groupingId, dropped));
      const held = await tx.selectDistinct({ id: groupMoments.groupingId }).from(groupMoments).where(and(here, isNull(groupMoments.removedAt)));
      if (held.length) return { ok: false as const, reason: 'grouping_has_moments' as const, ids: held.map((row) => row.id!) };
      await tx.update(groupMoments).set({ groupingId: null }).where(here);
      await tx.delete(cohortGroupings).where(and(eq(cohortGroupings.groupId, groupId), inArray(cohortGroupings.id, dropped)));
    }
    for (const { id, kind, label } of asked) {
      if (id) await tx.update(cohortGroupings).set({ label }).where(and(eq(cohortGroupings.groupId, groupId), eq(cohortGroupings.id, id)));
      else await tx.insert(cohortGroupings).values({ groupId, kind, label });
    }
    return { ok: true as const };
  });
}

/** What I am in, all of it at once: what is not named here is taken back. */
export async function setOwnGroupings(db: Db, input: { groupId: string; profileId: string; groupingIds: readonly string[] }): Promise<'ok' | 'unknown_grouping' | 'one_of_a_kind'> {
  const asked = [...new Set(input.groupingIds)];
  return db.transaction(async (tx) => {
    /* my seat is held, so two presses are read one after the other, and one landing after I left writes nothing */
    const [seat] = await tx.select({ id: groupMembers.id }).from(groupMembers).where(and(eq(groupMembers.groupId, input.groupId), eq(groupMembers.profileId, input.profileId))).for('update');
    if (!seat) return 'unknown_grouping';
    const picked = asked.length ? await tx.select({ id: cohortGroupings.id, kind: cohortGroupings.kind }).from(cohortGroupings)
      .where(and(eq(cohortGroupings.groupId, input.groupId), inArray(cohortGroupings.id, asked))).for('share') : [];
    if (picked.length !== asked.length) return 'unknown_grouping';
    if ((['team', 'bus'] as const).some((kind) => picked.filter((one) => one.kind === kind).length > 1)) return 'one_of_a_kind';
    await tx.delete(cohortGroupingMembers).where(and(eq(cohortGroupingMembers.groupId, input.groupId), eq(cohortGroupingMembers.profileId, input.profileId)));
    if (picked.length) await tx.insert(cohortGroupingMembers).values(picked.map(({ id, kind }) => ({ groupId: input.groupId, profileId: input.profileId, groupingId: id, kind })));
    return 'ok';
  });
}

/** How many students picked each, for the organizer: the numbers of one kind together or not at all. */
export async function readGroupingTotals(db: Db, groupId: string): Promise<Array<GroupingSeen & { people: number | null }>> {
  const rows = await db.execute(sql`
    WITH students AS (SELECT profile_id FROM group_members WHERE group_id = ${groupId} AND role = 'member'),
    picked AS (SELECT cg.grouping_id, cg.kind, cg.profile_id FROM cohort_grouping_members cg JOIN students s ON s.profile_id = cg.profile_id WHERE cg.group_id = ${groupId})
    SELECT g.id, g.kind, g.label, (SELECT count(*) FROM picked p WHERE p.grouping_id = g.id)::int AS people,
      (SELECT count(*) FROM students)::int AS students,
      (SELECT count(*) FROM students s WHERE NOT EXISTS (SELECT 1 FROM picked p WHERE p.kind = g.kind AND p.profile_id = s.profile_id))::int AS silent
    FROM cohort_groupings g WHERE g.group_id = ${groupId}`) as unknown as Array<GroupingSeen & { people: number; students: number; silent: number }>;
  const hidden = new Set(rows.filter((row) => tooFew(row.silent) || heldBack(row.people, row.students) === null).map((row) => row.kind));
  return inOrder(rows.map(({ id, kind, label, people }) => ({ id, kind, label, people: hidden.has(kind) ? null : people })));
}
