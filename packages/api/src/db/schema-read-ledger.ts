/**
 * Drizzle ORM schema: the ledger of every read of a person's data by someone
 * else (goal `the-week-comes-home`, "What has to be true", assumption 4:
 * WAKA can be paid for without selling the people in it).
 *
 *   `group_read_ledger`  one line when a cohort door answered somebody with
 *                        another person in the answer: whose data it was,
 *                        who read it and in which seat (the organizer's or a
 *                        member's), through which door, on which day. One
 *                        line per person, reader, door and day: the first
 *                        read of the day is the line, a second the same day
 *                        adds nothing. It holds ids, a door's name and a
 *                        time; never a word anyone wrote.
 *
 * APPEND-ONLY. A trigger refuses any change to a line but one: the reader's
 * id going blank when the reader erases their account. The line stays,
 * because it is the record of the person who was read; the reader in it
 * becomes "someone".
 *
 * WHO THIS IS FOR. The person who was read: their data export carries their
 * lines, and erasing their account removes them (`read_profile_id` cascades
 * from `profiles`). The counts in `cohort-baseline.ts --assumptions`. Nobody
 * else: no route serves a line of it, and `read-ledger-scope.test.ts` lists
 * every file that may name the table.
 */
import { sql } from 'drizzle-orm';
import { check, date, index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { groups } from './schema-groups';
import { profiles } from './schema-profiles';

export const readerSeatValues = ['organizer', 'member'] as const;
export type ReaderSeat = (typeof readerSeatValues)[number];

export const groupReadLedger = pgTable('group_read_ledger', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** The cohort the door belongs to. */
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  /** Whose data was read. The line is theirs and goes with them. */
  readProfileId: uuid('read_profile_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  /** Who read it. Blank once the reader has erased their account. */
  readerProfileId: uuid('reader_profile_id').references(() => profiles.id, { onDelete: 'set null' }),
  /** The seat the reader held in the cohort at the time. */
  readerSeat: text('reader_seat').$type<ReaderSeat>().notNull(),
  /** The door, by the name `lib/read-ledger.ts` gives it. */
  door: text('door').notNull(),
  /** The day of the read (UTC). */
  day: date('day').notNull().default(sql`((now() AT TIME ZONE 'UTC')::date)`),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  seatCheck: check('group_read_ledger_seat_check', sql`${table.readerSeat} IN ('organizer', 'member')`),
  /** A person reading their own data is not a read by someone else. */
  otherCheck: check('group_read_ledger_other_check', sql`${table.readerProfileId} IS NULL OR ${table.readerProfileId} <> ${table.readProfileId}`),
  once: uniqueIndex('group_read_ledger_once_idx').on(table.groupId, table.readProfileId, table.readerProfileId, table.door, table.day),
  readIdx: index('group_read_ledger_read_idx').on(table.readProfileId, table.at),
  readerIdx: index('group_read_ledger_reader_idx').on(table.readerProfileId),
}));

export type GroupReadLedgerLine = typeof groupReadLedger.$inferSelect;
