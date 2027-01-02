/**
 * The first visit, and the ways back in that are not a password.
 *
 *   GET   /api/auth/first-visit                 what this stage offers
 *   POST  /api/auth/guest                       begin a first visit
 *   PATCH /api/auth/guest/profile               the name and language a guest chose
 *   POST  /api/auth/keep/password               keep a first visit with a password
 *   POST  /api/auth/passkey/register/options    a passkey, made by a session
 *   POST  /api/auth/passkey/register/verify     (keeps a first visit, if a guest's)
 *   POST  /api/auth/passkey/sign-in/options     a returning person's passkey
 *   POST  /api/auth/passkey/sign-in/verify
 *   GET   /api/auth/passkeys                    the passkeys on this account
 *   DELETE /api/auth/passkeys/:id               and taking one away
 *
 * There are no email links here: nothing in this repo can send mail yet,
 * and they will be built as their own piece once a provider is chosen.
 *
 * Google and Apple keep a first visit through their own flows
 * (`auth-google.ts`, `auth-apple.ts`, with `keep=1`), because a provider
 * redirect is not a fetch.
 *
 * ALL OF IT IS BEHIND `WAKA_FIRST_VISIT=1` (`lib/first-visit.ts`): with the
 * flag off every route here answers 404, the configuration says
 * `enabled: false`, and the web shows today's door. The gate is on each
 * route rather than on a `*` middleware, because a sub-router's `*` would
 * be prefixed to `/api/auth/*` and shut every other sign-in route with it.
 *
 * CSRF: every POST and PATCH here is JSON-only and Origin-checked by the
 * same rule as `/signup` and `/login` (`passwordRequestRefusal`). Every
 * session these routes mint is a NEW token and a new row (never the one the
 * request arrived with), so a session fixed in a browser before a keep or a
 * sign-in is never the one that is signed in after it.
 */
import { and, eq, TransactionRollbackError } from 'drizzle-orm';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import { accountPasskeys, accounts, profiles } from '../db/index.js';
import { APPLE_RELAY_REFUSAL, isAppleRelayEmail } from '../lib/apple-sign-in.js';
import { wakeCommittedBackgroundJobs } from '../lib/queue.js';
import { hashPassword, wantsSecureCookie } from '../lib/auth.js';
import { getDb } from '../lib/db.js';
import { resolveLegalConsent } from '../lib/legal-consent.js';
import { profileHasStandingChat } from '../lib/conversation-stands.js';
import { databaseSqlState } from '../lib/error-diagnostics.js';
import {
  cookieSession, firstVisitStage, GUEST_TTL_MS, GuestCapacityError, guestLimits, guestPlaceholderEmail,
  guestCapacityRefusal, guestCreationReady, issueBrowserSession, isReservedEmail, keepGuestAccount, requestSource, reserveGuestKeepAttempt, reserveGuestStart,
} from '../lib/first-visit.js';
import { DEFAULT_LOCALE, supportedLocaleSchema } from '../lib/locales.js';
import { buildLoginDeviceCookie, judgeLoginThrottle, mintLoginDeviceCredential, readLoginThrottle, readRequestOrigin, recordLoginFailure, resolveLoginSource } from '../lib/login-throttle.js';
import { humanSessionsOnly, requireAuth, type AuthEnv } from '../lib/middleware.js';
import { insertHumanProfile } from '../lib/new-human-profile.js';
import { passkeyRegistrationOptions, passkeyRelyingParty, passkeySignInOptions, verifyPasskeyRegistration, verifyPasskeySignIn } from '../lib/passkeys.js';
import { passwordFitsByteLimit, passwordIsWellFormed, PASSWORD_MAX_BYTES } from '../lib/password-policy.js';
import { beginSignupCreation, consumeSignupAdmission, readSignupGrant, restoreSignupAdmission, signupAdmissionResponse, signupConfiguration, SignupAdmissionError, type SignupGrant } from '../lib/signup-admission.js';
import { passwordRequestRefusal } from './auth-password.js';
import { loadIdentity, serializeAccount, serializeProfile } from './auth-identity.js';

const NOT_HERE = { error: 'Not found' } as const;
/* THE FLAG GOVERNS ONLY MAKING GUESTS (and, in the middleware, a guest's
   saving): every sign in and every keep works whatever it says, so no
   account made while it was on is ever locked out after. Making guests
   also needs a stage that can tell visitors apart (`sourceDeclared`). */
const enabled: MiddlewareHandler = async (c, next) => {
  if (!guestCreationReady()) return c.json(NOT_HERE, 404);
  c.header('Cache-Control', 'no-store, private');
  await next();
};
const browserOnly: MiddlewareHandler = async (c, next) => {
  const refused = passwordRequestRefusal(c);
  if (refused) return refused;
  await next();
};
const small = bodyLimit({ maxSize: 4096, onError: (c) => c.json({ error: 'Request is too large' }, 413) });
const ceremony = bodyLimit({ maxSize: 32_768, onError: (c) => c.json({ error: 'Request is too large' }, 413) });
/* A guest made while the flag was on may still keep after it goes off, so
   the routes a keep needs are not behind `enabled`; they need a guest. */
const guestOnly: MiddlewareHandler<AuthEnv> = async (c, next) => {
  if (!c.get('session').guest) return c.json({ error: 'This is for a first visit only', code: 'not_guest' }, 409);
  await next();
};

async function readBody<T>(c: Context, schema: z.ZodType<T>): Promise<T | null> {
  try { const parsed = schema.safeParse(await c.req.json()); return parsed.success ? parsed.data : null; } catch { return null; }
}
async function identityBody(profileId: string) {
  const identity = await loadIdentity(getDb(), profileId);
  if (!identity) throw new Error('Identity vanished after it was made');
  /* A sign-in on the page has no load after it, so it says what `/auth/me`
     says about chats (home's round Chat with nothing saved, 2026-12-26). */
  return { account: serializeAccount(identity.account), profile: serializeProfile(identity.profile),
    hasChat: await profileHasStandingChat(getDb(), identity.profile.id) };
}

const emailSchema = z.string().trim().toLowerCase().email().max(254).refine((value) => !isReservedEmail(value));
const nameSchema = z.string().trim().max(120);
const newPasswordSchema = z.string().min(8).max(200).refine(passwordIsWellFormed).refine(passwordFitsByteLimit, `At most ${PASSWORD_MAX_BYTES} bytes`);

function sourceUnknown(c: Context) {
  return c.json({ error: 'This is not available right now.', code: 'source_unknown' }, 503);
}

/** Too many asks to keep with a password this hour (`reserveGuestKeepAttempt`). */
function keepWait(c: Context) {
  c.header('Retry-After', '3600');
  return c.json({ error: 'Too many tries. Wait a while and try again.', code: 'keep_wait' }, 429);
}

function keepFailure(c: Context, reason: 'gone' | 'taken') {
  return reason === 'taken'
    ? c.json({ error: 'An account with this email already exists', code: 'email_taken' }, 409)
    : c.json({ error: 'This first visit has ended. Start again.', code: 'guest_gone' }, 410);
}

export const firstVisitRoutes = new Hono<AuthEnv>();

/* What this stage offers, so the door can choose its face. Always answers. */
firstVisitRoutes.get('/first-visit', async (c) => {
  c.header('Cache-Control', 'no-store, private');
  const on = guestCreationReady();
  /* Off, a guest made while it was on still sees its visit, to keep it. */
  const keeping = !on && (await cookieSession(c))?.session.guest === true;
  /* The door offers a passkey whatever the flag says: signing in is never
     the first visit's to switch off. */
  if (!on && !keeping) return c.json({ enabled: false as const, passkeys: passkeyRelyingParty(c) !== null });
  const admission = signupConfiguration();
  return c.json({
    enabled: true as const,
    saving: on,
    passkeys: passkeyRelyingParty(c) !== null,
    admission: admission.mode === 'turnstile' ? { mode: 'turnstile' as const, siteKey: admission.siteKey, action: 'signup' as const } : { mode: admission.mode },
    limits: { saves: guestLimits().savesPerGuest },
  });
});

/**
 * BEGIN A FIRST VISIT. Bounded before anything can cost a model call: the
 * human check (when the stage has one), guests per source (a deployed
 * stage that cannot tell sources apart makes none) and per stage, all in the creation
 * transaction. A browser that is already a guest gets its own guest back;
 * one already signed in is not made a guest.
 */
firstVisitRoutes.post('/guest', enabled, browserOnly, small, async (c) => {
  const body = await readBody(c, z.object({ preferredLocale: supportedLocaleSchema.optional() }).strict());
  if (!body) return c.json({ error: 'Invalid request' }, 400);
  const current = await cookieSession(c);
  if (current?.session.guest) return c.json(await identityBody(current.session.profile.id), 200);
  if (current) return c.json({ error: 'You are signed in already', code: 'signed_in' }, 409);

  const db = getDb();
  const source = requestSource(c);
  if (!source) return sourceUnknown(c);
  const busy = (error: GuestCapacityError) => {
    c.header('Retry-After', String(error.retryAfterSeconds));
    return c.json({ error: 'WAKA is busy with new visitors. Try again later.', code: 'guest_capacity' }, 429);
  };
  let admission: SignupGrant | null;
  try {
    admission = readSignupGrant(c, 'guest');
    /* A full stage refuses BEFORE the human check's grant is spent, so the
       same check works on a retry. */
    const full = await guestCapacityRefusal(db, { stage: firstVisitStage(), source });
    if (full) return busy(full);
    await beginSignupCreation(db, admission, 'guest');
  } catch (error) {
    return signupAdmissionResponse(c, error);
  }
  const expiresAt = new Date(Date.now() + GUEST_TTL_MS);
  let profileId: string;
  try {
    profileId = await db.transaction(async (tx) => {
      await consumeSignupAdmission(tx, admission, 'guest');
      await reserveGuestStart(tx, { stage: firstVisitStage(), source });
      const [account] = await tx.insert(accounts).values({ email: guestPlaceholderEmail(), passwordHash: null, guestExpiresAt: expiresAt })
        .returning({ id: accounts.id });
      /* THE SAME NEW HUMAN PROFILE SIGNUP MAKES, so Embedding 2 enrolment
         happens here, on a profile that is genuinely new and empty (the
         rule `insertHumanProfile` enforces), and a keep later changes only
         the account. */
      const profile = await insertHumanProfile(tx, { accountId: account!.id, name: '', preferredLocale: body.preferredLocale ?? DEFAULT_LOCALE });
      return profile.id;
    });
  } catch (error) {
    /* NOTHING COMMITTED (the creation transaction rolled back, the consume
       with it), so the human check's grant goes back to 'verified' and the
       same check can try again, whatever the reason was. */
    await restoreSignupAdmission(db, admission, 'guest').catch(() => undefined);
    if (error instanceof GuestCapacityError) return busy(error);
    if (admission || error instanceof SignupAdmissionError) return signupAdmissionResponse(c, error);
    throw error;
  }
  const identity = await loadIdentity(db, profileId);
  await issueBrowserSession(c, { profileId, email: identity!.account.email, expiresAt });
  return c.json({ account: serializeAccount(identity!.account), profile: serializeProfile(identity!.profile) }, 201);
});

/* The name and language a guest chose, at the keep (or before it). No
   regeneration is asked for: a guest has nothing to regenerate. */
firstVisitRoutes.patch('/guest/profile', browserOnly, small, requireAuth, guestOnly, async (c) => {
  const body = await readBody(c, z.object({ name: nameSchema.optional(), preferredLocale: supportedLocaleSchema.optional() }).strict());
  if (!body) return c.json({ error: 'Invalid request' }, 400);
  const session = c.get('session');
  await getDb().update(profiles).set({ ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.preferredLocale ? { preferredLocale: body.preferredLocale } : {}), updatedAt: new Date() })
    .where(and(eq(profiles.id, session.profile.id), eq(profiles.accountId, session.account.id)));
  return c.json(await identityBody(session.profile.id));
});

/**
 * KEEP WITH A PASSWORD: the quiet fallback, on the same terms as `/signup`.
 * The address is believed, not proven (nothing in this repo can send mail),
 * and the account is marked unproven, so when Google later proves that
 * address for its real owner the password goes with everything it minted
 * (`lib/account-reproof.ts`): nobody keeps a planted password past the
 * owner's first Google sign in. An address that already has an account is
 * said so, as `/signup` says it. A guest may ask ten times an hour
 * (`guest_keep_attempts`, the guest's own count, reserved before the
 * lookup), never from the login throttle's shared budgets. Like signup, it
 * recognises this browser for the new address (the login device credential).
 */
firstVisitRoutes.post('/keep/password', browserOnly, small, requireAuth, guestOnly, async (c) => {
  const body = await readBody(c, z.object({
    email: emailSchema,
    password: newPasswordSchema,
    agreedToTerms: z.boolean().optional(),
    attestedAdult: z.boolean().optional(),
    termsVersion: z.string().trim().max(32).optional(),
    privacyVersion: z.string().trim().max(32).optional(),
  }).strict());
  if (!body) return c.json({ error: 'Check the email and password (at least 8 characters)', code: 'invalid' }, 400);
  /* a relay address is Apple's to prove, never a password's (`auth-password.ts`) */
  if (isAppleRelayEmail(body.email)) return c.json(APPLE_RELAY_REFUSAL, 400);
  const legal = resolveLegalConsent({
    agreedToTerms: body.agreedToTerms,
    attestedAdult: body.attestedAdult,
    termsVersion: body.termsVersion,
    privacyVersion: body.privacyVersion,
  });
  if (!legal.ok && legal.code === 'legal_version_outdated') {
    return c.json({ error: 'Please review and agree to the latest Terms of Service and Privacy Policy', code: 'legal_version_outdated' }, 400);
  }
  const session = c.get('session');
  const db = getDb();
  /* Every ask is reserved under this guest's own lock BEFORE the address is
     looked up (ten an hour), so a burst in parallel cannot exceed it; a
     taken address is said so, as /signup says it. */
  if (!await reserveGuestKeepAttempt(db, session.account.id)) return keepWait(c);
  const [taken] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.email, body.email)).limit(1);
  if (taken) return keepFailure(c, 'taken');
  const passwordHash = await hashPassword(body.password);
  try {
    const outcome = await db.transaction(async (tx) => {
      const kept = await keepGuestAccount(tx, { accountId: session.account.id, sessionId: session.sessionId, email: body.email, passwordHash, legalConsent: legal.ok ? legal.consent : null });
      if (kept.kept) await issueBrowserSession(c, { profileId: kept.profileId, email: kept.email }, tx);
      return kept;
    });
    if (!outcome.kept) return keepFailure(c, outcome.reason);
    await wakeCommittedBackgroundJobs();
    /* recognise this browser from the moment the account exists, as /signup does */
    c.header('Set-Cookie', buildLoginDeviceCookie(mintLoginDeviceCredential(body.email), { secure: wantsSecureCookie() }), { append: true });
    return c.json(await identityBody(outcome.profileId), 200);
  } catch (error) {
    if (databaseSqlState(error) === '23505') return keepFailure(c, 'taken');
    throw error;
  }
});

/* ═══ PASSKEYS ═══════════════════════════════════════════════════════════ */
const passkeysHere: MiddlewareHandler = async (c, next) => {
  if (!passkeyRelyingParty(c)) return c.json(NOT_HERE, 404);
  await next();
};

/* A PASSKEY IS MADE ONLY TO KEEP A FIRST VISIT, by the guest itself, at a
   browser (a guest session is a cookie, never a bearer token). An existing
   account cannot add one here: a way into a whole account is not something
   a session alone may mint without a fresh proof, and that re-proof is not
   built. So every passkey on an account was made by the person who kept
   it, and every one is listed and removable below. */
firstVisitRoutes.post('/passkey/register/options', passkeysHere, browserOnly, small, requireAuth, guestOnly, async (c) => {
  const session = c.get('session');
  const db = getDb();
  const body = await readBody(c, z.object({ name: nameSchema.optional(), preferredLocale: supportedLocaleSchema.optional() }).strict());
  if (!body) return c.json({ error: 'Invalid request' }, 400);
  if (body.name !== undefined || body.preferredLocale) {
    await db.update(profiles).set({ ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.preferredLocale ? { preferredLocale: body.preferredLocale } : {}), updatedAt: new Date() })
      .where(eq(profiles.id, session.profile.id));
  }
  const [profile] = await db.select({ name: profiles.name }).from(profiles).where(eq(profiles.id, session.profile.id)).limit(1);
  const options = await passkeyRegistrationOptions(db, passkeyRelyingParty(c)!, { accountId: session.account.id, sessionId: session.sessionId, name: profile?.name ?? '' });
  return c.json({ options });
});

firstVisitRoutes.post('/passkey/register/verify', passkeysHere, browserOnly, ceremony, requireAuth, guestOnly, async (c) => {
  const body = await readBody(c, z.object({ response: z.record(z.string(), z.unknown()) }).strict());
  if (!body) return c.json({ error: 'Invalid request' }, 400);
  const session = c.get('session');
  const db = getDb();
  const verified = await verifyPasskeyRegistration(db, passkeyRelyingParty(c)!, { sessionId: session.sessionId, response: body.response });
  if (!verified) return c.json({ error: 'That passkey could not be checked. Try again.', code: 'passkey_failed' }, 400);
  try {
    const outcome = await db.transaction(async (tx) => {
      await tx.insert(accountPasskeys).values({ accountId: session.account.id, credentialId: verified.credentialId, publicKey: new Uint8Array(verified.publicKey),
        signCount: verified.counter, transports: verified.transports, backedUp: verified.backedUp });
      const kept = await keepGuestAccount(tx, { accountId: session.account.id, sessionId: session.sessionId });
      if (!kept.kept) { tx.rollback(); return kept; }
      await issueBrowserSession(c, { profileId: kept.profileId, email: kept.email }, tx);
      return kept;
    });
    if (!outcome.kept) return keepFailure(c, outcome.reason);
    await wakeCommittedBackgroundJobs();
    return c.json(await identityBody(outcome.profileId), 200);
  } catch (error) {
    if (error instanceof TransactionRollbackError) return keepFailure(c, 'gone');
    if (databaseSqlState(error) === '23505') return c.json({ error: 'This passkey is saved already', code: 'passkey_exists' }, 409);
    throw error;
  }
});

firstVisitRoutes.post('/passkey/sign-in/options', passkeysHere, browserOnly, small, async (c) => {
  /* Stateless: nothing is stored, so nothing can be filled (`passkeys.ts`). */
  return c.json({ options: await passkeySignInOptions(passkeyRelyingParty(c)!) });
});

firstVisitRoutes.post('/passkey/sign-in/verify', passkeysHere, browserOnly, ceremony, async (c) => {
  const body = await readBody(c, z.object({ response: z.record(z.string(), z.unknown()) }).strict());
  if (!body) return c.json({ error: 'Invalid request' }, 400);
  const db = getDb();
  const credential = typeof body.response.id === 'string' ? body.response.id.slice(0, 1400) : 'unknown';
  const reading = await readLoginThrottle(db, { identifier: `passkey:${credential}`, source: resolveLoginSource(readRequestOrigin(c)), deviceId: null });
  const verdict = judgeLoginThrottle(reading);
  if (verdict.refused) { c.header('Retry-After', String(verdict.retryAfterSeconds)); return c.json({ error: 'Too many sign in attempts. Wait a few minutes and try again.' }, 429); }
  const proven = await verifyPasskeySignIn(db, passkeyRelyingParty(c)!, { response: body.response });
  const [row] = proven ? await db.select({ profileId: profiles.id, email: accounts.email, guestExpiresAt: accounts.guestExpiresAt }).from(accounts)
    .innerJoin(profiles, and(eq(profiles.accountId, accounts.id), eq(profiles.type, 'human'))).where(eq(accounts.id, proven.accountId)).limit(1) : [];
  if (!row || row.guestExpiresAt !== null) {
    await recordLoginFailure(db, reading);
    return c.json({ error: 'That passkey did not sign you in. Try another way.', code: 'passkey_failed' }, 401);
  }
  await issueBrowserSession(c, { profileId: row.profileId, email: row.email });
  return c.json(await identityBody(row.profileId));
});

/* THE PASSKEYS ON THIS ACCOUNT, and taking one away. A person at a
   browser (never a key or an agent); not behind the flag, because a
   passkey outlives it. The last way in is never removed: an account with
   no password and no Google keeps its last passkey. */
firstVisitRoutes.get('/passkeys', requireAuth, humanSessionsOnly, async (c) => {
  c.header('Cache-Control', 'no-store, private');
  const rows = await getDb().select({ id: accountPasskeys.id, createdAt: accountPasskeys.createdAt, lastUsedAt: accountPasskeys.lastUsedAt,
    backedUp: accountPasskeys.backedUp }).from(accountPasskeys).where(eq(accountPasskeys.accountId, c.get('session').account.id))
    .orderBy(accountPasskeys.createdAt);
  return c.json({ passkeys: rows.map((row) => ({ id: row.id, createdAt: row.createdAt.toISOString(), lastUsedAt: row.lastUsedAt?.toISOString() ?? null, synced: row.backedUp })) });
});
firstVisitRoutes.delete('/passkeys/:id', browserOnly, requireAuth, humanSessionsOnly, async (c) => {
  const id = c.req.param('id');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return c.json({ error: 'Not found' }, 404);
  const accountId = c.get('session').account.id;
  const outcome = await getDb().transaction(async (tx) => {
    const [account] = await tx.select({ email: accounts.email, passwordHash: accounts.passwordHash, googleSub: accounts.googleSub, appleSub: accounts.appleSub })
      .from(accounts).where(eq(accounts.id, accountId)).for('update');
    const keys = await tx.select({ id: accountPasskeys.id }).from(accountPasskeys).where(eq(accountPasskeys.accountId, accountId));
    if (!account || !keys.some((key) => key.id === id)) return 'missing' as const;
    /* A way back in is a password, Google, Apple, or another passkey. An address
       alone is not one: nothing in this repo can mail a link to it. */
    const otherWayIn = account.passwordHash !== null || account.googleSub !== null || account.appleSub !== null || keys.length > 1;
    if (!otherWayIn) return 'last' as const;
    await tx.delete(accountPasskeys).where(and(eq(accountPasskeys.id, id), eq(accountPasskeys.accountId, accountId)));
    return 'removed' as const;
  });
  if (outcome === 'missing') return c.json({ error: 'Not found' }, 404);
  if (outcome === 'last') return c.json({ error: 'This passkey is the only way into this account', code: 'last_way_in' }, 409);
  return c.json({ ok: true });
});
