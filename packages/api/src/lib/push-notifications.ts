/**
 * Push notification device management and Admin Push delivery service.
 *
 * Completely independent of `WAKA_PEOPLE` / `people_*` tables (`people-isolation.test.ts`):
 * - Any signed-in human mobile user can register up to 5 active devices per profile
 *   via `/api/devices/push` with platform-specific token validation.
 * - Allowlisted admins can preview reachable device counts, send a safe test push
 *   to their own registered phone(s), and send contextual notifications to 1+ cohorts
 *   or all registered users with atomic `requestId` claim-before-send idempotency,
 *   bounded batch deadline, and token-exact dead-token pruning.
 */
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';

import {
  adminPushSends,
  groupMembers,
  groupMoments,
  groups,
  profiles,
  pushDevices,
  type AdminPushAudience,
  type PushPlatform,
} from '../db/index.js';
import type { getDb } from './db.js';
import { cohortsAvailable } from './cohorts.js';
import { peopleAvailable } from './people-base.js';
import {
  defaultPushSender,
  type PushDeliveryStatus,
  type PushMessage,
  type PushSender,
} from './push-sender.js';

type WakaDb = ReturnType<typeof getDb>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const APNS_TOKEN_RE = /^[0-9a-fA-F]{64,256}$/;
const FCM_TOKEN_RE = /^[A-Za-z0-9:_-]{80,512}$/;

const ALLOWED_DEEP_LINKS: readonly RegExp[] = [
  /^\/$/,
  /^\/\?open=saves$/,
  /^\/lists\/waiting$/,
  /^\/lists\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  /^\/together$/,
  /^\/together\/c\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\/(?:people|week|t\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))?$/i,
  /^\/week$/,
  /^\/days$/,
];

/** Quiet hours: 22:00 to 09:00 local time (11 hours = 660 minutes). */
const QUIET_WINDOW_MINUTES = 11 * 60;
const MAX_RECENT_SENDS = 25;
const MAX_TARGET_COHORTS = 20;
export const MAX_DEVICES_PER_PROFILE = 5;
const ADMIN_PUSH_BATCH_DEADLINE_MS = 45_000;

export function isValidPushDeepLinkPath(raw: string): boolean {
  if (!raw || raw.length > 240 || /[\r\n\0]/.test(raw)) return false;
  return ALLOWED_DEEP_LINKS.some((re) => re.test(raw));
}

export function isValidPushToken(platform: PushPlatform, token: string): boolean {
  return platform === 'ios' ? APNS_TOKEN_RE.test(token) : FCM_TOKEN_RE.test(token);
}

export function isDeviceInQuietHours(nightFrom: number | null, now = new Date()): boolean {
  if (nightFrom === null || !Number.isInteger(nightFrom) || nightFrom < 0 || nightFrom > 1439) {
    return false;
  }
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const elapsed = (((utcMinutes - nightFrom) % 1440) + 1440) % 1440;
  return elapsed < QUIET_WINDOW_MINUTES;
}

export const registerPushDeviceSchema = z
  .object({
    installation: z.string().uuid(),
    platform: z.enum(['ios', 'android']),
    token: z.string().min(64).max(512),
    night: z.number().int().min(0).max(1439).nullable().optional(),
    locale: z.enum(['en-US', 'ko-KR']).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!isValidPushToken(data.platform, data.token)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['token'],
        message: 'Invalid push token format for platform',
      });
    }
  });

export const unregisterPushDeviceSchema = z
  .object({
    installation: z.string().uuid(),
  })
  .strict();

export const adminPushPreviewSchema = z
  .object({
    audience: z.enum(['cohorts', 'all']),
    groupIds: z.array(z.string().uuid()).max(MAX_TARGET_COHORTS).optional(),
    respectQuietHours: z.boolean().optional(),
  })
  .strict();

export const adminPushSendSchema = z
  .object({
    requestId: z.string().uuid(),
    audience: z.enum(['cohorts', 'all']),
    groupIds: z.array(z.string().uuid()).max(MAX_TARGET_COHORTS).optional(),
    groupMomentId: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(1).max(120),
    body: z.string().trim().min(1).max(300),
    deepLinkPath: z
      .string()
      .trim()
      .min(1)
      .max(240)
      .refine(isValidPushDeepLinkPath, 'Unsupported notification destination')
      .optional(),
    respectQuietHours: z.boolean().optional(),
  })
  .strict();

export const adminPushSelfTestSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    body: z.string().trim().min(1).max(300).optional(),
    deepLinkPath: z
      .string()
      .trim()
      .min(1)
      .max(240)
      .refine(isValidPushDeepLinkPath, 'Unsupported notification destination')
      .optional(),
  })
  .strict();

export class AdminPushError extends Error {
  constructor(
    readonly code:
      | 'cohorts_off'
      | 'cohorts_required'
      | 'invalid_cohorts'
      | 'invalid_moment'
      | 'no_devices'
      | 'platform_unconfigured',
    message: string,
    readonly unconfiguredPlatforms?: PushPlatform[],
  ) {
    super(message);
  }
}

export interface PushAvailability {
  available: true;
  /** True when the user has a cohort seat, so the one-time home offer may appear. */
  offer: boolean;
  /** True when `WAKA_PEOPLE` is enabled so the client can also mirror device state there. */
  peopleEnabled: boolean;
  registeredDevices: number;
}

export async function getPushAvailability(
  db: WakaDb,
  profileId: string,
  opts: { cohortsOn?: boolean; peopleOn?: boolean } = {},
): Promise<PushAvailability> {
  const cohortsOn = opts.cohortsOn ?? cohortsAvailable();
  const peopleEnabled = opts.peopleOn ?? peopleAvailable();

  const [deviceCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(pushDevices)
    .where(
      and(
        eq(pushDevices.profileId, profileId),
        sql`EXISTS (SELECT 1 FROM sessions s WHERE s.id = ${pushDevices.sessionId} AND s.expires_at > now())`,
      ),
    );

  let hasCohortSeat = false;
  if (cohortsOn) {
    const [seat] = await db
      .select({ groupId: groupMembers.groupId })
      .from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .where(and(eq(groupMembers.profileId, profileId), eq(groups.kind, 'cohort')))
      .limit(1);
    hasCohortSeat = Boolean(seat);
  }

  return {
    available: true,
    offer: hasCohortSeat,
    peopleEnabled,
    registeredDevices: Number(deviceCountRow?.count ?? 0),
  };
}

class PushInstallationConflictError extends Error {}

export async function registerPushDevice(
  db: WakaDb,
  input: {
    profileId: string;
    sessionId: string;
    installationId: string;
    platform: PushPlatform;
    token: string;
    nightFrom: number | null;
    locale: 'en-US' | 'ko-KR';
  },
): Promise<boolean> {
  try {
    return await db.transaction(async (tx) => {
      // Serialize per-profile device registration so concurrent writes cannot exceed MAX_DEVICES_PER_PROFILE.
      await tx
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.id, input.profileId))
        .for('update');

      // A provider assigns a token to one installation; evict any stale installation holding it.
      await tx
        .delete(pushDevices)
        .where(
          and(
            eq(pushDevices.token, input.token),
            sql`${pushDevices.installationId} <> ${input.installationId}::uuid`,
          ),
        );

      // Security review (2027-01-02, M4): refuse overwriting another active
      // account's installation row unless the caller owns it, presents the same
      // device token (shared device handoff), or the prior session has expired.
      const upserted = await tx
        .insert(pushDevices)
        .values({
          installationId: input.installationId,
          profileId: input.profileId,
          sessionId: input.sessionId,
          platform: input.platform,
          token: input.token,
          nightFrom: input.nightFrom,
          locale: input.locale,
        })
        .onConflictDoUpdate({
          target: pushDevices.installationId,
          set: {
            profileId: input.profileId,
            sessionId: input.sessionId,
            platform: input.platform,
            token: input.token,
            nightFrom: input.nightFrom,
            locale: input.locale,
            lastSeenAt: sql`now()`,
          },
          setWhere: sql`${pushDevices.profileId} = ${input.profileId}::uuid OR ${pushDevices.token} = ${input.token} OR NOT EXISTS (SELECT 1 FROM sessions s WHERE s.id = ${pushDevices.sessionId} AND s.expires_at > now())`,
        })
        .returning({ installationId: pushDevices.installationId });
      // Throw inside the transaction so Postgres rolls back any earlier delete.
      if (!upserted.length) throw new PushInstallationConflictError();

      // Enforce bounded per-profile device count, keeping the newest MAX_DEVICES_PER_PROFILE devices.
      const existing = await tx
        .select({ installationId: pushDevices.installationId })
        .from(pushDevices)
        .where(eq(pushDevices.profileId, input.profileId))
        .orderBy(desc(pushDevices.lastSeenAt), desc(pushDevices.installationId));
      if (existing.length > MAX_DEVICES_PER_PROFILE) {
        const staleIds = existing.slice(MAX_DEVICES_PER_PROFILE).map((row) => row.installationId);
        await tx.delete(pushDevices).where(inArray(pushDevices.installationId, staleIds));
      }
      return true;
    });
  } catch (error) {
    if (error instanceof PushInstallationConflictError) return false;
    throw error;
  }
}

export async function unregisterPushDevice(
  db: WakaDb,
  profileId: string,
  installationId: string,
): Promise<void> {
  await db
    .delete(pushDevices)
    .where(and(eq(pushDevices.installationId, installationId), eq(pushDevices.profileId, profileId)));
}

interface ActiveTargetDevice {
  installationId: string;
  profileId: string;
  platform: PushPlatform;
  token: string;
  nightFrom: number | null;
}

const rowsOf = <T>(result: unknown): T[] =>
  (Array.isArray(result) ? result : ((result as { rows?: T[] }).rows ?? [])) as T[];

async function loadTargetDevices(
  db: WakaDb,
  audience: AdminPushAudience,
  groupIds: readonly string[],
): Promise<ActiveTargetDevice[]> {
  if (audience === 'cohorts') {
    if (!groupIds.length) return [];
    const idsSql = sql.join(
      groupIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    const result = await db.execute(sql`
      SELECT DISTINCT pd.installation_id AS "installationId",
        pd.profile_id AS "profileId",
        pd.platform,
        pd.token,
        pd.night_from AS "nightFrom"
      FROM push_devices pd
      JOIN sessions s ON s.id = pd.session_id AND s.expires_at > now()
      JOIN profiles p ON p.id = pd.profile_id AND p.type = 'human'
      JOIN group_members gm ON gm.profile_id = pd.profile_id
      JOIN groups g ON g.id = gm.group_id AND g.kind = 'cohort'
      WHERE gm.group_id IN (${idsSql})
      ORDER BY pd.installation_id
    `);
    return rowsOf<ActiveTargetDevice>(result);
  }
  const result = await db.execute(sql`
    SELECT pd.installation_id AS "installationId",
      pd.profile_id AS "profileId",
      pd.platform,
      pd.token,
      pd.night_from AS "nightFrom"
    FROM push_devices pd
    JOIN sessions s ON s.id = pd.session_id AND s.expires_at > now()
    JOIN profiles p ON p.id = pd.profile_id AND p.type = 'human'
    ORDER BY pd.installation_id
  `);
  return rowsOf<ActiveTargetDevice>(result);
}

async function loadOwnActiveDevices(db: WakaDb, profileId: string): Promise<ActiveTargetDevice[]> {
  const result = await db.execute(sql`
    SELECT pd.installation_id AS "installationId",
      pd.profile_id AS "profileId",
      pd.platform,
      pd.token,
      pd.night_from AS "nightFrom"
    FROM push_devices pd
    JOIN sessions s ON s.id = pd.session_id AND s.expires_at > now()
    WHERE pd.profile_id = ${profileId}::uuid
    ORDER BY pd.last_seen_at DESC
  `);
  return rowsOf<ActiveTargetDevice>(result);
}

export interface AdminPushAudiencePreview {
  targetedProfiles: number;
  targetedDevices: number;
  iosDevices: number;
  androidDevices: number;
  quietDevices: number;
  deliverableDevices: number;
}

function summarizeTargets(
  devices: readonly ActiveTargetDevice[],
  respectQuietHours: boolean,
  now: Date,
): {
  preview: AdminPushAudiencePreview;
  deliverable: ActiveTargetDevice[];
} {
  const profilesSet = new Set<string>();
  let iosDevices = 0;
  let androidDevices = 0;
  let quietDevices = 0;
  const deliverable: ActiveTargetDevice[] = [];

  for (const device of devices) {
    profilesSet.add(device.profileId);
    if (device.platform === 'ios') iosDevices += 1;
    else androidDevices += 1;
    if (respectQuietHours && isDeviceInQuietHours(device.nightFrom, now)) {
      quietDevices += 1;
    } else {
      deliverable.push(device);
    }
  }

  return {
    preview: {
      targetedProfiles: profilesSet.size,
      targetedDevices: devices.length,
      iosDevices,
      androidDevices,
      quietDevices,
      deliverableDevices: deliverable.length,
    },
    deliverable,
  };
}

export interface AdminPushCohortSummary {
  id: string;
  name: string;
  timezone: string;
  people: number;
  reachablePeople: number;
  iosDevices: number;
  androidDevices: number;
  talks: Array<{
    id: string;
    title: string;
    speaker: string | null;
    startsAt: string;
    endsAt: string;
  }>;
}

export interface AdminPushSendRecord {
  id: string;
  requestId: string;
  audience: AdminPushAudience;
  groupIds: string[];
  cohortNames: string[];
  groupMomentId: string | null;
  momentTitle: string | null;
  title: string;
  body: string;
  deepLinkPath: string;
  targetedProfiles: number;
  targetedDevices: number;
  deliveredDevices: number;
  failedDevices: number;
  prunedDevices: number;
  skippedQuiet: number;
  createdAt: string;
}

export interface AdminPushOverview {
  delivery: PushDeliveryStatus;
  cohortsOn: boolean;
  totals: {
    totalDevices: number;
    iosDevices: number;
    androidDevices: number;
    reachablePeople: number;
  };
  myDevices: {
    total: number;
    ios: number;
    android: number;
  };
  cohorts: AdminPushCohortSummary[];
  recent: AdminPushSendRecord[];
}

async function hydrateSendRecords(
  db: WakaDb,
  rows: Array<typeof adminPushSends.$inferSelect>,
): Promise<AdminPushSendRecord[]> {
  if (!rows.length) return [];
  const allGroupIds = [...new Set(rows.flatMap((r) => r.groupIds).filter((id) => UUID_RE.test(id)))];
  const allMomentIds = [...new Set(rows.flatMap((r) => (r.groupMomentId ? [r.groupMomentId] : [])))];

  const [groupRows, momentRows] = await Promise.all([
    allGroupIds.length
      ? db.select({ id: groups.id, name: groups.name }).from(groups).where(inArray(groups.id, allGroupIds))
      : Promise.resolve([]),
    allMomentIds.length
      ? db
          .select({ id: groupMoments.id, title: groupMoments.title })
          .from(groupMoments)
          .where(inArray(groupMoments.id, allMomentIds))
      : Promise.resolve([]),
  ]);

  const groupNames = new Map(groupRows.map((g) => [g.id, g.name]));
  const momentTitles = new Map(momentRows.map((m) => [m.id, m.title]));

  return rows.map((row) => ({
    id: row.id,
    requestId: row.requestId,
    audience: row.audience,
    groupIds: row.groupIds,
    cohortNames: row.groupIds.map((id) => groupNames.get(id) ?? 'Program'),
    groupMomentId: row.groupMomentId,
    momentTitle: row.groupMomentId ? (momentTitles.get(row.groupMomentId) ?? null) : null,
    title: row.title,
    body: row.body,
    deepLinkPath: row.deepLinkPath,
    targetedProfiles: row.targetedProfiles,
    targetedDevices: row.targetedDevices,
    deliveredDevices: row.deliveredDevices,
    failedDevices: row.failedDevices,
    prunedDevices: row.prunedDevices,
    skippedQuiet: row.skippedQuiet,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function readAdminPushOverview(
  db: WakaDb,
  adminProfileId: string,
  deps: { cohortsOn?: boolean; sender?: PushSender } = {},
): Promise<AdminPushOverview> {
  const cohortsOn = deps.cohortsOn ?? cohortsAvailable();
  const sender = deps.sender ?? defaultPushSender;

  const [totalsResult, ownDevices, recentRows, cohortRows] = await Promise.all([
    db.execute(sql`
      SELECT
        count(*)::int AS "totalDevices",
        count(*) FILTER (WHERE pd.platform = 'ios')::int AS "iosDevices",
        count(*) FILTER (WHERE pd.platform = 'android')::int AS "androidDevices",
        count(DISTINCT pd.profile_id)::int AS "reachablePeople"
      FROM push_devices pd
      JOIN sessions s ON s.id = pd.session_id AND s.expires_at > now()
      JOIN profiles p ON p.id = pd.profile_id AND p.type = 'human'
    `),
    loadOwnActiveDevices(db, adminProfileId),
    db
      .select()
      .from(adminPushSends)
      .orderBy(desc(adminPushSends.createdAt), desc(adminPushSends.id))
      .limit(MAX_RECENT_SENDS),
    cohortsOn
      ? db
          .select({
            id: groups.id,
            name: groups.name,
            timezone: groups.timezone,
          })
          .from(groups)
          .where(eq(groups.kind, 'cohort'))
          .orderBy(desc(groups.createdAt), asc(groups.id))
      : Promise.resolve([]),
  ]);

  const totalsRow = rowsOf<{
    totalDevices: number;
    iosDevices: number;
    androidDevices: number;
    reachablePeople: number;
  }>(totalsResult)[0] ?? {
    totalDevices: 0,
    iosDevices: 0,
    androidDevices: 0,
    reachablePeople: 0,
  };

  let cohorts: AdminPushCohortSummary[] = [];
  if (cohortsOn && cohortRows.length) {
      const cohortIds = cohortRows.map((c) => c.id);
      const idsSql = sql.join(
        cohortIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      );
      const [memberCountRows, reachRows, talkRows] = await Promise.all([
        db.execute(sql`
          SELECT gm.group_id AS "groupId", count(*)::int AS people
          FROM group_members gm
          WHERE gm.group_id IN (${idsSql})
          GROUP BY gm.group_id
        `),
        db.execute(sql`
          SELECT gm.group_id AS "groupId",
            count(DISTINCT pd.profile_id)::int AS "reachablePeople",
            count(DISTINCT pd.installation_id) FILTER (WHERE pd.platform = 'ios')::int AS "iosDevices",
            count(DISTINCT pd.installation_id) FILTER (WHERE pd.platform = 'android')::int AS "androidDevices"
          FROM group_members gm
          JOIN push_devices pd ON pd.profile_id = gm.profile_id
          JOIN sessions s ON s.id = pd.session_id AND s.expires_at > now()
          JOIN profiles p ON p.id = pd.profile_id AND p.type = 'human'
          WHERE gm.group_id IN (${idsSql})
          GROUP BY gm.group_id
        `),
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
          .where(and(inArray(groupMoments.groupId, cohortIds), isNull(groupMoments.removedAt)))
          .orderBy(asc(groupMoments.startsAt), asc(groupMoments.id)),
      ]);

      const peopleMap = new Map(
        rowsOf<{ groupId: string; people: number }>(memberCountRows).map((r) => [r.groupId, Number(r.people)]),
      );
      const reachMap = new Map(
        rowsOf<{ groupId: string; reachablePeople: number; iosDevices: number; androidDevices: number }>(
          reachRows,
        ).map((r) => [r.groupId, r]),
      );
      const talksByGroup = new Map<string, AdminPushCohortSummary['talks']>();
      for (const talk of talkRows) {
        const list = talksByGroup.get(talk.groupId) ?? [];
        list.push({
          id: talk.id,
          title: talk.title,
          speaker: talk.speaker,
          startsAt: talk.startsAt.toISOString(),
          endsAt: talk.endsAt.toISOString(),
        });
        talksByGroup.set(talk.groupId, list);
      }

      cohorts = cohortRows.map((c) => {
        const reach = reachMap.get(c.id);
        return {
          id: c.id,
          name: c.name,
          timezone: c.timezone ?? 'UTC',
          people: peopleMap.get(c.id) ?? 0,
          reachablePeople: Number(reach?.reachablePeople ?? 0),
          iosDevices: Number(reach?.iosDevices ?? 0),
          androidDevices: Number(reach?.androidDevices ?? 0),
          talks: talksByGroup.get(c.id) ?? [],
        };
      });
  }

  const recent = await hydrateSendRecords(db, recentRows);

  return {
    delivery: sender.status(),
    cohortsOn,
    totals: {
      totalDevices: Number(totalsRow.totalDevices ?? 0),
      iosDevices: Number(totalsRow.iosDevices ?? 0),
      androidDevices: Number(totalsRow.androidDevices ?? 0),
      reachablePeople: Number(totalsRow.reachablePeople ?? 0),
    },
    myDevices: {
      total: ownDevices.length,
      ios: ownDevices.filter((d) => d.platform === 'ios').length,
      android: ownDevices.filter((d) => d.platform === 'android').length,
    },
    cohorts,
    recent,
  };
}

export async function previewAdminPushAudience(
  db: WakaDb,
  input: z.infer<typeof adminPushPreviewSchema>,
  opts: { cohortsOn?: boolean; now?: Date } = {},
): Promise<AdminPushAudiencePreview> {
  const cohortsOn = opts.cohortsOn ?? cohortsAvailable();
  const now = opts.now ?? new Date();
  const uniqueGroupIds = [...new Set(input.groupIds ?? [])];

  if (input.audience === 'cohorts') {
    if (!cohortsOn) throw new AdminPushError('cohorts_off', 'Programs are turned off right now.');
    if (!uniqueGroupIds.length) {
      return {
        targetedProfiles: 0,
        targetedDevices: 0,
        iosDevices: 0,
        androidDevices: 0,
        quietDevices: 0,
        deliverableDevices: 0,
      };
    }
    const found = await db
      .select({ id: groups.id })
      .from(groups)
      .where(and(eq(groups.kind, 'cohort'), inArray(groups.id, uniqueGroupIds)));
    if (found.length !== uniqueGroupIds.length) {
      throw new AdminPushError('invalid_cohorts', 'One or more selected programs were not found.');
    }
  }

  const devices = await loadTargetDevices(db, input.audience, uniqueGroupIds);
  return summarizeTargets(devices, input.respectQuietHours ?? true, now).preview;
}

export async function sendAdminPush(
  db: WakaDb,
  input: z.infer<typeof adminPushSendSchema> & { sentByProfileId: string },
  deps: { cohortsOn?: boolean; sender?: PushSender; now?: Date } = {},
): Promise<{ duplicate: boolean; send: AdminPushSendRecord }> {
  const cohortsOn = deps.cohortsOn ?? cohortsAvailable();
  const sender = deps.sender ?? defaultPushSender;
  const now = deps.now ?? new Date();

  const uniqueGroupIds = input.audience === 'cohorts' ? [...new Set(input.groupIds ?? [])] : [];
  if (input.audience === 'cohorts') {
    if (!cohortsOn) throw new AdminPushError('cohorts_off', 'Programs are turned off right now.');
    if (!uniqueGroupIds.length) {
      throw new AdminPushError('cohorts_required', 'Select at least one program.');
    }
    const found = await db
      .select({ id: groups.id })
      .from(groups)
      .where(and(eq(groups.kind, 'cohort'), inArray(groups.id, uniqueGroupIds)));
    if (found.length !== uniqueGroupIds.length) {
      throw new AdminPushError('invalid_cohorts', 'One or more selected programs were not found.');
    }
  }

  let verifiedMomentId: string | null = null;
  if (input.groupMomentId) {
    if (input.audience !== 'cohorts' || !uniqueGroupIds.length) {
      throw new AdminPushError('invalid_moment', 'A linked talk requires selecting its program.');
    }
    const [moment] = await db
      .select({ id: groupMoments.id })
      .from(groupMoments)
      .where(
        and(
          eq(groupMoments.id, input.groupMomentId),
          inArray(groupMoments.groupId, uniqueGroupIds),
          isNull(groupMoments.removedAt),
        ),
      )
      .limit(1);
    if (!moment) {
      throw new AdminPushError('invalid_moment', 'The selected talk was not found in the chosen programs.');
    }
    verifiedMomentId = moment.id;
  }

  const deepLinkPath = input.deepLinkPath ?? '/';
  const respectQuietHours = input.respectQuietHours ?? true;
  const targets = await loadTargetDevices(db, input.audience, uniqueGroupIds);
  const { preview, deliverable } = summarizeTargets(targets, respectQuietHours, now);

  if (preview.targetedDevices === 0) {
    throw new AdminPushError('no_devices', 'No phones are registered for this audience yet.');
  }

  const deliveryStatus = sender.status();
  const unconfigured: PushPlatform[] = [];
  if (deliverable.some((d) => d.platform === 'ios') && !deliveryStatus.ios.configured) {
    unconfigured.push('ios');
  }
  if (deliverable.some((d) => d.platform === 'android') && !deliveryStatus.android.configured) {
    unconfigured.push('android');
  }
  if (unconfigured.length && deliverable.every((d) => unconfigured.includes(d.platform))) {
    throw new AdminPushError(
      'platform_unconfigured',
      `Push delivery credentials are not configured for ${unconfigured.join(', ')}.`,
      unconfigured,
    );
  }

  // Atomic idempotency claim BEFORE calling external push providers so concurrent
  // clicks or timeout retries can never broadcast duplicates.
  const [claimed] = await db
    .insert(adminPushSends)
    .values({
      requestId: input.requestId,
      sentByProfileId: input.sentByProfileId,
      audience: input.audience,
      groupIds: uniqueGroupIds,
      groupMomentId: verifiedMomentId,
      title: input.title,
      body: input.body,
      deepLinkPath,
      targetedProfiles: preview.targetedProfiles,
      targetedDevices: preview.targetedDevices,
      deliveredDevices: 0,
      failedDevices: 0,
      prunedDevices: 0,
      skippedQuiet: preview.quietDevices,
    })
    .onConflictDoNothing({ target: adminPushSends.requestId })
    .returning();

  if (!claimed) {
    const [existing] = await db
      .select()
      .from(adminPushSends)
      .where(eq(adminPushSends.requestId, input.requestId))
      .limit(1);
    const [hydrated] = await hydrateSendRecords(db, [existing!]);
    return { duplicate: true, send: hydrated! };
  }

  const messages: PushMessage[] = deliverable.map((device) => ({
    platform: device.platform,
    token: device.token,
    title: input.title,
    body: input.body,
    path: deepLinkPath,
  }));

  const results = messages.length
    ? await sender.sendBatch(messages, { deadlineMs: ADMIN_PUSH_BATCH_DEADLINE_MS })
    : [];
  const deadTokens: string[] = [];
  let deliveredDevices = 0;
  let failedDevices = 0;

  for (const outcome of results) {
    if (outcome.outcome === 'sent') {
      deliveredDevices += 1;
    } else if (outcome.outcome === 'dead') {
      deadTokens.push(outcome.token);
      failedDevices += 1;
    } else {
      failedDevices += 1;
    }
  }

  // Delete strictly by token (unique index) so a freshly rotated token on the same
  // installationId is never pruned by an in-flight batch.
  if (deadTokens.length) {
    await db.delete(pushDevices).where(inArray(pushDevices.token, deadTokens));
  }

  const [updated] = await db
    .update(adminPushSends)
    .set({
      deliveredDevices,
      failedDevices,
      prunedDevices: deadTokens.length,
    })
    .where(eq(adminPushSends.id, claimed.id))
    .returning();

  const [hydrated] = await hydrateSendRecords(db, [updated ?? claimed]);
  return { duplicate: false, send: hydrated! };
}

export async function sendAdminSelfTestPush(
  db: WakaDb,
  input: z.infer<typeof adminPushSelfTestSchema> & { profileId: string; locale: 'en-US' | 'ko-KR' },
  deps: { sender?: PushSender } = {},
): Promise<{
  targetedDevices: number;
  deliveredDevices: number;
  failedDevices: number;
  prunedDevices: number;
}> {
  const sender = deps.sender ?? defaultPushSender;
  const ownDevices = await loadOwnActiveDevices(db, input.profileId);
  if (!ownDevices.length) {
    throw new AdminPushError(
      'no_devices',
      'Your account has no registered phone yet. Turn on notifications in the WAKA mobile app first.',
    );
  }

  const deliveryStatus = sender.status();
  const unconfigured: PushPlatform[] = [];
  if (ownDevices.some((d) => d.platform === 'ios') && !deliveryStatus.ios.configured) unconfigured.push('ios');
  if (ownDevices.some((d) => d.platform === 'android') && !deliveryStatus.android.configured) unconfigured.push('android');
  if (unconfigured.length && ownDevices.every((d) => unconfigured.includes(d.platform))) {
    throw new AdminPushError(
      'platform_unconfigured',
      `Push delivery credentials are not configured for ${unconfigured.join(', ')}.`,
      unconfigured,
    );
  }

  const defaultTitle = input.locale === 'ko-KR' ? '와카 테스트 알림' : 'WAKA test notification';
  const defaultBody =
    input.locale === 'ko-KR'
      ? '푸시 알림이 이 기기까지 잘 도착했어요.'
      : 'Push notifications are reaching this phone.';

  const results = await sender.sendBatch(
    ownDevices.map((device) => ({
      platform: device.platform,
      token: device.token,
      title: input.title ?? defaultTitle,
      body: input.body ?? defaultBody,
      path: input.deepLinkPath ?? '/',
    })),
    { deadlineMs: ADMIN_PUSH_BATCH_DEADLINE_MS },
  );

  const deadTokens: string[] = [];
  let deliveredDevices = 0;
  let failedDevices = 0;
  for (const one of results) {
    if (one.outcome === 'sent') deliveredDevices += 1;
    else if (one.outcome === 'dead') {
      deadTokens.push(one.token);
      failedDevices += 1;
    } else {
      failedDevices += 1;
    }
  }
  if (deadTokens.length) {
    await db.delete(pushDevices).where(inArray(pushDevices.token, deadTokens));
  }

  return {
    targetedDevices: ownDevices.length,
    deliveredDevices,
    failedDevices,
    prunedDevices: deadTokens.length,
  };
}
