/**
 * ═══ AN ADDRESS PROVEN: THE PASSWORD NOBODY PROVED GOES ════════════════
 *
 * The account pre-hijacking shape: someone signs up with a password for an
 * address they do not own (nothing proves an address at password signup),
 * and the real owner later proves the address, by Google or by an email
 * link, and is handed a session into an account whose password a stranger
 * still knows. So when an address is proven for an account whose address
 * was NEVER proven before, the password on it is dropped, and with it every
 * credential it could have minted: sessions, standing keys, pending sign-in
 * codes, passkeys, and the publication choices that credential made.
 *
 * An account whose address was already proven (`email_verified_at`: a
 * Google sign-in, an email link, a first visit kept by a link) keeps its
 * password: the person who set it is the person who reads the mail.
 *
 * ONE HELPER, used by Google's link path and the email link's sign in, in
 * the caller's transaction, under the account's row lock, before the caller
 * mints the session it is about to hand out.
 */
import { and, eq, inArray, isNull } from 'drizzle-orm';

import { accountPasskeys, accounts, agentKeys, cliLoginCodes, keeperKeys, mobileLoginCodes, profiles, sessions } from '../db/index.js';
import type { getDb } from './db.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export async function reproveAccountEmail(tx: Tx, accountId: string, now = new Date()): Promise<{ found: boolean; wiped: boolean }> {
  const [current] = await tx.select({ passwordHash: accounts.passwordHash, emailVerifiedAt: accounts.emailVerifiedAt })
    .from(accounts).where(eq(accounts.id, accountId)).limit(1).for('update');
  if (!current) return { found: false, wiped: false };
  return { found: true, wiped: await applyReproof(tx, accountId, current, now) };
}

/** The same, for a caller that already holds the account row locked and
    read (Google's link path, which checks its subject under that lock). */
export async function applyReproof(tx: Tx, accountId: string, current: { passwordHash: string | null; emailVerifiedAt?: Date | null },
  now = new Date(), also: Partial<typeof accounts.$inferInsert> = {}): Promise<boolean> {
  const wipe = !current.emailVerifiedAt && current.passwordHash !== null && current.passwordHash !== undefined;
  /* one write to the account: what the caller proves (`also`, a Google
     subject), the proof itself, and the password it drops */
  await tx.update(accounts).set({ ...also, ...(wipe ? { passwordHash: null } : {}), emailVerifiedAt: current.emailVerifiedAt ?? now, updatedAt: now })
    .where(eq(accounts.id, accountId));
  if (wipe) {
    const ownedProfiles = tx.select({ id: profiles.id }).from(profiles).where(eq(profiles.accountId, accountId));
    await tx.delete(sessions).where(inArray(sessions.profileId, ownedProfiles));
    await tx.update(keeperKeys).set({ revokedAt: now }).where(and(inArray(keeperKeys.profileId, ownedProfiles), isNull(keeperKeys.revokedAt)));
    await tx.update(agentKeys).set({ revokedAt: now }).where(and(inArray(agentKeys.profileId, ownedProfiles), isNull(agentKeys.revokedAt)));
    await tx.delete(cliLoginCodes).where(inArray(cliLoginCodes.profileId, ownedProfiles));
    await tx.delete(mobileLoginCodes).where(inArray(mobileLoginCodes.profileId, ownedProfiles));
    await tx.delete(accountPasskeys).where(eq(accountPasskeys.accountId, accountId));
    await tx.update(profiles).set({ publicHandle: null, publicProfileEnabled: false, publicTopOfMindEnabled: false, updatedAt: now })
      .where(eq(profiles.accountId, accountId));
  }
  return wipe;
}
