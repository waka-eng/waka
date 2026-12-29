/**
 * PODS, PROPOSED AND DECIDED (goal `the-week-comes-home`, task F4; ruling 2).
 *
 *   `pod_opt_ins`          a cohort member's yes to being put in a pod, with
 *                          the city they gave, if any. No yes, no pod.
 *   `pod_proposals`        what the pod former proposes: a group of members,
 *                          one line (written by a person until ruling 4 allows
 *                          the model), and the trace of what it read. A
 *                          proposal is never a pod: the organizer approves,
 *                          edits or rejects it, and approval makes the pod.
 *   `pod_proposal_members` who is in a proposal.
 *
 * Every member row points at `group_members (group_id, profile_id)` and goes
 * with the seat: leaving or erasing takes a person out of every opt-in and
 * proposal by cascade.
 */
import { sql } from 'drizzle-orm';
import { boolean, check, foreignKey, index, jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { groupMembers, groups } from './schema-groups';
import { profiles } from './schema-profiles';

export const podOptIns = pgTable('pod_opt_ins', {
  groupId: uuid('group_id').notNull(),
  profileId: uuid('profile_id').notNull(),
  /** Where they live, as they wrote it; pods prefer the same city. */
  city: text('city'),
  optedAt: timestamp('opted_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ name: 'pod_opt_ins_pk', columns: [table.groupId, table.profileId] }),
  memberFk: foreignKey({ columns: [table.groupId, table.profileId], foreignColumns: [groupMembers.groupId, groupMembers.profileId],
    name: 'pod_opt_ins_member_fk' }).onDelete('cascade'),
}));

export type PodOptIn = typeof podOptIns.$inferSelect;

export const podProposalStatusValues = ['proposed', 'approved', 'rejected'] as const;

export const podProposals = pgTable('pod_proposals', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** The cohort. */
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('proposed'),
  /** One line for the pod, shown to its members. Null until written. */
  line: text('line'),
  /** How the former decided: rule version, model (none), where it read
      (`group_inspirations`) and the mean pull. Never a person: the per-member
      part (save ids, talks, city) is read at listing time from rows that go
      with the person, so a no, leaving or erasure leaves nothing here. */
  trace: jsonb('trace').notNull(),
  /** The pod, once approved. */
  podGroupId: uuid('pod_group_id').references(() => groups.id, { onDelete: 'set null' }),
  proposedAt: timestamp('proposed_at', { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  decidedByProfileId: uuid('decided_by_profile_id').references(() => profiles.id, { onDelete: 'set null' }),
}, (table) => ({
  statusCheck: check('pod_proposals_status_check', sql`${table.status} IN ('proposed', 'approved', 'rejected')`),
  groupIdx: index('pod_proposals_group_idx').on(table.groupId, table.proposedAt),
}));

export type PodProposal = typeof podProposals.$inferSelect;

export const podProposalMembers = pgTable('pod_proposal_members', {
  proposalId: uuid('proposal_id').notNull().references(() => podProposals.id, { onDelete: 'cascade' }),
  groupId: uuid('group_id').notNull(),
  profileId: uuid('profile_id').notNull(),
}, (table) => ({
  pk: primaryKey({ name: 'pod_proposal_members_pk', columns: [table.proposalId, table.profileId] }),
  memberFk: foreignKey({ columns: [table.groupId, table.profileId], foreignColumns: [groupMembers.groupId, groupMembers.profileId],
    name: 'pod_proposal_members_member_fk' }).onDelete('cascade'),
  profileIdx: index('pod_proposal_members_profile_idx').on(table.profileId),
}));

/**
 * THE POD'S STEP (plan F5; audit 2026-12-23 finding 11): one small thing an
 * approved pod makes together, finishable in a week, written from the cohort
 * saves of its members only and citing them. One per pod. Done / Not for me
 * is answered per pod: any member's press is the pod's, and the pod sees it.
 * It quotes its members, so it goes when any member leaves the pod or erases
 * their account (`dropPodSteps`), and with the pod by cascade.
 */
export const podSteps = pgTable('pod_steps', {
  podGroupId: uuid('pod_group_id').primaryKey().references(() => groups.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  /** The members' cohort saves it rests on. */
  inspirationIds: uuid('inspiration_ids').array().notNull(),
  /** Written from what the cohort shows of those saves and nothing else. False:
      an older one, whose writer had read private answers; never served. */
  fromShown: boolean('from_shown').notNull().default(false),
  writtenAt: timestamp('written_at', { withTimezone: true }).notNull().defaultNow(),
  answer: text('answer'),
  answeredAt: timestamp('answered_at', { withTimezone: true }),
}, (table) => ({
  answerCheck: check('pod_steps_answer_check', sql`${table.answer} IS NULL OR ${table.answer} IN ('done', 'not_for_me')`),
}));

/**
 * WHAT STAYS OF A POD ("what has to be true", assumption 3: groups formed
 * this way last without living in the same place). One row per approved pod,
 * written when the organizer approves it, with NO PERSON in it:
 *
 *   `origin`             how it formed: `mutual` when at least two of its
 *                        members had both said "keep talking" to each other,
 *                        `shared_saves` when it rests on shared saves alone.
 *                        Only a both-sided yes counts; a one-sided answer is
 *                        never read.
 *   `cities`             `same` when every member gave a city and they are
 *                        one city, `different` when two members gave
 *                        different ones, `not_said` otherwise. The cities
 *                        themselves are not kept here.
 *   `made_something_at`  when the pod first said it had done its step.
 *                        `pod_steps` goes when a member leaves; this stays.
 *   `step_written_at`    while the pod has a step nobody has answered, when
 *                        it was written. A step goes with a save it quotes
 *                        or a member who leaves; this says there was one, so
 *                        those who stay are written another, once.
 *
 * `not_recorded` is a pod older than this table. `pod_group_id` is
 * deliberately not a foreign key: the row outlives the pod's seats. It goes
 * with the cohort. No route serves it; `pod-lasting-scope.test.ts` lists
 * every file that may name it.
 */
export const podOriginValues = ['mutual', 'shared_saves', 'not_recorded'] as const;
export type PodOrigin = (typeof podOriginValues)[number];
export const podCitiesValues = ['same', 'different', 'not_said', 'not_recorded'] as const;
export type PodCities = (typeof podCitiesValues)[number];

export const podLasting = pgTable('pod_lasting', {
  podGroupId: uuid('pod_group_id').primaryKey(),
  /** The cohort. */
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  origin: text('origin').$type<PodOrigin>().notNull().default('not_recorded'),
  cities: text('cities').$type<PodCities>().notNull().default('not_recorded'),
  approvedAt: timestamp('approved_at', { withTimezone: true }).notNull().defaultNow(),
  madeSomethingAt: timestamp('made_something_at', { withTimezone: true }),
  stepWrittenAt: timestamp('step_written_at', { withTimezone: true }),
}, (table) => ({
  originCheck: check('pod_lasting_origin_check', sql`${table.origin} IN ('mutual', 'shared_saves', 'not_recorded')`),
  citiesCheck: check('pod_lasting_cities_check', sql`${table.cities} IN ('same', 'different', 'not_said', 'not_recorded')`),
  groupIdx: index('pod_lasting_group_idx').on(table.groupId),
}));

export type PodLasting = typeof podLasting.$inferSelect;
