/**
 * ═══ LEAVING EVERY GROUP AT ONCE ═══════════════════════════════════════
 *
 * One rule for the two ways a person's profiles leave every group together:
 * erasing the account (`account-erasure.ts`), and an unproven credential's
 * setup being taken back when the address is proven (`account-reproof.ts`).
 * In the caller's transaction:
 *
 *   - THE DOOR IS MARKED BEFORE THE SEAT GOES: a 'left' event per seat, as
 *     leaving would write; the group keeps "someone left".
 *   - LIVE HANDS ARE WITHDRAWN: their open proposals, and their stances on
 *     anyone's open proposals; settled ones stay as the group's history.
 *   - NO GROUP IS LEFT WITHOUT AN OWNER: ownership passes to the
 *     longest-standing member who is staying.
 *   - The signals they shared into groups, and the seats, go.
 */
import { and, asc, eq, inArray } from 'drizzle-orm';

import { groupMembers, groupMembershipEvents, groupTopOfMindAffirmations, groupTopOfMindProposals, signalShares } from '../db/index.js';
import type { getDb } from './db.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export async function leaveEveryGroup(tx: Tx, profileIds: string[]): Promise<void> {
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
