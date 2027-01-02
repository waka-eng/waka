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
 *      under the account's row lock. The address is proven now; when the
 *      account has a password and its address never was, NOTHING changes and
 *      the caller asks for that password first (`password_first`,
 *      `lib/password-first.ts`). An account already linked to another subject of the same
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
 * NEITHER PROVIDER EVER LANDS ON A GUEST (an unkept first visit): a subject
 * match or a link onto an account with `guest_expires_at` set is refused.
 * Google's own callback never checked this before the resolver was shared
 * (2026-11-29); it was unreachable there, since a guest's address is a
 * `.invalid` placeholder and a keep clears the guest as it sets the subject,
 * and it is now said for both instead of assumed.
 *
 * The first visit's keep is not here: it needs the guest's browser, and
 * lives with each provider's route, through `keepGuestAccount`.
 */
import { and, eq, isNull, sql } from 'drizzle-orm';

import { accounts, profiles } from '../db/index.js';
import { applyReproof } from './account-reproof.js';
import type { getDb } from './db.js';
import { databaseConstraint, databaseSqlState } from './error-diagnostics.js';
import type { LegalConsentRecord } from './legal-consent.js';
import type { SupportedLocale } from './locales.js';
import { withoutNul } from './storable-text.js';
import { insertHumanProfile } from './new-human-profile.js';
import { beginSignupCreation, consumeSignupAdmission, giveBackSignupPlace, SignupAdmissionError, type OAuthSignupFlow, type SignupGrant } from './signup-admission.js';

type Db = ReturnType<typeof getDb>;

export interface ProviderIdentity {
  provider: OAuthSignupFlow;
  sub: string;
  /** an address the provider proved that may find and link an existing account */
  linkableEmail: string | null;
  /** the address a NEW account carries, and whether it is proven */
  newEmail: { address: string; verified: boolean };
  /** when another account already holds `newEmail` (Apple's relay address:
      never linked), the new account takes this placeholder instead of
      being refused. Absent, that is a race and reads as one. */
  placeholderWhenHeld?: string;
  /** a subject match re-proves the account's address: always, or only when the provider proved that same address */
  reproveOnSubject: 'always' | { sameAddress: string | null };
  name: string;
  /** set when the provider owns the avatar: re-read on every sign in */
  avatarUrl?: string | null;
  preferredLocale?: SupportedLocale;
  /** the admission a NEW account needs; throws `SignupAdmissionError` when missing */
  admission: () => SignupGrant | null;
  /** the code of the program link they came with (`program-invite.ts`) */
  invite?: string | null;
  /** explicit Terms/Privacy agreement and 18+ confirmation required only when
      creating a brand-new account (returning sign-ins never need it). */
  legalConsent?: LegalConsentRecord | null;
}
export type ProviderRefusal = 'account_conflict' | 'upsert_failed' | 'legal_consent_required' | 'signup_verification_required' | SignupAdmissionError['code'];
/** The account at a proven address whose password nobody proved, as it was
    read under its lock. Nothing was changed (`lib/password-first.ts`). */
export interface HeldForPassword {
  accountId: string;
  row: { email: string; passwordHash: string; googleSub: string | null; appleSub: string | null; emailVerifiedAt: null; guestExpiresAt: null };
  identity: Pick<ProviderIdentity, 'provider' | 'sub' | 'name' | 'avatarUrl'>;
}
export type ProviderResolution = { ok: true; accountId: string; email: string; profileId: string; created: boolean }
  | { ok: false; reason: ProviderRefusal } | { ok: false; reason: 'password_first'; held: HeldForPassword };

const subjectColumn = (provider: OAuthSignupFlow) => provider === 'google' ? accounts.googleSub : accounts.appleSub;
const subjectField = (provider: OAuthSignupFlow) => provider === 'google' ? 'googleSub' as const : 'appleSub' as const;

/**
 * True when the stored name is the provider's own name read one byte per
 * character: Google's token was once decoded that way, so 김은기 was stored
 * as 'ê¹\u0080...'. Nobody types that form, so it is ours to repair.
 */
function misreadName(stored: string | null, given: string): boolean {
  if (!stored || !given || stored === given) return false;
  return stored === Buffer.from(given, 'utf8').toString('latin1');
}

/**
 * The human profile the sign in acts as. A name edited in WAKA is the
 * person's: the provider's fills only an empty one. The insert is a repair
 * for an account that somehow lost its profile, serialized on the account.
 */
export async function resolveHumanProfile(db: Pick<Db, 'select' | 'update' | 'transaction'>, accountId: string, input: Pick<ProviderIdentity, 'name' | 'avatarUrl'>): Promise<string> {
  const [found] = await db.select({ id: profiles.id, name: profiles.name }).from(profiles)
    .where(and(eq(profiles.accountId, accountId), eq(profiles.type, 'human'))).limit(1);
  if (found) {
    const owned = input.avatarUrl !== undefined;
    const garbled = misreadName(found.name, input.name);
    if (owned || garbled || (!found.name && input.name)) {
      await db.update(profiles).set({
        ...(owned ? { avatarUrl: input.avatarUrl ?? null } : {}),
        name: found.name && found.name.length > 0 && !garbled ? found.name : input.name,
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
  const [found] = await db.select({ id: accounts.id, email: accounts.email, emailVerifiedAt: accounts.emailVerifiedAt, guestExpiresAt: accounts.guestExpiresAt })
    .from(accounts).where(eq(subjectColumn(identity.provider), identity.sub)).limit(1);
  return found;
}

export async function resolveProviderAccount(db: Db, given: ProviderIdentity): Promise<ProviderResolution> {
  /* A name is the provider's to send and nobody's to type again: what cannot be stored is left out of it. */
  const identity = { ...given, name: withoutNul(given.name) };
  const column = subjectColumn(identity.provider), field = subjectField(identity.provider);

  /* 1. the immutable key */
  const known = await bySubject(db, identity);
  if (known) {
    if (known.guestExpiresAt != null) return { ok: false, reason: 'account_conflict' };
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
        const [current] = await tx.select({ email: accounts.email, passwordHash: accounts.passwordHash, googleSub: accounts.googleSub, appleSub: accounts.appleSub,
          subject: column, emailVerifiedAt: accounts.emailVerifiedAt, guestExpiresAt: accounts.guestExpiresAt })
          .from(accounts).where(eq(accounts.id, byEmail.id)).limit(1).for('update');
        if (!current || current.guestExpiresAt != null || (current.subject && current.subject !== identity.sub)) return false;
        /* A PASSWORD NOBODY PROVED: most often the same student's, sometimes
           a stranger's. Which one is asked before anything is touched. */
        if (current.passwordHash && !current.emailVerifiedAt) {
          const { email, passwordHash, googleSub, appleSub } = current;
          return { accountId: byEmail.id, row: { email, passwordHash, googleSub, appleSub, emailVerifiedAt: null, guestExpiresAt: null },
            identity: { provider: identity.provider, sub: identity.sub, name: identity.name, avatarUrl: identity.avatarUrl } } satisfies HeldForPassword;
        }
        await applyReproof(tx, byEmail.id, current, new Date(), { [field]: identity.sub });
        return true;
      }).catch((error) => {
        if (databaseSqlState(error) === '23505') return false;
        throw error;
      });
      if (!linked) return { ok: false, reason: 'account_conflict' };
      if (linked !== true) return { ok: false, reason: 'password_first', held: linked };
      return { ok: true, accountId: byEmail.id, email: byEmail.email, profileId: await resolveHumanProfile(db, byEmail.id, identity), created: false };
    }
  }

  /* 3. a new account, admitted */
  if (!identity.legalConsent) {
    return { ok: false, reason: 'legal_consent_required' };
  }
  const legalConsent = identity.legalConsent;
  let admission: SignupGrant | null;
  try {
    admission = identity.admission();
    await beginSignupCreation(db, admission, identity.provider, { invite: identity.invite });
  } catch (error) {
    return { ok: false, reason: error instanceof SignupAdmissionError ? (error.code === 'signup_verify_required' ? 'signup_verification_required' : error.code) : 'signup_outcome_unknown' };
  }
  const create = (email: { address: string; verified: boolean }) => db.transaction(async (tx) => {
    await consumeSignupAdmission(tx, admission, identity.provider);
    const [account] = await tx.insert(accounts).values({
      email: email.address,
      passwordHash: null,
      [field]: identity.sub,
      emailVerifiedAt: email.verified ? new Date() : null,
      termsVersion: legalConsent.termsVersion,
      privacyVersion: legalConsent.privacyVersion,
      legalAgreedAt: legalConsent.legalAgreedAt,
      ageAttestedAt: legalConsent.ageAttestedAt,
    }).returning({ id: accounts.id, email: accounts.email });
    const profile = await insertHumanProfile(tx, { accountId: account!.id, name: identity.name, avatarUrl: identity.avatarUrl ?? null, preferredLocale: identity.preferredLocale });
    return { accountId: account!.id, email: account!.email, profileId: profile!.id };
  });
  try {
    let made;
    try { made = await create(identity.newEmail); } catch (error) {
      /* the address is held by another account, decided under the unique
         index rather than by a read before it: retried once, at the
         placeholder (the admission was rolled back with the failed insert) */
      if (!identity.placeholderWhenHeld || databaseConstraint(error) !== 'account_email') throw error;
      made = await create({ address: identity.placeholderWhenHeld, verified: false });
    }
    return { ok: true, ...made, created: true };
  } catch (error) {
    await giveBackSignupPlace(db, admission, identity.provider, error);
    if (databaseSqlState(error) === '23505') {
      /* the losing side of a race with the same identity */
      const winner = await bySubject(db, identity);
      if (!winner) return { ok: false, reason: 'upsert_failed' };
      /* the same guest guard as a subject match: never land on a first visit */
      if (winner.guestExpiresAt != null) return { ok: false, reason: 'account_conflict' };
      return { ok: true, accountId: winner.id, email: winner.email, profileId: await resolveHumanProfile(db, winner.id, identity), created: false };
    }
    if (admission || error instanceof SignupAdmissionError) return { ok: false, reason: error instanceof SignupAdmissionError ? error.code : 'signup_outcome_unknown' };
    throw error;
  }
}
