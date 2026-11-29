/**
 * ═══ AN ADDRESS PROVEN: THE PASSWORD NOBODY PROVED GOES ════════════════
 *
 * The account pre-hijacking shape: someone signs up with a password for an
 * address they do not own (nothing proves an address at password signup),
 * and the real owner later proves the address (by Google) and is handed a session into an account whose password a stranger
 * still knows. So when an address is proven for an account whose address
 * was NEVER proven before, the password on it is dropped, and with it every
 * credential it could have minted: sessions, standing keys, pending sign-in
 * codes, passkeys, and the publication choices that credential made.
 *
 * An account whose address was already proven (`email_verified_at`: a
 * Google sign in, or a first visit kept with Google) keeps its
 * password: the person who set it is the person who reads the mail.
 *
 * ONE HELPER, used by Google's link path today (and by any later way of
 * proving an address, such as an email link), in the caller's transaction,
 * under the account's row lock, before the caller mints the session it is
 * about to hand out.
 */
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';

import { accountPasskeys, accounts, agentKeys, cliLoginCodes, groupMembers, groupMembershipEvents, groupTopOfMindAffirmations, groupTopOfMindProposals, keeperKeys, mobileLoginCodes, profiles, sessions, signalShares } from '../db/index.js';
import { revokeIntroductionConsent } from './introductions.js';
import type { getDb } from './db.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** For a caller that already holds the account row locked and read
    (Google's link path, which checks its subject under that lock). */
export async function applyReproof(tx: Tx, accountId: string, current: { passwordHash: string | null; emailVerifiedAt?: Date | null },
  now = new Date(), also: Partial<typeof accounts.$inferInsert> = {}): Promise<boolean> {
  const wipe = !current.emailVerifiedAt && current.passwordHash !== null && current.passwordHash !== undefined;
  /* one write to the account: what the caller proves (`also`, a Google
     subject), the proof itself, and the password it drops */
  await tx.update(accounts).set({ ...also, ...(wipe ? { passwordHash: null } : {}), emailVerifiedAt: current.emailVerifiedAt ?? now, updatedAt: now })
    .where(eq(accounts.id, accountId));
  if (wipe) {
    const ownedProfiles = tx.select({ id: profiles.id }).from(profiles).where(eq(profiles.accountId, accountId));
    const ownedIds = (await tx.select({ id: profiles.id }).from(profiles).where(eq(profiles.accountId, accountId))).map((row) => row.id);
    /* WHAT THE UNPROVEN CREDENTIAL SET UP ACROSS ACCOUNTS goes too, in this
       transaction: every room seat it took (a 'left' mark on the room's
       ledger, its open proposals and its stances on open ones withdrawn,
       ownership handed to the longest-standing other member, the signals
       it shared into rooms), and its introduction consent with its open
       matches. Within the account (sibling agents' read grants) nothing
       crosses to anyone else, and the keys that could use them are revoked
       below. */
    await leaveEveryGroup(tx, ownedIds);
    await revokeIntroductionConsent(tx, ownedIds);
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

async function leaveEveryGroup(tx: Tx, profileIds: string[]): Promise<void> {
  if (!profileIds.length) return;
  const seats = await tx.select({ id: groupMembers.id, groupId: groupMembers.groupId, profileId: groupMembers.profileId, role: groupMembers.role })
    .from(groupMembers).where(inArray(groupMembers.profileId, profileIds));
  if (!seats.length) {
    await tx.delete(signalShares).where(inArray(signalShares.profileId, profileIds));
    return;
  }
  await tx.insert(groupMembershipEvents).values(seats.map((seat) => ({ groupId: seat.groupId, profileId: seat.profileId, kind: 'left' as const })));
  const openProposals = tx.select({ id: groupTopOfMindProposals.id }).from(groupTopOfMindProposals).where(eq(groupTopOfMindProposals.status, 'open'));
  await tx.delete(groupTopOfMindAffirmations).where(and(inArray(groupTopOfMindAffirmations.profileId, profileIds),
    inArray(groupTopOfMindAffirmations.proposalId, openProposals)));
  await tx.delete(groupTopOfMindProposals).where(and(inArray(groupTopOfMindProposals.proposedByProfileId, profileIds), eq(groupTopOfMindProposals.status, 'open')));
  const leaving = new Set(profileIds);
  for (const groupId of new Set(seats.filter((seat) => seat.role === 'owner').map((seat) => seat.groupId))) {
    const roll = await tx.select({ id: groupMembers.id, profileId: groupMembers.profileId }).from(groupMembers)
      .where(eq(groupMembers.groupId, groupId)).orderBy(asc(groupMembers.createdAt), asc(groupMembers.id));
    const heir = roll.find((row) => !leaving.has(row.profileId));
    if (heir) await tx.update(groupMembers).set({ role: 'owner' }).where(eq(groupMembers.id, heir.id));
  }
  await tx.delete(signalShares).where(inArray(signalShares.profileId, profileIds));
  await tx.delete(groupMembers).where(inArray(groupMembers.profileId, profileIds));
}
