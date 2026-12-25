/**
 * THE PROGRAM'S RECORDING OF A TALK (goal `the-week-comes-home`, plan F3,
 * ruling 7): one per moment, made by the program, only with the speaker's
 * yes. The sound is one plain object in the store and goes by itself at
 * `expiresAt`; nobody plays it back in WAKA.
 *
 * `talk_passages` holds the half minute around a mark once it has been heard,
 * so two students who marked the same minute cost one hearing. It says
 * nothing about who marked it, and goes with the recording.
 */
import { integer, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { groupMoments } from './schema-cohorts';
import { groups } from './schema-groups';

export const talkRecordings = pgTable('talk_recordings', {
  groupMomentId: uuid('group_moment_id').primaryKey().references(() => groupMoments.id, { onDelete: 'cascade' }),
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  key: text('key').notNull(),
  /** The instant the recorder was started, so a mark's time finds its second. */
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  seconds: integer('seconds').notNull(),
  /** When the organizer said the speaker had agreed. No row without it. */
  speakerSaidYesAt: timestamp('speaker_said_yes_at', { withTimezone: true }).notNull(),
  /** Set once the store holds every byte that was promised. */
  arrivedAt: timestamp('arrived_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

export const talkPassages = pgTable('talk_passages', {
  groupMomentId: uuid('group_moment_id').notNull().references(() => talkRecordings.groupMomentId, { onDelete: 'cascade' }),
  fromSecond: integer('from_second').notNull(),
  /** As spoken, in the language spoken; '' when nothing could be heard. */
  spoken: text('spoken').notNull(),
  /** In Korean, when it was spoken in another language. */
  korean: text('korean'),
}, (table) => ({ pk: primaryKey({ name: 'talk_passages_pk', columns: [table.groupMomentId, table.fromSecond] }) }));

export type TalkRecording = typeof talkRecordings.$inferSelect;
