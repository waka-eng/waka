/**
 * Drizzle ORM schema — app-wide push notification device tokens and Admin Push
 * delivery audit log.
 *
 * Kept separate from `people_devices` / `people_tellings` (`schema-people.ts`),
 * which are strictly isolated to the `WAKA_PEOPLE` feature (`people-isolation.test.ts`).
 *
 * - `push_devices`: one row per installed mobile app (`installation_id`), bound
 *   to the signed-in profile and active session. Signing out deletes the session
 *   row and cascades away the device token automatically; erasing the account
 *   cascades from `profiles`.
 * - `admin_push_sends`: append-only idempotency and delivery ledger for admin
 *   push broadcasts. Stores aggregate counts only — never recipient identities
 *   or raw device tokens.
 */
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { groupMoments } from './schema-cohorts';
import { profiles } from './schema-profiles';
import { sessions } from './schema-sessions';

export const pushPlatformValues = ['ios', 'android'] as const;
export type PushPlatform = (typeof pushPlatformValues)[number];

export const pushDevices = pgTable(
  'push_devices',
  {
    /** One installation of the mobile app: generated once on the phone. */
    installationId: uuid('installation_id').primaryKey(),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    /** Session under which this token was registered: sign-out cascades deletion. */
    sessionId: uuid('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    platform: text('platform').$type<PushPlatform>().notNull(),
    token: text('token').notNull().unique('push_devices_token_unique'),
    /** UTC minute of the day at which it is 22:00 locally (0..1439), or null if unknown. */
    nightFrom: smallint('night_from'),
    /** Locale last reported by the device (`en-US` or `ko-KR`). */
    locale: text('locale').notNull().default('en-US'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    profileIdx: index('push_devices_profile_idx').on(table.profileId),
    sessionIdx: index('push_devices_session_idx').on(table.sessionId),
    shape: check(
      'push_devices_shape',
      sql`${table.platform} IN ('ios', 'android') AND char_length(${table.token}) BETWEEN 8 AND 4096 AND (${table.nightFrom} IS NULL OR ${table.nightFrom} BETWEEN 0 AND 1439) AND ${table.locale} IN ('en-US', 'ko-KR')`,
    ),
  }),
);

export type PushDevice = typeof pushDevices.$inferSelect;
export type NewPushDevice = typeof pushDevices.$inferInsert;

export const adminPushAudienceValues = ['cohorts', 'all'] as const;
export type AdminPushAudience = (typeof adminPushAudienceValues)[number];

export const adminPushSends = pgTable(
  'admin_push_sends',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Client-generated UUID preventing accidental double-sends on retry. */
    requestId: uuid('request_id').notNull().unique('admin_push_sends_request_id_unique'),
    sentByProfileId: uuid('sent_by_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    audience: text('audience').$type<AdminPushAudience>().notNull(),
    /** Selected cohort group IDs when `audience = 'cohorts'`; empty when `audience = 'all'`. */
    groupIds: uuid('group_ids').array().notNull().default(sql`'{}'::uuid[]`),
    /** Optional cohort schedule talk/visit that gave this notification its context. */
    groupMomentId: uuid('group_moment_id').references(() => groupMoments.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    body: text('body').notNull(),
    /** Validated internal app path opened when tapped (never an external URL). */
    deepLinkPath: text('deep_link_path').notNull().default('/'),
    targetedProfiles: integer('targeted_profiles').notNull().default(0),
    targetedDevices: integer('targeted_devices').notNull().default(0),
    deliveredDevices: integer('delivered_devices').notNull().default(0),
    failedDevices: integer('failed_devices').notNull().default(0),
    prunedDevices: integer('pruned_devices').notNull().default(0),
    skippedQuiet: integer('skipped_quiet').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    createdAtIdx: index('admin_push_sends_created_at_idx').on(table.createdAt),
    shape: check(
      'admin_push_sends_shape',
      sql`${table.audience} IN ('cohorts', 'all') AND char_length(btrim(${table.title})) BETWEEN 1 AND 120 AND char_length(btrim(${table.body})) BETWEEN 1 AND 300 AND char_length(${table.deepLinkPath}) BETWEEN 1 AND 240 AND ${table.targetedProfiles} >= 0 AND ${table.targetedDevices} >= 0 AND ${table.deliveredDevices} >= 0 AND ${table.failedDevices} >= 0 AND ${table.prunedDevices} >= 0 AND ${table.skippedQuiet} >= 0`,
    ),
  }),
);

export type AdminPushSend = typeof adminPushSends.$inferSelect;
export type NewAdminPushSend = typeof adminPushSends.$inferInsert;
