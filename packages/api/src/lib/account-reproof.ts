/**
 * ═══ AN ADDRESS PROVEN: THE PASSWORD NOBODY PROVED GOES ════════════════
 *
 * The account pre-hijacking shape: someone signs up with a password for an
 * address they do not own (nothing proves an address at password signup),
 * and the real owner later proves the address (by Google or Apple) and is handed a session into an account whose password a stranger
 * still knows. So when an address is proven for an account whose address
 * was NEVER proven before, the password on it is dropped, and with it every
 * credential it could have minted: sessions, standing keys, pending sign-in
 * codes, passkeys, and the publication choices that credential made.
 *
 * An account whose address was already proven (`email_verified_at`: a
 * Google or Apple sign in, or a first visit kept with either) keeps its
 * password: the person who set it is the person who reads the mail.
 *
 * IT IS ASKED ABOUT FIRST (2026-12-29). Most people who press Google at an
 * address with a password are the person who made it, and this took their
 * seat without a word. `lib/password-first.ts` asks for the password, and
 * this runs when they come in without it, which its page says beforehand.
 *
 * ONE HELPER, used by Google's and Apple's link paths (and by any later way of
 * proving an address, such as an email link), in the caller's transaction,
 * under the account's row lock, before the caller mints the session it is
 * about to hand out.
 */
import { and, eq, inArray, isNull } from 'drizzle-orm';

import { accountPasskeys, accounts, agentKeys, cliLoginCodes, keeperKeys, mobileLoginCodes, oauthCodes, oauthGrants, oauthTokens, profiles, sessions } from '../db/index.js';
import { leaveEveryGroup } from './group-departure.js';
import { revokeIntroductionConsent } from './introductions.js';
import { leaveEverything } from './people-chats.js';
import { enqueueIntroductionMatch } from './queue.js';
import type { getDb } from './db.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** For a caller that already holds the account row locked and read
    (Google's link path, which checks its subject under that lock). */
export async function applyReproof(tx: Tx, accountId: string, current: { passwordHash: string | null; emailVerifiedAt?: Date | null },
  now = new Date(), also: Partial<typeof accounts.$inferInsert> = {}): Promise<boolean> {
  const wipe = !current.emailVerifiedAt && current.passwordHash !== null && current.passwordHash !== undefined;
  const ownedIds = wipe ? (await tx.select({ id: profiles.id }).from(profiles).where(eq(profiles.accountId, accountId))).map((row) => row.id) : [];
  if (wipe) {
    /* INTRODUCTIONS FIRST: their person locks come before any row this
       transaction takes (besides the account row the caller already holds),
       which is the order every introductions path keeps. The consent and
       its open matches go, and each partner freed is asked for a match pass
       in this transaction, as turning introductions off does. */
    for (const followUp of await revokeIntroductionConsent(tx, ownedIds)) await enqueueIntroductionMatch(followUp, tx);
    /* and the newer door: finding is off, nothing said yes to stands, and every talk with people is left */
    await leaveEverything(tx, ownedIds);
  }
  /* one write to the account: what the caller proves (`also`, a Google
     or Apple subject), the proof itself, and the password it drops */
  await tx.update(accounts).set({ ...also, ...(wipe ? { passwordHash: null } : {}), emailVerifiedAt: current.emailVerifiedAt ?? now, updatedAt: now })
    .where(eq(accounts.id, accountId));
  if (wipe) {
    /* WHAT ELSE THE UNPROVEN CREDENTIAL SET UP ACROSS ACCOUNTS goes too, in
       this transaction: every room seat it took (a 'left' mark on the room's
       ledger, its open proposals and its stances on open ones withdrawn,
       ownership handed to the longest-standing other member, the signals
       it shared into rooms). Within the account (sibling agents' read
       grants) nothing crosses to anyone else, and the keys that could use
       them are revoked below. */
    await leaveEveryGroup(tx, ownedIds);
    await tx.delete(sessions).where(inArray(sessions.profileId, ownedIds));
    await tx.update(keeperKeys).set({ revokedAt: now }).where(and(inArray(keeperKeys.profileId, ownedIds), isNull(keeperKeys.revokedAt)));
    await tx.update(agentKeys).set({ revokedAt: now }).where(and(inArray(agentKeys.profileId, ownedIds), isNull(agentKeys.revokedAt)));
    /* Revoke every Hosted Remote MCP OAuth 2.1 grant, access/refresh token, and pending auth code
       so a pre-hijacker cannot retain silent renewable access after account reproof (security review, 2027-01-02). */
    const ownedGrants = await tx.select({ id: oauthGrants.id }).from(oauthGrants).where(inArray(oauthGrants.profileId, ownedIds));
    const ownedGrantIds = ownedGrants.map((row) => row.id);
    if (ownedGrantIds.length > 0) {
      await tx.update(oauthGrants).set({ revokedAt: now }).where(and(inArray(oauthGrants.id, ownedGrantIds), isNull(oauthGrants.revokedAt)));
      await tx.update(oauthTokens).set({ revokedAt: now }).where(and(inArray(oauthTokens.grantId, ownedGrantIds), isNull(oauthTokens.revokedAt)));
      await tx.delete(oauthCodes).where(inArray(oauthCodes.grantId, ownedGrantIds));
    }
    await tx.delete(cliLoginCodes).where(inArray(cliLoginCodes.profileId, ownedIds));
    await tx.delete(mobileLoginCodes).where(inArray(mobileLoginCodes.profileId, ownedIds));
    await tx.delete(accountPasskeys).where(eq(accountPasskeys.accountId, accountId));
    await tx.update(profiles).set({ publicHandle: null, publicProfileEnabled: false, publicTopOfMindEnabled: false, updatedAt: now })
      .where(eq(profiles.accountId, accountId));
  }
  return wipe;
}
