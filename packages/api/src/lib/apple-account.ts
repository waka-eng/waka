/**
 * ═══ THE ACCOUNT BEHIND AN APPLE IDENTITY ═══════════════════════════════
 *
 * Google's three cases (`auth-google.ts`), with what Apple does not promise
 * taken out of them (`lib/apple-sign-in.ts`):
 *
 *   1. `apple_sub` is known: sign in as that account. Nothing else is read.
 *   2. Apple proved a person's own address (verified, not a relay) and an
 *      account has it: LINK, exactly as Google links. The address is proven
 *      now, so an unproven password on it goes, with everything it could
 *      mint (`applyReproof`, the same helper, the same lock order). An
 *      account already linked to a different Apple identity is refused.
 *   3. Otherwise a NEW account, through the same signup admission Google
 *      uses (flow `apple`). Its address is the one Apple proved, a relay
 *      included; with none proven it is a placeholder nobody can receive at.
 *
 * A relay address never links: an existing account found by one was not
 * made by this Apple identity (case 1 would have found it), and nothing
 * else can prove a relay address is theirs. It is refused, never merged.
 *
 * The first visit's keep is NOT here: it needs the guest's browser and
 * lives in `routes/auth-apple.ts`, through `keepGuestAccount`.
 */
import { and, eq, isNull, sql } from 'drizzle-orm';

import { accounts, profiles } from '../db/index.js';
import { applyReproof } from './account-reproof.js';
import type { getDb } from './db.js';
import { databaseSqlState } from './error-diagnostics.js';
import { applePlaceholderEmail } from './first-visit.js';
import type { SupportedLocale } from './locales.js';
import { insertHumanProfile } from './new-human-profile.js';
import { appleAccountEmail, appleLinkableEmail, type AppleIdentity } from './apple-sign-in.js';
import { beginSignupCreation, consumeSignupAdmission, SignupAdmissionError, type SignupGrant } from './signup-admission.js';

type Db = ReturnType<typeof getDb>;

export interface AppleSignedIn { ok: true; accountId: string; email: string; profileId: string; created: boolean }
export type AppleRefusal = 'account_conflict' | 'upsert_failed' | 'signup_verification_required' | SignupAdmissionError['code'];
export type AppleResolution = AppleSignedIn | { ok: false; reason: AppleRefusal };

/** The human profile a sign in acts as. Apple's name fills only an empty
    one: a name chosen in WAKA is the person's. Apple has no picture. */
async function humanProfile(db: Db, accountId: string, name: string): Promise<string> {
  const [found] = await db.select({ id: profiles.id, name: profiles.name }).from(profiles)
    .where(and(eq(profiles.accountId, accountId), eq(profiles.type, 'human'))).limit(1);
  if (found) {
    if (!found.name && name) await db.update(profiles).set({ name, updatedAt: new Date() }).where(eq(profiles.id, found.id));
    return found.id;
  }
  /* the same repair Google's path makes, under the same lock */
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM accounts WHERE id=${accountId}::uuid FOR UPDATE`);
    const [winner] = await tx.select({ id: profiles.id }).from(profiles).where(and(eq(profiles.accountId, accountId), eq(profiles.type, 'human'))).limit(1);
    if (winner) return winner.id;
    return (await insertHumanProfile(tx, { accountId, name, avatarUrl: null })).id;
  });
}

async function bySub(db: Db, sub: string) {
  const [found] = await db.select({ id: accounts.id, email: accounts.email, emailVerifiedAt: accounts.emailVerifiedAt, guestExpiresAt: accounts.guestExpiresAt })
    .from(accounts).where(eq(accounts.appleSub, sub)).limit(1);
  return found;
}

export async function resolveAppleAccount(db: Db, identity: AppleIdentity, input: {
  name: string;
  preferredLocale?: SupportedLocale;
  /** the admission a NEW account needs; throws `SignupAdmissionError` when it is missing */
  admission: () => SignupGrant | null;
}): Promise<AppleResolution> {
  /* 1. the immutable key */
  const known = await bySub(db, identity.sub);
  if (known) {
    /* An Apple identity on a guest only happens by keeping it, which ends the guest. */
    if (known.guestExpiresAt !== null) return { ok: false, reason: 'account_conflict' };
    /* Apple has proven the address on the account again: a proven address. */
    if (identity.emailVerified && identity.email === known.email && !known.emailVerifiedAt) {
      await db.update(accounts).set({ emailVerifiedAt: new Date() }).where(and(eq(accounts.id, known.id), isNull(accounts.emailVerifiedAt)));
    }
    return { ok: true, accountId: known.id, email: known.email, profileId: await humanProfile(db, known.id, input.name), created: false };
  }

  /* 2. an address of the person's own, proven by Apple, may link */
  const linkable = appleLinkableEmail(identity);
  const address = appleAccountEmail(identity);
  if (address) {
    const [byEmail] = await db.select({ id: accounts.id, email: accounts.email }).from(accounts).where(eq(accounts.email, address)).limit(1);
    if (byEmail) {
      /* never by a relay address, never by an unproven one */
      if (!linkable) return { ok: false, reason: 'account_conflict' };
      const linked = await db.transaction(async (tx) => {
        /* re-read under the lock, as Google's link does, so a concurrent
           callback cannot act on a stale password or subject */
        const [current] = await tx.select({ passwordHash: accounts.passwordHash, appleSub: accounts.appleSub, emailVerifiedAt: accounts.emailVerifiedAt, guestExpiresAt: accounts.guestExpiresAt })
          .from(accounts).where(eq(accounts.id, byEmail.id)).limit(1).for('update');
        if (!current || current.guestExpiresAt !== null || (current.appleSub && current.appleSub !== identity.sub)) return false;
        await applyReproof(tx, byEmail.id, current, new Date(), { appleSub: identity.sub });
        return true;
      }).catch((error) => {
        if (databaseSqlState(error) === '23505') return false;
        throw error;
      });
      if (!linked) return { ok: false, reason: 'account_conflict' };
      return { ok: true, accountId: byEmail.id, email: byEmail.email, profileId: await humanProfile(db, byEmail.id, input.name), created: false };
    }
  }

  /* 3. a new account, admitted exactly as Google's is */
  let admission: SignupGrant | null;
  try {
    admission = input.admission();
    await beginSignupCreation(db, admission, 'apple');
  } catch (error) {
    return { ok: false, reason: error instanceof SignupAdmissionError ? (error.code === 'signup_verify_required' ? 'signup_verification_required' : error.code) : 'signup_outcome_unknown' };
  }
  try {
    const made = await db.transaction(async (tx) => {
      await consumeSignupAdmission(tx, admission, 'apple');
      const [account] = await tx.insert(accounts).values({
        email: address ?? applePlaceholderEmail(),
        passwordHash: null,
        appleSub: identity.sub,
        emailVerifiedAt: address ? new Date() : null,
      }).returning({ id: accounts.id, email: accounts.email });
      const profile = await insertHumanProfile(tx, { accountId: account!.id, name: input.name, avatarUrl: null, preferredLocale: input.preferredLocale });
      return { accountId: account!.id, email: account!.email, profileId: profile.id };
    });
    return { ok: true, ...made, created: true };
  } catch (error) {
    if (databaseSqlState(error) === '23505') {
      /* the losing side of a race with the same Apple identity */
      const winner = await bySub(db, identity.sub);
      if (!winner) return { ok: false, reason: 'upsert_failed' };
      return { ok: true, accountId: winner.id, email: winner.email, profileId: await humanProfile(db, winner.id, input.name), created: false };
    }
    if (admission || error instanceof SignupAdmissionError) return { ok: false, reason: error instanceof SignupAdmissionError ? error.code : 'signup_outcome_unknown' };
    throw error;
  }
}
