import {integer,pgTable,timestamp,uuid} from 'drizzle-orm/pg-core';
import {accounts} from './schema-accounts.js';

/** Seconds of recordings sent to be written out, account-wide. Its own row,
 * not a sum over attachments: deleting a recording must not give time back. */
export const accountTranscriptionLimits=pgTable('account_transcription_limits',{
  accountId:uuid('account_id').primaryKey().references(()=>accounts.id,{onDelete:'cascade'}),
  windowStartedAt:timestamp('window_started_at',{withTimezone:true}).notNull().defaultNow(),
  seconds:integer('seconds').notNull().default(0),
});
