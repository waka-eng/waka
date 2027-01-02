/**
 * Sign-up legal agreement and 18+ age attestation.
 *
 * Every new account records the exact Terms of Service and Privacy Policy
 * versions the person agreed to, when they agreed, and when they confirmed
 * they are 18 or older. Returning sign-ins (password, Google, Apple, passkey)
 * are never re-prompted or blocked here.
 *
 * OAuth flows (Google and Apple on the web) carry the person's agreement across
 * the provider redirect in a short-lived HttpOnly cookie bound by HMAC to that
 * round trip's `state`, so a cookie from another attempt or browser is ignored.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';

import { getJwtSecret } from './auth.js';

export const CURRENT_TERMS_VERSION = '2027-01-02';
export const CURRENT_PRIVACY_VERSION = '2027-01-02';
export const OAUTH_LEGAL_COOKIE_NAME = 'waka_oauth_legal';

export interface LegalConsentRecord {
  termsVersion: string;
  privacyVersion: string;
  legalAgreedAt: Date;
  ageAttestedAt: Date;
}

export type LegalConsentResolution =
  | { ok: true; consent: LegalConsentRecord }
  | { ok: false; code: 'legal_consent_required' | 'legal_version_outdated' };

export function resolveLegalConsent(
  input: {
    agreedToTerms?: boolean;
    attestedAdult?: boolean;
    termsVersion?: string;
    privacyVersion?: string;
  },
  now = new Date(),
): LegalConsentResolution {
  if (input.agreedToTerms !== true || input.attestedAdult !== true) {
    return { ok: false, code: 'legal_consent_required' };
  }
  if (
    (input.termsVersion !== undefined && input.termsVersion !== CURRENT_TERMS_VERSION)
    || (input.privacyVersion !== undefined && input.privacyVersion !== CURRENT_PRIVACY_VERSION)
  ) {
    return { ok: false, code: 'legal_version_outdated' };
  }
  return {
    ok: true,
    consent: {
      termsVersion: CURRENT_TERMS_VERSION,
      privacyVersion: CURRENT_PRIVACY_VERSION,
      legalAgreedAt: now,
      ageAttestedAt: now,
    },
  };
}

function legalConsentMac(
  provider: 'google' | 'apple',
  state: string,
  termsVersion: string,
  privacyVersion: string,
): string {
  return createHmac('sha256', getJwtSecret())
    .update(`waka.${provider}-legal\0${state}\0${termsVersion}\0${privacyVersion}`)
    .digest('base64url');
}

export function bindOAuthLegalConsent(
  c: Context,
  provider: 'google' | 'apple',
  state: string,
  cookieOptions: {
    httpOnly: boolean;
    sameSite: 'Lax';
    path: string;
    secure: boolean;
    maxAge: number;
  },
): void {
  if (c.req.query('legalAccepted') !== '1') {
    deleteCookie(c, OAUTH_LEGAL_COOKIE_NAME, { path: '/' });
    return;
  }
  const termsVersion = c.req.query('termsVersion');
  const privacyVersion = c.req.query('privacyVersion');
  if (
    (termsVersion !== undefined && termsVersion !== CURRENT_TERMS_VERSION)
    || (privacyVersion !== undefined && privacyVersion !== CURRENT_PRIVACY_VERSION)
  ) {
    deleteCookie(c, OAUTH_LEGAL_COOKIE_NAME, { path: '/' });
    return;
  }
  const mac = legalConsentMac(provider, state, CURRENT_TERMS_VERSION, CURRENT_PRIVACY_VERSION);
  setCookie(
    c,
    OAUTH_LEGAL_COOKIE_NAME,
    `${CURRENT_TERMS_VERSION}.${CURRENT_PRIVACY_VERSION}.${mac}`,
    cookieOptions,
  );
}

export function readOAuthLegalConsent(
  c: Context,
  provider: 'google' | 'apple',
  state: string,
  now = new Date(),
): LegalConsentRecord | null {
  const raw = getCookie(c, OAUTH_LEGAL_COOKIE_NAME);
  if (!raw || raw.length > 200) return null;
  const [termsVersion, privacyVersion, mac, ...rest] = raw.split('.');
  if (!termsVersion || !privacyVersion || !mac || rest.length > 0) return null;
  if (termsVersion !== CURRENT_TERMS_VERSION || privacyVersion !== CURRENT_PRIVACY_VERSION) return null;
  const expected = Buffer.from(legalConsentMac(provider, state, termsVersion, privacyVersion));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return {
    termsVersion,
    privacyVersion,
    legalAgreedAt: now,
    ageAttestedAt: now,
  };
}
