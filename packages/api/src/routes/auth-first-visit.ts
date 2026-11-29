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
 *   POST  /api/auth/email-link                  send a sign in (or keep) link
 *   POST  /api/auth/email-link/complete         spend it, from the page it opened
 *
 * Google keeps a first visit through its own flow (`auth-google.ts`, with
 * `keep=1`), because a provider redirect is not a fetch.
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
import { and, eq, isNull, TransactionRollbackError } from 'drizzle-orm';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import { accountPasskeys, accounts, profiles } from '../db/index.js';
import { hashPassword } from '../lib/auth.js';
import { getDb } from '../lib/db.js';
import { databaseSqlState } from '../lib/error-diagnostics.js';
import { emailLinkAvailable, emailLinkMessage, emailLinkSender, EmailLinkLimitError, mintEmailLink, readEmailLink, spendEmailLink } from '../lib/email-link.js';
import {
  cookieSession, firstVisitEnabled, firstVisitStage, GUEST_TTL_MS, GuestCapacityError, guestLimits, guestPlaceholderEmail,
  issueBrowserSession, isReservedEmail, keepGuestAccount, requestSourceHash, reserveGuestStart,
} from '../lib/first-visit.js';
import { DEFAULT_LOCALE, normalizeSupportedLocale, supportedLocaleSchema } from '../lib/locales.js';
import { judgeLoginThrottle, readLoginThrottle, recordLoginFailure, readRequestOrigin, resolveLoginSource } from '../lib/login-throttle.js';
import { requireAuth, type AuthEnv } from '../lib/middleware.js';
import { insertHumanProfile } from '../lib/new-human-profile.js';
import { passkeyRegistrationOptions, passkeyRelyingParty, passkeySignInOptions, verifyPasskeyRegistration, verifyPasskeySignIn } from '../lib/passkeys.js';
import { passwordFitsByteLimit, passwordIsWellFormed, PASSWORD_MAX_BYTES } from '../lib/password-policy.js';
import { beginSignupCreation, consumeSignupAdmission, readSignupGrant, signupAdmissionResponse, signupConfiguration, SignupAdmissionError, type SignupGrant } from '../lib/signup-admission.js';
import { passwordRequestRefusal } from './auth-password.js';
import { loadIdentity, serializeAccount, serializeProfile } from './auth-identity.js';

const NOT_HERE = { error: 'Not found' } as const;
const enabled: MiddlewareHandler = async (c, next) => {
  if (!firstVisitEnabled()) return c.json(NOT_HERE, 404);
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
  return { account: serializeAccount(identity.account), profile: serializeProfile(identity.profile) };
}

const emailSchema = z.string().trim().toLowerCase().email().max(254).refine((value) => !isReservedEmail(value));
const nameSchema = z.string().trim().max(120);
const newPasswordSchema = z.string().min(8).max(200).refine(passwordIsWellFormed).refine(passwordFitsByteLimit, `At most ${PASSWORD_MAX_BYTES} bytes`);

/** Where a link in an email opens: the stage's web origin, or a loopback
    page on a local stack. */
function webOrigin(c: Context): string | null {
  try {
    if (process.env.PUBLIC_WEB_URL) return new URL(process.env.PUBLIC_WEB_URL).origin;
    const origin = c.req.header('Origin');
    if (!origin || process.env.SST_RESOURCE_App) return null;
    const url = new URL(origin);
    return url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) ? url.origin : null;
  } catch { return null; }
}

function keepFailure(c: Context, reason: 'gone' | 'taken') {
  return reason === 'taken'
    ? c.json({ error: 'An account with this email already exists', code: 'email_taken' }, 409)
    : c.json({ error: 'This first visit has ended. Start again.', code: 'guest_gone' }, 410);
}

export const firstVisitRoutes = new Hono<AuthEnv>();

/* What this stage offers, so the door can choose its face. Always answers. */
firstVisitRoutes.get('/first-visit', (c) => {
  c.header('Cache-Control', 'no-store, private');
  if (!firstVisitEnabled()) return c.json({ enabled: false as const });
  const admission = signupConfiguration();
  return c.json({
    enabled: true as const,
    passkeys: passkeyRelyingParty(c) !== null,
    emailLink: emailLinkAvailable(),
    admission: admission.mode === 'turnstile' ? { mode: 'turnstile' as const, siteKey: admission.siteKey, action: 'signup' as const } : { mode: admission.mode },
    limits: { saves: guestLimits().savesPerGuest },
  });
});

/**
 * BEGIN A FIRST VISIT. Bounded before anything can cost a model call: the
 * human check (when the stage has one), guests per source and per stage,
 * all in the creation transaction. A browser that is already a guest gets
 * its own guest back; one already signed in is not made a guest.
 */
firstVisitRoutes.post('/guest', enabled, browserOnly, small, async (c) => {
  const body = await readBody(c, z.object({ preferredLocale: supportedLocaleSchema.optional() }).strict());
  if (!body) return c.json({ error: 'Invalid request' }, 400);
  const current = await cookieSession(c);
  if (current?.session.guest) return c.json(await identityBody(current.session.profile.id), 200);
  if (current) return c.json({ error: 'You are signed in already', code: 'signed_in' }, 409);

  const db = getDb();
  let admission: SignupGrant | null;
  try {
    admission = readSignupGrant(c, 'guest');
    await beginSignupCreation(db, admission, 'guest');
  } catch (error) {
    return signupAdmissionResponse(c, error);
  }
  const expiresAt = new Date(Date.now() + GUEST_TTL_MS);
  let profileId: string;
  try {
    profileId = await db.transaction(async (tx) => {
      await consumeSignupAdmission(tx, admission, 'guest');
      await reserveGuestStart(tx, { stage: firstVisitStage(), sourceHash: requestSourceHash(c) });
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
    if (error instanceof GuestCapacityError) {
      c.header('Retry-After', String(error.retryAfterSeconds));
      return c.json({ error: 'WAKA is busy with new visitors. Try again later.', code: 'guest_capacity' }, 429);
    }
    if (admission || error instanceof SignupAdmissionError) return signupAdmissionResponse(c, error);
    throw error;
  }
  const identity = await loadIdentity(db, profileId);
  await issueBrowserSession(c, { profileId, email: identity!.account.email, expiresAt });
  return c.json({ account: serializeAccount(identity!.account), profile: serializeProfile(identity!.profile) }, 201);
});

/* The name and language a guest chose, at the keep (or before it). No
   regeneration is asked for: a guest has nothing to regenerate. */
firstVisitRoutes.patch('/guest/profile', enabled, browserOnly, small, requireAuth, guestOnly, async (c) => {
  const body = await readBody(c, z.object({ name: nameSchema.optional(), preferredLocale: supportedLocaleSchema.optional() }).strict());
  if (!body) return c.json({ error: 'Invalid request' }, 400);
  const session = c.get('session');
  await getDb().update(profiles).set({ ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.preferredLocale ? { preferredLocale: body.preferredLocale } : {}), updatedAt: new Date() })
    .where(and(eq(profiles.id, session.profile.id), eq(profiles.accountId, session.account.id)));
  return c.json(await identityBody(session.profile.id));
});

/* KEEP WITH A PASSWORD: the quiet fallback. The address is believed exactly
   as `/signup` believes it (nothing in this repo proves an address by mail);
   the guest already passed the human check when it began. */
firstVisitRoutes.post('/keep/password', enabled, browserOnly, small, requireAuth, guestOnly, async (c) => {
  const body = await readBody(c, z.object({ email: emailSchema, password: newPasswordSchema }).strict());
  if (!body) return c.json({ error: 'Check the email and password (at least 8 characters)', code: 'invalid' }, 400);
  const session = c.get('session');
  const db = getDb();
  const [taken] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.email, body.email)).limit(1);
  if (taken) return keepFailure(c, 'taken');
  const passwordHash = await hashPassword(body.password);
  try {
    const outcome = await db.transaction(async (tx) => {
      const kept = await keepGuestAccount(tx, { accountId: session.account.id, sessionId: session.sessionId, email: body.email, passwordHash });
      if (kept.kept) await issueBrowserSession(c, { profileId: kept.profileId, email: kept.email }, tx);
      return kept;
    });
    if (!outcome.kept) return keepFailure(c, outcome.reason);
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
/* A person at a browser, never a key or an agent: a passkey is a way into
   the whole account. A guest may make one (that is how it keeps). */
const personAtBrowser: MiddlewareHandler<AuthEnv> = async (c, next) => {
  const session = c.get('session');
  if (session.profile.type !== 'human' || session.keyScoped) return c.json({ error: 'Only the account holder can add a passkey' }, 403);
  await next();
};

firstVisitRoutes.post('/passkey/register/options', enabled, passkeysHere, browserOnly, small, requireAuth, personAtBrowser, async (c) => {
  const session = c.get('session');
  const db = getDb();
  if (session.guest) {
    const body = await readBody(c, z.object({ name: nameSchema.optional(), preferredLocale: supportedLocaleSchema.optional() }).strict());
    if (!body) return c.json({ error: 'Invalid request' }, 400);
    /* Only one passkey can keep a first visit; a second ask finds it kept. */
    if (body.name !== undefined || body.preferredLocale) {
      await db.update(profiles).set({ ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.preferredLocale ? { preferredLocale: body.preferredLocale } : {}), updatedAt: new Date() })
        .where(eq(profiles.id, session.profile.id));
    }
  }
  const [profile] = await db.select({ name: profiles.name }).from(profiles).where(eq(profiles.id, session.profile.id)).limit(1);
  const options = await passkeyRegistrationOptions(db, passkeyRelyingParty(c)!, { accountId: session.account.id, sessionId: session.sessionId, name: profile?.name ?? '' });
  return c.json({ options });
});

firstVisitRoutes.post('/passkey/register/verify', enabled, passkeysHere, browserOnly, ceremony, requireAuth, personAtBrowser, async (c) => {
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
      if (!session.guest) return { kept: true as const, profileId: session.profile.id, email: session.account.email, rotated: false };
      const kept = await keepGuestAccount(tx, { accountId: session.account.id, sessionId: session.sessionId });
      if (!kept.kept) { tx.rollback(); return kept; }
      await issueBrowserSession(c, { profileId: kept.profileId, email: kept.email }, tx);
      return { ...kept, rotated: true };
    });
    if (!outcome.kept) return keepFailure(c, outcome.reason);
    return c.json(await identityBody(outcome.profileId), outcome.rotated ? 200 : 201);
  } catch (error) {
    /* drizzle's rollback() throws on purpose; the outcome was 'gone' */
    if (error instanceof TransactionRollbackError) return keepFailure(c, 'gone');
    if (databaseSqlState(error) === '23505') return c.json({ error: 'This passkey is saved already', code: 'passkey_exists' }, 409);
    throw error;
  }
});

firstVisitRoutes.post('/passkey/sign-in/options', enabled, passkeysHere, browserOnly, small, async (c) => {
  const options = await passkeySignInOptions(getDb(), passkeyRelyingParty(c)!);
  if (!options) { c.header('Retry-After', '60'); return c.json({ error: 'Too many sign in attempts. Wait a minute and try again.' }, 429); }
  return c.json({ options });
});

firstVisitRoutes.post('/passkey/sign-in/verify', enabled, passkeysHere, browserOnly, ceremony, async (c) => {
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

/* ═══ EMAIL LINKS ═══════════════════════════════════════════════════════ */
const linksHere: MiddlewareHandler = async (c, next) => {
  if (!emailLinkAvailable()) return c.json(NOT_HERE, 404);
  await next();
};

firstVisitRoutes.post('/email-link', enabled, linksHere, browserOnly, small, async (c) => {
  const body = await readBody(c, z.object({ email: emailSchema, intent: z.enum(['sign_in', 'keep']), preferredLocale: supportedLocaleSchema.optional() }).strict());
  if (!body) return c.json({ error: 'Check the email address', code: 'invalid' }, 400);
  const origin = webOrigin(c);
  if (!origin) return c.json(NOT_HERE, 404);
  const db = getDb();
  const current = await cookieSession(c);
  let sessionId: string | null = null;
  let send = false;
  let locale = normalizeSupportedLocale(body.preferredLocale ?? DEFAULT_LOCALE);
  if (body.intent === 'keep') {
    if (!current?.session.guest) return c.json({ error: 'This is for a first visit only', code: 'not_guest' }, 409);
    /* As `/signup` does, an address that already has an account is said so
       here: keeping into it would be taking it over. */
    const [taken] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.email, body.email)).limit(1);
    if (taken) return keepFailure(c, 'taken');
    sessionId = current.session.sessionId;
    locale = current.session.profile.preferredLocale;
    send = true;
  } else {
    const [account] = await db.select({ id: accounts.id }).from(accounts)
      .where(and(eq(accounts.email, body.email), isNull(accounts.guestExpiresAt))).limit(1);
    send = Boolean(account);
  }
  let token: string;
  try {
    token = await mintEmailLink(db, { email: body.email, intent: body.intent, sessionId, sourceHash: requestSourceHash(c) });
  } catch (error) {
    if (error instanceof EmailLinkLimitError) { c.header('Retry-After', '3600'); return c.json({ error: 'Too many links asked for. Wait a while and try again.', code: 'email_link_limit' }, 429); }
    throw error;
  }
  const link = `${origin}/login?link=${encodeURIComponent(token)}`;
  if (send) await emailLinkSender()!(emailLinkMessage({ to: body.email, link, intent: body.intent, locale }));
  return c.json({ sent: true });
});

/**
 * SPEND A LINK, from the page it opened (a POST, so a scanner's GET of the
 * link spends nothing). The row is locked, checked and spent in one
 * transaction; a keep link is checked against the guest session in THIS
 * browser before anything is spent, so the right browser can still use it.
 */
firstVisitRoutes.post('/email-link/complete', enabled, linksHere, browserOnly, small, async (c) => {
  const body = await readBody(c, z.object({ token: z.string().max(64) }).strict());
  if (!body) return c.json({ error: 'This link has expired or was used. Ask for a new one.', code: 'link_used' }, 400);
  const db = getDb();
  const current = await cookieSession(c);
  type Done = { ok: true; profileId: string } | { ok: false; status: 400 | 403 | 409 | 410; code: string; error: string };
  const done: Done = await db.transaction(async (tx): Promise<Done> => {
    const row = await readEmailLink(tx, body.token);
    if (!row) return { ok: false, status: 400, code: 'link_used', error: 'This link has expired or was used. Ask for a new one.' };
    if (row.intent === 'keep') {
      if (!current?.session.guest || current.session.sessionId !== row.sessionId) {
        return { ok: false, status: 403, code: 'link_other_browser', error: 'Open this link on the device where you saved.' };
      }
      if (!await spendEmailLink(tx, row.tokenHash)) return { ok: false, status: 400, code: 'link_used', error: 'This link has expired or was used. Ask for a new one.' };
      const kept = await keepGuestAccount(tx, { accountId: current.session.account.id, sessionId: current.session.sessionId, email: row.email });
      if (!kept.kept) return kept.reason === 'taken'
        ? { ok: false, status: 409, code: 'email_taken', error: 'An account with this email already exists' }
        : { ok: false, status: 410, code: 'guest_gone', error: 'This first visit has ended. Start again.' };
      await issueBrowserSession(c, { profileId: kept.profileId, email: kept.email }, tx);
      return { ok: true, profileId: kept.profileId };
    }
    if (!await spendEmailLink(tx, row.tokenHash)) return { ok: false, status: 400, code: 'link_used', error: 'This link has expired or was used. Ask for a new one.' };
    const [account] = await tx.select({ profileId: profiles.id, email: accounts.email }).from(accounts)
      .innerJoin(profiles, and(eq(profiles.accountId, accounts.id), eq(profiles.type, 'human')))
      .where(and(eq(accounts.email, row.email), isNull(accounts.guestExpiresAt))).limit(1);
    if (!account) return { ok: false, status: 400, code: 'link_used', error: 'This link has expired or was used. Ask for a new one.' };
    await issueBrowserSession(c, { profileId: account.profileId, email: account.email }, tx);
    return { ok: true, profileId: account.profileId };
  });
  /* A keep that cannot happen (the address was taken meanwhile, the visit
     ended) still spends its link: it could never succeed, and a link is
     never worth a second look. */
  if (!done.ok) return c.json({ error: done.error, code: done.code }, done.status);
  return c.json(await identityBody(done.profileId));
});
