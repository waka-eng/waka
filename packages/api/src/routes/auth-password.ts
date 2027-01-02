/**
 * Proving you own an address with a password: signing up, and signing in.
 *
 * These two handlers are one subject and are kept in one file on purpose. The
 * throttle that governs `/login` exists **because** `/signup` answers 409 for
 * an address that is already registered — that 409 is a deliberate B2C trade
 * (see the flow note above the handler) and it hands an attacker a confirmed
 * list of real addresses. Split across two files, the trade and the thing that
 * pays for it stop being visible together, and the next person to soften
 * either one would have no reason to look at the other.
 *
 * The same goes for the throttle's read and the password check it guards. The
 * budget is spent before the account lookup and before bcrypt, and every
 * failing path — including "no such account" — is charged. Anything that puts
 * distance between the refusal and the attempt is a change to the security
 * property, not a tidy-up.
 *
 * Both handlers finish the same way — sign a token, persist a revocable
 * session row, set the session cookie, re-mint the login-device cookie — and
 * that repetition is left standing rather than folded into a shared helper.
 * The two are not actually the same act: signup mints the device credential
 * for an address that has no history, login re-mints one whose lifetime is
 * measured from this login. A helper with a flag would have hidden that.
 *
 * The rule this file must not lose: every failing branch charges the throttle
 * first, and every response about an identity is built by
 * `auth-identity.ts` so nothing spreads a row into a body.
 */

import { and, eq, gt, inArray, ne } from "drizzle-orm";
import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { z } from "zod";

import {readSignupGrant,beginSignupCreation,consumeSignupAdmission,giveBackSignupPlace,signupAdmissionResponse,SignupAdmissionError,type SignupGrant} from "../lib/signup-admission.js";
import {insertHumanProfile} from "../lib/new-human-profile.js";
import { isReservedEmail } from "../lib/first-visit.js";
import { APPLE_RELAY_REFUSAL, isAppleRelayEmail } from "../lib/apple-sign-in.js";
import { accounts, profiles, sessions } from "../db/index.js";
import {
  buildSessionCookie,
  hashPassword,
  signSessionToken,
  verifyPassword,
  wantsSecureCookie,
} from "../lib/auth.js";
import { getDb } from "../lib/db.js";
import { profileHasStandingChat } from "../lib/conversation-stands.js";
import { databaseSqlState } from "../lib/error-diagnostics.js";
import {
  buildLoginDeviceCookie,
  clearLoginFailures,
  judgeLoginThrottle,
  LOGIN_DEVICE_COOKIE_NAME,
  mintLoginDeviceCredential,
  readLoginDeviceCredential,
  readLoginThrottle,
  readRequestOrigin,
  recordLoginFailure,
  resolveLoginSource,
} from "../lib/login-throttle.js";
import { dropWaiting } from "../lib/password-first.js";
import { resolveLegalConsent } from "../lib/legal-consent.js";
import { DEFAULT_LOCALE, supportedLocaleSchema } from "../lib/locales.js";
import type { AuthEnv } from "../lib/middleware.js";
import { isNativeApiOrigin } from "../lib/mobile-cors.js";
import { createSessionRow, describeUserAgent } from "../lib/session.js";
import { validationDetails } from "../lib/validation.js";
import {holdsNul} from '../lib/storable-text.js';
import {passwordFitsByteLimit,passwordIsWellFormed,PASSWORD_MAX_BYTES} from '../lib/password-policy.js';
import {
  accountColumns,
  profileColumns,
  serializeAccount,
  serializeProfile,
  sessionProfileRow,
  type AccountRow,
  type ProfileRow,
} from "./auth-identity.js";

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const newPasswordSchema = z.string()
  .min(8, "Password must be at least 8 characters")
  .max(200, "Password is too long")
  .refine(value=>passwordIsWellFormed(value)&&!holdsNul(value),"Password contains invalid Unicode. Re-enter the password.")
  .refine(passwordFitsByteLimit,`Password must use at most ${PASSWORD_MAX_BYTES} UTF-8 bytes. Choose a shorter password.`);
export const currentPasswordSchema = z.string()
  .min(1, "Password is required")
  .max(200, "Password is too long");

/**
 * Signup request schema.
 *
 *   - `email`: trimmed, lower-cased, must be a valid RFC-ish email. We
 *     normalise on the way in so two people cannot both register
 *     "Foo@bar.com" and "foo@bar.com".
 *   - `password`: minimum 8 chars. We deliberately keep this floor low —
 *     the hard work is done by bcrypt on the server, and adding character-
 *     class rules tends to push users toward predictable patterns.
 *   - `name`: optional display name for the human profile; falls back to ""
 *     so the column's NOT NULL DEFAULT '' constraint is honoured.
 */
const signupSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Invalid email address")
    .max(254, "Email is too long")
    /* `.invalid` is reserved, and it is where a first visit's placeholder
       address lives (`lib/first-visit.ts`): never an address to register. */
    .refine((value) => !isReservedEmail(value) && !holdsNul(value), "Invalid email address"),
  password: newPasswordSchema,
  /* Every text here is one the database can hold, or it is refused before
     anything is paid for (`storable-text.ts`): never hashed, no place taken. */
  name: z
    .string()
    .trim()
    .max(120, "Display name is too long")
    .refine((value) => !holdsNul(value), "Display name has a character that cannot be saved")
    .optional(),
  preferredLocale: supportedLocaleSchema.optional(),
  /** The code of the program link this person came with, when they did. */
  invite: z.string().trim().max(64).refine((value) => !holdsNul(value), "Invalid link").optional(),
  agreedToTerms: z.literal(true, {
    message: "You must agree to the Terms of Service and Privacy Policy",
  }),
  attestedAdult: z.literal(true, {
    message: "You must confirm you are 18 or older",
  }),
  termsVersion: z.string().trim().max(32).optional(),
  privacyVersion: z.string().trim().max(32).optional(),
}).strict();

export type SignupInput = z.infer<typeof signupSchema>;

/**
 * Login request schema.
 *
 *   - `email`: trimmed + lower-cased on the way in so the lookup matches
 *     the row's normalised storage form regardless of how it was typed. We
 *     deliberately do NOT enforce `.email()` here — the server resolves the
 *     row by exact equality, and a malformed input simply matches nothing
 *     (returning the same generic 401 as a wrong password). Keeping the
 *     schema lenient prevents leaking "this looked syntactically bad" vs.
 *     "we couldn't find this account" to the caller.
 *   - `password`: present + non-empty. We do NOT enforce a minimum length
 *     on the login form — an account that predates a tighter policy must
 *     still be able to sign in. The server's bcrypt comparison is the single
 *     arbiter of "valid credential".
 */
const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Email is required")
    .max(254, "Email is too long"),
  password: currentPasswordSchema,
}).strict();

const changePasswordSchema = z.object({
  currentPassword: currentPasswordSchema,
  newPassword: newPasswordSchema,
}).strict();

export type LoginInput = z.infer<typeof loginSchema>;

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/** JSON is required even for clients without browser Origin headers. For a
 * browser, compare to the configured public web origin. Native API clients
 * use the existing bearer-only origins. Unconfigured local loopback remains
 * usable without trusting a public request Host or proxy header. */
export function passwordRequestRefusal(c: Context): Response | undefined {
  const mime = c.req.header('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (mime !== 'application/json') return c.json({ error: 'Content-Type must be application/json' }, 415);
  const origin = c.req.header('Origin');
  if (origin === undefined) {
    const browserSite = c.req.header('Sec-Fetch-Site');
    if (browserSite === undefined || browserSite === 'same-origin' || browserSite === 'none') return;
  } else if (isNativeApiOrigin(origin)) {
    if (!c.req.header('Cookie')) return;
  } else {
    try {
      const configured = process.env.PUBLIC_WEB_URL;
      if (configured) {
        const publicUrl = new URL(configured);
        if (['http:', 'https:'].includes(publicUrl.protocol) && origin === publicUrl.origin) return;
      } else if (!process.env.SST_RESOURCE_App && process.env.NODE_ENV !== 'production'
        && ['local', 'test', undefined].includes(process.env.WAKA_STAGE)) {
        const request = new URL(c.req.url);
        if (['localhost', '127.0.0.1', '[::1]'].includes(request.hostname) && origin === request.origin) return;
      }
    } catch {
      // An invalid configured origin grants nothing.
    }
  }
  return c.json({ error: 'Request origin is not allowed' }, 403);
}


/**
 * POST /api/auth/signup
 *
 * Flow:
 *   1. Parse + validate JSON body with zod. Return 400 on schema failure.
 *   2. Check whether this email is taken. Return 409 if so — intentionally
 *      explicit, because for B2C signup the enumeration risk is acceptable
 *      and "this email is taken" is materially better UX than a generic
 *      error.
 *   3. Hash the password with bcrypt.
 *   4. Insert the account and its human profile in one transaction.
 *   5. Mint a session bound to that profile, set the httpOnly cookie, and
 *      return the identity + token in the body so non-cookie clients (CLI,
 *      tests) can authenticate too.
 */
export async function signupHandler(c: Context<AuthEnv>): Promise<Response> {
  const refused = passwordRequestRefusal(c);
  if (refused) return refused;
  // 1. Parse body. We tolerate non-JSON gracefully so a misbehaving client
  //    gets a 400 with a message rather than an unhandled exception.
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Request body must be valid JSON" }, 400);
  }

  const parsed = signupSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json(
      {
        error: "Invalid signup payload",
        // zod's `flatten()` gives a stable shape the frontend can render
        // directly under the relevant input field.
        details: validationDetails(parsed.error),
      },
      400,
    );
  }

  const { email, password, name, preferredLocale, invite, agreedToTerms, attestedAdult, termsVersion, privacyVersion } = parsed.data;
  const legal = resolveLegalConsent({ agreedToTerms, attestedAdult, termsVersion, privacyVersion });
  if (!legal.ok) {
    return c.json(
      {
        code: legal.code,
        error: legal.code === "legal_version_outdated"
          ? "Please review and agree to the latest Terms of Service and Privacy Policy"
          : "You must be 18 or older and agree to the Terms of Service and Privacy Policy",
      },
      400,
    );
  }
  /* A "Hide My Email" relay address is Apple's to prove. A password set on
     one by anyone would sit on an address its Apple owner can never take
     back by Apple (a relay never links), so it is refused here. */
  if (isAppleRelayEmail(email)) return c.json(APPLE_RELAY_REFUSAL, 400);
  const db = getDb();
  let admission: SignupGrant | null;
  try {
    admission = readSignupGrant(c, 'password');
  } catch (error) {
    return signupAdmissionResponse(c, error);
  }

  // 2. An ordinary duplicate uses neither a creation slot nor a bcrypt
  //    check. The unique index still guards the race after this lookup.
  const existing = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.email, email))
    .limit(1);

  if (existing.length > 0) {
    return c.json({ error: "An account with this email already exists" }, 409);
  }

  // 3. Preserve the shared creation bound before paying for bcrypt.
  try {
    await beginSignupCreation(db, admission, 'password', { invite });
  } catch (error) {
    return signupAdmissionResponse(c, error);
  }

  // 4. Insert both rows together. ONBOARDING IS NEVER STAMPED HERE (2026-11).
  //    A name at signup used to be the whole of onboarding; onboarding is now
  //    the name AND three answers that become the first saves, and it is
  //    stamped by `PATCH /auth/me/profile { completeOnboarding }` only once
  //    those three exist. The web skips the name step for a signup that
  //    already chose one.
  let created: { account: AccountRow; profile: ProfileRow };
  try {
    const passwordHash = await hashPassword(password);
    created = await db.transaction(async (tx) => {
      await consumeSignupAdmission(tx,admission,'password');
      const [account] = await tx
        .insert(accounts)
        .values({
          email,
          passwordHash,
          onboardingCompletedAt: null,
          termsVersion: legal.consent.termsVersion,
          privacyVersion: legal.consent.privacyVersion,
          legalAgreedAt: legal.consent.legalAgreedAt,
          ageAttestedAt: legal.consent.ageAttestedAt,
        })
        .returning(accountColumns);

      const profile = await insertHumanProfile(tx,{
        accountId: account!.id,name:name??"",preferredLocale:preferredLocale??DEFAULT_LOCALE,
      });

      /* inserted with this account's id one statement up; the narrow only
         teaches the types what the insert already wrote */
      return { account: account!, profile: sessionProfileRow(profile!) };
    });
  } catch (err) {
    await giveBackSignupPlace(db,admission,'password',err);
    // Drizzle wraps the driver error. The email uniqueness race is still a 409.
    const code = databaseSqlState(err);
    if (code === "23505") {
      return c.json(
        { error: "An account with this email already exists" },
        409,
      );
    }
    if(admission||err instanceof SignupAdmissionError)return signupAdmissionResponse(c,err);
    throw err;
  }

  // 4b. NO VERIFICATION LINK IS SENT, AND SIGNUP BELIEVES THE ADDRESS.
  //     Signup used to mint one here. The transport behind it was never
  //     implemented, so the link only ever reached a log line and the address
  //     stayed unprovable; the one thing that required proof — joining a group
  //     — was therefore closed to every account. The owner removed the
  //     requirement instead of wiring a provider. Sending mail from here again
  //     means choosing a provider and a sending domain first; the reasoning is
  //     in drizzle/migrations/0010_the_address_stays_unproven.sql.
  //
  // 5. Mint a session bound to the human profile. Both cookie and body carry
  //    it so the client can pick whichever transport fits its environment.
  const token = await signSessionToken({
    profileId: created.profile.id,
    email: created.account.email,
    stays: true,
  });

  // 5b. Persist a server-side session row keyed by SHA-256(token). This is
  //     what makes the JWT revocable: /api/auth/logout deletes this row and
  //     the auth middleware then refuses the cookie even though the JWT
  //     itself is still cryptographically valid.
  await createSessionRow({
    profileId: created.profile.id,
    token,
    deviceLabel: describeUserAgent(c.req.header("user-agent")),
  });

  c.header("Set-Cookie", buildSessionCookie(token));

  /*
   * Recognise this browser from the moment the account exists.
   *
   * Choosing the password here is the same proof of ownership that supplying
   * it at /login is, and the login throttle's whole defence against being
   * aimed at a person is that their own browser carries a credential. Without
   * this, every brand-new account spends its first weeks as a browser nobody
   * has seen — which is exactly the state an attacker can hold someone in.
   */
  c.header(
    "Set-Cookie",
    buildLoginDeviceCookie(mintLoginDeviceCredential(created.account.email), {
      secure: wantsSecureCookie(),
    }),
    { append: true },
  );
  dropWaiting(c);

  return c.json(
    {
      account: serializeAccount(created.account),
      profile: serializeProfile(created.profile),
      token,
    },
    201,
  );
}

/**
 * POST /api/auth/login
 *
 * Flow:
 *   1. Parse + validate JSON body. 400 on schema failure.
 *   2. Ask the throttle whether this attempt may spend a password check at
 *      all. Before the lookup, so a refusal costs neither a query nor bcrypt
 *      — the point of a limit is that the request stops being worth sending.
 *      See lib/login-throttle.ts for the budgets and, more importantly, for
 *      why they cannot be aimed at the person whose address is being guessed.
 *   3. Look up the account and its human profile by normalised email. If
 *      there is no row OR the row has no passwordHash (a Google-only
 *      account), return a generic 401 — one error code for "no such
 *      account", "wrong password", and "OAuth-only account" so the response
 *      is not a user-enumeration oracle.
 *   4. bcrypt-compare the supplied password. The comparison is constant-time
 *      inside bcryptjs, so a wrong-password 401 takes the same wall-clock
 *      time as a right-password 200. The no-account branch above DOES
 *      short-circuit faster — that timing channel is acceptable for a B2C
 *      product where /signup already exposes the same signal via its 409.
 *   5. On match, mint a session bound to the human profile, persist the row
 *      so logout can revoke it, set the cookie, and answer in the same shape
 *      as /signup so one client code path handles both.
 *
 * Every failing path charges the attempt to the throttle first, INCLUDING the
 * one where no such account exists. If only real accounts were counted, the
 * 429 would arrive for registered addresses and never for made-up ones, and
 * the limit meant to slow enumeration down would have become the oracle.
 */
export async function loginHandler(c: Context<AuthEnv>): Promise<Response> {
  const refused = passwordRequestRefusal(c);
  if (refused) return refused;
  // 1. Parse body.
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Request body must be valid JSON" }, 400);
  }

  const parsed = loginSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json(
      {
        error: "Invalid login payload",
        details: validationDetails(parsed.error),
      },
      400,
    );
  }

  const { email, password } = parsed.data;
  const db = getDb();
  const now = new Date();

  // 2. Throttle. The device credential is read against the address being
  //    tried, so a cookie earned on one account grants nothing on another.
  const deviceId = readLoginDeviceCredential(
    getCookie(c, LOGIN_DEVICE_COOKIE_NAME),
    email,
    { now },
  );
  const reading = await readLoginThrottle(
    db,
    {
      identifier: email,
      source: resolveLoginSource(readRequestOrigin(c)),
      deviceId,
    },
    { now },
  );
  const verdict = judgeLoginThrottle(reading);
  if (verdict.refused) {
    c.header("Retry-After", String(verdict.retryAfterSeconds));
    return c.json(
      {
        /* NO "or reset your password" HERE UNTIL THERE IS ONE.
           This sentence used to offer it. There is no reset route, no token
           table and no mail transport anywhere in this repo — so the one
           person guaranteed to read this line, someone locked out and
           anxious, was sent looking for a door that does not exist. Waiting
           is genuinely the only thing that works right now, and saying only
           that is kinder than naming an escape they cannot take.
           `docs/goals/everything-in-the-world.md` Phase 4 owns building the real
           one; this
           line changes back in the same diff that makes it true. */
        error: "Too many sign-in attempts. Wait a few minutes and try again.",
      },
      429,
    );
  }

  // 3. Lookup. The browser signs in as the human profile, and the partial
  //    unique index guarantees there is at most one of those per account, so
  //    the join resolves the whole identity in a single round-trip.
  const rows = await db
    .select({
      account: accountColumns,
      /* accountId through the JOIN, so the row's type carries what the join
         proves: this profile has an account (see loadIdentity) */
      profile: { ...profileColumns, accountId: accounts.id },
      passwordHash: accounts.passwordHash,
    })
    .from(accounts)
    .innerJoin(
      profiles,
      and(eq(profiles.accountId, accounts.id), eq(profiles.type, "human")),
    )
    .where(eq(accounts.email, email))
    .limit(1);

  const candidate = rows[0];
  // Generic 401 for any of: no account, OAuth-only account (no
  // passwordHash), or password mismatch. Same body so a caller cannot
  // distinguish.
  const genericFailure = async () => {
    await recordLoginFailure(db, reading);
    return c.json({ error: "Incorrect email or password" }, 401);
  };

  if (!candidate || !candidate.passwordHash) {
    return genericFailure();
  }

  // 4. Verify. `verifyPassword` is exception-safe — a malformed hash yields
  //    false rather than throwing, so a corrupt hash surfaces as the same
  //    generic 401.
  const ok = await verifyPassword(password, candidate.passwordHash);
  if (!ok) {
    return genericFailure();
  }

  // 5. Mint session. The failures counted against this address stop mattering
  //    the moment somebody proves they know its password, so they are dropped
  //    rather than left to expire — otherwise the person who fumbled their way
  //    to the right password would still be serving out the window.
  const token = await signSessionToken({
    profileId: candidate.profile.id,
    email: candidate.account.email,
    stays: true,
  });
  const persisted = await db.transaction(async tx => {
    // bcrypt ran outside the transaction. Recovery/revocation uses the same
    // account lock, so only a still-current password can mint this session.
    const [current] = await tx.select({ passwordHash: accounts.passwordHash }).from(accounts)
      .where(eq(accounts.id, candidate.account.id)).for('update');
    if (current?.passwordHash !== candidate.passwordHash) return false;
    await clearLoginFailures(tx, reading);
    await createSessionRow({
      profileId: candidate.profile.id,
      token,
      deviceLabel: describeUserAgent(c.req.header("user-agent")),
    }, tx);
    return true;
  });
  if (!persisted) return genericFailure();
  c.header("Set-Cookie", buildSessionCookie(token));

  /*
   * Re-mint the device credential on every successful login rather than only
   * when one is missing. It is what stops a flood of failures from shutting
   * this browser out of this account, so it must not quietly age out from
   * under someone who signs in every week; and re-minting keeps its lifetime
   * measured from the last real login rather than from the first.
   */
  c.header(
    "Set-Cookie",
    buildLoginDeviceCookie(mintLoginDeviceCredential(email, { now }), {
      secure: wantsSecureCookie(),
    }),
    { append: true },
  );
  dropWaiting(c);

  return c.json(
    {
      account: serializeAccount(candidate.account),
      profile: serializeProfile(candidate.profile),
      /* No load follows a sign-in on the page, so it says what `/auth/me`
         says about chats (home's round Chat with nothing saved). */
      hasChat: await profileHasStandingChat(db, candidate.profile.id),
      token,
    },
    200,
  );
}

/** Every door that asks for the current password again spends one budget
 * per account (the sign-in door's limiter, `lib/login-throttle.ts`): ten
 * wrong answers in fifteen minutes, whichever door they were given at. */
const passwordProofAttempt = (accountId: string) => ({ identifier: `password-change:${accountId}`, source: null, deviceId: null });

/**
 * THE PERSON AT THE KEYBOARD IS THE PERSON WHO KNOWS THE PASSWORD (G17).
 * A session lasts thirty days from its last use and an open laptop holds one. Before an act
 * with no undo, an account that has a password must give it again. An
 * account with no password (Google, Apple, a passkey) has nothing to give
 * and passes: its session is the only proof it ever had.
 *
 * Returns the refusal, or nothing when the proof is good.
 */
export async function refusalWithoutCurrentPassword(c: Context<AuthEnv>, accountId: string, currentPassword: string | undefined): Promise<Response | undefined> {
  const db = getDb();
  const [candidate] = await db.select({ passwordHash: accounts.passwordHash }).from(accounts)
    .where(eq(accounts.id, accountId)).limit(1);
  if (!candidate) return c.json({ error: "Sign in again" }, 401);
  if (!candidate.passwordHash) return undefined;
  const reading = await readLoginThrottle(db, passwordProofAttempt(accountId));
  const verdict = judgeLoginThrottle(reading);
  if (verdict.refused) {
    c.header("Retry-After", String(verdict.retryAfterSeconds));
    return c.json({ error: "Too many attempts. Wait before trying again." }, 429);
  }
  if (!currentPassword) return c.json({ code: "password_required", error: "Enter your current password" }, 403);
  if (!await verifyPassword(currentPassword, candidate.passwordHash)) {
    await recordLoginFailure(db, reading);
    return c.json({ code: "incorrect_current_password", error: "The current password is incorrect" }, 403);
  }
  return undefined;
}

/** Change an existing password using the current human session and password. */
export async function changePasswordHandler(c: Context<AuthEnv>): Promise<Response> {
  const refused = passwordRequestRefusal(c);
  if (refused) return refused;
  const parsed = changePasswordSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "Invalid password change", details: validationDetails(parsed.error) }, 400);
  }

  const session = c.get("session");
  const accountId = session.account.id;
  const db = getDb();
  const reading = await readLoginThrottle(db, passwordProofAttempt(accountId));
  const verdict = judgeLoginThrottle(reading);
  if (verdict.refused) {
    c.header("Retry-After", String(verdict.retryAfterSeconds));
    return c.json({ error: "Too many attempts. Wait before trying again." }, 429);
  }

  const [candidate] = await db.select({ passwordHash: accounts.passwordHash }).from(accounts)
    .where(eq(accounts.id, accountId)).limit(1);
  if (!candidate) return c.json({ error: "Sign in again" }, 401);
  if (!candidate.passwordHash) {
    return c.json({ code: "password_not_set", error: "This account does not have a password" }, 409);
  }
  if (!await verifyPassword(parsed.data.currentPassword, candidate.passwordHash)) {
    await recordLoginFailure(db, reading);
    return c.json({ code: "incorrect_current_password", error: "The current password is incorrect" }, 403);
  }
  const passwordHash = await hashPassword(parsed.data.newPassword);

  const outcome = await db.transaction(async (tx) => {
    // Match sign-in and Google recovery: a proof made outside this lock is
    // only valid while both its password and its session are current.
    const [current] = await tx.select({ passwordHash: accounts.passwordHash }).from(accounts)
      .where(eq(accounts.id, accountId)).for("update");
    const now = new Date();
    const [active] = await tx.select({ id: sessions.id }).from(sessions)
      .where(and(eq(sessions.id, session.sessionId), eq(sessions.profileId, session.profile.id),
        gt(sessions.expiresAt, now))).for("update");
    if (!active || !current) return "signed_out";
    if (current.passwordHash !== candidate.passwordHash) return "password_changed";
    await tx.update(accounts).set({ passwordHash, updatedAt: now }).where(eq(accounts.id, accountId));
    const ownedProfiles = tx.select({ id: profiles.id }).from(profiles).where(eq(profiles.accountId, accountId));
    await tx.delete(sessions).where(and(inArray(sessions.profileId, ownedProfiles), ne(sessions.id, active.id)));
    await clearLoginFailures(tx, reading);
    return "changed";
  });
  if (outcome === "signed_out") return c.json({ error: "Sign in again" }, 401);
  if (outcome === "password_changed") {
    return c.json({ code: "password_changed", error: "Your password changed during this request" }, 409);
  }
  return c.json({ ok: true });
}
