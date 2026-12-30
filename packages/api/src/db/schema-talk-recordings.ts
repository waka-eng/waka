/**
 * THE PROGRAM'S RECORDING OF A TALK (goal `the-week-comes-home`, plan F3,
 * ruling 7): one per moment, made by the program, only with the speaker's
 * yes. The sound is one plain object in the store and goes by itself at
 * `expiresAt`; nobody plays it back in WAKA.
 *
 * `talk_passages` holds the half minute around a mark once it has been heard,
 * so two students who marked the same minute cost one hearing. It says
 * nothing about who marked it, and goes with the recording.
 *
 * Or the organizer gives a transcript with times instead of the sound
 * (`source`). Then `talk_transcript_lines` holds what was said when, with no
 * speaker, until `expiresAt`; no sound is ever stored.
 */
import { sql } from 'drizzle-orm';
import { boolean, check, integer, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { groupMoments } from './schema-cohorts';
import { groups } from './schema-groups';

export const talkRecordings = pgTable('talk_recordings', {
  groupMomentId: uuid('group_moment_id').primaryKey().references(() => groupMoments.id, { onDelete: 'cascade' }),
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  source: text('source').$type<'sound' | 'transcript'>().notNull().default('sound'),
  /** The sound's object. A transcript has none: its key only tells one sending from the next. */
  key: text('key').notNull(),
  /** The instant the recorder was started, so a mark's time finds its second. */
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  seconds: integer('seconds').notNull(),
  /** When the organizer said the speaker had agreed. No row without it. */
  speakerSaidYesAt: timestamp('speaker_said_yes_at', { withTimezone: true }).notNull(),
  /** Set once the store holds every byte that was promised. */
  arrivedAt: timestamp('arrived_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
}, (table) => ({ source: check('talk_recordings_source', sql`${table.source} IN ('sound', 'transcript')`) }));

export const talkTranscriptLines = pgTable('talk_transcript_lines', {
  groupMomentId: uuid('group_moment_id').notNull().references(() => talkRecordings.groupMomentId, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  /** Seconds after `startedAt`. */
  fromSecond: integer('from_second').notNull(),
  toSecond: integer('to_second').notNull(),
  text: text('text').notNull(),
  /** Whether the talk's speaker said it, where the file told people apart; null where it did not. Nobody else is told apart, and no name is kept. */
  bySpeaker: boolean('by_speaker'),
}, (table) => ({ pk: primaryKey({ name: 'talk_transcript_lines_pk', columns: [table.groupMomentId, table.position] }) }));

export const talkPassages = pgTable('talk_passages', {
  groupMomentId: uuid('group_moment_id').notNull().references(() => talkRecordings.groupMomentId, { onDelete: 'cascade' }),
  fromSecond: integer('from_second').notNull(),
  /** As spoken, in the language spoken; '' when nothing could be heard. */
  spoken: text('spoken').notNull(),
  /** In Korean, when it was spoken in another language. */
  korean: text('korean'),
}, (table) => ({ pk: primaryKey({ name: 'talk_passages_pk', columns: [table.groupMomentId, table.fromSecond] }) }));

export type TalkRecording = typeof talkRecordings.$inferSelect;
