import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * ═══ A SIGN IN WITH APPLE NONCE, ANSWERED ONCE ══════════════════════════
 *
 * The nonce itself is stateless: an HMAC-signed value naming its flow (web
 * or the app), its expiry and, on the web, the round trip's state
 * (`lib/apple-sign-in.ts`). Nothing is written when one is handed out, so a
 * caller with no session cannot fill anything. A row is written only once a
 * nonce has been USED, which is after Apple signed its SHA-256 into a valid
 * identity token: its hash, uniquely, so a second use of the same nonce is
 * refused. The daily sweep deletes rows past the nonce's expiry, when the
 * nonce could no longer verify anyway.
 */
export const appleUsedNonces = pgTable('apple_used_nonces', {
  nonceHash: text('nonce_hash').primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('apple_used_nonces_expires_idx').on(table.expiresAt),
  check('apple_used_nonces_shape', sql`${table.nonceHash} ~ '^[0-9a-f]{64}$'`),
]);
