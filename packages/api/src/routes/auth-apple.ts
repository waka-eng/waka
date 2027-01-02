/**
 * Sign in with Apple, a peer of Google (`auth-google.ts`) everywhere Google
 * appears. Mounted under /api/auth/apple.
 *
 *   GET  /config     which Apple ways this stage offers (404 when none)
 *   GET  /login      the web: cookies for this round trip, then Apple
 *   POST /callback   the web: Apple's form post lands here, and is relayed
 *   POST /finish     the web: the relayed post, read with this browser's cookies
 *   POST /nonce      the installed app: a nonce for one native sign in
 *   POST /native     the installed app: Apple's identity token, for a session
 *   POST /notifications  Apple itself: somebody withdrew WAKA at Apple, or
 *                    deleted their Apple Account
 *
 * WHY THE WEB HAS A RELAY. Apple returns a person's name and address only
 * with `response_mode=form_post`: a cross-site POST from appleid.apple.com.
 * A cross-site POST carries no SameSite=Lax cookie, so neither this round
 * trip's state nor a first visit's session would arrive with it. /callback
 * therefore reads nothing and decides nothing: it answers with a page that
 * posts the same fields to /finish from our own origin, where the cookies
 * do arrive, and everything is checked there. A forged post to /finish
 * fails exactly where a forged Google callback fails: it has no state
 * cookie matching its state, and no nonce Apple signed for this browser.
 *
 * The web never exchanges Apple's authorization code (that would need a
 * client secret signed with a private key, and hand back a refresh token
 * we would then hold): the identity token the post carries is verified
 * against Apple's keys (`lib/apple-sign-in.ts`), and is the whole proof.
 *
 * Unconfigured (`WAKA_APPLE_CLIENT_IDS` unset), every route here answers
 * 404 and the web hides the button.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { and, eq, inArray, isNull, lte } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';

import { accounts, oauthCodes, oauthGrants, oauthTokens, profiles, sessions } from '../db/index.js';
import { appleConfiguration, appleAccountEmail, appleDisplayName, appleLinkableEmail, AppleTokenError, APPLE_AUTHORIZE_URL, APPLE_NONCE_SHAPE,
  appleNonceClaim, issueAppleNonce, readAppleNonce, useAppleNonce, verifyAppleIdentityToken, verifyAppleNotice, type AppleIdentity, type AppleNotice } from '../lib/apple-sign-in.js';
import { resolveProviderAccount, type ProviderIdentity, type ProviderResolution } from '../lib/provider-account.js';
import { dropWaiting, PASSWORD_FIRST_PATH, waitInApp, waitInBrowser } from '../lib/password-first.js';
import type { SignupGrant } from '../lib/signup-admission.js';
import { getJwtSecret, wantsSecureCookie } from '../lib/auth.js';
import { getDb } from '../lib/db.js';
import { bindOAuthLegalConsent, OAUTH_LEGAL_COOKIE_NAME, readOAuthLegalConsent, resolveLegalConsent, type LegalConsentRecord } from '../lib/legal-consent.js';
import { databaseConstraint, databaseSqlState } from '../lib/error-diagnostics.js';
import { applePlaceholderEmail, cookieSession, issueBrowserSession, keepGuestAccount, type KeepOutcome } from '../lib/first-visit.js';
import { getOAuthRedirectOrigin } from '../lib/google-oauth.js';
import { inviteIn } from '../lib/program-invite.js';
import { POST_LOGIN_PATH, providerLanding, safeReturnTo } from '../lib/return-to.js';
import { isSupportedLocale, supportedLocaleSchema, type SupportedLocale } from '../lib/locales.js';
import { expectedMobileAppId, mobileBindingSchema, type MobileAppId } from '../lib/mobile-handoff.js';
import { wakeCommittedBackgroundJobs } from '../lib/queue.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { bindOAuthSignup, readOAuthSignupGrant, serverSignupGrant, signupAdmissionResponse, signupConfiguration, SignupAdmissionError } from '../lib/signup-admission.js';
import { passwordRequestRefusal } from './auth-password.js';
import { mintMobileSession } from './auth-mobile.js';

const NOT_HERE = { error: 'Not found' } as const;
const STATE_COOKIE = 'waka_apple_state';
const NONCE_COOKIE = 'waka_apple_nonce';
const RETURN_TO_COOKIE = 'waka_apple_return_to';
const LOCALE_COOKIE = 'waka_apple_locale';
const KEEP_COOKIE = 'waka_apple_keep';
const ROUND_TRIP_COOKIES = [STATE_COOKIE, NONCE_COOKIE, RETURN_TO_COOKIE, LOCALE_COOKIE, KEEP_COOKIE, OAUTH_LEGAL_COOKIE_NAME];
const TTL_SECONDS = 10 * 60;

const tempCookie = () => ({ httpOnly: true, sameSite: 'Lax' as const, path: '/', secure: wantsSecureCookie(), maxAge: TTL_SECONDS });
const clearRoundTrip = (c: Context) => { for (const name of ROUND_TRIP_COOKIES) deleteCookie(c, name, { path: '/' }); };

export function appleRedirectUri(): string {
  return `${getOAuthRedirectOrigin()}/api/auth/apple/callback`;
}
function webOrigin(): string {
  return process.env.PUBLIC_WEB_URL ?? process.env.WEB_URL ?? process.env.VITE_WEB_URL ?? 'http://localhost:5173';
}
/* The destination rule is `lib/return-to.ts`, the one Google uses. */

/* KEEPING A FIRST VISIT WITH APPLE: the guest session that asked, bound to
   this round trip's state under the app secret, exactly as Google's keep
   is. Read back only from the same browser, still that guest. */
function keepMac(state: string, sessionId: string): string {
  return createHmac('sha256', getJwtSecret()).update(`waka.apple-keep\0${state}\0${sessionId}`).digest('base64url');
}
async function bindAppleKeep(c: Context, state: string): Promise<void> {
  if (c.req.query('keep') !== '1') return;
  const current = await cookieSession(c);
  if (!current?.session.guest) return;
  setCookie(c, KEEP_COOKIE, `${current.session.sessionId}.${keepMac(state, current.session.sessionId)}`, tempCookie());
}
async function readAppleKeep(c: Context, state: string): Promise<AuthenticatedSession | null> {
  const raw = getCookie(c, KEEP_COOKIE);
  if (!raw || raw.length > 200) return null;
  const [sessionId, mac, ...rest] = raw.split('.');
  if (!sessionId || !mac || rest.length) return null;
  const expected = Buffer.from(keepMac(state, sessionId)), given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const current = await cookieSession(c);
  return current?.session.guest && current.session.sessionId === sessionId ? current.session : null;
}

export const appleAuthRoutes = new Hono();
appleAuthRoutes.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store, private');
  await next();
});

/* What this stage offers, so the door can choose whether to show Apple. */
appleAuthRoutes.get('/config', (c) => {
  const config = appleConfiguration();
  if (!config) return c.json(NOT_HERE, 404);
  const app = expectedMobileAppId();
  return c.json({ web: config.servicesId !== null, native: app !== null && config.nativeIds.includes(app) });
});

// ---------------------------------------------------------------------------
// The web
// ---------------------------------------------------------------------------

appleAuthRoutes.get('/login', async (c) => {
  const config = appleConfiguration();
  if (!config?.servicesId) return c.json(NOT_HERE, 404);
  const state = randomBytes(32).toString('base64url');
  /* signed, bound to this state, and written nowhere until it is used */
  const nonce = issueAppleNonce('web', state);
  clearRoundTrip(c);
  dropWaiting(c);
  /* a NEW account needs the same human check Google's does, bound to this round trip */
  await bindOAuthSignup(c, () => getDb(), 'apple', state, nonce);
  await bindAppleKeep(c, state);
  bindOAuthLegalConsent(c, 'apple', state, tempCookie());
  setCookie(c, STATE_COOKIE, state, tempCookie());
  setCookie(c, NONCE_COOKIE, nonce, tempCookie());
  setCookie(c, RETURN_TO_COOKIE, safeReturnTo(c.req.query('returnTo')), tempCookie());
  const locale = c.req.query('preferredLocale');
  if (isSupportedLocale(locale)) setCookie(c, LOCALE_COOKIE, `${state}.${locale}`, tempCookie());
  const params = new URLSearchParams({
    client_id: config.servicesId,
    redirect_uri: appleRedirectUri(),
    response_type: 'code id_token',
    response_mode: 'form_post',
    scope: 'name email',
    state,
    /* Apple signs this into the identity token; the raw value stays in the cookie */
    nonce: appleNonceClaim(nonce),
  });
  return c.redirect(`${APPLE_AUTHORIZE_URL}?${params}`, 302);
});

const formLimit = bodyLimit({ maxSize: 16_384, onError: (c) => c.redirect(new URL('/login?error=apple_missing_code', webOrigin()).toString(), 303) });
const RELAYED = ['state', 'id_token', 'user', 'error'] as const;
async function readForm(c: Context): Promise<Partial<Record<(typeof RELAYED)[number], string>>> {
  const mime = c.req.header('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (mime !== 'application/x-www-form-urlencoded') return {};
  const body = new URLSearchParams(await c.req.text());
  const out: Partial<Record<(typeof RELAYED)[number], string>> = {};
  for (const name of RELAYED) { const value = body.get(name); if (value !== null && value.length <= 8192) out[name] = value; }
  return out;
}
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/* Apple's post. Reads no cookie, writes nothing, decides nothing. */
appleAuthRoutes.post('/callback', formLimit, async (c) => {
  if (!appleConfiguration()?.servicesId) return c.json(NOT_HERE, 404);
  const fields = await readForm(c);
  const scriptNonce = randomBytes(16).toString('base64');
  const inputs = Object.entries(fields).map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtml(value!)}">`).join('');
  c.header('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${scriptNonce}'; style-src 'nonce-${scriptNonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`);
  /* same-origin, not no-referrer: a form post under no-referrer sends
     `Origin: null`, and /finish checks the Origin */
  c.header('Referrer-Policy', 'same-origin');
  c.header('X-Content-Type-Options', 'nosniff');
  return c.html(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>WAKA</title><style nonce="${scriptNonce}">body{background:#0e121e;color:#f2ece1;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0}</style></head>`
    + `<body>`
    + `<form id="apple" method="post" action="/api/auth/apple/finish">${inputs}<noscript><button type="submit">Continue</button></noscript></form>`
    + `<script nonce="${scriptNonce}">document.getElementById('apple').submit()</script></body></html>`);
});

/* The relayed post, from our own page, with this browser's cookies. */
appleAuthRoutes.post('/finish', formLimit, async (c) => {
  const config = appleConfiguration();
  if (!config?.servicesId) return c.json(NOT_HERE, 404);
  const returnTo = safeReturnTo(getCookie(c, RETURN_TO_COOKIE));
  const failTo = (reason: string) => {
    clearRoundTrip(c);
    const target = new URL('/login', webOrigin());
    if (reason === 'legal_consent_required') target.searchParams.set('signup', '1');
    /* every Apple code says it is Apple's, so the door words it as Apple
       (and offers Apple's own human check), never as Google */
    target.searchParams.set('error', `apple_${reason}`);
    if (returnTo !== POST_LOGIN_PATH) target.searchParams.set('returnTo', returnTo);
    return c.redirect(target.toString(), 303);
  };
  const origin = c.req.header('Origin');
  if (origin !== undefined && origin !== new URL(getOAuthRedirectOrigin()).origin) return failTo('state_mismatch');
  const fields = await readForm(c);
  if (fields.error) return failTo('oauth_denied');
  if (!fields.state || !fields.id_token) return failTo('missing_code');
  const state = getCookie(c, STATE_COOKIE), nonce = getCookie(c, NONCE_COOKIE);
  if (!state || !nonce) return failTo('state_expired');
  if (!timingEqual(state, fields.state)) return failTo('state_mismatch');
  const nonceExpiry = readAppleNonce(nonce, 'web', state);
  if (!nonceExpiry) return failTo('state_expired');
  const [localeState, locale] = (getCookie(c, LOCALE_COOKIE) ?? '').split('.');
  const preferredLocale: SupportedLocale | undefined = localeState === state && isSupportedLocale(locale) ? locale : undefined;

  let identity: AppleIdentity;
  try { identity = await verifyAppleIdentityToken(fields.id_token, { audiences: [config.servicesId], rawNonce: nonce }); }
  catch (error) { return failTo(error instanceof AppleTokenError && error.reason === 'keys_unavailable' ? 'unavailable' : 'invalid_id_token'); }
  const db = getDb();
  /* answered once: Apple signed it, so it is marked used; a second post of
     the same token finds it used */
  if (!(await useAppleNonce(db, nonce, nonceExpiry))) return failTo('state_expired');
  const name = nameFromUser(fields.user);

  let signedIn: { profileId: string; email: string };
  const keeping = await readAppleKeep(c, state);
  const legalConsent = readOAuthLegalConsent(c, 'apple', state);
  if (keeping) {
    /* Decided in the keep's own transaction, under its locks: which Apple
       ID or address another account already holds is said plainly, and a
       relay address held elsewhere (never linked) keeps at a placeholder
       instead of refusing. */
    const address = appleAccountEmail(identity);
    const attempts = [address ?? applePlaceholderEmail(), ...(address && identity.privateRelay ? [applePlaceholderEmail()] : [])];
    let kept: KeepOutcome | undefined;
    for (const [index, email] of attempts.entries()) {
      const last = index === attempts.length - 1;
      try {
        const outcome = await db.transaction(async (tx) => {
          const result = await keepGuestAccount(tx, { accountId: keeping.account.id, sessionId: keeping.sessionId,
            email, appleSub: identity.sub, verified: email === address, legalConsent });
          if (result.kept && name) await tx.update(profiles).set({ name, updatedAt: new Date() }).where(and(eq(profiles.id, result.profileId), eq(profiles.name, '')));
          return result;
        });
        if (!outcome.kept && outcome.reason === 'taken' && outcome.by === 'email' && !last) continue;
        kept = outcome;
        break;
      } catch (error) {
        if (databaseSqlState(error) !== '23505') throw error;
        const byEmail = databaseConstraint(error) === 'account_email';
        if (byEmail && !last) continue;
        return failTo(byEmail ? 'keep_email_exists' : 'keep_account_exists');
      }
    }
    if (!kept?.kept) return failTo(kept?.reason === 'taken' ? (kept.by === 'email' ? 'keep_email_exists' : 'keep_account_exists') : 'keep_guest_gone');
    await wakeCommittedBackgroundJobs();
    signedIn = { profileId: kept.profileId, email: kept.email };
  } else {
    const resolved = await resolveProviderAccount(db, appleProviderIdentity(identity, { name, preferredLocale,
      admission: () => readOAuthSignupGrant(c, 'apple', state, nonce), invite: inviteIn(returnTo), legalConsent }));
    if (!resolved.ok && resolved.reason === 'password_first') {
      /* one page asks for the password it was made with (`lib/password-first.ts`) */
      clearRoundTrip(c);
      await waitInBrowser(c, resolved.held, { returnTo });
      return c.redirect(new URL(PASSWORD_FIRST_PATH, webOrigin()).toString(), 303);
    }
    if (!resolved.ok) return failTo(resolved.reason);
    signedIn = resolved;
  }
  clearRoundTrip(c);
  await issueBrowserSession(c, signedIn);
  return c.redirect(providerLanding(returnTo, webOrigin()), 303);
});

function timingEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
/** Apple's `user` field, sent on the first authorization only. */
function nameFromUser(raw: string | undefined): string {
  if (!raw) return '';
  try {
    const user = JSON.parse(raw) as { name?: { firstName?: unknown; lastName?: unknown } };
    return appleDisplayName(user?.name?.firstName, user?.name?.lastName);
  } catch { return ''; }
}

/**
 * What Apple proves, in the shared resolver's terms (`lib/provider-account.ts`).
 * Only a verified address of the person's own links. A NEW account carries
 * what Apple verified (a relay included), except a relay address another
 * account already holds: never linked, and never a reason to refuse, the new
 * account takes a placeholder instead. With nothing verified, a placeholder.
 */
function appleProviderIdentity(identity: AppleIdentity,
  input: { name: string; preferredLocale?: SupportedLocale; admission: () => SignupGrant | null; invite?: string | null; legalConsent?: LegalConsentRecord | null }): ProviderIdentity {
  const address = appleAccountEmail(identity);
  return {
    provider: 'apple' as const, sub: identity.sub,
    linkableEmail: appleLinkableEmail(identity),
    newEmail: address ? { address, verified: true } : { address: applePlaceholderEmail(), verified: false },
    /* a relay held by another account: decided by the insert, never linked */
    ...(address && identity.privateRelay ? { placeholderWhenHeld: applePlaceholderEmail() } : {}),
    reproveOnSubject: { sameAddress: identity.emailVerified ? identity.email : null },
    name: input.name, preferredLocale: input.preferredLocale, admission: input.admission, invite: input.invite, legalConsent: input.legalConsent,
  };
}

// ---------------------------------------------------------------------------
// The installed app (iOS, ASAuthorization)
// ---------------------------------------------------------------------------

const small = bodyLimit({ maxSize: 12_288, onError: (c) => c.json({ error: 'Request is too large' }, 413) });
function nativeApp(): MobileAppId | null {
  const config = appleConfiguration(), app = expectedMobileAppId();
  return config && app && config.nativeIds.includes(app) ? app : null;
}

appleAuthRoutes.post('/nonce', small, async (c) => {
  if (!nativeApp()) return c.json(NOT_HERE, 404);
  const refused = passwordRequestRefusal(c);
  if (refused) return refused;
  /* signed and stateless: asking for one writes nothing */
  return c.json({ nonce: issueAppleNonce('native') });
});

const nativeSchema = z.object({
  appId: mobileBindingSchema.shape.appId,
  identityToken: z.string().min(1).max(8192),
  nonce: z.string().max(512).regex(APPLE_NONCE_SHAPE),
  givenName: z.string().max(100).nullish(),
  familyName: z.string().max(100).nullish(),
  preferredLocale: supportedLocaleSchema.optional(),
  agreedToTerms: z.boolean().optional(),
  attestedAdult: z.boolean().optional(),
  termsVersion: z.string().trim().max(32).optional(),
  privacyVersion: z.string().trim().max(32).optional(),
}).strict();

appleAuthRoutes.post('/native', small, async (c) => {
  const app = nativeApp();
  if (!app) return c.json(NOT_HERE, 404);
  const refused = passwordRequestRefusal(c);
  if (refused) return refused;
  let raw: unknown;
  try { raw = await c.req.json(); } catch { return c.json({ error: 'Invalid sign-in request' }, 400); }
  const parsed = nativeSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: 'Invalid sign-in request' }, 400);
  const input = parsed.data;
  if (input.appId !== app) return c.json({ error: 'Unexpected app identity' }, 400);
  const failed = (code: string) => c.json({ error: 'Apple sign in did not finish. Please try again.', code }, 401);

  const nonceExpiry = readAppleNonce(input.nonce, 'native');
  if (!nonceExpiry) return failed('state_expired');
  let identity: AppleIdentity;
  try { identity = await verifyAppleIdentityToken(input.identityToken, { audiences: [app], rawNonce: input.nonce }); }
  catch (error) {
    if (error instanceof AppleTokenError && error.reason === 'keys_unavailable') {
      c.header('Retry-After', '60');
      return c.json({ error: 'Apple isn’t answering right now. Try again in a minute.', code: 'apple_unavailable' }, 503);
    }
    return failed('invalid_id_token');
  }
  const legal = resolveLegalConsent({
    agreedToTerms: input.agreedToTerms,
    attestedAdult: input.attestedAdult,
    termsVersion: input.termsVersion,
    privacyVersion: input.privacyVersion,
  });
  if (!legal.ok && legal.code === 'legal_version_outdated') {
    return c.json({ error: 'Please review and agree to the latest Terms of Service and Privacy Policy.', code: 'legal_version_outdated' }, 400);
  }
  const db = getDb();
  if (!(await useAppleNonce(db, input.nonce, nonceExpiry))) return failed('state_expired');

  const resolved: ProviderResolution = await resolveProviderAccount(db, appleProviderIdentity(identity, {
    name: appleDisplayName(input.givenName, input.familyName),
    preferredLocale: input.preferredLocale,
    legalConsent: legal.ok ? legal.consent : null,
    /* An installed app holds no browser grant: with signup admission on,
       a new account is made in the browser, as a password one is. */
    admission: () => {
      const config = signupConfiguration();
      if (config.mode === 'off') return serverSignupGrant(config, 'apple');
      throw new SignupAdmissionError('signup_verify_required');
    },
  }));
  if (!resolved.ok) {
    /* the app holds the waiting state itself and finishes at `/auth/password-first` */
    if (resolved.reason === 'password_first') return c.json({ error: 'You already have an account at this address, made with a password.',
      code: 'password_first', waiting: await waitInApp(resolved.held, app), email: resolved.held.row.email }, 409);
    if (resolved.reason === 'account_conflict') return c.json({ error: 'This Apple ID cannot sign in to that account. Sign in another way.', code: 'account_conflict' }, 409);
    if (resolved.reason === 'legal_consent_required') return c.json({ error: 'Confirm you are 18 or older and agree to the Terms of Service and Privacy Policy.', code: 'legal_consent_required' }, 400);
    if (resolved.reason === 'upsert_failed') return failed('upsert_failed');
    return signupAdmissionResponse(c, new SignupAdmissionError(resolved.reason === 'signup_verification_required' ? 'signup_verify_required' : resolved.reason,
      resolved.reason === 'signup_capacity' || resolved.reason === 'signup_busy' ? 429 : resolved.reason === 'signup_outcome_unknown' ? 503 : 403));
  }

  /* the same session the browser handoff's exchange mints */
  const result = await db.transaction((tx) => mintMobileSession(tx, resolved.profileId, resolved.email, app));
  return c.json(result);
});

// ---------------------------------------------------------------------------
// What Apple tells us by itself
// ---------------------------------------------------------------------------

/**
 * Registered on the primary App ID (docs/operations/sign-in-with-apple.md): a developer
 * in Korea cannot register the web's Services ID without it (since 2026-01-01).
 *
 * NOTHING THEY SAVED IS EVER ERASED HERE. Apple asks that our records follow its notice
 * and that the person is no longer signed in; what is done with an account it leaves to
 * us, and erasing is one press of theirs in Settings. So a withdrawn yes, and a deleted
 * Apple Account, sign every device out. The link stays: the same person coming back with
 * Apple finds what was theirs, and somebody who also has a password, Google or a passkey
 * comes in by that.
 *
 * ONLY WHAT BEGAN BEFORE. A notice can come late, twice, or after they came back:
 * sessions made after the moment it tells of are left alone.
 *
 * Mail to a relay address switched on or off changes nothing: WAKA sends no mail.
 */
appleAuthRoutes.post('/notifications', small, async (c) => {
  const config = appleConfiguration();
  if (!config) return c.json(NOT_HERE, 404);
  let payload: unknown;
  try { payload = (await c.req.json() as { payload?: unknown } | null)?.payload; } catch { payload = undefined; }
  if (typeof payload !== 'string') return c.json({ error: 'Invalid notice' }, 400);
  let notice: AppleNotice | null;
  try { notice = await verifyAppleNotice(payload, [...(config.servicesId ? [config.servicesId] : []), ...config.nativeIds]); }
  catch (error) {
    if (error instanceof AppleTokenError && error.reason === 'keys_unavailable') { c.header('Retry-After', '60'); return c.json({ error: 'Try again in a minute' }, 503); }
    return c.json({ error: 'Invalid notice' }, 400);
  }
  if (notice?.kind === 'consent-revoked' || notice?.kind === 'account-deleted') {
    const db = getDb();
    const now = new Date();
    const theirs = db.select({ id: profiles.id }).from(profiles).innerJoin(accounts, eq(accounts.id, profiles.accountId)).where(eq(accounts.appleSub, notice.sub));
    const ended = await db.delete(sessions).where(and(inArray(sessions.profileId, theirs), lte(sessions.createdAt, notice.at))).returning({ id: sessions.id });
    const revokedGrants = await db
      .update(oauthGrants)
      .set({ revokedAt: now })
      .where(and(inArray(oauthGrants.profileId, theirs), lte(oauthGrants.createdAt, notice.at), isNull(oauthGrants.revokedAt)))
      .returning({ id: oauthGrants.id });
    if (revokedGrants.length > 0) {
      const grantIds = revokedGrants.map((g) => g.id);
      await db.update(oauthTokens).set({ revokedAt: now }).where(and(inArray(oauthTokens.grantId, grantIds), isNull(oauthTokens.revokedAt)));
      await db.delete(oauthCodes).where(inArray(oauthCodes.grantId, grantIds));
    }
    console.info('[apple-notice]', JSON.stringify({ kind: notice.kind, ended: ended.length, revokedGrants: revokedGrants.length }));
  }
  /* the same answer whether or not anybody here is meant */
  return c.json({ ok: true });
});
