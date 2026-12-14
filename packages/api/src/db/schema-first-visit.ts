import { sql } from 'drizzle-orm';
import { bigint, boolean, check, customType, index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { accounts } from './schema-accounts';
import { sessions } from './schema-sessions';

/* bytea, for a passkey's public key (COSE bytes, never base64 at rest). */
const bytea = customType<{ data: Uint8Array<ArrayBuffer>; driverData: Buffer }>({
  dataType: () => 'bytea',
  toDriver: (value) => Buffer.from(value),
  fromDriver: (value) => new Uint8Array(value),
});

/**
 * ═══ THE FIRST VISIT (founder, 2026-11-29) ═════════════════════════════
 *
 * "It requires them to create an account even before they know what
 * they're getting themselves into." So a visitor saves first, as a guest
 * (`accounts.guest_expires_at`), and keeps what they made last, with a
 * passkey, Google or a password. These four tables hold
 * only what that needs, and nothing a dump could replay:
 *
 *   guest_starts         one row per guest made, to count guests per
 *                        source and per stage. The source is an HMAC of
 *                        the address under the app secret, never the
 *                        address; null when the proxy topology is not
 *                        declared (`resolveLoginSource`). No account FK:
 *                        erasing a guest must not hand its slot back.
 *   guest_keep_attempts  a guest's asks to keep with a password (ten an hour).
 *   account_passkeys     a WebAuthn credential that signs in to one
 *                        account. The public key only; the private key
 *                        never leaves the person's device.
 *   webauthn_challenges  a REGISTRATION challenge (hashed, five minutes,
 *                        deleted as it is read, bound to the session that
 *                        asked), and the SIGN IN challenges already used:
 *                        a sign in challenge is stateless (signed, dated,
 *                        never stored when issued), and only one that
 *                        verified is written, uniquely, so it answers once.
 */
export const guestStarts = pgTable('guest_starts', {
  id: uuid('id').primaryKey().defaultRandom(),
  stage: text('stage').notNull(),
  sourceHash: text('source_hash'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('guest_starts_stage_idx').on(t.stage, t.createdAt),
  index('guest_starts_source_idx').on(t.sourceHash, t.createdAt),
  check('guest_starts_shape', sql`${t.sourceHash} IS NULL OR ${t.sourceHash} ~ '^[0-9a-f]{64}$'`),
]);

export const accountPasskeys = pgTable('account_passkeys', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  /** base64url, as the authenticator names it */
  credentialId: text('credential_id').notNull(),
  publicKey: bytea('public_key').notNull(),
  signCount: bigint('sign_count', { mode: 'number' }).notNull().default(0),
  transports: text('transports').array().notNull().default(sql`'{}'::text[]`),
  backedUp: boolean('backed_up').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('account_passkeys_credential_unique').on(t.credentialId),
  index('account_passkeys_account_idx').on(t.accountId),
  check('account_passkeys_shape', sql`${t.credentialId} ~ '^[A-Za-z0-9_-]+$' AND length(${t.credentialId}) BETWEEN 16 AND 1366 AND ${t.signCount} >= 0`),
]);

export const webauthnChallenges = pgTable('webauthn_challenges', {
  id: uuid('id').primaryKey().defaultRandom(),
  challengeHash: text('challenge_hash').notNull(),
  purpose: text('purpose').notNull(),
  /** registration only: the session that asked, and the only one that may answer */
  sessionId: uuid('session_id').references(() => sessions.id, { onDelete: 'cascade' }),
  /** the raw challenge, base64url, needed to verify; useless once deleted */
  challenge: text('challenge').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('webauthn_challenges_hash_unique').on(t.challengeHash),
  index('webauthn_challenges_expiry_idx').on(t.expiresAt),
  check('webauthn_challenges_shape', sql`${t.purpose} IN ('register','sign_in')
    AND (${t.purpose} = 'sign_in') = (${t.sessionId} IS NULL)
    AND ${t.challengeHash} ~ '^[0-9a-f]{64}$' AND ${t.expiresAt} > ${t.createdAt}`),
]);

/**
 * A GUEST'S ASKS TO KEEP WITH A PASSWORD. Each ask is written under the
 * guest's own lock BEFORE the address is looked up, so a burst cannot slip
 * past the cap (ten an hour): an address that is taken is said so, as
 * `/signup` says it, and a guest cannot sweep addresses with it. Keyed by
 * the guest's own account (never a shared source, so it holds nobody else
 * back), pruned past the hour, and deleted when the guest keeps.
 */
export const guestKeepAttempts = pgTable('guest_keep_attempts', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('guest_keep_attempts_account_idx').on(t.accountId, t.createdAt),
]);
