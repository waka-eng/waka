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
 *     longest-standing member who is staying. EXCEPT a cohort or a pod
 *     (goal `the-week-comes-home`): there the owner is the program's
 *     organizer, who sees the roster and consent status, so a student is
 *     never promoted into that seat by someone else's departure. The cohort
 *     waits for the founder to name a new organizer.
 *   - THEIR COHORT SAVES GO: every `group_inspirations` row of theirs, and
 *     their consent is marked withdrawn (the row itself goes with the
 *     profile on erasure).
 *   - The signals they shared into groups, and the seats, go.
 */
import { recordTakenOut } from './cohort-sharing-record.js';
import { dropPodSteps } from './pod-steps.js';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';

import { groupConsents, groupInspirations, groupMembers, groupMembershipEvents, groups, groupTopOfMindAffirmations, groupTopOfMindProposals, signalShares } from '../db/index.js';
import type { getDb } from './db.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export async function leaveEveryGroup(tx: Tx, profileIds: string[]): Promise<void> {
  if (!profileIds.length) return;
  const seats = await tx.select({ id: groupMembers.id, groupId: groupMembers.groupId, profileId: groupMembers.profileId, role: groupMembers.role })
    .from(groupMembers).where(inArray(groupMembers.profileId, profileIds));
  /* written down as having left; on erasure these lines go with the person a moment later */
  const out = await tx.delete(groupInspirations).where(inArray(groupInspirations.profileId, profileIds))
    .returning({ groupId: groupInspirations.groupId, profileId: groupInspirations.profileId, inspirationId: groupInspirations.inspirationId });
  await recordTakenOut(tx, out, 'left');
  await tx.update(groupConsents).set({ withdrawnAt: new Date() })
    .where(and(inArray(groupConsents.profileId, profileIds), isNull(groupConsents.withdrawnAt)));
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
  const ownedGroupIds = [...new Set(seats.filter((seat) => seat.role === 'owner').map((seat) => seat.groupId))];
  const organized = ownedGroupIds.length
    ? new Set((await tx.select({ id: groups.id }).from(groups).where(and(inArray(groups.id, ownedGroupIds), inArray(groups.kind, ['cohort', 'pod'])))).map((row) => row.id))
    : new Set<string>();
  for (const groupId of ownedGroupIds.filter((id) => !organized.has(id))) {
    const roll = await tx.select({ id: groupMembers.id, profileId: groupMembers.profileId }).from(groupMembers)
      .where(eq(groupMembers.groupId, groupId)).orderBy(asc(groupMembers.createdAt), asc(groupMembers.id));
    const heir = roll.find((row) => !leaving.has(row.profileId));
    if (heir) await tx.update(groupMembers).set({ role: 'owner' }).where(eq(groupMembers.id, heir.id));
  }
  await tx.delete(signalShares).where(inArray(signalShares.profileId, profileIds));
  /* a pod's step quotes its members (plan F5): it goes before their seats do */
  await dropPodSteps(tx as never, profileIds);
  await tx.delete(groupMembers).where(inArray(groupMembers.profileId, profileIds));
}
