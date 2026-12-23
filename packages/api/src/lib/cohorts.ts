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
 * and nowhere else; a private save cannot be in its result because the query
 * never reaches a save without a row.
 *
 * Everything here sits behind {@link cohortsAvailable}. With `WAKA_COHORTS`
 * unset the routes answer "not available" before calling any of it.
 */
import { randomBytes } from 'node:crypto';

import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';

import {
  groupConsents,
  groupInspirations,
  groupMembers,
  groupMembershipEvents,
  groupMoments,
  groups,
  inspirations,
  profiles,
  type GroupMemberRole,
} from '../db/index.js';
import type { getDb } from './db.js';
import { COHORT_NOTICE_VERSION, cohortNotice } from './cohort-notice.js';
import type { SupportedLocale } from './locales.js';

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
        .onConflictDoNothing().returning({ id: groups.id, name: groups.name, joinCode: groups.joinCode, timezone: groups.timezone });
      if (!group) return null;
      await tx.insert(groupMembers).values({ groupId: group.id, profileId: input.ownerProfileId, role: 'owner' });
      await tx.insert(groupMembershipEvents).values({ groupId: group.id, profileId: input.ownerProfileId, kind: 'joined' });
      return group;
    });
    if (created) return created;
  }
  throw new Error('Could not allocate a join code');
}

/** What anyone holding the link may read, signed out too: the name and the notice. */
export async function readJoinPreview(db: Db, code: string, locale: SupportedLocale) {
  const [group] = await db.select({ name: groups.name }).from(groups)
    .where(and(eq(groups.joinCode, code.trim().toUpperCase()), eq(groups.kind, 'cohort'))).limit(1);
  return group ? { name: group.name, notice: cohortNotice(locale) } : null;
}

export type JoinCohortResult =
  | { ok: true; groupId: string; name: string; alreadyMember: boolean }
  | { ok: false; reason: 'not_found' | 'stale_notice' };

/** Join with an explicit yes to the current notice; the yes is stored with its version. */
export async function joinCohort(db: Db, input: { code: string; profileId: string; noticeVersion: string; locale: SupportedLocale }): Promise<JoinCohortResult> {
  if (input.noticeVersion !== COHORT_NOTICE_VERSION) return { ok: false, reason: 'stale_notice' };
  const [group] = await db.select({ id: groups.id, name: groups.name }).from(groups)
    .where(and(eq(groups.joinCode, input.code.trim().toUpperCase()), eq(groups.kind, 'cohort'))).limit(1);
  if (!group) return { ok: false, reason: 'not_found' };
  return db.transaction(async (tx) => {
    const seated = await tx.insert(groupMembers).values({ groupId: group.id, profileId: input.profileId, role: 'member' })
      .onConflictDoNothing().returning({ id: groupMembers.id });
    if (seated.length) {
      await tx.insert(groupMembershipEvents).values({ groupId: group.id, profileId: input.profileId, kind: 'joined' });
      await tx.insert(groupConsents).values({ groupId: group.id, profileId: input.profileId, noticeVersion: input.noticeVersion, locale: input.locale });
    }
    return { ok: true as const, groupId: group.id, name: group.name, alreadyMember: !seated.length };
  });
}

/** Leave: the seat goes, and with it (by cascade) every save of theirs in the cohort. */
export async function leaveCohort(db: Db, groupId: string, profileId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.insert(groupMembershipEvents).values({ groupId, profileId, kind: 'left' });
    await tx.delete(groupInspirations).where(and(eq(groupInspirations.groupId, groupId), eq(groupInspirations.profileId, profileId)));
    await tx.update(groupConsents).set({ withdrawnAt: new Date() })
      .where(and(eq(groupConsents.groupId, groupId), eq(groupConsents.profileId, profileId), isNull(groupConsents.withdrawnAt)));
    await tx.delete(groupMembers).where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.profileId, profileId)));
  });
}

export interface MomentInput { id?: string; title: string; speaker?: string | null; startsAt: string; endsAt: string }

export async function listMoments(db: Db, groupId: string) {
  const rows = await db.select({ id: groupMoments.id, title: groupMoments.title, speaker: groupMoments.speaker, startsAt: groupMoments.startsAt, endsAt: groupMoments.endsAt })
    .from(groupMoments).where(eq(groupMoments.groupId, groupId)).orderBy(asc(groupMoments.startsAt), asc(groupMoments.id));
  return rows.map((row) => ({ ...row, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString() }));
}

/**
 * Replace the schedule: rows with an id are updated, rows without are added,
 * and a moment left out is removed, unless saves sit under it. Then nothing
 * changes and the ids that hold saves are returned, so no student's save
 * silently loses its moment.
 */
export async function replaceMoments(db: Db, groupId: string, moments: MomentInput[]): Promise<{ ok: true } | { ok: false; reason: 'unknown_moment' | 'moment_has_saves'; ids: string[] }> {
  return db.transaction(async (tx) => {
    const existing = await tx.select({ id: groupMoments.id }).from(groupMoments).where(eq(groupMoments.groupId, groupId));
    const known = new Set(existing.map((row) => row.id));
    const unknown = moments.filter((m) => m.id && !known.has(m.id)).map((m) => m.id!);
    if (unknown.length) return { ok: false as const, reason: 'unknown_moment' as const, ids: unknown };
    const kept = new Set(moments.filter((m) => m.id).map((m) => m.id!));
    const dropped = [...known].filter((id) => !kept.has(id));
    if (dropped.length) {
      const held = await tx.selectDistinct({ id: groupInspirations.groupMomentId }).from(groupInspirations)
        .where(and(eq(groupInspirations.groupId, groupId), inArray(groupInspirations.groupMomentId, dropped)));
      if (held.length) return { ok: false as const, reason: 'moment_has_saves' as const, ids: held.map((row) => row.id!) };
      await tx.delete(groupMoments).where(and(eq(groupMoments.groupId, groupId), inArray(groupMoments.id, dropped)));
    }
    for (const m of moments) {
      const values = { title: m.title, speaker: m.speaker ?? null, startsAt: new Date(m.startsAt), endsAt: new Date(m.endsAt), updatedAt: new Date() };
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
 */
export async function placeInCohort(db: Db, input: { profileId: string; inspirationId: string; groupId: string; momentId?: string | null }): Promise<'ok' | 'not_found'> {
  const [own] = await db.select({ id: inspirations.id }).from(inspirations)
    .where(and(eq(inspirations.id, input.inspirationId), eq(inspirations.profileId, input.profileId))).limit(1);
  if (!own) return 'not_found';
  if (input.momentId) {
    const [moment] = await db.select({ id: groupMoments.id }).from(groupMoments)
      .where(and(eq(groupMoments.id, input.momentId), eq(groupMoments.groupId, input.groupId))).limit(1);
    if (!moment) return 'not_found';
  }
  await db.insert(groupInspirations).values({ groupId: input.groupId, inspirationId: input.inspirationId, profileId: input.profileId, groupMomentId: input.momentId ?? null })
    .onConflictDoUpdate({ target: [groupInspirations.groupId, groupInspirations.inspirationId], set: { groupMomentId: input.momentId ?? null } });
  return 'ok';
}

export async function takeOutOfCohort(db: Db, input: { profileId: string; inspirationId: string; groupId: string }): Promise<void> {
  await db.delete(groupInspirations).where(and(eq(groupInspirations.groupId, input.groupId),
    eq(groupInspirations.inspirationId, input.inspirationId), eq(groupInspirations.profileId, input.profileId)));
}

export interface CohortFieldSave {
  inspirationId: string;
  text: string | null;
  saver: { profileId: string; name: string };
  momentId: string | null;
  savedAt: string;
  mine: boolean;
}

/**
 * The cohort's visible saves, newest first, optionally under one moment.
 * Selected FROM `group_inspirations` only: a save with no row cannot appear.
 */
export async function readCohortField(db: Db, input: { groupId: string; viewerProfileId: string; momentId?: string }): Promise<CohortFieldSave[]> {
  const rows = await db.select({
    inspirationId: groupInspirations.inspirationId,
    text: inspirations.text,
    profileId: groupInspirations.profileId,
    name: profiles.name,
    momentId: groupInspirations.groupMomentId,
    savedAt: inspirations.createdAt,
  }).from(groupInspirations)
    .innerJoin(inspirations, and(eq(inspirations.profileId, groupInspirations.profileId), eq(inspirations.id, groupInspirations.inspirationId)))
    .innerJoin(profiles, eq(profiles.id, groupInspirations.profileId))
    .where(and(eq(groupInspirations.groupId, input.groupId), input.momentId ? eq(groupInspirations.groupMomentId, input.momentId) : sql`true`))
    .orderBy(sql`${inspirations.createdAt} DESC`, asc(groupInspirations.inspirationId))
    .limit(COHORT_FIELD_LIMIT);
  return rows.map((row) => ({
    inspirationId: row.inspirationId,
    text: row.text,
    saver: { profileId: row.profileId, name: row.name },
    momentId: row.momentId,
    savedAt: row.savedAt.toISOString(),
    mine: row.profileId === input.viewerProfileId,
  }));
}

/** The cohorts the caller belongs to, for the client to find its own. */
export async function listCohortsFor(db: Db, profileId: string) {
  return db.select({ id: groups.id, name: groups.name, timezone: groups.timezone, role: groupMembers.role })
    .from(groupMembers).innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.profileId, profileId), eq(groups.kind, 'cohort')))
    .orderBy(asc(groups.createdAt));
}
