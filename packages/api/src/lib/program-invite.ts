/**
 * ═══ SOMEBODY WHO CAME WITH A PROGRAM'S LINK (January 23: 150 people, one hour) ═══
 *
 * `waka.im` lets fifty new accounts in an hour, for everybody together. A hall
 * of 150 with one link stops at the fifty-first. Where they sit is never asked
 * (a shared address says nothing about who somebody is); the invitation they
 * hold is what opens the program's own places (`signup-admission.ts`).
 *
 * The code is read where the server already keeps the way back: the page an
 * account made with Google or Apple returns to, or the form that sent an email
 * and a password. A made-up code, a code of anything but a program, a link that was closed, and any
 * code while programs are off are nobody's invitation: the ordinary hour counts.
 */
import { and, eq, isNull } from 'drizzle-orm';
import { groups } from '../db/index.js';
import { cohortsAvailable } from './cohorts.js';
import type { getDb } from './db.js';
import { holdsNul } from './storable-text.js';

/** The code in `/join/CODE`, or null. */
export function inviteIn(returnTo: string | null | undefined): string | null {
  return /^\/join\/([A-Za-z0-9]{4,64})\/?(?:[?#]|$)/.exec(returnTo ?? '')?.[1]?.toUpperCase() ?? null;
}

/** The program this code opens today, or null. */
export async function programInvitedTo(db: Pick<ReturnType<typeof getDb>, 'select'>, code: string | null | undefined): Promise<string | null> {
  if (!code || holdsNul(code) || !cohortsAvailable()) return null;
  const [group] = await db.select({ id: groups.id }).from(groups)
    .where(and(eq(groups.joinCode, code.trim().toUpperCase()), eq(groups.kind, 'cohort'), isNull(groups.joinClosedAt))).limit(1);
  return group?.id ?? null;
}
