import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * ═══ A SIGN IN WITH APPLE NONCE, ANSWERED ONCE ══════════════════════════
 *
 * Every Apple sign in starts here: the server makes a random nonce, keeps
 * only its SHA-256 (which is also exactly what Apple is asked to sign into
 * the identity token), and hands the raw value to the one who asked (a
 * cookie for the web, the response body for the installed app). The
 * identity token is accepted only together with the raw value, and the row
 * is deleted as it is used, so a captured token never signs in twice.
 * Ten minutes, no account, nothing a dump could replay.
 */
export const appleSignInNonces = pgTable('apple_sign_in_nonces', {
  nonceHash: text('nonce_hash').primaryKey(),
  flow: text('flow').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('apple_sign_in_nonces_expires_idx').on(table.expiresAt),
  check('apple_sign_in_nonces_shape', sql`${table.nonceHash} ~ '^[0-9a-f]{64}$' AND ${table.flow} IN ('web','native') AND ${table.expiresAt} > ${table.createdAt}`),
]);
