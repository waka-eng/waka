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
 *
 * WHO IS NOT TOLD, without anybody learning why: anybody for whom it is between 22:00 and
 * 09:00 or whose hour is not known, and anybody who said something of danger or whose newest
 * save is hard, for the two days home itself is quiet (`still-days.ts`). No admin can turn
 * that off, and it is not kept for later.
 *
 * WHAT AN ADMIN SEES: no number under five, and nothing goes to fewer than five. AND NOTHING SAID COUNTS
 * THOSE WITH SUCH A DAY (2026-12-31): the one total of everybody not told went from 6 to 7 between two looks
 * at the same noon, and that was somebody. So what is counted is the night and the hours nobody knows, by the clock alone;
 * and what was delivered, failed or cleaned up is not said, not even that it was all or none, and an answer takes as long
 * when nobody was told: with four sleeping phones beside one person, or one kind of phone that has no key, each would be that person's day.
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
import { heldBack, OUTCOMES_FLOOR, tooFew } from './outcomes-report.js';
import { peopleAvailable } from './people-base.js';
import {
  defaultPushSender,
  type PushDeliveryStatus,
  type PushMessage,
  type PushSender,
} from './push-sender.js';
import { homeIsStill, newestIsHard } from './still-days.js';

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

/** An hour nobody knows is a night. */
export function isDeviceInQuietHours(nightFrom: number | null, now = new Date()): boolean {
  if (nightFrom === null || !Number.isInteger(nightFrom) || nightFrom < 0 || nightFrom > 1439) {
    return true;
  }
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const elapsed = (((utcMinutes - nightFrom) % 1440) + 1440) % 1440;
  return elapsed < QUIET_WINDOW_MINUTES;
}

/** When their next night begins: a phone that was off until then is not told at all. */
const nightBegins = (nightFrom: number, now: Date): Date =>
  new Date(now.getTime() + ((nightFrom - now.getUTCHours() * 60 - now.getUTCMinutes() + 1440) % 1440) * 60_000);
/** An admin's try on their own phone: by their own press, so at any hour, and for as long as they look. */
const TRY_LASTS_MS = 10 * 60_000;
/** How long a send takes at least: sending to nobody would be over at once. */
const AT_LEAST_MS = 2_500;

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
      | 'too_few_people'
      | 'platform_unconfigured',
    message: string,
    readonly unconfiguredPlatforms?: PushPlatform[],
  ) {
    super(message);
  }
}

export interface PushAvailability {
  /** True only when this server can reach this kind of phone: what makes the app ask. */
  available: boolean;
  /** True when the user has a cohort seat, so the one-time home offer may appear. */
  offer: boolean;
  /** True when `WAKA_PEOPLE` is enabled so the client can also mirror device state there. */
  peopleEnabled: boolean;
  registeredDevices: number;
}

export async function getPushAvailability(
  db: WakaDb,
  profileId: string,
  opts: { platform?: PushPlatform; cohortsOn?: boolean; peopleOn?: boolean; sender?: Pick<PushSender, 'status'> } = {},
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
    available: Boolean(opts.platform && (opts.sender ?? defaultPushSender).status()[opts.platform].configured),
    offer: hasCohortSeat,
    peopleEnabled,
    registeredDevices: Number(deviceCountRow?.count ?? 0),
  };
}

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
): Promise<void> {
  await db.transaction(async (tx) => {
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

    await tx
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
      });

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
  });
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
  /** Which of the programs asked for they are in (of all, for everybody), as one string. */
  among: string;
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
      SELECT pd.installation_id AS "installationId",
        pd.profile_id AS "profileId",
        pd.platform,
        pd.token,
        pd.night_from AS "nightFrom",
        string_agg(gm.group_id::text, ' ' ORDER BY gm.group_id) AS among
      FROM push_devices pd
      JOIN sessions s ON s.id = pd.session_id AND s.expires_at > now()
      JOIN profiles p ON p.id = pd.profile_id AND p.type = 'human'
      JOIN group_members gm ON gm.profile_id = pd.profile_id
      JOIN groups g ON g.id = gm.group_id AND g.kind = 'cohort'
      WHERE gm.group_id IN (${idsSql})
      GROUP BY pd.installation_id
      ORDER BY pd.installation_id
    `);
    return rowsOf<ActiveTargetDevice>(result);
  }
  const result = await db.execute(sql`
    SELECT pd.installation_id AS "installationId",
      pd.profile_id AS "profileId",
      pd.platform,
      pd.token,
      pd.night_from AS "nightFrom",
      coalesce((SELECT string_agg(gm.group_id::text, ' ' ORDER BY gm.group_id) FROM group_members gm
        JOIN groups g ON g.id = gm.group_id AND g.kind = 'cohort' WHERE gm.profile_id = pd.profile_id), '') AS among
    FROM push_devices pd
    JOIN sessions s ON s.id = pd.session_id AND s.expires_at > now()
    JOIN profiles p ON p.id = pd.profile_id AND p.type = 'human'
    ORDER BY pd.installation_id
  `);
  return rowsOf<ActiveTargetDevice>(result);
}

async function loadOwnActiveDevices(db: WakaDb, profileId: string): Promise<Array<Omit<ActiveTargetDevice, 'among'>>> {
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
  return rowsOf<Omit<ActiveTargetDevice, 'among'>>(result);
}

/** Null, here and below: too small to say. */
export interface AdminPushAudiencePreview {
  /** Fewer than five people have a phone here: nothing can be sent, and nothing else is said. */
  tooFew: boolean;
  targetedProfiles: number | null;
  targetedDevices: number | null;
  iosDevices: number | null;
  androidDevices: number | null;
  /** People for whom it is night, or whose hour nobody knows. Who is let alone is in no number. */
  notSentNow: number | null;
  /** It is night, or an hour nobody knows, for every one of them: by the clock alone. */
  nobodyNow: boolean;
}

/** How many phones, by kind: both kinds or neither, since one is the rest of the other. */
interface Phones { people: number; devices: number; ios: number; android: number; iosPeople: number; androidPeople: number }
function shownPhones(n: Phones): { devices: number | null; ios: number | null; android: number | null } {
  const devices = tooFew(n.people) ? null : n.devices;
  return devices === null || tooFew(n.iosPeople) || tooFew(n.androidPeople)
    ? { devices, ios: null, android: null }
    : { devices, ios: n.ios, android: n.android };
}
function phonesOf(devices: ReadonlyArray<Pick<ActiveTargetDevice, 'profileId' | 'platform'>>): Phones {
  const ios = devices.filter((d) => d.platform === 'ios'), android = devices.filter((d) => d.platform !== 'ios');
  const people = (some: typeof devices) => new Set(some.map((d) => d.profileId)).size;
  return { people: people(devices), devices: devices.length, ios: ios.length, android: android.length, iosPeople: people(ios), androidPeople: people(android) };
}

/**
 * ONE NUMBER TAKEN FROM ANOTHER. 22 in one program and 25 with a small one beside it say that
 * the small one has three. So a total of several is said only where every program chosen has five
 * people, and what one adds, and what they share, is five or nobody. Of everybody the same is
 * asked of those who are in no program of five. A program of nobody counts as a small one, or
 * the missing number would say that somebody is there.
 */
function togetherOf(devices: readonly ActiveTargetDevice[], programs: readonly string[] | 'everybody'): { alone: boolean; held: boolean } {
  const per = new Map<string, Set<string>>(programs === 'everybody' ? [] : programs.map((id) => [id, new Set<string>()]));
  const all = new Set(devices.map((d) => d.profileId));
  for (const d of devices) for (const id of d.among.split(' ').filter(Boolean)) per.set(id, (per.get(id) ?? new Set()).add(d.profileId));
  const without = (some: Array<Set<string>>) => { const seen = new Set(some.flatMap((one) => [...one])); return all.size - seen.size; };
  const sets = [...per.values()], large = sets.filter((one) => one.size >= OUTCOMES_FLOOR);
  if (programs === 'everybody') return { alone: sets.length === 0, held: large.length > 0 && without(large) < OUTCOMES_FLOOR };
  if (programs.length < 2) return { alone: true, held: false };
  return {
    alone: false,
    held: large.length < sets.length || sets.some((one) => tooFew(without(sets.filter((other) => other !== one))))
      || tooFew(sets.reduce((sum, one) => sum + one.size, 0) - all.size),
  };
}

const ASKED_AT_ONCE = 8;
/** Danger, or a calm day. When it cannot be read they are let alone. */
const isLetAlone = async (db: WakaDb, profileId: string, now: Date): Promise<boolean> =>
  (await homeIsStill(db, profileId, now).catch(() => true)) || newestIsHard(db, profileId, now).catch(() => true);

async function readAudience(
  db: WakaDb,
  devices: readonly ActiveTargetDevice[],
  programs: readonly string[] | 'everybody',
  now: Date,
  toSend = false,
): Promise<{ preview: AdminPushAudiencePreview; awake: ActiveTargetDevice[]; deliverable: ActiveTargetDevice[] }> {
  const phones = phonesOf(devices);
  const awake = devices.filter((d) => !isDeviceInQuietHours(d.nightFrom, now));
  const waiting = [...new Set(awake.map((d) => d.profileId))], told = new Set<string>();
  const notSent = phones.people - waiting.length;
  /* Only for a send: a look is not longer for it either. */
  if (toSend) await Promise.all(Array.from({ length: Math.min(ASKED_AT_ONCE, waiting.length) }, async () => {
    for (let id = waiting.pop(); id; id = waiting.pop()) if (!(await isLetAlone(db, id, now))) told.add(id);
  }));

  const { alone, held } = togetherOf(devices, programs);
  /* The kinds of phone, and the night, are said of one program by itself: two such numbers have no floor between them. */
  const notSentNow = !alone || notSent < OUTCOMES_FLOOR ? null : heldBack(notSent, phones.people);
  const deliverable = devices.filter((d) => told.has(d.profileId) && awake.includes(d));
  const few = phones.people < OUTCOMES_FLOOR, shown = shownPhones(phones), night = phones.people > 0 && notSent === phones.people;
  return {
    deliverable,
    awake,
    preview: {
      tooFew: few,
      targetedProfiles: held || few ? null : phones.people,
      targetedDevices: held || few ? null : shown.devices,
      iosDevices: alone && !few ? shown.ios : null,
      androidDevices: alone && !few ? shown.android : null,
      notSentNow,
      nobodyNow: night && !few,
    },
  };
}

export interface AdminPushCohortSummary {
  id: string;
  name: string;
  timezone: string;
  people: number | null;
  reachablePeople: number | null;
  totalDevices: number | null;
  iosDevices: number | null;
  androidDevices: number | null;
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
  /** "unfinished": it was begun, and how far it went is not known (still going, or broken off). It is never begun again. "none": by the clock and our keys no phone could be told. */
  state: 'sent' | 'none' | 'unfinished';
  targetedProfiles: number | null;
  targetedDevices: number | null;
  /** People, as in the preview. */
  notSentNow: number | null;
  createdAt: string;
}

export interface AdminPushOverview {
  delivery: PushDeliveryStatus;
  cohortsOn: boolean;
  totals: {
    totalDevices: number | null;
    iosDevices: number | null;
    androidDevices: number | null;
    reachablePeople: number | null;
  };
  myDevices: {
    total: number;
    ios: number;
    android: number;
  };
  cohorts: AdminPushCohortSummary[];
  recent: AdminPushSendRecord[];
}

/**
 * WHAT IS SAID OF ONE SEND. Its row is written before it goes, with the people and no phones:
 * a row with people and no phones is one that was begun and not finished. `skipped_quiet` holds
 * people since 2026-12-31, and only where the number may be shown: a small one is not kept.
 * `delivered_devices` holds every phone it was for, or 0 where none could be told, and `failed_devices` and `pruned_devices` nothing.
 * Where the total is held back it is not kept either: nobody, and one phone in place of how many.
 */
function countsOf(row: typeof adminPushSends.$inferSelect): Pick<AdminPushSendRecord, 'state' | 'targetedProfiles' | 'targetedDevices' | 'notSentNow'> {
  const targetedProfiles = row.targetedProfiles === 0 ? null : heldBack(row.targetedProfiles);
  if (row.targetedDevices === 0) return { state: 'unfinished', targetedProfiles, targetedDevices: null, notSentNow: null };
  const notSentNow = row.skippedQuiet < OUTCOMES_FLOOR ? null : row.skippedQuiet;
  return {
    state: row.deliveredDevices === 0 ? 'none' : 'sent',
    targetedProfiles,
    targetedDevices: targetedProfiles === null ? null : heldBack(row.targetedDevices),
    notSentNow,
  };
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
    ...countsOf(row),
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

  const [everyDevice, ownDevices, recentRows] = await Promise.all([
    loadTargetDevices(db, 'all', []),
    loadOwnActiveDevices(db, adminProfileId),
    db
      .select()
      .from(adminPushSends)
      .orderBy(desc(adminPushSends.createdAt), desc(adminPushSends.id))
      .limit(MAX_RECENT_SENDS),
  ]);

  const nobody: Phones = { people: 0, devices: 0, ios: 0, android: 0, iosPeople: 0, androidPeople: 0 };
  const everybody = phonesOf(everyDevice), shown = shownPhones(everybody), { alone, held } = togetherOf(everyDevice, 'everybody');

  let cohorts: AdminPushCohortSummary[] = [];
  if (cohortsOn) {
    const cohortRows = await db
      .select({
        id: groups.id,
        name: groups.name,
        timezone: groups.timezone,
      })
      .from(groups)
      .where(eq(groups.kind, 'cohort'))
      .orderBy(desc(groups.createdAt), asc(groups.id));

    if (cohortRows.length) {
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
            count(DISTINCT pd.profile_id)::int AS people,
            count(*)::int AS devices,
            count(*) FILTER (WHERE pd.platform = 'ios')::int AS ios,
            count(*) FILTER (WHERE pd.platform = 'android')::int AS android,
            count(DISTINCT pd.profile_id) FILTER (WHERE pd.platform = 'ios')::int AS "iosPeople",
            count(DISTINCT pd.profile_id) FILTER (WHERE pd.platform = 'android')::int AS "androidPeople"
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
        rowsOf<Phones & { groupId: string }>(reachRows).map((r) => [r.groupId, r]),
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
        const reach = reachMap.get(c.id) ?? nobody, phones = shownPhones(reach);
        return {
          id: c.id,
          name: c.name,
          timezone: c.timezone ?? 'UTC',
          people: heldBack(peopleMap.get(c.id) ?? 0),
          reachablePeople: heldBack(reach.people),
          totalDevices: phones.devices,
          iosDevices: phones.ios,
          androidDevices: phones.android,
          talks: talksByGroup.get(c.id) ?? [],
        };
      });
    }
  }

  const recent = await hydrateSendRecords(db, recentRows);

  return {
    delivery: sender.status(),
    cohortsOn,
    totals: {
      totalDevices: held ? null : shown.devices,
      iosDevices: alone ? shown.ios : null,
      androidDevices: alone ? shown.android : null,
      reachablePeople: held ? null : heldBack(everybody.people),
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
      return (await readAudience(db, [], [], now)).preview;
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
  return (await readAudience(db, devices, input.audience === 'all' ? 'everybody' : uniqueGroupIds, now)).preview;
}

export async function sendAdminPush(
  db: WakaDb,
  input: z.infer<typeof adminPushSendSchema> & { sentByProfileId: string },
  deps: { cohortsOn?: boolean; sender?: PushSender; now?: Date; atLeastMs?: number } = {},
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
  const targets = await loadTargetDevices(db, input.audience, uniqueGroupIds);
  const evenly = new Promise<void>((done) => { setTimeout(done, deps.atLeastMs ?? AT_LEAST_MS); });
  const { preview, awake, deliverable } = await readAudience(db, targets, input.audience === 'all' ? 'everybody' : uniqueGroupIds, now, true);
  if (preview.tooFew) {
    throw new AdminPushError('too_few_people', 'Fewer than five people can be reached here, so nothing was sent.');
  }

  /* By all of them, not by who is told now: an answer that changed with that would say something of them. */
  const deliveryStatus = sender.status();
  const unconfigured = (['ios', 'android'] as const).filter((one) => targets.some((d) => d.platform === one) && !deliveryStatus[one].configured);
  if (targets.every((d) => (unconfigured as PushPlatform[]).includes(d.platform))) {
    throw new AdminPushError(
      'platform_unconfigured',
      `Push delivery credentials are not configured for ${unconfigured.join(', ')}.`,
      unconfigured,
    );
  }

  /* BEFORE IT GOES. Whoever writes the row sends; the same request again, at the same moment or
     after a crash, finds it here. Nobody can know then who was told, so nobody is told twice. */
  const toSet = `{${uniqueGroupIds.join(',')}}`;
  /* AND THE SAME WORDS TO THE SAME PEOPLE: two admins pressing at once, or one whose page was loaded again, ask with
     another id. For ten minutes that is the same notice, unless it reached nobody. */
  const same = and(eq(adminPushSends.audience, input.audience), eq(adminPushSends.title, input.title), eq(adminPushSends.body, input.body),
    sql`${adminPushSends.groupIds} @> ${toSet}::uuid[] AND ${adminPushSends.groupIds} <@ ${toSet}::uuid[]`, sql`${adminPushSends.createdAt} > now() - interval '10 minutes'`,
    sql`NOT (${adminPushSends.targetedDevices} > 0 AND ${adminPushSends.deliveredDevices} = 0)`);
  const { begun, first } = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`push:${input.audience}:${input.title}:${input.body}`}, 0))`);
    const [first] = await tx.select().from(adminPushSends).where(same).orderBy(desc(adminPushSends.createdAt)).limit(1);
    if (first) return { begun: undefined, first };
    const [begun] = await tx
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
        targetedProfiles: preview.targetedProfiles ?? 0,
      })
      .onConflictDoNothing({ target: adminPushSends.requestId })
      .returning();
    return { begun, first: undefined };
  });
  if (!begun) {
    const held = first ?? (await db.select().from(adminPushSends).where(eq(adminPushSends.requestId, input.requestId)).limit(1))[0];
    const [hydrated] = await hydrateSendRecords(db, [held!]);
    return { duplicate: true, send: hydrated! };
  }

  const messages: PushMessage[] = deliverable.map((device) => ({
    platform: device.platform,
    token: device.token,
    title: input.title,
    body: input.body,
    path: deepLinkPath,
    until: nightBegins(device.nightFrom!, now),
  }));
  const results = messages.length ? await sender.sendBatch(messages, { deadlineMs: ADMIN_PUSH_BATCH_DEADLINE_MS }) : [];
  const dead = results.filter((one) => one.outcome === 'dead').map((one) => one.token);
  /* By the clock and our keys alone. That every phone refused it is for whoever keeps the keys: whether one took it can be one person. */
  const none = awake.every((d) => (unconfigured as PushPlatform[]).includes(d.platform));
  if (results.length && !results.some((one) => one.outcome === 'sent')) console.error('admin push: no phone took it');
  const [finished] = await db
    .update(adminPushSends)
    .set({
      targetedDevices: preview.targetedDevices ?? 1,
      deliveredDevices: none ? 0 : (preview.targetedDevices ?? 1),
      skippedQuiet: preview.notSentNow ?? 0,
    })
    .where(eq(adminPushSends.id, begun.id))
    .returning();
  await forgetDead(db, dead);

  const [hydrated] = await hydrateSendRecords(db, [finished ?? begun]);
  await evenly;
  return { duplicate: false, send: hydrated! };
}

/** By the address itself: a phone that has got a new one while the batch was under way keeps it. */
async function forgetDead(db: WakaDb, tokens: string[]): Promise<void> {
  if (tokens.length) await db.delete(pushDevices).where(inArray(pushDevices.token, tokens));
}

export async function sendAdminSelfTestPush(
  db: WakaDb,
  input: z.infer<typeof adminPushSelfTestSchema> & { profileId: string; locale: 'en-US' | 'ko-KR' },
  deps: { sender?: PushSender; now?: Date } = {},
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
      until: new Date((deps.now ?? new Date()).getTime() + TRY_LASTS_MS),
    })),
    { deadlineMs: ADMIN_PUSH_BATCH_DEADLINE_MS },
  );

  const dead = results.filter((one) => one.outcome === 'dead').map((one) => one.token);
  const deliveredDevices = results.filter((one) => one.outcome === 'sent').length;
  await forgetDead(db, dead);

  return {
    targetedDevices: ownDevices.length,
    deliveredDevices,
    failedDevices: results.length - deliveredDevices,
    prunedDevices: dead.length,
  };
}
