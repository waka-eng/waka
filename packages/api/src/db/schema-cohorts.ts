/**
 * Drizzle ORM schema — a cohort's moments, its members' consent, and the
 * saves its members put in it (goal `the-week-comes-home`, task group C).
 *
 * A cohort is a `groups` row with `kind = 'cohort'`. These tables hang off it:
 *
 *   `group_moments`      the week's schedule: a talk, visit or coffee chat,
 *                        with its time window.
 *   `group_consents`     each member's yes to the cohort's notice, with the
 *                        notice version and the language it was read in.
 *   `group_inspirations` one row per save its owner put in the cohort. This
 *                        is the ONLY way a cohort sees an inspiration; the
 *                        room-era `inspirations.visibility` is not read.
 *   `cohort_groupings`, `cohort_grouping_members`
 *                        the teams, buses and tours the organizer set up, and
 *                        which of them each student says they are in.
 *
 * TENANCY IS THE DATABASE'S JOB. A `group_inspirations` row carries three
 * composite foreign keys, so Postgres refuses it unless:
 *   - the inspiration belongs to the row's profile
 *     (`(profile_id, inspiration_id) → inspirations (profile_id, id)`),
 *   - that profile is a current member of the group
 *     (`(group_id, profile_id) → group_members (group_id, profile_id)`,
 *     cascading, so leaving takes the member's rows with it), and
 *   - a named moment belongs to the same group
 *     (`(group_id, group_moment_id) → group_moments (group_id, id)`).
 */
import { sql } from 'drizzle-orm';
import { bigint, check, foreignKey, index, jsonb, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { groupMembers, groups } from './schema-groups';
import { inspirations } from './schema-inspirations';
import { principles } from './schema-principles';
import { profiles } from './schema-profiles';

export const cohortGroupingKindValues = ['team', 'bus', 'tour'] as const;
export type CohortGroupingKind = (typeof cohortGroupingKindValues)[number];

/** One team, bus or tour of the week, set up by the organizer (goal `the-week-comes-home`, Phase 9). */
export const cohortGroupings = pgTable('cohort_groupings', {
  id: uuid('id').primaryKey().defaultRandom(),
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<CohortGroupingKind>().notNull(),
  label: text('label').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  /** What a moment and a membership point at, so neither can name another cohort's grouping or call a team a tour. */
  groupIdUnique: unique('cohort_groupings_group_id_id_unique').on(table.groupId, table.id),
  groupIdKindUnique: unique('cohort_groupings_group_id_id_kind_unique').on(table.groupId, table.id, table.kind),
  kindCheck: check('cohort_groupings_kind_check', sql`${table.kind} IN ('team', 'bus', 'tour')`),
  labelCheck: check('cohort_groupings_label_check', sql`length(btrim(${table.label})) BETWEEN 1 AND 60`),
}));

export type CohortGrouping = typeof cohortGroupings.$inferSelect;

/**
 * What a student says they are in. THEIR OWN WORD, never a list somebody
 * uploaded, and nobody else is served it: the organizer reads totals held to
 * the small-number floor (`lib/cohort-groupings.ts`).
 *
 * The database holds that a person is a member of the cohort (and the row goes
 * with the seat), that the grouping is that cohort's and of that kind, and that
 * nobody is in two teams or two buses. `kind` is here for that last one.
 */
export const cohortGroupingMembers = pgTable('cohort_grouping_members', {
  groupId: uuid('group_id').notNull(),
  profileId: uuid('profile_id').notNull(),
  groupingId: uuid('grouping_id').notNull(),
  kind: text('kind').$type<CohortGroupingKind>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ name: 'cohort_grouping_members_pk', columns: [table.groupingId, table.profileId] }),
  groupingFk: foreignKey({ columns: [table.groupId, table.groupingId, table.kind], foreignColumns: [cohortGroupings.groupId, cohortGroupings.id, cohortGroupings.kind],
    name: 'cohort_grouping_members_grouping_fk' }).onDelete('cascade'),
  memberFk: foreignKey({ columns: [table.groupId, table.profileId], foreignColumns: [groupMembers.groupId, groupMembers.profileId],
    name: 'cohort_grouping_members_member_fk' }).onDelete('cascade'),
  oneOfAKind: uniqueIndex('cohort_grouping_members_one_team_one_bus').on(table.groupId, table.profileId, table.kind).where(sql`${table.kind} <> 'tour'`),
  personIdx: index('cohort_grouping_members_person_idx').on(table.groupId, table.profileId),
}));

export type CohortGroupingMember = typeof cohortGroupingMembers.$inferSelect;

export const groupMomentTranscriptStatusValues = ['none', 'pending', 'done', 'failed'] as const;
export type GroupMomentTranscriptStatus = (typeof groupMomentTranscriptStatusValues)[number];

export const groupMoments = pgTable('group_moments', {
  id: uuid('id').primaryKey().defaultRandom(),
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  speaker: text('speaker'),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  /** The program's one recording of this moment (ruling 7); task F3 fills it. */
  recordingAttachmentId: uuid('recording_attachment_id'),
  transcriptStatus: text('transcript_status').$type<GroupMomentTranscriptStatus>().notNull().default('none'),
  /** Off the schedule. The row stays, for whoever wrote a note in it: the note
      is found by its talk (`lib/cohorts.ts`, `listMoments`). To everybody else,
      the organizer too, the talk is gone, and nothing says why it was kept. */
  removedAt: timestamp('removed_at', { withTimezone: true }),
  /** Whose moment it is when it is not everybody's: one tour, one bus's ride, one team's hour. Null: everybody's. */
  groupingId: uuid('grouping_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  groupIdUnique: unique('group_moments_group_id_id_unique').on(table.groupId, table.id),
  groupingFk: foreignKey({ columns: [table.groupId, table.groupingId], foreignColumns: [cohortGroupings.groupId, cohortGroupings.id], name: 'group_moments_grouping_fk' }),
  groupStartsIdx: index('group_moments_group_starts_idx').on(table.groupId, table.startsAt),
  window: check('group_moments_window', sql`${table.endsAt} > ${table.startsAt}`),
  title: check('group_moments_title', sql`length(btrim(${table.title})) BETWEEN 1 AND 200`),
  transcript: check('group_moments_transcript_status', sql`${table.transcriptStatus} IN ('none', 'pending', 'done', 'failed')`),
}));

export type GroupMoment = typeof groupMoments.$inferSelect;

export const groupConsents = pgTable('group_consents', {
  id: uuid('id').primaryKey().defaultRandom(),
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  profileId: uuid('profile_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  noticeVersion: text('notice_version').notNull(),
  /** The language the notice was shown in, e.g. `ko-KR`. */
  locale: text('locale').notNull(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }).notNull().defaultNow(),
  /** Set when the member leaves; the yes is kept as a record until erasure. */
  withdrawnAt: timestamp('withdrawn_at', { withTimezone: true }),
}, (table) => ({
  groupProfileIdx: index('group_consents_group_profile_idx').on(table.groupId, table.profileId),
  profileIdx: index('group_consents_profile_idx').on(table.profileId),
}));

export type GroupConsent = typeof groupConsents.$inferSelect;

export const groupInspirations = pgTable('group_inspirations', {
  groupId: uuid('group_id').notNull(),
  inspirationId: uuid('inspiration_id').notNull(),
  profileId: uuid('profile_id').notNull(),
  groupMomentId: uuid('group_moment_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ name: 'group_inspirations_pk', columns: [table.groupId, table.inspirationId] }),
  inspirationFk: foreignKey({ columns: [table.profileId, table.inspirationId], foreignColumns: [inspirations.profileId, inspirations.id],
    name: 'group_inspirations_inspiration_fk' }).onDelete('cascade'),
  memberFk: foreignKey({ columns: [table.groupId, table.profileId], foreignColumns: [groupMembers.groupId, groupMembers.profileId],
    name: 'group_inspirations_member_fk' }).onDelete('cascade'),
  momentFk: foreignKey({ columns: [table.groupId, table.groupMomentId], foreignColumns: [groupMoments.groupId, groupMoments.id],
    name: 'group_inspirations_moment_fk' }),
  groupMomentIdx: index('group_inspirations_group_moment_idx').on(table.groupId, table.groupMomentId),
  profileIdx: index('group_inspirations_profile_idx').on(table.profileId),
}));

export type GroupInspiration = typeof groupInspirations.$inferSelect;

/**
 * "We met": one press by a pod member that the pod met in person (goal
 * `the-week-comes-home`, Phase 11 and the mission measure,
 * `lib/cohort-baseline.ts`, `--mission`). Pressed in the pod's own part of the
 * cohort place (`setPodMet`). Several members pressing for the
 * same meeting are one meeting: the measure counts distinct days. A row goes
 * when its presser leaves the pod or is erased.
 */
export const podMeetings = pgTable('pod_meetings', {
  id: uuid('id').primaryKey().defaultRandom(),
  groupId: uuid('group_id').notNull(),
  profileId: uuid('profile_id').notNull(),
  metAt: timestamp('met_at', { withTimezone: true }).notNull().defaultNow(),
  /** In person or online, as the one who pressed said (null: not said). */
  how: text('how'),
}, (table) => ({
  howCheck: check('pod_meetings_how_check', sql`${table.how} IS NULL OR ${table.how} IN ('in_person', 'online')`),
  memberFk: foreignKey({ columns: [table.groupId, table.profileId], foreignColumns: [groupMembers.groupId, groupMembers.profileId],
    name: 'pod_meetings_member_fk' }).onDelete('cascade'),
  groupMetIdx: index('pod_meetings_group_met_idx').on(table.groupId, table.metAt),
}));

export type PodMeeting = typeof podMeetings.$inferSelect;

/**
 * ONE PRINCIPLE ITS OWNER PUT IN A COHORT (goal `principles-find-people`,
 * phase 5). The ONLY way a cohort reads a principle: every such read joins
 * this row by principle, owner AND `statement_revision`, so a sentence that
 * was rewritten after the yes has nothing to join to and is shared with
 * nobody until its owner chooses again.
 *
 * THE YES IS FOR THAT EXACT SENTENCE. `statement_revision` is the revision
 * the owner was reading when they said yes; `consent_version` and
 * `consent_locale` say which wording they were shown and in which language.
 * This is its own consent, not the cohort's notice.
 *
 * TENANCY IS THE DATABASE'S JOB, as for `group_inspirations`:
 *   - the principle belongs to the row's profile
 *     (`(profile_id, principle_id) → principles (profile_id, id)`, cascading),
 *   - that profile is a current member of the group
 *     (`(group_id, profile_id) → group_members`, cascading, so leaving and
 *     erasure take the row with them).
 */
export const groupPrinciples = pgTable('group_principles', {
  groupId: uuid('group_id').notNull(),
  principleId: uuid('principle_id').notNull(),
  profileId: uuid('profile_id').notNull(),
  statementRevision: bigint('statement_revision', { mode: 'bigint' }).notNull(),
  consentVersion: text('consent_version').notNull(),
  consentLocale: text('consent_locale').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ name: 'group_principles_pk', columns: [table.groupId, table.principleId] }),
  principleFk: foreignKey({ columns: [table.profileId, table.principleId], foreignColumns: [principles.profileId, principles.id],
    name: 'group_principles_principle_fk' }).onDelete('cascade'),
  memberFk: foreignKey({ columns: [table.groupId, table.profileId], foreignColumns: [groupMembers.groupId, groupMembers.profileId],
    name: 'group_principles_member_fk' }).onDelete('cascade'),
  profileIdx: index('group_principles_profile_idx').on(table.profileId),
  revision: check('group_principles_revision', sql`${table.statementRevision} >= 1`),
}));

export type GroupPrinciple = typeof groupPrinciples.$inferSelect;

/**
 * WHO KEPT THE SAME, WORKED OUT ONCE FOR A WHOLE COHORT (`lib/who-else.ts`), so
 * that a hall opening one page together does not each read everybody's vectors.
 * `said` holds ids and nothing else: the people, and under each placed save the
 * few of them to name. No word, no vector, no score.
 *
 * NEVER BELIEVED BY ITSELF. `madeFrom` is a fingerprint of everything the answer
 * rests on; it is worked out again in the query that reads the row, and the row
 * is not used unless they are the same. Who may be named is asked again there too.
 * One row for everybody apart from nobody, and one for each set of people somebody
 * is apart from (`without`, a hash of who). Served by no door as it is, in no
 * export, and gone with an erased account (`forgetAlike`).
 */
export const groupAlike = pgTable('group_alike', {
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  without: text('without').notNull(),
  madeFrom: text('made_from').notNull(),
  /** When the reading it was made from began. */
  readAt: timestamp('read_at', { withTimezone: true }).notNull(),
  said: jsonb('said').$type<{ people: string[]; saves: Record<string, number[]> }>().notNull(),
}, (table) => ({
  pk: primaryKey({ name: 'group_alike_pk', columns: [table.groupId, table.without] }),
}));
