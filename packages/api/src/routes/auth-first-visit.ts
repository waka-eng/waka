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
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import { accountPasskeys, accounts, profiles } from '../db/index.js';
import { hashPassword, wantsSecureCookie } from '../lib/auth.js';
import { getDb } from '../lib/db.js';
import { databaseSqlState } from '../lib/error-diagnostics.js';
import { browserNonceHash, sendUniformly, EMAIL_LINK_BROWSER_COOKIE, EMAIL_LINK_MS, emailLinkAvailable, emailLinkMessage, emailLinkSender, EmailLinkLimitError, maskEmail, mintEmailLink, newBrowserNonce, readEmailLink, spendEmailLink } from '../lib/email-link.js';
import {
  cookieSession, firstVisitStage, GUEST_TTL_MS, GuestCapacityError, guestLimits, guestPlaceholderEmail,
  guestCapacityRefusal, guestCreationReady, issueBrowserSession, isPlaceholderEmail, isReservedEmail, keepGuestAccount, requestSource, reserveGuestStart, signInSource, type KeepOutcome,
} from '../lib/first-visit.js';
import { DEFAULT_LOCALE, normalizeSupportedLocale, supportedLocaleSchema } from '../lib/locales.js';
import { judgeLoginThrottle, readLoginThrottle, readRequestOrigin, recordLoginFailure, resolveLoginSource } from '../lib/login-throttle.js';
import { humanSessionsOnly, requireAuth, type AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { insertHumanProfile } from '../lib/new-human-profile.js';
import { passkeyRegistrationOptions, passkeyRelyingParty, passkeySignInOptions, verifyPasskeyRegistration, verifyPasskeySignIn } from '../lib/passkeys.js';
import { passwordFitsByteLimit, passwordIsWellFormed, PASSWORD_MAX_BYTES } from '../lib/password-policy.js';
import { beginSignupCreation, consumeSignupAdmission, readSignupGrant, restoreSignupAdmission, signupAdmissionResponse, signupConfiguration, SignupAdmissionError, type SignupGrant } from '../lib/signup-admission.js';
import { passwordRequestRefusal } from './auth-password.js';
import { reproveAccountEmail } from '../lib/account-reproof.js';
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

function sourceUnknown(c: Context) {
  return c.json({ error: 'This is not available right now.', code: 'source_unknown' }, 503);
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
    emailLink: emailLinkAvailable(),
    admission: admission.mode === 'turnstile' ? { mode: 'turnstile' as const, siteKey: admission.siteKey, action: 'signup' as const } : { mode: admission.mode },
    limits: { saves: guestLimits().savesPerGuest },
  });
});

/**
 * BEGIN A FIRST VISIT. Bounded before anything can cost a model call: the
 * human check (when the stage has one), guests per source (an unknown
 * source is one shared bucket) and per stage, all in the creation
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

/* ═══ EMAIL LINKS ═══════════════════════════════════════════════════════ */
const linksHere: MiddlewareHandler = async (c, next) => {
  if (!emailLinkAvailable()) return c.json(NOT_HERE, 404);
  await next();
};

/**
 * Write a keep link for a guest (with the password it chose, if any) and
 * send it to the address. ANSWERED THE SAME WHETHER OR NOT THE ADDRESS HAS
 * AN ACCOUNT: the only one who learns that is whoever opens the mail,
 * which is the address's owner. A password is set only when the link
 * proves the address, so nobody can plant a password on an address they
 * do not read (the pre-account hijack).
 */
async function sendKeepLink(c: Context<AuthEnv>, session: AuthenticatedSession, email: string, passwordHash: string | null) {
  const startedAt = Date.now();
  const origin = webOrigin(c);
  if (!origin) return c.json(NOT_HERE, 404);
  const source = requestSource(c);
  if (!source) return sourceUnknown(c);
  let token: string;
  try {
    token = await mintEmailLink(getDb(), { email, intent: 'keep', sessionId: session.sessionId, source, passwordHash });
  } catch (error) {
    if (error instanceof EmailLinkLimitError) { c.header('Retry-After', '3600'); return c.json({ error: 'Too many links asked for. Wait a while and try again.', code: 'email_link_limit' }, 429); }
    throw error;
  }
  await sendUniformly(emailLinkSender()!, emailLinkMessage({ to: email, link: `${origin}/login?link=${encodeURIComponent(token)}`, intent: 'keep', locale: session.profile.preferredLocale }), startedAt);
  return c.json({ sent: true });
}

/* KEEP WITH A PASSWORD: the quiet fallback, and it proves the address
   first. The password waits on the link's row (hashed) until the link is
   opened in this browser; only then is it set. */
firstVisitRoutes.post('/keep/password', linksHere, browserOnly, small, requireAuth, guestOnly, async (c) => {
  const body = await readBody(c, z.object({ email: emailSchema, password: newPasswordSchema }).strict());
  if (!body) return c.json({ error: 'Check the email and password (at least 8 characters)', code: 'invalid' }, 400);
  return sendKeepLink(c, c.get('session'), body.email, await hashPassword(body.password));
});

firstVisitRoutes.post('/email-link', linksHere, browserOnly, small, async (c) => {
  const body = await readBody(c, z.object({ email: emailSchema, intent: z.enum(['sign_in', 'keep']), preferredLocale: supportedLocaleSchema.optional() }).strict());
  if (!body) return c.json({ error: 'Check the email address', code: 'invalid' }, 400);
  const startedAt = Date.now();
  const current = await cookieSession(c);
  if (body.intent === 'keep') {
    if (!current?.session.guest) return c.json({ error: 'This is for a first visit only', code: 'not_guest' }, 409);
    return sendKeepLink(c, current.session, body.email, null);
  }
  const origin = webOrigin(c);
  if (!origin) return c.json(NOT_HERE, 404);
  const source = requestSource(c);
  if (!source) return sourceUnknown(c);
  const db = getDb();
  /* Bound to this browser: a link opened anywhere else asks first. A
     browser asking again keeps its nonce, so its earlier links still open. */
  const held = getCookie(c, EMAIL_LINK_BROWSER_COOKIE);
  const heldHash = browserNonceHash(held);
  const browser = held && heldHash ? { nonce: held, hash: heldHash } : newBrowserNonce();
  /* only a session signed in to this very account skips the per address
     caps; a browser cookie proves nothing about who reads the mail */
  const trusted = current !== null && !current.session.guest && current.session.account.email === body.email;
  let token: string;
  try {
    token = await mintEmailLink(db, { email: body.email, intent: 'sign_in', sessionId: null, source, browserHash: browser.hash, trusted });
  } catch (error) {
    if (error instanceof EmailLinkLimitError) { c.header('Retry-After', '3600'); return c.json({ error: 'Too many links asked for. Wait a while and try again.', code: 'email_link_limit' }, 429); }
    throw error;
  }
  setCookie(c, EMAIL_LINK_BROWSER_COOKIE, browser.nonce, { path: '/api/auth', httpOnly: true, secure: wantsSecureCookie(), sameSite: 'Lax', maxAge: EMAIL_LINK_MS / 1000 });
  const [account] = await db.select({ id: accounts.id }).from(accounts)
    .where(and(eq(accounts.email, body.email), isNull(accounts.guestExpiresAt))).limit(1);
  await sendUniformly(emailLinkSender()!, account ? emailLinkMessage({ to: body.email, link: `${origin}/login?link=${encodeURIComponent(token)}`, intent: 'sign_in',
    locale: normalizeSupportedLocale(body.preferredLocale ?? DEFAULT_LOCALE) }) : null, startedAt);
  return c.json({ sent: true });
});

/**
 * SPEND A LINK, from the page it opened (a POST, so a scanner's GET of the
 * link spends nothing). The row is locked, checked and spent in one
 * transaction.
 *
 *   keep     only in the guest browser that asked; checked before anything
 *            is spent, so the right browser can still use it. An address
 *            that has an account meanwhile is told so (to whoever reads
 *            that mailbox, which is its owner), and the link is spent.
 *   sign in  in the browser that asked, at once. Anywhere else it never
 *            signs in by itself: it answers with the account's address,
 *            masked, and signs in only when asked again with `confirm`, so
 *            a link someone else sends you cannot quietly put you in their
 *            account (login CSRF).
 */
firstVisitRoutes.post('/email-link/complete', linksHere, browserOnly, small, async (c) => {
  const body = await readBody(c, z.object({ token: z.string().max(64), confirm: z.literal(true).optional() }).strict());
  if (!body) return c.json({ error: 'This link has expired or was used. Ask for a new one.', code: 'link_used' }, 400);
  const db = getDb();
  const current = await cookieSession(c);
  const here = browserNonceHash(getCookie(c, EMAIL_LINK_BROWSER_COOKIE));
  type Done = { ok: true; profileId: string } | { ok: false; status: 400 | 403 | 409 | 410; code: string; error: string; email?: string };
  const used: Done = { ok: false, status: 400, code: 'link_used', error: 'This link has expired or was used. Ask for a new one.' };
  const done: Done = await db.transaction(async (tx): Promise<Done> => {
    const row = await readEmailLink(tx, body.token);
    if (!row) return used;
    if (row.intent === 'keep') {
      if (!current?.session.guest || current.session.sessionId !== row.sessionId) {
        return { ok: false, status: 403, code: 'link_other_browser', error: 'Open this link on the device where you saved.' };
      }
      if (!await spendEmailLink(tx, row.tokenHash)) return used;
      /* In a savepoint: an address taken in the same instant (23505) still
         leaves the link spent and says so, rather than aborting the spend. */
      let kept: KeepOutcome;
      try {
        kept = await tx.transaction((inner) => keepGuestAccount(inner, { accountId: current.session.account.id, sessionId: current.session.sessionId,
          email: row.email, verified: true, ...(row.passwordHash ? { passwordHash: row.passwordHash } : {}) }));
      } catch (error) {
        if (databaseSqlState(error) !== '23505') throw error;
        kept = { kept: false, reason: 'taken' };
      }
      if (!kept.kept) return kept.reason === 'taken'
        ? { ok: false, status: 409, code: 'email_taken', error: 'An account with this email already exists' }
        : { ok: false, status: 410, code: 'guest_gone', error: 'This first visit has ended. Start again.' };
      await issueBrowserSession(c, { profileId: kept.profileId, email: kept.email }, tx);
      return { ok: true, profileId: kept.profileId };
    }
    const [account] = await tx.select({ id: accounts.id, profileId: profiles.id, email: accounts.email }).from(accounts)
      .innerJoin(profiles, and(eq(profiles.accountId, accounts.id), eq(profiles.type, 'human')))
      .where(and(eq(accounts.email, row.email), isNull(accounts.guestExpiresAt))).limit(1);
    if (!account) { await spendEmailLink(tx, row.tokenHash); return used; }
    if ((!here || here !== row.browserHash) && !body.confirm) {
      return { ok: false, status: 409, code: 'link_confirm', error: 'Confirm the account to sign in to.', email: maskEmail(account.email) };
    }
    if (!await spendEmailLink(tx, row.tokenHash)) return used;
    /* The address is proven by its reader now: a password nobody proved
       goes, with everything it minted (shared with Google's link path),
       before this session is made. */
    await reproveAccountEmail(tx, account.id);
    await issueBrowserSession(c, { profileId: account.profileId, email: account.email }, tx);
    return { ok: true, profileId: account.profileId };
  });
  if (!done.ok) return c.json({ error: done.error, code: done.code, ...(done.email ? { email: done.email } : {}) }, done.status);
  deleteCookie(c, EMAIL_LINK_BROWSER_COOKIE, { path: '/api/auth' });
  return c.json(await identityBody(done.profileId));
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
    return c.json(await identityBody(outcome.profileId), 200);
  } catch (error) {
    if (error instanceof TransactionRollbackError) return keepFailure(c, 'gone');
    if (databaseSqlState(error) === '23505') return c.json({ error: 'This passkey is saved already', code: 'passkey_exists' }, 409);
    throw error;
  }
});

firstVisitRoutes.post('/passkey/sign-in/options', passkeysHere, browserOnly, small, async (c) => {
  const options = await passkeySignInOptions(getDb(), passkeyRelyingParty(c)!, signInSource(c));
  if (!options) { c.header('Retry-After', '60'); return c.json({ error: 'Too many sign in attempts. Wait a minute and try again.' }, 429); }
  return c.json({ options });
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
   no password, no Google and no address keeps its last passkey. */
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
    const [account] = await tx.select({ email: accounts.email, passwordHash: accounts.passwordHash, googleSub: accounts.googleSub })
      .from(accounts).where(eq(accounts.id, accountId)).for('update');
    const keys = await tx.select({ id: accountPasskeys.id }).from(accountPasskeys).where(eq(accountPasskeys.accountId, accountId));
    if (!account || !keys.some((key) => key.id === id)) return 'missing' as const;
    const otherWayIn = account.passwordHash !== null || account.googleSub !== null || !isPlaceholderEmail(account.email) || keys.length > 1;
    if (!otherWayIn) return 'last' as const;
    await tx.delete(accountPasskeys).where(and(eq(accountPasskeys.id, id), eq(accountPasskeys.accountId, accountId)));
    return 'removed' as const;
  });
  if (outcome === 'missing') return c.json({ error: 'Not found' }, 404);
  if (outcome === 'last') return c.json({ error: 'This passkey is the only way into this account', code: 'last_way_in' }, 409);
  return c.json({ ok: true });
});
