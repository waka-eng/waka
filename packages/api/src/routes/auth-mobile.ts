import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { setCookie } from 'hono/cookie';
import { z } from 'zod';
import { and, eq, gt } from 'drizzle-orm';
import { accounts, mobileLoginCodes, profiles, sessions } from '../db/index.js';
import { getDb } from '../lib/db.js';
import { signSessionToken, SESSION_TTL_SECONDS, wantsSecureCookie } from '../lib/auth.js';
import { hashSessionToken } from '../lib/session.js';
import { supportedLocaleSchema } from '../lib/locales.js';
import { expectedMobileAppId, MOBILE_BINDING_COOKIE, mobileBindingSchema, type MobileAppId, mobileChallenge, mobileDigest, signMobileBinding } from '../lib/mobile-handoff.js';
import { loadIdentity, serializeAccount, serializeProfile } from './auth-identity.js';

type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

/**
 * The installed app's session: a bearer token, its row, and the identity
 * the app adopts. One helper for every way the app signs in (the browser
 * handoff's exchange below, and Sign in with Apple's native route).
 */
export async function mintMobileSession(tx: Tx, profileId: string, email: string, appId: MobileAppId) {
  const token = await signSessionToken({ profileId, email, stays: true });
  await tx.insert(sessions).values({ profileId, tokenHash: await hashSessionToken(token),
    deviceLabel: appId === 'im.waka.app' ? 'WAKA mobile' : 'WAKA mobile (dev)',
    expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000) });
  const viewer = await loadIdentity(tx, profileId);
  if (!viewer) throw new Error('Identity changed during sign-in.');
  return { token, account: serializeAccount(viewer.account), profile: serializeProfile(viewer.profile) };
}

export const mobileAuthRoutes = new Hono();
const mobileGoogleStartSchema = mobileBindingSchema.extend({
  preferredLocale: supportedLocaleSchema.optional(),
  legalAccepted: z.literal('1').optional(),
  termsVersion: z.string().trim().max(32).optional(),
  privacyVersion: z.string().trim().max(32).optional(),
});
mobileAuthRoutes.get('/google', async c => {
  const parsed = mobileGoogleStartSchema.safeParse(c.req.query());
  if (!parsed.success) return c.json({ error: 'Invalid sign-in request' }, 400);
  const { preferredLocale, legalAccepted, termsVersion, privacyVersion, ...binding } = parsed.data;
  if (binding.appId !== expectedMobileAppId()) {
    return c.json({ error: 'Unexpected app identity' }, 400);
  }
  setCookie(c, MOBILE_BINDING_COOKIE, await signMobileBinding(binding), {
    httpOnly: true, sameSite: 'Lax', secure: wantsSecureCookie(), path: '/', maxAge: 600,
  });
  // Google still redirects to the existing registered HTTPS server callback,
  // not to a custom Android scheme or the embedded app WebView.
  const params = new URLSearchParams({ mobile: '1' });
  if (preferredLocale) params.set('preferredLocale', preferredLocale);
  if (legalAccepted) params.set('legalAccepted', legalAccepted);
  if (termsVersion) params.set('termsVersion', termsVersion);
  if (privacyVersion) params.set('privacyVersion', privacyVersion);
  return c.redirect(`/api/auth/google/login?${params}`, 302);
});

const exchangeSchema = mobileBindingSchema.omit({ challenge: true }).extend({
  code: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  verifier: z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/),
}).strict();
mobileAuthRoutes.post('/exchange', bodyLimit({ maxSize: 16_384, onError: (c) => c.json({ error: 'Request is too large' }, 413) }), async c => {
  let body: unknown;
  try { body = await c.req.json(); } catch { return c.json({ error: 'Invalid sign-in request' }, 400); }
  const parsed = exchangeSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid sign-in request' }, 400);
  const input = parsed.data;
  const result = await getDb().transaction(async tx => {
    // Atomic predicate + DELETE prevents concurrent/replayed exchanges. A
    // wrong verifier cannot consume the legitimate app's matching code.
    const [code] = await tx.delete(mobileLoginCodes).where(and(
      eq(mobileLoginCodes.codeHash, mobileDigest(input.code)), eq(mobileLoginCodes.appId, input.appId),
      eq(mobileLoginCodes.stateHash, mobileDigest(input.state)), eq(mobileLoginCodes.challenge, mobileChallenge(input.verifier)),
      gt(mobileLoginCodes.expiresAt, new Date()),
    )).returning({ profileId: mobileLoginCodes.profileId });
    if (!code) return null;
    const [identity] = await tx.select({ email: accounts.email }).from(profiles).innerJoin(accounts, eq(accounts.id, profiles.accountId))
      .where(and(eq(profiles.id, code.profileId), eq(profiles.type, 'human'))).limit(1);
    if (!identity) return null;
    return mintMobileSession(tx, code.profileId, identity.email, input.appId);
  });
  if (!result) return c.json({ error: 'Sign-in expired or was already used. Please try again.' }, 401);
  return c.json(result);
});
