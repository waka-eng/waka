/**
 * ═══ THE FIRST VISIT: EXPERIENCE FIRST, ACCOUNT LAST ═══════════════════
 *
 * Founder, 2026-11-29: "it's such a standard login experience ... it
 * requires them to create an account even before they know what they're
 * getting themselves into, so perhaps the onboarding experience needs to
 * come first." So a visitor is greeted, saves a few things and hears the
 * creature's real one-line reaction to each, as a GUEST; after a few saves
 * the creature asks whether to remember them, and making the account is
 * keeping what they made. Their saves are not copied anywhere: the guest's
 * account simply stops being a guest (`keepGuestAccount`).
 *
 * OFF UNLESS `WAKA_FIRST_VISIT=1`. With it off, every route in
 * `routes/auth-first-visit.ts` answers 404 and the door is today's door.
 *
 * WHAT A GUEST IS. An account whose `guest_expires_at` is set, with one
 * human profile made exactly as signup makes one (`insertHumanProfile`, so
 * Embedding 2 enrolment happens here, on a profile that is genuinely new
 * and empty, and never again at keep). Its email is a placeholder in the
 * reserved `.invalid` domain, which no mail can reach and no Google
 * account can carry, so no sign-in path can ever land on it. Its session is
 * a cookie only, ends with the guest, and passes only `guestMayPass`.
 *
 * WHAT BOUNDS IT, before the first model call:
 *   - the human check (`signup-admission.ts`, flow `guest`), whenever the
 *     stage has one configured; a closed stage makes no guests at all;
 *   - guests per source per day, and per stage per hour and per day;
 *   - saves per guest, and reactions per guest (the reaction is the model
 *     call a save buys);
 *   - seven days, after which the daily sweep erases the guest and
 *     everything it owns (`sweepExpiredGuests`).
 */
import { createHmac, randomUUID } from 'node:crypto';
import { and, asc, eq, gt, inArray, isNotNull, lte, ne, sql } from 'drizzle-orm';
import type { Context } from 'hono';
import { getCookie } from 'hono/cookie';

import { accounts, guestKeepAttempts, guestStarts, profiles, sessions } from '../db/index.js';
import { buildSessionCookie, getJwtSecret, SESSION_COOKIE_NAME, SESSION_TTL_SECONDS, signSessionToken, verifySessionToken } from './auth.js';
import type { getDb } from './db.js';
import type { LegalConsentRecord } from './legal-consent.js';
import { readRequestOrigin, resolveLoginSource } from './login-throttle.js';
import { enqueueProfileHunch } from './queue.js';
import { createSessionRow, describeUserAgent, lookupSession, type AuthenticatedSession } from './session.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export const GUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function firstVisitEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.WAKA_FIRST_VISIT === '1';
}

function readLimit(env: Record<string, string | undefined>, name: string, fallback: number, max: number): number {
  const raw = env[name];
  if (raw === undefined || !/^[1-9]\d*$/.test(raw)) return fallback;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value <= max ? value : fallback;
}
export function guestLimits(env: Record<string, string | undefined> = process.env) {
  return {
    savesPerGuest: readLimit(env, 'WAKA_GUEST_SAVES', 12, 50),
    reactionsPerGuest: readLimit(env, 'WAKA_GUEST_REACTIONS', 8, 50),
    perSourceDay: readLimit(env, 'WAKA_GUEST_PER_SOURCE_DAY', 5, 100),
    perStageHour: readLimit(env, 'WAKA_GUEST_PER_STAGE_HOUR', 60, 1000),
    perStageDay: readLimit(env, 'WAKA_GUEST_PER_STAGE_DAY', 300, 5000),
  };
}
export function firstVisitStage(env: Record<string, string | undefined> = process.env): string {
  return env.WAKA_STAGE ?? 'local';
}

/* ═══ THE PLACEHOLDER ADDRESS ═══════════════════════════════════════════
   RFC 2606 reserves `.invalid`: nothing resolves there, so nothing is ever
   sent there, and no person or provider can prove they own one. Every
   address a person types is refused if it ends there (`isReservedEmail`). */
const PLACEHOLDER = /^(?:guest|passkey|apple)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@waka\.invalid$/;
export function guestPlaceholderEmail(): string {
  return `guest-${randomUUID()}@waka.invalid`;
}
/** An Apple sign in that came with no usable address (none sent, or one
    Apple did not mark verified): the account still needs a unique address,
    and gets one nobody can receive at or prove. */
export function applePlaceholderEmail(): string {
  return `apple-${randomUUID()}@waka.invalid`;
}
export function isPlaceholderEmail(email: string): boolean {
  return PLACEHOLDER.test(email);
}
export function isReservedEmail(email: string): boolean {
  return /\.invalid$/i.test(email.trim());
}

/* ═══ WHERE A REQUEST CAME FROM, WITHOUT KEEPING THE ADDRESS ════════════
   The same source the login throttle counts, stored only as an HMAC under
   the app secret. An IPv6 address is counted by its /64, the block one
   household or one machine is handed, so rotating within it buys nothing.
   Where the proxy chain is not attested the source is unknown: a deployed
   stage then makes no guests, never a guess at someone's address, and a
   local stack counts only against the stage. */
export { sourceBucket } from './login-throttle.js';
export interface RequestSource { hash: string | null }

function localStack(env: Record<string, string | undefined>): boolean {
  return !env.SST_RESOURCE_App && env.NODE_ENV !== 'production' && ['local', 'test', undefined].includes(env.WAKA_STAGE);
}
/**
 * WHETHER THIS STAGE CAN TELL ONE VISITOR FROM ANOTHER. A deployed stage
 * attests its proxy chain (`WAKA_TRUSTED_PROXY_HOPS`, a stage option, unset
 * by default), or it cannot count guests per source, and then it makes NO
 * guests rather than pool every visitor into one bucket. Sign in and
 * keeping never depend on it: passkey challenges are stateless.
 */
export function sourceDeclared(env: Record<string, string | undefined> = process.env): boolean {
  if (localStack(env)) return true;
  const hops = env.WAKA_TRUSTED_PROXY_HOPS;
  return hops !== undefined && /^\d+$/.test(hops.trim());
}
/** Said once at startup (`index.ts`) and by the audit test: what stops
    this stage's first visit from working, or null. */
export function firstVisitDeploymentProblem(env: Record<string, string | undefined> = process.env): string | null {
  if (env.WAKA_FIRST_VISIT !== '1') return null;
  return sourceDeclared(env) ? null : 'WAKA_FIRST_VISIT is on but this stage cannot tell callers apart: no new guests are made until the API Function URL is locked to CloudFront and WAKA_TRUSTED_PROXY_HOPS is attested (docs/operations/first-visit-origin.md). Sign in and keeping are unaffected.';
}
/** Guests may be made: the flag is on and visitors can be told apart. */
export function guestCreationReady(env: Record<string, string | undefined> = process.env): boolean {
  return firstVisitEnabled(env) && sourceDeclared(env);
}
/**
 * WHERE A REQUEST CAME FROM, as one key: the HMAC of its source bucket, or
 * `{ hash: null }` on a local stack that cannot say (counted against the
 * stage only). Null where a deployed stage cannot say: the caller refuses.
 */
export function requestSource(c: Context): RequestSource | null {
  const address = resolveLoginSource(readRequestOrigin(c));
  if (!address) return localStack(process.env) ? { hash: null } : null;
  return { hash: createHmac('sha256', getJwtSecret()).update(`waka.first-visit.source\0${address}`).digest('hex') };
}

/** The browser's own session, read from its cookie only (a guest never
    rides a bearer header), or null. */
export async function cookieSession(c: Context): Promise<{ session: AuthenticatedSession; token: string } | null> {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (!token) return null;
  if (!(await verifySessionToken(token))?.sub) return null;
  const session = await lookupSession(token);
  return session ? { session, token } : null;
}

/**
 * Mint a browser session for a profile and set its cookie. A guest's ends
 * with the guest; every other one lasts thirty days from its last use. Pass `tx` to
 * make the session row commit with whatever made it valid (a keep).
 */
export async function issueBrowserSession(c: Context, input: { profileId: string; email: string; expiresAt?: Date },
  tx?: Pick<Db, 'insert'>): Promise<{ token: string; sessionId: string }> {
  const token = await signSessionToken({ profileId: input.profileId, email: input.email, ...(input.expiresAt ? {} : { stays: true }) });
  const row = await createSessionRow({ profileId: input.profileId, token, deviceLabel: describeUserAgent(c.req.header('user-agent')),
    ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}) }, tx);
  setBrowserSessionCookie(c, token, input.expiresAt);
  return { token, sessionId: row.id };
}
export function setBrowserSessionCookie(c: Context, token: string, expiresAt?: Date): void {
  const maxAgeSeconds = expiresAt ? Math.floor((expiresAt.getTime() - Date.now()) / 1000) : SESSION_TTL_SECONDS;
  c.header('Set-Cookie', buildSessionCookie(token, { maxAgeSeconds }), { append: true });
}

export class GuestCapacityError extends Error {
  constructor(public retryAfterSeconds: number) { super('guest_capacity'); }
}

/**
 * Count this guest against its source and its stage, inside the creation
 * transaction, under one lock so two visitors cannot both take the last
 * slot. Throws `GuestCapacityError` when either is full.
 */
/** The same counts, read without reserving, before a human check's grant
    is spent: a full stage refuses while the grant is still good. */
export async function guestCapacityRefusal(db: Pick<Db, 'execute'>, input: { stage: string; source: RequestSource }): Promise<GuestCapacityError | null> {
  try { await countGuestStarts(db, input); return null; } catch (error) { if (error instanceof GuestCapacityError) return error; throw error; }
}
async function countGuestStarts(tx: Pick<Db, 'execute'>, input: { stage: string; source: RequestSource }): Promise<void> {
  const limits = guestLimits();
  const [stage] = await tx.execute<{ hour: number; day: number }>(sql`SELECT
      count(*) FILTER (WHERE created_at > clock_timestamp() - interval '1 hour')::int AS hour,
      count(*)::int AS day
    FROM guest_starts WHERE stage = ${input.stage} AND created_at > clock_timestamp() - interval '1 day'`);
  if (!stage || stage.hour >= limits.perStageHour) throw new GuestCapacityError(3600);
  if (stage.day >= limits.perStageDay) throw new GuestCapacityError(86400);
  if (input.source.hash) {
    const [source] = await tx.execute<{ day: number }>(sql`SELECT count(*)::int AS day FROM guest_starts
      WHERE source_hash = ${input.source.hash} AND created_at > clock_timestamp() - interval '1 day'`);
    if (!source || source.day >= limits.perSourceDay) throw new GuestCapacityError(86400);
  }
}
export async function reserveGuestStart(tx: Tx, input: { stage: string; source: RequestSource }): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('waka.first-visit.guests', 0))`);
  await countGuestStarts(tx, input);
  /* Bounded pruning: keep 4 days so finished-Seoul-day analytics always see yesterday intact. */
  await tx.execute(sql`DELETE FROM guest_starts WHERE id IN (SELECT id FROM guest_starts
    WHERE created_at < clock_timestamp() - interval '4 days' ORDER BY created_at LIMIT 500)`);
  await tx.insert(guestStarts).values({ stage: input.stage, sourceHash: input.source.hash });
}

/** `by` says what another account already holds: a provider subject (checked first, so a match on both reads as the identity) or the address. */
export type KeepOutcome = { kept: true; profileId: string; email: string } | { kept: false; reason: 'gone' } | { kept: false; reason: 'taken'; by: 'subject' | 'email' };

/**
 * ═══ KEEPING A FIRST VISIT: THE SAME ACCOUNT, NO LONGER A GUEST ════════
 *
 * Nothing is copied: the account that owns the saves is the one that keeps
 * them, so a save, its reaction and its enrolment are exactly where they
 * were. What changes is the way back in (an address, a password hash, a
 * Google subject; a passkey row is written by its caller in the same
 * transaction) and that the account stops expiring.
 *
 * Safe under concurrency and replay: the account row is locked, and a keep
 * proceeds only while it is still a live guest AND the session asking is
 * still one of its own. A second keep racing the first finds no guest and
 * changes nothing. Every session the guest had is ended (the caller mints
 * the one the person continues on, in the same transaction), so a session
 * minted for a guest never becomes a session into an account.
 */
export async function keepGuestAccount(tx: Tx, input: {
  accountId: string;
  sessionId: string;
  email?: string;
  passwordHash?: string;
  googleSub?: string;
  appleSub?: string;
  /** the address was just proven (Google, or a link opened by its reader) */
  verified?: boolean;
  legalConsent?: LegalConsentRecord | null;
}): Promise<KeepOutcome> {
  const now = new Date();
  const [account] = await tx.select({ id: accounts.id, email: accounts.email, guestExpiresAt: accounts.guestExpiresAt })
    .from(accounts).where(eq(accounts.id, input.accountId)).for('update');
  if (!account || account.guestExpiresAt === null || account.guestExpiresAt <= now) return { kept: false, reason: 'gone' };
  const owned = tx.select({ id: profiles.id }).from(profiles).where(eq(profiles.accountId, input.accountId));
  const [asking] = await tx.select({ id: sessions.id }).from(sessions)
    .where(and(eq(sessions.id, input.sessionId), inArray(sessions.profileId, owned), gt(sessions.expiresAt, now))).for('update');
  if (!asking) return { kept: false, reason: 'gone' };
  if (input.googleSub) {
    const [taken] = await tx.select({ id: accounts.id }).from(accounts)
      .where(and(eq(accounts.googleSub, input.googleSub), ne(accounts.id, input.accountId))).limit(1);
    if (taken) return { kept: false, reason: 'taken', by: 'subject' };
  }
  if (input.appleSub) {
    const [taken] = await tx.select({ id: accounts.id }).from(accounts)
      .where(and(eq(accounts.appleSub, input.appleSub), ne(accounts.id, input.accountId))).limit(1);
    if (taken) return { kept: false, reason: 'taken', by: 'subject' };
  }
  if (input.email) {
    const [taken] = await tx.select({ id: accounts.id }).from(accounts)
      .where(and(eq(accounts.email, input.email), ne(accounts.id, input.accountId))).limit(1);
    if (taken) return { kept: false, reason: 'taken', by: 'email' };
  }
  /* A passkey-only keep has no address to give: the placeholder is renamed
     so it no longer reads as a guest's, and stays unreachable. */
  const email = input.email ?? account.email.replace(/^guest-/, 'passkey-');
  await tx.update(accounts).set({
    email,
    ...(input.passwordHash ? { passwordHash: input.passwordHash } : {}),
    ...(input.googleSub ? { googleSub: input.googleSub } : {}),
    ...(input.appleSub ? { appleSub: input.appleSub } : {}),
    ...(input.verified && input.email ? { emailVerifiedAt: now } : {}),
    ...(input.legalConsent ? {
      termsVersion: input.legalConsent.termsVersion,
      privacyVersion: input.legalConsent.privacyVersion,
      legalAgreedAt: input.legalConsent.legalAgreedAt,
      ageAttestedAt: input.legalConsent.ageAttestedAt,
    } : {}),
    guestExpiresAt: null,
    /* THE FIRST VISIT WAS THE ONBOARDING (founder: "the onboarding
       experience needs to come first"): the person met the creature, saved,
       heard it, and chose their name and language at this keep. Asking it
       all again after would be the standard door, second. */
    onboardingCompletedAt: now,
    updatedAt: now,
  }).where(eq(accounts.id, input.accountId));
  await tx.delete(sessions).where(inArray(sessions.profileId, owned));
  await tx.delete(guestKeepAttempts).where(eq(guestKeepAttempts.accountId, input.accountId));
  const [profile] = await tx.select({ id: profiles.id }).from(profiles)
    .where(and(eq(profiles.accountId, input.accountId), eq(profiles.type, 'human'))).limit(1);
  if (!profile) throw new Error('A guest account without its human profile');
  /* NOW IT IS A PERSON'S MEMORY: one hunch is asked for at once, so their
     first home has a guess about what they saved (a guest is never asked
     one). In a savepoint: the keep never fails because the ask did; it is
     only a guess, and the next save asks again. The caller wakes the worker
     once this commits. */
  try {
    await tx.transaction((inner) => enqueueProfileHunch(profile.id, inner, { immediate: true }));
  } catch {
    console.warn('[first-visit] the hunch after a keep could not be asked for; the keep stands');
  }
  return { kept: true, profileId: profile.id, email };
}

/**
 * THE WEEK IS UP: erase every guest that was never kept. Each erasure is
 * the account erasure every person gets (`eraseAccount`: stored objects
 * first, then one cascading delete), told to proceed only while the account
 * is STILL an expired guest, read under its row lock before the objects and
 * again before the rows. A keep and an expiry cannot both hold, so a guest
 * kept a moment before loses nothing.
 */
export async function sweepExpiredGuests(db: Db, now: Date,
  erase: (accountId: string, eligible: (tx: Pick<Db, 'select'>) => Promise<boolean>) => Promise<boolean>, limit = 200): Promise<number> {
  const due = await db.select({ id: accounts.id }).from(accounts)
    .where(and(isNotNull(accounts.guestExpiresAt), lte(accounts.guestExpiresAt, now)))
    .orderBy(asc(accounts.guestExpiresAt)).limit(limit);
  let erased = 0;
  for (const row of due) {
    const eligible = async (tx: Pick<Db, 'select'>) => (await tx.select({ id: accounts.id }).from(accounts)
      .where(and(eq(accounts.id, row.id), isNotNull(accounts.guestExpiresAt), lte(accounts.guestExpiresAt, new Date()))).limit(1)).length === 1;
    if (await erase(row.id, eligible)) erased += 1;
  }
  return erased;
}

export class GuestSaveLimitError extends Error { constructor() { super('guest_save_limit'); } }

/**
 * What a guest's save may still buy, read inside the save's own transaction
 * under a per-profile lock, so two saves racing cannot both take the last
 * one: throws `GuestSaveLimitError` past the saves allowed, and says whether
 * a reaction (the model call) is still allowed.
 */
export async function guestAllowance(tx: Pick<Db, 'execute'>, profileId: string): Promise<{ reaction: boolean }> {
  const limits = guestLimits();
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('waka.first-visit.saves:' || ${profileId}::text, 0))`);
  const [row] = await tx.execute<{ saves: number; reactions: number }>(sql`SELECT
      (SELECT count(*)::int FROM inspirations WHERE profile_id = ${profileId}::uuid) AS saves,
      (SELECT count(*)::int FROM background_jobs WHERE profile_id = ${profileId}::uuid AND type = 'react_to_save'::background_job_type) AS reactions`);
  if (!row || row.saves >= limits.savesPerGuest) throw new GuestSaveLimitError();
  return { reaction: row.reactions < limits.reactionsPerGuest };
}


/** Asks to keep with a password one guest may make an hour. */
export const GUEST_KEEP_ATTEMPTS_PER_HOUR = 10;
/**
 * Reserve one keep-by-password ask for this guest, under the guest's own
 * lock, before anything is looked up: false when the hour's asks are spent.
 * The guest's rows past the hour are pruned here (the daily sweep prunes
 * everyone's), so a burst in parallel counts every ask it makes.
 */
export async function reserveGuestKeepAttempt(db: Db, accountId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('waka.first-visit.keep:' || ${accountId}::text, 0))`);
    await tx.execute(sql`DELETE FROM guest_keep_attempts WHERE account_id = ${accountId}::uuid AND created_at <= clock_timestamp() - interval '1 hour'`);
    const [row] = await tx.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM guest_keep_attempts WHERE account_id = ${accountId}::uuid`);
    if ((row?.n ?? 0) >= GUEST_KEEP_ATTEMPTS_PER_HOUR) return false;
    await tx.insert(guestKeepAttempts).values({ accountId });
    return true;
  });
}
/** The daily sweep: every guest's asks past the hour. */
export async function pruneGuestKeepAttempts(db: Pick<Db, 'execute'>): Promise<number> {
  const rows = await db.execute(sql`DELETE FROM guest_keep_attempts WHERE created_at <= now() - interval '1 hour' RETURNING id`);
  return (rows as unknown as unknown[]).length;
}
