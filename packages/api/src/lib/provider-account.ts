/**
 * ═══ THE ACCOUNT BEHIND A PROVIDER IDENTITY (Google, Apple) ═════════════
 *
 * One resolver for every sign in a provider proves, so the rule that keeps
 * accounts safe is written once:
 *
 *   1. the provider's subject is known (`google_sub`, `apple_sub`): sign in
 *      as that account. It is the only immutable key a provider gives.
 *   2. otherwise, an address the provider PROVED and that may link
 *      (`linkableEmail`: Google's verified address; Apple's verified address
 *      unless it is a private relay) finds an existing account: LINK it,
 *      under the account's row lock, through `applyReproof`. The address is
 *      proven now, so an unproven password on it goes with everything it
 *      could mint. An account already linked to another subject of the same
 *      provider is refused (`account_conflict`), never overwritten.
 *   3. otherwise a NEW account, through signup admission, with the address
 *      the caller gives (`newEmail`). A losing race (23505) re-reads by the
 *      subject and signs in as the winner.
 *
 * What differs by provider is passed in, never branched on inside: which
 * subject column, whether a subject match alone re-proves the account's
 * address (Google: yes, always; Apple: only its own address again), and
 * whether the provider owns the avatar (Google re-reads its picture on every
 * sign in; Apple has none and leaves it alone).
 *
 * The first visit's keep is not here: it needs the guest's browser, and
 * lives with each provider's route, through `keepGuestAccount`.
 */
import { and, eq, isNull, sql } from 'drizzle-orm';

import { accounts, profiles } from '../db/index.js';
import { applyReproof } from './account-reproof.js';
import type { getDb } from './db.js';
import { databaseSqlState } from './error-diagnostics.js';
import type { SupportedLocale } from './locales.js';
import { insertHumanProfile } from './new-human-profile.js';
import { beginSignupCreation, consumeSignupAdmission, SignupAdmissionError, type OAuthSignupFlow, type SignupGrant } from './signup-admission.js';

type Db = ReturnType<typeof getDb>;

export interface ProviderIdentity {
  provider: OAuthSignupFlow;
  sub: string;
  /** an address the provider proved that may find and link an existing account */
  linkableEmail: string | null;
  /** the address a NEW account carries, and whether it is proven */
  newEmail: { address: string; verified: boolean };
  /** a subject match re-proves the account's address: always, or only when the provider proved that same address */
  reproveOnSubject: 'always' | { sameAddress: string | null };
  name: string;
  /** set when the provider owns the avatar: re-read on every sign in */
  avatarUrl?: string | null;
  preferredLocale?: SupportedLocale;
  /** the admission a NEW account needs; throws `SignupAdmissionError` when missing */
  admission: () => SignupGrant | null;
}
export type ProviderRefusal = 'account_conflict' | 'upsert_failed' | 'signup_verification_required' | SignupAdmissionError['code'];
export type ProviderResolution = { ok: true; accountId: string; email: string; profileId: string; created: boolean } | { ok: false; reason: ProviderRefusal };

const subjectColumn = (provider: OAuthSignupFlow) => provider === 'google' ? accounts.googleSub : accounts.appleSub;
const subjectField = (provider: OAuthSignupFlow) => provider === 'google' ? 'googleSub' as const : 'appleSub' as const;

/**
 * The human profile the sign in acts as. A name edited in WAKA is the
 * person's: the provider's fills only an empty one. The insert is a repair
 * for an account that somehow lost its profile, serialized on the account.
 */
async function resolveHumanProfile(db: Db, accountId: string, input: Pick<ProviderIdentity, 'name' | 'avatarUrl'>): Promise<string> {
  const [found] = await db.select({ id: profiles.id, name: profiles.name }).from(profiles)
    .where(and(eq(profiles.accountId, accountId), eq(profiles.type, 'human'))).limit(1);
  if (found) {
    const owned = input.avatarUrl !== undefined;
    if (owned || (!found.name && input.name)) {
      await db.update(profiles).set({
        ...(owned ? { avatarUrl: input.avatarUrl ?? null } : {}),
        name: found.name && found.name.length > 0 ? found.name : input.name,
        updatedAt: new Date(),
      }).where(eq(profiles.id, found.id));
    }
    return found.id;
  }
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM accounts WHERE id=${accountId}::uuid FOR UPDATE`);
    const [winner] = await tx.select({ id: profiles.id }).from(profiles).where(and(eq(profiles.accountId, accountId), eq(profiles.type, 'human'))).limit(1);
    if (winner) return winner.id;
    return (await insertHumanProfile(tx, { accountId, name: input.name, avatarUrl: input.avatarUrl ?? null })).id;
  });
}

async function bySubject(db: Db, identity: Pick<ProviderIdentity, 'provider' | 'sub'>) {
  const [found] = await db.select({ id: accounts.id, email: accounts.email, emailVerifiedAt: accounts.emailVerifiedAt })
    .from(accounts).where(eq(subjectColumn(identity.provider), identity.sub)).limit(1);
  return found;
}

export async function resolveProviderAccount(db: Db, identity: ProviderIdentity): Promise<ProviderResolution> {
  const column = subjectColumn(identity.provider), field = subjectField(identity.provider);

  /* 1. the immutable key */
  const known = await bySubject(db, identity);
  if (known) {
    const reprove = identity.reproveOnSubject === 'always' || (identity.reproveOnSubject.sameAddress !== null && identity.reproveOnSubject.sameAddress === known.email);
    if (reprove) await db.update(accounts).set({ emailVerifiedAt: new Date() }).where(and(eq(accounts.id, known.id), isNull(accounts.emailVerifiedAt)));
    return { ok: true, accountId: known.id, email: known.email, profileId: await resolveHumanProfile(db, known.id, identity), created: false };
  }

  /* 2. a proven address that may link */
  if (identity.linkableEmail) {
    const [byEmail] = await db.select({ id: accounts.id, email: accounts.email, subject: column }).from(accounts)
      .where(eq(accounts.email, identity.linkableEmail)).limit(1);
    if (byEmail) {
      if (byEmail.subject && byEmail.subject !== identity.sub) return { ok: false, reason: 'account_conflict' };
      const linked = await db.transaction(async (tx) => {
        /* re-read under the lock so concurrent callbacks cannot act on a
           stale password or subject */
        const [current] = await tx.select({ passwordHash: accounts.passwordHash, subject: column, emailVerifiedAt: accounts.emailVerifiedAt })
          .from(accounts).where(eq(accounts.id, byEmail.id)).limit(1).for('update');
        if (!current || (current.subject && current.subject !== identity.sub)) return false;
        await applyReproof(tx, byEmail.id, current, new Date(), { [field]: identity.sub });
        return true;
      }).catch((error) => {
        if (databaseSqlState(error) === '23505') return false;
        throw error;
      });
      if (!linked) return { ok: false, reason: 'account_conflict' };
      return { ok: true, accountId: byEmail.id, email: byEmail.email, profileId: await resolveHumanProfile(db, byEmail.id, identity), created: false };
    }
  }

  /* 3. a new account, admitted */
  let admission: SignupGrant | null;
  try {
    admission = identity.admission();
    await beginSignupCreation(db, admission, identity.provider);
  } catch (error) {
    return { ok: false, reason: error instanceof SignupAdmissionError ? (error.code === 'signup_verify_required' ? 'signup_verification_required' : error.code) : 'signup_outcome_unknown' };
  }
  try {
    const made = await db.transaction(async (tx) => {
      await consumeSignupAdmission(tx, admission, identity.provider);
      const [account] = await tx.insert(accounts).values({
        email: identity.newEmail.address,
        passwordHash: null,
        [field]: identity.sub,
        emailVerifiedAt: identity.newEmail.verified ? new Date() : null,
      }).returning({ id: accounts.id, email: accounts.email });
      const profile = await insertHumanProfile(tx, { accountId: account!.id, name: identity.name, avatarUrl: identity.avatarUrl ?? null, preferredLocale: identity.preferredLocale });
      return { accountId: account!.id, email: account!.email, profileId: profile!.id };
    });
    return { ok: true, ...made, created: true };
  } catch (error) {
    if (databaseSqlState(error) === '23505') {
      /* the losing side of a race with the same identity */
      const winner = await bySubject(db, identity);
      if (!winner) return { ok: false, reason: 'upsert_failed' };
      return { ok: true, accountId: winner.id, email: winner.email, profileId: await resolveHumanProfile(db, winner.id, identity), created: false };
    }
    if (admission || error instanceof SignupAdmissionError) return { ok: false, reason: error instanceof SignupAdmissionError ? error.code : 'signup_outcome_unknown' };
    throw error;
  }
}
