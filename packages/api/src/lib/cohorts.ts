/**
 * Cohorts: a program's students joined by one link (goal
 * `the-week-comes-home`, task group C). The data side of `routes/cohorts.ts`.
 *
 * Restored in spirit from the room doors removed in `f69e8565` (read from its
 * parent): the join-code alphabet, the membership ledger, "humans only" and
 * "a non-member gets 404". Nothing of the room engine comes back: no minds,
 * no derivation into a group, no proposals, no wall.
 *
 * WHAT CROSSES. Only a save its owner put in the cohort, one at a time, as a
 * `group_inspirations` row. {@link readCohortField} selects from that table
 * (`cohort-shown.ts`) and nowhere else; a private save cannot be in its result because the query
 * never reaches a save without a row.
 *
 * Everything here sits behind {@link cohortsAvailable}. With `WAKA_COHORTS`
 * unset the routes answer "not available" before calling any of it.
 */
import { randomBytes } from 'node:crypto';

import { and, asc, desc, eq, exists, inArray, isNull, ne, or, sql } from 'drizzle-orm';

import {
  broadcastLists,
  cohortGroupings,
  groupConsents,
  groupInspirations,
  groupMembers,
  groupMembershipEvents,
  groupMoments,
  groups,
  inspirations,
  notes,
  talkRecordings,
  type GroupMemberRole,
} from '../db/index.js';
import type { getDb } from './db.js';
import { whoseMoments } from './cohort-groupings.js';
import { COHORT_NOTICE_VERSION, cohortNotice } from './cohort-notice.js';
import { recordPutIn, recordTakenOut } from './cohort-sharing-record.js';
import { shownInCohort, shownMark, type ShownSave } from './cohort-shown.js';
import { takeBackWhatWasSaid } from './broadcast-lists.js';
import { leavePods } from './pods.js';
import type { SupportedLocale } from './locales.js';
import { forgetAlike } from './who-else.js';

type Db = ReturnType<typeof getDb>;

/** The feature flag, read exactly as `introductionsAvailable` reads its own. */
export function cohortsAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return env.WAKA_COHORTS === '1';
}

/**
 * Who may create a cohort: an allow-list of account emails in
 * `WAKA_COHORT_ORGANIZERS` (comma separated). Empty means nobody.
 */
export function mayOrganizeCohorts(email: string, env: Record<string, string | undefined> = process.env): boolean {
  const allowed = (env.WAKA_COHORT_ORGANIZERS ?? '').split(',').map((entry) => entry.trim().toLowerCase()).filter(Boolean);
  return allowed.includes(email.trim().toLowerCase());
}

/** No ambiguous 0/O/1/I: the code is read aloud and typed by hand. */
const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const JOIN_CODE_LENGTH = 8;
export const COHORT_FIELD_LIMIT = 400;

function joinCode(): string {
  const bytes = randomBytes(JOIN_CODE_LENGTH);
  let code = '';
  for (let i = 0; i < JOIN_CODE_LENGTH; i += 1) code += JOIN_CODE_ALPHABET[bytes[i]! % JOIN_CODE_ALPHABET.length];
  return code;
}

export interface CohortMembership { groupId: string; profileId: string; role: GroupMemberRole }

/** The caller's seat in a cohort, or null: a room or a pod is not a cohort. */
export async function loadCohortMembership(db: Db, groupId: string, profileId: string): Promise<CohortMembership | null> {
  const [row] = await db.select({ role: groupMembers.role }).from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.profileId, profileId), eq(groups.kind, 'cohort')))
    .limit(1);
  return row ? { groupId, profileId, role: row.role } : null;
}

export async function createCohort(db: Db, input: { name: string; timezone: string; ownerProfileId: string }) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = joinCode();
    const created = await db.transaction(async (tx) => {
      const [group] = await tx.insert(groups).values({ name: input.name, joinCode: code, createdByProfileId: input.ownerProfileId, kind: 'cohort', timezone: input.timezone })
        .onConflictDoNothing().returning({ id: groups.id, name: groups.name, joinCode: groups.joinCode, timezone: groups.timezone, createdAt: groups.createdAt });
      if (!group) return null;
      await tx.insert(groupMembers).values({ groupId: group.id, profileId: input.ownerProfileId, role: 'owner' });
      await tx.insert(groupMembershipEvents).values({ groupId: group.id, profileId: input.ownerProfileId, kind: 'joined' });
      return group;
    });
    if (created) return created;
  }
  throw new Error('Could not allocate a join code');
}

/** What anyone holding the link may read, signed out too: the name and the notice. A closed link says neither. */
export async function readJoinPreview(db: Db, code: string, locale: SupportedLocale) {
  const [group] = await db.select({ name: groups.name }).from(groups)
    .where(and(eq(groups.joinCode, code.trim().toUpperCase()), eq(groups.kind, 'cohort'), isNull(groups.joinClosedAt))).limit(1);
  return group ? { name: group.name, notice: cohortNotice(locale) } : null;
}

/** Close a program's link, or open the same one again. Nobody already in is touched. */
export async function setJoinLink(db: Db, groupId: string, open: boolean): Promise<{ joinOpen: boolean } | null> {
  /* closing a closed one keeps the time it was first closed */
  const [row] = await db.update(groups).set({ joinClosedAt: open ? null : sql`coalesce(${groups.joinClosedAt}, now())`, updatedAt: new Date() })
    .where(and(eq(groups.id, groupId), eq(groups.kind, 'cohort'))).returning({ closedAt: groups.joinClosedAt });
  return row ? { joinOpen: row.closedAt === null } : null;
}

export type JoinCohortResult =
  | { ok: true; groupId: string; name: string; alreadyMember: boolean }
  | { ok: false; reason: 'not_found' | 'stale_notice' };

/** Join with an explicit yes to the current notice; the yes is stored with its version.
    A member seated directly by an admin without prior consent can still accept the notice later,
    and through a closed link too: closing stops new people, and they are not new. */
export async function joinCohort(db: Db, input: { code: string; profileId: string; noticeVersion: string; locale: SupportedLocale }): Promise<JoinCohortResult> {
  if (input.noticeVersion !== COHORT_NOTICE_VERSION) return { ok: false, reason: 'stale_notice' };
  return db.transaction(async (tx) => {
    /* held while they are seated, so nobody gets in after the closing was said to be done */
    const [group] = await tx.select({ id: groups.id, name: groups.name, closedAt: groups.joinClosedAt }).from(groups)
      .where(and(eq(groups.joinCode, input.code.trim().toUpperCase()), eq(groups.kind, 'cohort'))).limit(1).for('share');
    if (!group) return { ok: false as const, reason: 'not_found' as const };
    if (group.closedAt) {
      const [seat] = await tx.select({ id: groupMembers.id }).from(groupMembers)
        .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.profileId, input.profileId))).limit(1);
      if (!seat) return { ok: false as const, reason: 'not_found' as const };
    }
    const seated = await tx.insert(groupMembers).values({ groupId: group.id, profileId: input.profileId, role: 'member' })
      .onConflictDoNothing().returning({ id: groupMembers.id });
    if (seated.length) {
      await tx.insert(groupMembershipEvents).values({ groupId: group.id, profileId: input.profileId, kind: 'joined' });
      await tx.insert(groupConsents).values({ groupId: group.id, profileId: input.profileId, noticeVersion: input.noticeVersion, locale: input.locale });
      return { ok: true as const, groupId: group.id, name: group.name, alreadyMember: false };
    }
    const [existing] = await tx.select({ role: groupMembers.role }).from(groupMembers)
      .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.profileId, input.profileId))).limit(1);
    if (existing && existing.role !== 'owner') {
      const [activeConsent] = await tx.select({ id: groupConsents.id }).from(groupConsents)
        .where(and(
          eq(groupConsents.groupId, group.id),
          eq(groupConsents.profileId, input.profileId),
          eq(groupConsents.noticeVersion, input.noticeVersion),
          isNull(groupConsents.withdrawnAt),
        )).limit(1);
      if (!activeConsent) {
        await tx.insert(groupConsents).values({ groupId: group.id, profileId: input.profileId, noticeVersion: input.noticeVersion, locale: input.locale });
        return { ok: true as const, groupId: group.id, name: group.name, alreadyMember: false };
      }
    }
    return { ok: true as const, groupId: group.id, name: group.name, alreadyMember: true };
  });
}

/** Leave: the seat goes, and with it (by cascade) every save of theirs in the cohort. */
export async function leaveCohort(db: Db, groupId: string, profileId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.insert(groupMembershipEvents).values({ groupId, profileId, kind: 'left' });
    /* each save that leaves with them is written down as having left, before the yes is withdrawn */
    const out = await tx.delete(groupInspirations).where(and(eq(groupInspirations.groupId, groupId), eq(groupInspirations.profileId, profileId)))
      .returning({ groupId: groupInspirations.groupId, profileId: groupInspirations.profileId, inspirationId: groupInspirations.inspirationId });
    await recordTakenOut(tx, out, 'left');
    await tx.update(groupConsents).set({ withdrawnAt: new Date() })
      .where(and(eq(groupConsents.groupId, groupId), eq(groupConsents.profileId, profileId), isNull(groupConsents.withdrawnAt)));
    await tx.delete(groupMembers).where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.profileId, profileId)));
    /* Leaving the cohort leaves its pods too (task F4). */
    await leavePods(tx as unknown as Db, groupId, profileId);
    await forgetAlike(tx, [profileId]);
  });
}

/**
 * The organizer's roster (task G1): who joined and said yes, by name, with
 * none of their words; and counts for the goal's gates.
 */
export async function readCohortRoster(db: Db, groupId: string) {
  const people = await db.execute(sql`
    SELECT gm.profile_id, p.name, gm.role, gm.created_at AS joined_at,
      c.notice_version, c.locale, c.accepted_at,
      (o.profile_id IS NOT NULL) AS pod_yes,
      EXISTS (SELECT 1 FROM group_members pm JOIN groups pg ON pg.id = pm.group_id
              WHERE pg.parent_group_id = gm.group_id AND pg.kind = 'pod' AND pm.profile_id = gm.profile_id) AS in_pod
    FROM group_members gm
    JOIN profiles p ON p.id = gm.profile_id
    LEFT JOIN LATERAL (SELECT notice_version, locale, accepted_at FROM group_consents gc
      WHERE gc.group_id = gm.group_id AND gc.profile_id = gm.profile_id AND gc.withdrawn_at IS NULL
      ORDER BY gc.accepted_at DESC LIMIT 1) c ON true
    LEFT JOIN pod_opt_ins o ON o.group_id = gm.group_id AND o.profile_id = gm.profile_id
    WHERE gm.group_id = ${groupId}
    ORDER BY gm.created_at, gm.profile_id`) as unknown as Array<{ profile_id: string; name: string | null; role: string; joined_at: string | Date;
      notice_version: string | null; locale: string | null; accepted_at: string | Date | null; pod_yes: boolean; in_pod: boolean }>;
  const [field] = await db.execute(sql`SELECT count(*)::int AS saves, count(DISTINCT gi.profile_id)::int AS savers
    FROM group_inspirations gi JOIN group_members gm ON gm.group_id = gi.group_id AND gm.profile_id = gi.profile_id AND gm.role <> 'owner'
    WHERE gi.group_id = ${groupId}`) as unknown as Array<{ saves: number; savers: number }>;
  const [group] = await db.select({ joinCode: groups.joinCode, joinClosedAt: groups.joinClosedAt, name: groups.name, timezone: groups.timezone }).from(groups).where(eq(groups.id, groupId));
  const iso = (value: string | Date | null) => (value === null ? null : new Date(value).toISOString());
  const students = people.filter((row) => row.role !== 'owner');
  return {
    /** The organizer's own: the link students join by. */
    joinCode: group?.joinCode ?? null,
    joinOpen: !group?.joinClosedAt,
    name: group?.name ?? '',
    timezone: group?.timezone ?? null,
    people: people.map((row) => ({ profileId: row.profile_id, name: row.name ?? '', organizer: row.role === 'owner', joinedAt: iso(row.joined_at),
      consent: row.notice_version ? { version: row.notice_version, locale: row.locale, acceptedAt: iso(row.accepted_at) } : null,
      podYes: row.pod_yes, inPod: row.in_pod })),
    counts: {
      students: students.length,
      consented: students.filter((row) => row.notice_version === COHORT_NOTICE_VERSION).length,
      podYes: students.filter((row) => row.pod_yes).length,
      inPods: students.filter((row) => row.in_pod).length,
      cohortSaves: field?.saves ?? 0,
      studentsWhoPlaced: field?.savers ?? 0,
    },
  };
}

/** `groupingId`: whose moment it is, when it is one tour's, one bus's or one
    team's. Left out, what the moment had stays; null makes it everybody's. */
export interface MomentInput { id?: string; title: string; speaker?: string | null; startsAt: string; endsAt: string; groupingId?: string | null }

/**
 * The schedule. `forProfile`: and, for them alone, a talk that was taken off
 * it in which they have something written, so their note still opens where it
 * always stood (2026-12-29: it was kept in the database and reachable from
 * nowhere). Nobody else is told: not the organizer, who took it off. `mine` is
 * on a team's, a bus's or a tour's moment, and is the reader's own word only.
 */
export async function listMoments(db: Db, groupId: string, forProfile?: string) {
  const standing = isNull(groupMoments.removedAt);
  const rows = await db.select({ removedAt: groupMoments.removedAt, id: groupMoments.id, title: groupMoments.title, speaker: groupMoments.speaker, startsAt: groupMoments.startsAt, endsAt: groupMoments.endsAt, groupingId: groupMoments.groupingId, recording: sql<boolean>`${groupMoments.transcriptStatus} = 'done'` })
    .from(groupMoments).where(and(eq(groupMoments.groupId, groupId), !forProfile ? standing : or(standing, exists(db.select({ id: notes.id }).from(notes)
      .where(and(eq(notes.groupMomentId, groupMoments.id), eq(notes.profileId, forProfile), ne(notes.text, ''))))))).orderBy(asc(groupMoments.startsAt), asc(groupMoments.id));
  const mine = forProfile && rows.some((row) => row.groupingId) ? await whoseMoments(db, groupId, forProfile) : null;
  return rows.map(({ removedAt, groupingId, ...row }) => ({ ...row, ...(groupingId ? { groupingId, ...(mine ? { mine: mine(groupingId) } : {}) } : {}), ...(removedAt ? { removed: true as const } : {}), startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString() }));
}

/**
 * Replace the schedule: rows with an id are updated, rows without are added,
 * and a moment left out is removed, unless saves sit under it. Then nothing
 * changes and the ids that hold saves are returned, so no student's save
 * silently loses its moment.
 *
 * A PRIVATE NOTE IS NOT A REASON TO REFUSE, AND NOT LOST EITHER (2026-12-29).
 * Refusing would tell the organizer that somebody wrote something in a talk
 * nobody made anything public in. So the talk leaves the schedule and its row
 * stays, always, whether or not anybody wrote: nothing here asks.
 */
export async function replaceMoments(db: Db, groupId: string, asked: MomentInput[]): Promise<{ ok: true } | { ok: false; reason: 'unknown_moment' | 'moment_has_saves' | 'unknown_grouping'; ids: string[] }> {
  return db.transaction(async (tx) => {
    const every = await tx.select({ id: groupMoments.id, removedAt: groupMoments.removedAt }).from(groupMoments).where(eq(groupMoments.groupId, groupId)).for('update');
    const existing = every.filter((row) => !row.removedAt), off = new Set(every.filter((row) => row.removedAt).map((row) => row.id));
    /* a schedule read before the talk came off it, or its organizer's own note in one: it stays off */
    const moments = asked.filter((m) => !m.id || !off.has(m.id));
    const known = new Set(existing.map((row) => row.id));
    const unknown = moments.filter((m) => m.id && !known.has(m.id)).map((m) => m.id!);
    if (unknown.length) return { ok: false as const, reason: 'unknown_moment' as const, ids: unknown };
    const named = [...new Set(moments.flatMap((m) => m.groupingId ?? []))];
    const standing = new Set(named.length ? (await tx.select({ id: cohortGroupings.id }).from(cohortGroupings)
      .where(and(eq(cohortGroupings.groupId, groupId), inArray(cohortGroupings.id, named))).for('share')).map((row) => row.id) : []);
    const nowhere = named.filter((id) => !standing.has(id));
    if (nowhere.length) return { ok: false as const, reason: 'unknown_grouping' as const, ids: nowhere };
    const kept = new Set(moments.filter((m) => m.id).map((m) => m.id!));
    const dropped = [...known].filter((id) => !kept.has(id));
    if (dropped.length) {
      const held = await tx.selectDistinct({ id: groupInspirations.groupMomentId }).from(groupInspirations)
        .where(and(eq(groupInspirations.groupId, groupId), inArray(groupInspirations.groupMomentId, dropped)));
      if (held.length) return { ok: false as const, reason: 'moment_has_saves' as const, ids: held.map((row) => row.id!) };
      /* its recording goes, as it went with the row, with every line chosen from it, as when a speaker takes
         them back; any shared list linked to it detaches cleanly */
      await tx.delete(talkRecordings).where(and(eq(talkRecordings.groupId, groupId), inArray(talkRecordings.groupMomentId, dropped)));
      for (const momentId of dropped) await takeBackWhatWasSaid(tx, { groupId, momentId });
      await tx.update(broadcastLists).set({ groupMomentId: null, updatedAt: new Date() })
        .where(and(eq(broadcastLists.groupId, groupId), inArray(broadcastLists.groupMomentId, dropped)));
      await tx.update(groupMoments).set({ removedAt: new Date(), transcriptStatus: 'none', updatedAt: new Date() })
        .where(and(eq(groupMoments.groupId, groupId), inArray(groupMoments.id, dropped)));
    }
    for (const m of moments) {
      const values = { title: m.title, speaker: m.speaker ?? null, startsAt: new Date(m.startsAt), endsAt: new Date(m.endsAt), updatedAt: new Date(), ...(m.groupingId === undefined ? {} : { groupingId: m.groupingId }) };
      if (m.id) await tx.update(groupMoments).set(values).where(and(eq(groupMoments.groupId, groupId), eq(groupMoments.id, m.id)));
      else await tx.insert(groupMoments).values({ groupId, ...values });
    }
    return { ok: true as const };
  });
}

/**
 * Put one of the caller's own saves in a cohort they belong to, optionally
 * under one of its moments. The three composite foreign keys refuse anything
 * else; this checks first only to answer 404 rather than 500.
 *
 * A TALK TAKEN OFF THE SCHEDULE IS NOT A REASON TO DROP A PRESS (2026-12-29).
 * The phone pressed while it stood and could send only later: the save goes in
 * under no talk. Another cohort's talk is still refused.
 */
export async function placeInCohort(db: Db, input: { profileId: string; inspirationId: string; groupId: string; momentId?: string | null }): Promise<'ok' | 'not_found'> {
  const [own] = await db.select({ id: inspirations.id }).from(inspirations)
    .where(and(eq(inspirations.id, input.inspirationId), eq(inspirations.profileId, input.profileId))).limit(1);
  if (!own) return 'not_found';
  /* The placement and its line in the record are one act (`cohort-sharing-record.ts`).
     A save already in the cohort only moves under another talk: that is not a second putting-in. */
  return db.transaction(async (tx) => {
    /* held until this is done, so the talk cannot come off the schedule under it */
    const [moment] = !input.momentId ? [] : await tx.select({ groupId: groupMoments.groupId, removedAt: groupMoments.removedAt }).from(groupMoments)
      .where(eq(groupMoments.id, input.momentId)).for('share');
    if (moment && moment.groupId !== input.groupId) return 'not_found';
    const momentId = moment && !moment.removedAt ? input.momentId! : null, talkGone = Boolean(input.momentId) && !momentId;
    const placed = await tx.insert(groupInspirations).values({ groupId: input.groupId, inspirationId: input.inspirationId, profileId: input.profileId, groupMomentId: momentId })
      .onConflictDoNothing().returning({ inspirationId: groupInspirations.inspirationId });
    if (placed.length) await recordPutIn(tx, { groupId: input.groupId, profileId: input.profileId, inspirationId: input.inspirationId });
    /* already in: it moves under the talk that was asked for, never out of the one it has for one that is gone */
    else if (!talkGone) await tx.update(groupInspirations).set({ groupMomentId: momentId })
      .where(and(eq(groupInspirations.groupId, input.groupId), eq(groupInspirations.inspirationId, input.inspirationId), eq(groupInspirations.profileId, input.profileId)));
    return 'ok';
  });
}

/** Whether one of the person's own saves is in this cohort, and under which
    talk. Their row or nothing: it says nothing about anyone else's save. */
export async function readOwnPlacement(db: Pick<Db, 'select'>, input: { profileId: string; inspirationId: string; groupId: string }): Promise<{ inCohort: boolean; momentId: string | null } | null> {
  const [own] = await db.select({ placed: groupInspirations.inspirationId, momentId: groupInspirations.groupMomentId }).from(inspirations)
    .leftJoin(groupInspirations, and(eq(groupInspirations.inspirationId, inspirations.id), eq(groupInspirations.profileId, inspirations.profileId), eq(groupInspirations.groupId, input.groupId)))
    .where(and(eq(inspirations.id, input.inspirationId), eq(inspirations.profileId, input.profileId))).limit(1);
  return own ? { inCohort: own.placed !== null, momentId: own.momentId } : null;
}

export async function takeOutOfCohort(db: Db, input: { profileId: string; inspirationId: string; groupId: string }): Promise<void> {
  await db.transaction(async (tx) => {
    const out = await tx.delete(groupInspirations).where(and(eq(groupInspirations.groupId, input.groupId),
      eq(groupInspirations.inspirationId, input.inspirationId), eq(groupInspirations.profileId, input.profileId)))
      .returning({ groupId: groupInspirations.groupId, profileId: groupInspirations.profileId, inspirationId: groupInspirations.inspirationId });
    await recordTakenOut(tx, out, 'chosen');
  });
}

export interface CohortFieldSave {
  inspirationId: string;
  text: string | null;
  /** What it is, when it is not only words. Only that: what a photo shows, a voice note says or a link leads to is not in the field. */
  kind: ShownSave['kind'];
  saver: { profileId: string; name: string };
  momentId: string | null;
  savedAt: string;
  mine: boolean;
}

/**
 * The cohort's visible saves, newest first, optionally under one moment.
 * What of each is shown is decided in `cohort-shown.ts`, for this and for
 * whatever writes for the cohort.
 *
 * `first` is what a page shows until they press "more": every one of the
 * viewer's own, and that many of the others'. What a page does not show is not
 * sent to it, and so is not a read of the person whose it is.
 */
export async function readCohortField(db: Db, input: { groupId: string; viewerProfileId: string; momentId?: string; first?: number }): Promise<CohortFieldSave[]> {
  const rows = await shownInCohort(db, { groupId: input.groupId, momentId: input.momentId, limit: COHORT_FIELD_LIMIT,
    ...(input.first === undefined ? {} : { before: { viewerProfileId: input.viewerProfileId, first: input.first + 1 } }) });
  return rows.map((row) => ({
    inspirationId: row.inspirationId,
    text: row.text,
    kind: row.kind,
    saver: { profileId: row.profileId, name: row.name },
    momentId: row.momentId,
    savedAt: row.savedAt.toISOString(),
    mine: row.profileId === input.viewerProfileId,
  }));
}

/** One more than was asked for was read, to know whether there is more; it is not sent. */
export function firstOf(saves: CohortFieldSave[], first: number | undefined): { saves: CohortFieldSave[]; more: boolean } {
  if (first === undefined) return { saves, more: false };
  const others = saves.filter((save) => !save.mine);
  const sent = new Set(others.slice(0, first));
  return { saves: saves.filter((save) => save.mine || sent.has(save)), more: others.length > first };
}

/** Whether anything in the field has changed, asked of the database without bringing the field out of it. */
export async function fieldStands(db: Db, input: { groupId: string; momentId?: string }): Promise<string> {
  return shownMark(db, { groupId: input.groupId, momentId: input.momentId, limit: COHORT_FIELD_LIMIT });
}

/** The cohorts the caller belongs to, for the client to find its own. With a
    join code, only the one that link opens, and only if the caller is in it:
    a link opened again says "already in", not the notice a second time (unless
    the member was placed directly by an admin and has not accepted the notice yet). */
export async function listCohortsFor(db: Db, profileId: string, code?: string) {
  return db.select({
    id: groups.id,
    name: groups.name,
    timezone: groups.timezone,
    role: groupMembers.role,
    consented: sql<boolean>`${groupMembers.role} = 'owner' OR EXISTS (
      SELECT 1 FROM group_consents gc
      WHERE gc.group_id = ${groups.id}
        AND gc.profile_id = ${groupMembers.profileId}
        AND gc.withdrawn_at IS NULL
    )`,
  })
    .from(groupMembers).innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.profileId, profileId), eq(groups.kind, 'cohort'), code === undefined ? undefined : eq(groups.joinCode, code.trim().toUpperCase())))
    .orderBy(asc(groups.createdAt));
}

export interface AdminCohortSummary {
  id: string;
  name: string;
  timezone: string;
  joinCode: string;
  /** Whether the link still lets new people in. */
  joinOpen: boolean;
  /** Number of non-owner members in this cohort. Never names or ids anyone. */
  people: number;
  /** Whether the calling admin holds any seat in this cohort (decides if Open list works). */
  seated: boolean;
  /** Whether the calling admin holds the `owner` seat in this cohort (decides if Manage program works). */
  runs: boolean;
  createdAt: string;
  /** Lists written for it and not shared yet. */
  drafts: number;
  /** `shared`: a list from this talk has been shared. */
  talks: Array<{ id: string; title: string; speaker: string | null; startsAt: string; endsAt: string; shared: boolean }>;
}

async function hydrateAdminCohorts(
  db: Db,
  rows: Array<{ id: string; name: string; timezone: string | null; joinCode: string; joinClosedAt: Date | null; createdAt: Date }>,
  adminProfileId: string,
): Promise<AdminCohortSummary[]> {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const [members, moments, lists] = await Promise.all([
    db
      .select({ groupId: groupMembers.groupId, role: groupMembers.role, profileId: groupMembers.profileId })
      .from(groupMembers)
      .where(inArray(groupMembers.groupId, ids)),
    db
      .select({
        id: groupMoments.id,
        groupId: groupMoments.groupId,
        title: groupMoments.title,
        speaker: groupMoments.speaker,
        startsAt: groupMoments.startsAt,
        endsAt: groupMoments.endsAt,
      })
      .from(groupMoments)
      .where(and(inArray(groupMoments.groupId, ids), isNull(groupMoments.removedAt)))
      .orderBy(asc(groupMoments.startsAt), asc(groupMoments.id)),
    db
      .select({ groupId: broadcastLists.groupId, momentId: broadcastLists.groupMomentId, status: broadcastLists.status })
      .from(broadcastLists)
      .where(and(inArray(broadcastLists.groupId, ids), inArray(broadcastLists.status, ['draft', 'published']))),
  ]);
  const sharedTalks = new Set(lists.flatMap((list) => (list.status === 'published' && list.momentId ? [list.momentId] : [])));

  const peopleByCohort = new Map<string, number>();
  const seatedCohorts = new Set<string>();
  const ownedCohorts = new Set<string>();
  for (const m of members) {
    if (m.profileId === adminProfileId) {
      seatedCohorts.add(m.groupId);
      if (m.role === 'owner') ownedCohorts.add(m.groupId);
    }
    if (m.role !== 'owner') {
      peopleByCohort.set(m.groupId, (peopleByCohort.get(m.groupId) ?? 0) + 1);
    }
  }

  const talksByCohort = new Map<string, AdminCohortSummary['talks']>();
  for (const t of moments) {
    const list = talksByCohort.get(t.groupId) ?? [];
    list.push({
      id: t.id,
      title: t.title,
      speaker: t.speaker,
      startsAt: t.startsAt.toISOString(),
      endsAt: t.endsAt.toISOString(),
      shared: sharedTalks.has(t.id),
    });
    talksByCohort.set(t.groupId, list);
  }

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    timezone: row.timezone ?? 'Asia/Seoul',
    joinCode: row.joinCode,
    joinOpen: row.joinClosedAt === null,
    people: peopleByCohort.get(row.id) ?? 0,
    seated: seatedCohorts.has(row.id),
    runs: ownedCohorts.has(row.id),
    createdAt: row.createdAt.toISOString(),
    drafts: lists.filter((list) => list.groupId === row.id && list.status === 'draft').length,
    talks: talksByCohort.get(row.id) ?? [],
  }));
}

/**
 * Every cohort in the workspace for the verified `/admin` hub: name, timezone,
 * join code, member count (excluding owner), whether the admin is seated, and
 * talk times. Never returns profile ids, names, emails, or saves.
 */
export async function listCohortsForAdmin(db: Db, adminProfileId: string): Promise<AdminCohortSummary[]> {
  const rows = await db
    .select({ id: groups.id, name: groups.name, timezone: groups.timezone, joinCode: groups.joinCode, joinClosedAt: groups.joinClosedAt, createdAt: groups.createdAt })
    .from(groups)
    .where(eq(groups.kind, 'cohort'))
    .orderBy(desc(groups.createdAt), asc(groups.id));
  return hydrateAdminCohorts(db, rows, adminProfileId);
}

export const ADMIN_BULK_ADD_MAX_EMAILS = 200;

/** Matches Zod v4's built-in email rule exactly so client & server agree on every input. */
export const ADMIN_MEMBER_EMAIL_RE =
  /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;

export interface AdminCohortMember {
  profileId: string;
  name: string;
  email: string;
  role: GroupMemberRole;
  joinedAt: string;
  consented: boolean;
  verified: boolean;
}

export interface AdminAddMemberPerson {
  profileId: string;
  email: string;
  name: string;
  verified: boolean;
}

export interface AdminAddMembersResult {
  added: AdminAddMemberPerson[];
  alreadyIn: AdminAddMemberPerson[];
  notFound: string[];
  invalid: string[];
  people: number;
}

export type AdminDirectoryFilter = 'not_in_cohort' | 'unassigned' | 'all' | 'recent' | 'unverified';

export interface AdminDirectoryUser {
  profileId: string;
  name: string;
  email: string;
  verified: boolean;
  createdAt: string;
  cohorts: Array<{ id: string; name: string; role: GroupMemberRole }>;
}

export interface AdminDirectoryPage {
  users: AdminDirectoryUser[];
  nextCursor: string | null;
  totalMatching: number;
}

const ADMIN_DIRECTORY_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeAdminDirectoryCursor(createdAt: string, profileId: string): string {
  return Buffer.from(JSON.stringify({ c: createdAt, p: profileId }), 'utf8').toString('base64url');
}

export function decodeAdminDirectoryCursor(raw: string): { createdAt: string; profileId: string } | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as {
      c?: unknown;
      p?: unknown;
    };
    if (typeof parsed?.c !== 'string' || typeof parsed?.p !== 'string') return null;
    if (!ADMIN_DIRECTORY_UUID_RE.test(parsed.p)) return null;
    const ms = Date.parse(parsed.c);
    if (!Number.isFinite(ms)) return null;
    /* To the millionth, as it was written: cut to the thousandth, whoever was made in the same one was passed over. */
    const exact = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(parsed.c);
    return { createdAt: exact ? parsed.c : new Date(ms).toISOString(), profileId: parsed.p.toLowerCase() };
  } catch {
    return null;
  }
}

function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * Paginated, searchable directory of existing non-guest human WAKA accounts for
 * the desktop Admin People & Cohorts studio (`/api/admin/users`).
 *
 * Returns identity and cohort seat badges only (never inspirations, signals,
 * readings, chats, or private content).
 */
export async function listExistingUsersForAdmin(
  db: Db,
  input: {
    q?: string;
    filter?: AdminDirectoryFilter;
    cohortId?: string | null;
    limit?: number;
    cursor?: { createdAt: string; profileId: string } | null;
  },
): Promise<AdminDirectoryPage> {
  const limit = Math.max(1, Math.min(100, Math.floor(input.limit ?? 50)));
  const filter: AdminDirectoryFilter = input.filter ?? 'all';
  const queryText = (input.q ?? '').trim();
  const cohortId =
    input.cohortId && ADMIN_DIRECTORY_UUID_RE.test(input.cohortId) ? input.cohortId : null;

  const baseConditions = [
    sql`a.guest_expires_at IS NULL`,
    sql`a.email IS NOT NULL`,
  ];

  if (queryText) {
    const like = `%${escapeLike(queryText)}%`;
    baseConditions.push(sql`(coalesce(p.name, '') ILIKE ${like} ESCAPE '\\' OR a.email ILIKE ${like} ESCAPE '\\')`);
  }

  if (filter === 'not_in_cohort' && cohortId) {
    baseConditions.push(sql`NOT EXISTS (
      SELECT 1 FROM group_members gm
      WHERE gm.group_id = ${cohortId}::uuid AND gm.profile_id = p.id
    )`);
  } else if (filter === 'unassigned') {
    baseConditions.push(sql`NOT EXISTS (
      SELECT 1
      FROM group_members gm
      JOIN groups g ON g.id = gm.group_id AND g.kind = 'cohort'
      WHERE gm.profile_id = p.id
    )`);
  } else if (filter === 'recent') {
    baseConditions.push(sql`a.created_at >= now() - interval '7 days'`);
  } else if (filter === 'unverified') {
    baseConditions.push(sql`a.email_verified_at IS NULL`);
  }

  const baseWhere = sql.join(baseConditions, sql` AND `);

  const [countRow] = (await db.execute(sql`
    SELECT count(*)::int AS total
    FROM accounts a
    JOIN profiles p ON p.account_id = a.id AND p.type = 'human'
    WHERE ${baseWhere}
  `)) as unknown as Array<{ total: number }>;
  const totalMatching = Number(countRow?.total ?? 0);

  const pageConditions = [...baseConditions];
  if (input.cursor) {
    pageConditions.push(sql`(
      a.created_at < ${input.cursor.createdAt}::timestamptz
      OR (a.created_at = ${input.cursor.createdAt}::timestamptz AND p.id > ${input.cursor.profileId}::uuid)
    )`);
  }
  const pageWhere = sql.join(pageConditions, sql` AND `);

  const rawRows = (await db.execute(sql`
    SELECT p.id AS profile_id,
      p.name,
      a.email,
      (a.email_verified_at IS NOT NULL) AS verified,
      a.created_at,
      to_char(a.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor
    FROM accounts a
    JOIN profiles p ON p.account_id = a.id AND p.type = 'human'
    WHERE ${pageWhere}
    ORDER BY a.created_at DESC, p.id ASC
    LIMIT ${limit + 1}
  `)) as unknown as Array<{
    profile_id: string;
    name: string | null;
    email: string;
    verified: boolean;
    created_at: string | Date;
    created_at_cursor: string;
  }>;

  const hasMore = rawRows.length > limit;
  const pageRows = hasMore ? rawRows.slice(0, limit) : rawRows;
  const profileIds = pageRows.map((row) => row.profile_id);

  const cohortsByProfile = new Map<string, Array<{ id: string; name: string; role: GroupMemberRole }>>();
  if (profileIds.length > 0) {
    const seatRows = (await db.execute(sql`
      SELECT gm.profile_id, g.id AS group_id, g.name, gm.role
      FROM group_members gm
      JOIN groups g ON g.id = gm.group_id AND g.kind = 'cohort'
      WHERE gm.profile_id IN (${sql.join(profileIds.map((id) => sql`${id}::uuid`), sql`, `)})
      ORDER BY g.created_at DESC, g.id ASC
    `)) as unknown as Array<{
      profile_id: string;
      group_id: string;
      name: string;
      role: GroupMemberRole;
    }>;
    for (const seat of seatRows) {
      const list = cohortsByProfile.get(seat.profile_id) ?? [];
      list.push({ id: seat.group_id, name: seat.name, role: seat.role });
      cohortsByProfile.set(seat.profile_id, list);
    }
  }

  const users: AdminDirectoryUser[] = pageRows.map((row) => ({
    profileId: row.profile_id,
    name: row.name ?? '',
    email: row.email,
    verified: Boolean(row.verified),
    createdAt: new Date(row.created_at).toISOString(),
    cohorts: cohortsByProfile.get(row.profile_id) ?? [],
  }));

  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor = hasMore && lastRow ? encodeAdminDirectoryCursor(lastRow.created_at_cursor, lastRow.profile_id) : null;

  return { users, nextCursor, totalMatching };
}

/**
 * Current human members seated in a cohort for the temporary SNU admin roster
 * screen (`/admin/c/:groupId/people`). Returns seat identity only (name, email,
 * role, joinedAt, consented, verified) — never private inspirations, signals, or readings.
 */
export async function listCohortMembersForAdmin(db: Db, groupId: string): Promise<AdminCohortMember[]> {
  const rows = await db.execute(sql`
    SELECT gm.profile_id,
      p.name,
      a.email,
      gm.role,
      gm.created_at AS joined_at,
      (a.email_verified_at IS NOT NULL) AS verified,
      EXISTS (
        SELECT 1
        FROM group_consents gc
        WHERE gc.group_id = gm.group_id
          AND gc.profile_id = gm.profile_id
          AND gc.withdrawn_at IS NULL
      ) AS consented
    FROM group_members gm
    JOIN groups g ON g.id = gm.group_id AND g.kind = 'cohort'
    JOIN profiles p ON p.id = gm.profile_id AND p.type = 'human'
    JOIN accounts a ON a.id = p.account_id
    WHERE gm.group_id = ${groupId}::uuid
      AND a.guest_expires_at IS NULL
    ORDER BY (gm.role = 'owner') DESC, gm.created_at DESC, gm.profile_id ASC
  `) as unknown as Array<{
    profile_id: string;
    name: string | null;
    email: string;
    role: GroupMemberRole;
    joined_at: string | Date;
    verified: boolean;
    consented: boolean;
  }>;
  return rows.map((row) => ({
    profileId: row.profile_id,
    name: row.name ?? '',
    email: row.email,
    role: row.role,
    joinedAt: new Date(row.joined_at).toISOString(),
    consented: Boolean(row.consented),
    verified: Boolean(row.verified),
  }));
}

/**
 * Temporary SNU one-time admin placement: seats existing non-guest human WAKA
 * accounts into a cohort by email without requiring user confirmation.
 *
 * - Never creates accounts and never fabricates `group_consents` rows.
 * - Partitions malformed entries into `invalid` instead of failing the batch.
 * - Deduplicates emails case-insensitively and preserves owner roles.
 * - Locks the cohort row `FOR UPDATE` and sorts inserts by `profileId` so
 *   concurrent/overlapping bulk adds cannot deadlock.
 */
export async function addCohortMembersByEmail(
  db: Db,
  input: { groupId: string; emails: readonly string[] },
): Promise<AdminAddMembersResult | null> {
  const uniqueEmails: string[] = [];
  const seen = new Set<string>();
  const invalid: string[] = [];
  const seenInvalid = new Set<string>();
  for (const raw of input.emails) {
    const cleaned = raw.replace(/[\u200B-\u200D\uFEFF\u2060]/g, '').trim();
    if (!cleaned) continue;
    const normalized = cleaned.toLowerCase();
    if (normalized.length > 320 || !ADMIN_MEMBER_EMAIL_RE.test(normalized)) {
      if (!seenInvalid.has(normalized)) {
        seenInvalid.add(normalized);
        invalid.push(cleaned);
      }
      continue;
    }
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    uniqueEmails.push(normalized);
    if (uniqueEmails.length >= ADMIN_BULK_ADD_MAX_EMAILS) break;
  }

  return db.transaction(async (tx) => {
    const locked = (await tx.execute(sql`
      SELECT id FROM groups WHERE id = ${input.groupId}::uuid AND kind = 'cohort' FOR UPDATE
    `)) as unknown as Array<{ id: string }>;
    if (!locked.length) return null;

    if (!uniqueEmails.length) {
      const [countRow] = (await tx.execute(sql`
        SELECT count(*)::int AS people FROM group_members WHERE group_id = ${input.groupId}::uuid AND role <> 'owner'
      `)) as unknown as Array<{ people: number }>;
      return { added: [], alreadyIn: [], notFound: [], invalid, people: Number(countRow?.people ?? 0) };
    }

    const matched = (await tx.execute(sql`
      SELECT lower(btrim(a.email)) AS normalized_email,
        a.email,
        p.id AS profile_id,
        p.name,
        (a.email_verified_at IS NOT NULL) AS verified
      FROM accounts a
      JOIN profiles p ON p.account_id = a.id AND p.type = 'human'
      WHERE a.guest_expires_at IS NULL
        AND lower(btrim(a.email)) IN (${sql.join(
          uniqueEmails.map((email) => sql`${email}`),
          sql`, `,
        )})
    `)) as unknown as Array<{
      normalized_email: string;
      email: string;
      profile_id: string;
      name: string | null;
      verified: boolean;
    }>;

    const byNormalized = new Map(
      matched.map((row) => [
        row.normalized_email,
        {
          profileId: row.profile_id,
          email: row.email,
          name: row.name ?? '',
          verified: Boolean(row.verified),
        },
      ]),
    );

    const matchedPeople: AdminAddMemberPerson[] = [];
    const notFound: string[] = [];
    for (const email of uniqueEmails) {
      const found = byNormalized.get(email);
      if (found) matchedPeople.push(found);
      else notFound.push(email);
    }

    const newlySeatedIds = new Set<string>();
    if (matchedPeople.length > 0) {
      const sortedForInsert = [...matchedPeople].sort((a, b) => a.profileId.localeCompare(b.profileId));
      const inserted = await tx
        .insert(groupMembers)
        .values(
          sortedForInsert.map((person) => ({
            groupId: input.groupId,
            profileId: person.profileId,
            role: 'member' as const,
          })),
        )
        .onConflictDoNothing()
        .returning({ profileId: groupMembers.profileId });

      for (const row of inserted) newlySeatedIds.add(row.profileId);

      if (inserted.length > 0) {
        await tx.insert(groupMembershipEvents).values(
          inserted.map((row) => ({
            groupId: input.groupId,
            profileId: row.profileId,
            kind: 'joined' as const,
          })),
        );
      }
    }

    const added: AdminAddMemberPerson[] = [];
    const alreadyIn: AdminAddMemberPerson[] = [];
    for (const person of matchedPeople) {
      if (newlySeatedIds.has(person.profileId)) added.push(person);
      else alreadyIn.push(person);
    }

    const [countRow] = (await tx.execute(sql`
      SELECT count(*)::int AS people FROM group_members WHERE group_id = ${input.groupId}::uuid AND role <> 'owner'
    `)) as unknown as Array<{ people: number }>;

    return {
      added,
      alreadyIn,
      notFound,
      invalid,
      people: Number(countRow?.people ?? 0),
    };
  });
}

/**
 * Seats existing non-guest human WAKA accounts into a cohort by `profileId`
 * (for the desktop checkbox + drag-and-drop People Studio). Shares the exact
 * transactional locking, deduplication, no-fake-consent, and owner-preserving
 * guarantees of `addCohortMembersByEmail`.
 */
export async function addCohortMembersByProfileIds(
  db: Db,
  input: { groupId: string; profileIds: readonly string[] },
): Promise<AdminAddMembersResult | null> {
  const uniqueIds: string[] = [];
  const seen = new Set<string>();
  const invalid: string[] = [];
  const seenInvalid = new Set<string>();
  for (const raw of input.profileIds) {
    const cleaned = raw.trim();
    if (!cleaned) continue;
    const normalized = cleaned.toLowerCase();
    if (!ADMIN_DIRECTORY_UUID_RE.test(normalized)) {
      if (!seenInvalid.has(normalized)) {
        seenInvalid.add(normalized);
        invalid.push(cleaned);
      }
      continue;
    }
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    uniqueIds.push(normalized);
    if (uniqueIds.length >= ADMIN_BULK_ADD_MAX_EMAILS) break;
  }

  return db.transaction(async (tx) => {
    const locked = (await tx.execute(sql`
      SELECT id FROM groups WHERE id = ${input.groupId}::uuid AND kind = 'cohort' FOR UPDATE
    `)) as unknown as Array<{ id: string }>;
    if (!locked.length) return null;

    if (!uniqueIds.length) {
      const [countRow] = (await tx.execute(sql`
        SELECT count(*)::int AS people FROM group_members WHERE group_id = ${input.groupId}::uuid AND role <> 'owner'
      `)) as unknown as Array<{ people: number }>;
      return { added: [], alreadyIn: [], notFound: [], invalid, people: Number(countRow?.people ?? 0) };
    }

    const matched = (await tx.execute(sql`
      SELECT p.id AS profile_id,
        a.email,
        p.name,
        (a.email_verified_at IS NOT NULL) AS verified
      FROM profiles p
      JOIN accounts a ON a.id = p.account_id
      WHERE p.type = 'human'
        AND a.guest_expires_at IS NULL
        AND a.email IS NOT NULL
        AND p.id IN (${sql.join(
          uniqueIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
    `)) as unknown as Array<{
      profile_id: string;
      email: string;
      name: string | null;
      verified: boolean;
    }>;

    const byId = new Map(
      matched.map((row) => [
        row.profile_id.toLowerCase(),
        {
          profileId: row.profile_id,
          email: row.email,
          name: row.name ?? '',
          verified: Boolean(row.verified),
        },
      ]),
    );

    const matchedPeople: AdminAddMemberPerson[] = [];
    const notFound: string[] = [];
    for (const id of uniqueIds) {
      const found = byId.get(id);
      if (found) matchedPeople.push(found);
      else notFound.push(id);
    }

    const newlySeatedIds = new Set<string>();
    if (matchedPeople.length > 0) {
      const sortedForInsert = [...matchedPeople].sort((a, b) => a.profileId.localeCompare(b.profileId));
      const inserted = await tx
        .insert(groupMembers)
        .values(
          sortedForInsert.map((person) => ({
            groupId: input.groupId,
            profileId: person.profileId,
            role: 'member' as const,
          })),
        )
        .onConflictDoNothing()
        .returning({ profileId: groupMembers.profileId });

      for (const row of inserted) newlySeatedIds.add(row.profileId);

      if (inserted.length > 0) {
        await tx.insert(groupMembershipEvents).values(
          inserted.map((row) => ({
            groupId: input.groupId,
            profileId: row.profileId,
            kind: 'joined' as const,
          })),
        );
      }
    }

    const added: AdminAddMemberPerson[] = [];
    const alreadyIn: AdminAddMemberPerson[] = [];
    for (const person of matchedPeople) {
      if (newlySeatedIds.has(person.profileId)) added.push(person);
      else alreadyIn.push(person);
    }

    const [countRow] = (await tx.execute(sql`
      SELECT count(*)::int AS people FROM group_members WHERE group_id = ${input.groupId}::uuid AND role <> 'owner'
    `)) as unknown as Array<{ people: number }>;

    return {
      added,
      alreadyIn,
      notFound,
      invalid,
      people: Number(countRow?.people ?? 0),
    };
  });
}

/**
 * Atomically removes a non-owner member from a cohort for `/admin/c/:groupId/people`.
 * Locks the membership row `FOR UPDATE` so concurrent removals cannot double-log
 * departure events, writes `kind = 'removed'`, withdraws consent, clears cohort
 * placements, and leaves any child pods. Refuses removing the program owner.
 */
export async function removeCohortMemberForAdmin(
  db: Db,
  input: { groupId: string; profileId: string },
): Promise<{ ok: true; people: number } | { ok: false; reason: 'not_found' | 'owner' }> {
  return db.transaction(async (tx) => {
    const [seat] = (await tx.execute(sql`
      SELECT gm.role
      FROM group_members gm
      JOIN groups g ON g.id = gm.group_id AND g.kind = 'cohort'
      WHERE gm.group_id = ${input.groupId}::uuid
        AND gm.profile_id = ${input.profileId}::uuid
      FOR UPDATE OF gm
    `)) as unknown as Array<{ role: GroupMemberRole }>;

    if (!seat) return { ok: false as const, reason: 'not_found' as const };
    if (seat.role === 'owner') return { ok: false as const, reason: 'owner' as const };

    await tx.insert(groupMembershipEvents).values({
      groupId: input.groupId,
      profileId: input.profileId,
      kind: 'removed',
    });
    const out = await tx
      .delete(groupInspirations)
      .where(and(eq(groupInspirations.groupId, input.groupId), eq(groupInspirations.profileId, input.profileId)))
      .returning({
        groupId: groupInspirations.groupId,
        profileId: groupInspirations.profileId,
        inspirationId: groupInspirations.inspirationId,
      });
    await recordTakenOut(tx, out, 'left');
    await tx
      .update(groupConsents)
      .set({ withdrawnAt: new Date() })
      .where(
        and(
          eq(groupConsents.groupId, input.groupId),
          eq(groupConsents.profileId, input.profileId),
          isNull(groupConsents.withdrawnAt),
        ),
      );
    await tx
      .delete(groupMembers)
      .where(and(eq(groupMembers.groupId, input.groupId), eq(groupMembers.profileId, input.profileId)));
    await leavePods(tx as unknown as Db, input.groupId, input.profileId);

    const [countRow] = (await tx.execute(sql`
      SELECT count(*)::int AS people FROM group_members WHERE group_id = ${input.groupId}::uuid AND role <> 'owner'
    `)) as unknown as Array<{ people: number }>;
    await forgetAlike(tx, [input.profileId]);
    return { ok: true as const, people: Number(countRow?.people ?? 0) };
  });
}

/** Single cohort summary for `/admin/c/:groupId`, or null for a room/pod/missing group. */
export async function loadCohortForAdmin(
  db: Db,
  groupId: string,
  adminProfileId: string,
): Promise<AdminCohortSummary | null> {
  const rows = await db
    .select({ id: groups.id, name: groups.name, timezone: groups.timezone, joinCode: groups.joinCode, joinClosedAt: groups.joinClosedAt, createdAt: groups.createdAt })
    .from(groups)
    .where(and(eq(groups.id, groupId), eq(groups.kind, 'cohort')))
    .limit(1);
  if (!rows.length) return null;
  const [summary] = await hydrateAdminCohorts(db, rows, adminProfileId);
  return summary ?? null;
}
