/**
 * Drizzle ORM schema — shared lists published to everyone or a cohort,
 * per-profile saves/reads of those lists, and daily account activity
 * (goal `broadcast-lists`, Phase 1).
 *
 * SAFETY INVARIANTS:
 * - A cohort list must NEVER silently become global (`audience = 'everyone'`).
 *   `audience` is explicit and constrained by `(audience = 'cohort') = (group_id IS NOT NULL)`.
 *   Deleting the group cascades the list; deleting a talk moment nulls ONLY
 *   `group_moment_id` via column-list `ON DELETE SET NULL ("group_moment_id")`
 *   (hand-written in migration `0151_broadcast_lists.sql`, matching `0026`, `0035`,
 *   `0070`, `0072`).
 * - A person's saved copy lives in Layer 1 `inspirations`. `broadcast_item_saves`
 *   only links `(profile_id, item_id)` to `(profile_id, inspiration_id)` using
 *   column-list `ON DELETE SET NULL ("inspiration_id")` so deleting the save
 *   leaves `profile_id` intact (while keeping `times` for idempotent re-save keys).
 * - Item ids stay stable across edits; items removed after publish set
 *   `removed_at` rather than hard-deleting.
 * - An item chosen from a talk's transcript says which talk (`said_in`). A list
 *   holding one is published only with the speaker's yes to today's sentence
 *   (`speaker_yes_wording`, `lib/speaker-yes.ts`), and taking the list down
 *   forgets that yes. Never sent to a reader.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { accounts } from './schema-accounts';
import { groupMoments } from './schema-cohorts';
import { groups } from './schema-groups';
import { inspirations } from './schema-inspirations';
import { profiles } from './schema-profiles';

export const broadcastAudienceValues = ['everyone', 'cohort'] as const;
export type BroadcastAudience = (typeof broadcastAudienceValues)[number];

export const broadcastStatusValues = ['draft', 'published', 'archived'] as const;
export type BroadcastStatus = (typeof broadcastStatusValues)[number];

export const broadcastSourceKindValues = ['manual', 'tiro', 'captain', 'external'] as const;
export type BroadcastSourceKind = (typeof broadcastSourceKindValues)[number];

export const broadcastItemKindValues = ['text', 'link'] as const;
export type BroadcastItemKind = (typeof broadcastItemKindValues)[number];

export const broadcastLists = pgTable(
  'broadcast_lists',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    audience: text('audience').$type<BroadcastAudience>().notNull(),
    groupId: uuid('group_id').references(() => groups.id, { onDelete: 'cascade' }),
    groupMomentId: uuid('group_moment_id'),
    createdByProfileId: uuid('created_by_profile_id').references(() => profiles.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    intro: text('intro'),
    status: text('status').$type<BroadcastStatus>().notNull().default('draft'),
    sourceKind: text('source_kind').$type<BroadcastSourceKind>().notNull().default('manual'),
    revision: integer('revision').notNull().default(1),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    /** When the organizer said the speaker had agreed to their lines being shown, and to which sentence. */
    speakerYesAt: timestamp('speaker_yes_at', { withTimezone: true }),
    speakerYesWording: text('speaker_yes_wording'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    /* Declared without `.onDelete(...)` on purpose: deleting a talk moment must
       null `group_moment_id` ALONE, never `group_id`. A bare composite SET NULL
       would null both columns and violate the cohort/group invariant. The
       column-list form `ON DELETE SET NULL ("group_moment_id")` lives in
       migration `0149_broadcast_lists.sql` (precedent: `0072_harvest_candidates.sql`). */
    momentFk: foreignKey({
      columns: [table.groupId, table.groupMomentId],
      foreignColumns: [groupMoments.groupId, groupMoments.id],
      name: 'broadcast_lists_moment_fk',
    }),
    audienceStatusIdx: index('broadcast_lists_audience_status_idx').on(
      table.audience,
      table.status,
      table.publishedAt.desc(),
    ),
    groupStatusIdx: index('broadcast_lists_group_status_idx').on(
      table.groupId,
      table.status,
      table.publishedAt.desc(),
    ),
    audienceCheck: check('broadcast_lists_audience_check', sql`${table.audience} IN ('everyone', 'cohort')`),
    statusCheck: check('broadcast_lists_status_check', sql`${table.status} IN ('draft', 'published', 'archived')`),
    sourceKindCheck: check(
      'broadcast_lists_source_kind_check',
      sql`${table.sourceKind} IN ('manual', 'tiro', 'captain', 'external')`,
    ),
    audienceGroupCheck: check(
      'broadcast_lists_audience_group_check',
      sql`(${table.audience} = 'cohort') = (${table.groupId} IS NOT NULL)`,
    ),
    momentGroupCheck: check(
      'broadcast_lists_moment_group_check',
      sql`${table.groupMomentId} IS NULL OR ${table.groupId} IS NOT NULL`,
    ),
    titleCheck: check('broadcast_lists_title_check', sql`length(btrim(${table.title})) BETWEEN 1 AND 160`),
    introCheck: check(
      'broadcast_lists_intro_check',
      sql`${table.intro} IS NULL OR length(btrim(${table.intro})) BETWEEN 1 AND 400`,
    ),
    revisionCheck: check('broadcast_lists_revision_check', sql`${table.revision} >= 1`),
    speakerYesCheck: check('broadcast_lists_speaker_yes_check', sql`(${table.speakerYesAt} IS NULL) = (${table.speakerYesWording} IS NULL)`),
    statusTimesCheck: check(
      'broadcast_lists_status_times_check',
      sql`(${table.status} = 'draft' AND ${table.publishedAt} IS NULL AND ${table.archivedAt} IS NULL) OR (${table.status} = 'published' AND ${table.publishedAt} IS NOT NULL AND ${table.archivedAt} IS NULL) OR (${table.status} = 'archived' AND ${table.archivedAt} IS NOT NULL)`,
    ),
  }),
);

export type BroadcastList = typeof broadcastLists.$inferSelect;
export type NewBroadcastList = typeof broadcastLists.$inferInsert;

export const broadcastItems = pgTable(
  'broadcast_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    listId: uuid('list_id')
      .notNull()
      .references(() => broadcastLists.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    kind: text('kind').$type<BroadcastItemKind>().notNull().default('text'),
    body: text('body').notNull(),
    secondaryText: text('secondary_text'),
    attribution: text('attribution'),
    url: text('url'),
    /** The talk these words were said in, when they were chosen from its transcript. */
    saidIn: uuid('said_in').references(() => groupMoments.id, { onDelete: 'cascade' }),
    /** What was said there, as it was said: the line may be shorter, put right or in Korean. Its organizer's alone, and gone when it is taken back. */
    saidWords: text('said_words'),
    /** The transcript says the talk's speaker said it. False: it does not say who did, and the organizer is asked. */
    saidBySpeaker: boolean('said_by_speaker'),
    /** Where the line breaks into phrases a student can press, as its organizer left them; null is one phrase, the whole line. */
    phrases: text('phrases').array(),
    revision: integer('revision').notNull().default(1),
    removedAt: timestamp('removed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    /* Non-unique index so reordering positions in-place never trips a unique
       constraint mid-statement. */
    listPositionIdx: index('broadcast_items_list_position_idx').on(table.listId, table.position),
    saidInIdx: index('broadcast_items_said_in_idx').on(table.saidIn).where(sql`${table.saidIn} IS NOT NULL`),
    positionCheck: check('broadcast_items_position_check', sql`${table.position} >= 0`),
    kindCheck: check('broadcast_items_kind_check', sql`${table.kind} IN ('text', 'link')`),
    bodyCheck: check('broadcast_items_body_check', sql`length(btrim(${table.body})) BETWEEN 1 AND 2000`),
    secondaryTextCheck: check(
      'broadcast_items_secondary_text_check',
      sql`${table.secondaryText} IS NULL OR length(btrim(${table.secondaryText})) BETWEEN 1 AND 2000`,
    ),
    attributionCheck: check(
      'broadcast_items_attribution_check',
      sql`${table.attribution} IS NULL OR length(btrim(${table.attribution})) BETWEEN 1 AND 160`,
    ),
    urlCheck: check(
      'broadcast_items_url_check',
      sql`(${table.kind} = 'link' AND ${table.url} IS NOT NULL AND ${table.url} ~ '^https?://[^[:space:]]+$' AND length(${table.url}) <= 2048) OR (${table.kind} = 'text' AND ${table.url} IS NULL)`,
    ),
    saidCheck: check('broadcast_items_said_check', sql`(${table.saidIn} IS NOT NULL OR ${table.saidWords} IS NULL) AND (${table.saidWords} IS NULL) = (${table.saidBySpeaker} IS NULL)`),
    phrasesCheck: check('broadcast_items_phrases_check', sql`${table.phrases} IS NULL OR cardinality(${table.phrases}) BETWEEN 2 AND 6`),
    revisionCheck: check('broadcast_items_revision_check', sql`${table.revision} >= 1`),
  }),
);

export type BroadcastItem = typeof broadcastItems.$inferSelect;
export type NewBroadcastItem = typeof broadcastItems.$inferInsert;

export const broadcastItemSaves = pgTable(
  'broadcast_item_saves',
  {
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => broadcastItems.id, { onDelete: 'cascade' }),
    inspirationId: uuid('inspiration_id'),
    itemRevision: integer('item_revision').notNull(),
    times: integer('times').notNull().default(1),
    savedAt: timestamp('saved_at', { withTimezone: true }).notNull().defaultNow(),
    /** The words of the line that reached them. Theirs alone: no organizer, speaker or total is told
        (`routes/pressed-phrase.test.ts`). It goes when the save goes, by a trigger of migration
        `0168_said_in_a_talk.sql`, since this row outlives the save. */
    pressedPhrase: text('pressed_phrase'),
  },
  (table) => ({
    pressedCheck: check('broadcast_item_saves_pressed_check', sql`${table.pressedPhrase} IS NULL OR length(${table.pressedPhrase}) BETWEEN 1 AND 2000`),
    pk: primaryKey({ name: 'broadcast_item_saves_pk', columns: [table.profileId, table.itemId] }),
    /* Declared without `.onDelete(...)` on purpose: deleting the saved
       inspiration must null `inspiration_id` ALONE, never `profile_id`.
       The column-list form `ON DELETE SET NULL ("inspiration_id")` lives in
       migration `0149_broadcast_lists.sql`. */
    inspirationFk: foreignKey({
      columns: [table.profileId, table.inspirationId],
      foreignColumns: [inspirations.profileId, inspirations.id],
      name: 'broadcast_item_saves_inspiration_fk',
    }),
    itemIdx: index('broadcast_item_saves_item_idx').on(table.itemId),
    profileInspirationIdx: index('broadcast_item_saves_profile_inspiration_idx').on(
      table.profileId,
      table.inspirationId,
    ),
    itemRevisionCheck: check('broadcast_item_saves_item_revision_check', sql`${table.itemRevision} >= 1`),
    timesCheck: check('broadcast_item_saves_times_check', sql`${table.times} >= 1`),
  }),
);

export type BroadcastItemSave = typeof broadcastItemSaves.$inferSelect;

export const broadcastItemDismissals = pgTable(
  'broadcast_item_dismissals',
  {
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => broadcastItems.id, { onDelete: 'cascade' }),
    dismissedAt: timestamp('dismissed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ name: 'broadcast_item_dismissals_pk', columns: [table.profileId, table.itemId] }),
    itemIdx: index('broadcast_item_dismissals_item_idx').on(table.itemId),
  }),
);

export type BroadcastItemDismissal = typeof broadcastItemDismissals.$inferSelect;

export const broadcastListReads = pgTable(
  'broadcast_list_reads',
  {
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    listId: uuid('list_id')
      .notNull()
      .references(() => broadcastLists.id, { onDelete: 'cascade' }),
    firstOpenedAt: timestamp('first_opened_at', { withTimezone: true }),
    cueDismissedAt: timestamp('cue_dismissed_at', { withTimezone: true }),
  },
  (table) => ({
    pk: primaryKey({ name: 'broadcast_list_reads_pk', columns: [table.profileId, table.listId] }),
    listIdx: index('broadcast_list_reads_list_idx').on(table.listId),
  }),
);

export type BroadcastListRead = typeof broadcastListReads.$inferSelect;

/**
 * Daily account activity ledger for aggregate retention (D1/D7/D30, DAU/WAU).
 * One row per active account per Asia/Seoul calendar day; cascades with account.
 */
export const accountActivityDays = pgTable(
  'account_activity_days',
  {
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
  },
  (table) => ({
    pk: primaryKey({ name: 'account_activity_days_pk', columns: [table.accountId, table.day] }),
    dayIdx: index('account_activity_days_day_idx').on(table.day),
  }),
);

export type AccountActivityDay = typeof accountActivityDays.$inferSelect;

/** The evenings WAKA brought lines from the day's talks, one row a night: brought once, whatever was pressed (`lib/program-evening.ts`). */
export const programEvenings = pgTable('program_evenings', {
  profileId: uuid('profile_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  night: date('night').notNull(),
  shownAt: timestamp('shown_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({ pk: primaryKey({ name: 'program_evenings_pk', columns: [table.profileId, table.night] }) }));
