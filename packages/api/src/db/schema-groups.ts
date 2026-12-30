/**
 * Drizzle ORM schema — groups and their members.
 *
 * A group pools its members' **shared signals** onto a wall and grows one
 * co-edited top of mind from them. Membership is between human profiles;
 * agent profiles do not join walls.
 *
 * What a group can see is bounded by layer: a share exposes a signal's
 * statement, never the inspirations behind it. That boundary is enforced in
 * the read paths. Cohorts (goal `the-week-comes-home`) are the one place a
 * group names an inspiration, and only through `group_inspirations`
 * (`schema-cohorts.ts`), a per-save row its owner writes.
 */

import { relations } from "drizzle-orm";
import {
  foreignKey,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { profiles } from "./schema-profiles";

/**
 * What a group is for. `room` is every row the room era left (the column's
 * default, so kept rows read as what they were); `cohort` is a program's
 * students joined by one link; `pod` is a small group made from a cohort by
 * approving a proposal, and names its cohort in `parent_group_id`.
 */
export const groupKindValues = ["room", "cohort", "pod"] as const;
export type GroupKind = (typeof groupKindValues)[number];
export const groupKindEnum = pgEnum("group_kind", groupKindValues);

export const groupMemberRoleValues = ["owner", "member"] as const;
export type GroupMemberRole = (typeof groupMemberRoleValues)[number];
export const groupMemberRoleEnum = pgEnum("group_member_role", groupMemberRoleValues);

export const groups = pgTable(
  "groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    name: text("name").notNull(),
    /** Short code a member types to join. Unique while the group lives. */
    joinCode: text("join_code").notNull(),
    /** Since when the link lets nobody new in. Null: it is open. Everybody already in stays in. */
    joinClosedAt: timestamp("join_closed_at", { withTimezone: true }),

    /**
     * WHO MADE IT — a historical credit, NOT an ownership link.
     *
     * This was `notNull` with `onDelete: "cascade"`, which quietly meant that
     * deleting your account deleted every room you had ever created, for
     * everyone still in it: their shares, the join code, and the top of mind
     * the room had built together. It needed no attacker — it is what happens
     * when a person exercises the delete button the product offers them.
     *
     * The rest of the code is written on the opposite assumption. Leaving a
     * room hands the seat on (`promoteSuccessorOwner`), `deleteGroup`'s own
     * comment says "deleting is not a bigger version of leaving", and
     * `eraseAccount` carefully removes only the group artifacts that CITE the
     * departing member's signals — reasoning that is moot for any group the
     * cascade was about to take whole.
     *
     * Ownership lives on the membership row, where it always did. This column
     * now records who started the room and goes null when they go.
     */
    createdByProfileId: uuid("created_by_profile_id").references(() => profiles.id, {
      onDelete: "set null",
    }),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),

    kind: groupKindEnum("kind").notNull().default("room"),
    /** A pod's cohort. Null for every other kind. */
    parentGroupId: uuid("parent_group_id"),
    /** IANA zone the cohort's schedule is read in (e.g. Asia/Seoul). */
    timezone: text("timezone"),
  },
  (table) => ({
    joinCodeUnique: uniqueIndex("groups_join_code_unique_idx").on(table.joinCode),
    parentFk: foreignKey({ columns: [table.parentGroupId], foreignColumns: [table.id], name: "groups_parent_group_fk" }).onDelete("cascade"),
    kindIdx: index("groups_kind_idx").on(table.kind),
  }),
);

export type Group = typeof groups.$inferSelect;
export type NewGroup = typeof groups.$inferInsert;

export const groupMembers = pgTable(
  "group_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),

    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),

    role: groupMemberRoleEnum("role").notNull().default("member"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    groupProfileUnique: uniqueIndex("group_members_group_profile_unique_idx").on(
      table.groupId,
      table.profileId,
    ),
    profileIdx: index("group_members_profile_idx").on(table.profileId),
  }),
);

export type GroupMember = typeof groupMembers.$inferSelect;
export type NewGroupMember = typeof groupMembers.$inferInsert;

// ---------------------------------------------------------------------------
// group_membership_events — the door's history
// ---------------------------------------------------------------------------

export const groupMembershipEventKindValues = ["joined", "left", "removed"] as const;
export type GroupMembershipEventKind = (typeof groupMembershipEventKindValues)[number];
export const groupMembershipEventKindEnum = pgEnum(
  "group_membership_event_kind",
  groupMembershipEventKindValues,
);

/**
 * Append-only record of every arrival and departure.
 *
 * The membership row is the CURRENT seat and nothing else: it is deleted on
 * leave and on removal, and a re-join writes a fresh row with a fresh
 * `createdAt` — so before this table existed, a room's past was unreadable.
 * Who had been here, when someone was removed, that a member left and came
 * back: each of those was a row that no longer existed. A room that remembers
 * becoming itself needs the door to keep a ledger, not just a lock.
 *
 * Nothing updates or deletes these rows in application code. The two deletes
 * that reach them are cascades, and both are deliberate: the group's owner
 * taking the whole room down (`deleteGroup` — the room's history belongs to
 * the room), and a profile's erasure (an event naming a person is a trace of
 * that person, and erasure means their traces go).
 */
export const groupMembershipEvents = pgTable(
  "group_membership_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),

    /**
     * Nullable since the erasure doctrine (founder ruling, 2026-08-23): the
     * room's door ledger outlives its people. Erasing an account sets this
     * null — the mark stays, the name goes, and the surface reads "someone".
     */
    profileId: uuid("profile_id").references(() => profiles.id, {
      onDelete: "set null",
    }),

    kind: groupMembershipEventKindEnum("kind").notNull(),

    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    groupOccurredIdx: index("group_membership_events_group_occurred_idx").on(
      table.groupId,
      table.occurredAt,
    ),
  }),
);

export type GroupMembershipEvent = typeof groupMembershipEvents.$inferSelect;
export type NewGroupMembershipEvent = typeof groupMembershipEvents.$inferInsert;

export const groupsRelations = relations(groups, ({ many }) => ({
  members: many(groupMembers),
}));

export const groupMembersRelations = relations(groupMembers, ({ one }) => ({
  group: one(groups, {
    fields: [groupMembers.groupId],
    references: [groups.id],
  }),
  profile: one(profiles, {
    fields: [groupMembers.profileId],
    references: [profiles.id],
  }),
}));
