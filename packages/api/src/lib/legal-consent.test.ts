/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing except `JWT_SECRET` env via
 * `vi.stubEnv`. Real `resolveLegalConsent`, `bindOAuthLegalConsent`,
 * `readOAuthLegalConsent`, Hono cookie serialization, and HMAC verification run.
 */
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  bindOAuthLegalConsent,
  CURRENT_PRIVACY_VERSION,
  CURRENT_TERMS_VERSION,
  OAUTH_LEGAL_COOKIE_NAME,
  readOAuthLegalConsent,
  resolveLegalConsent,
} from './legal-consent.js';

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'synthetic-legal-consent-secret-0123456789abcdef');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('resolveLegalConsent', () => {
  it('accepts explicit agreement and 18+ confirmation for current versions', () => {
    const now = new Date('2027-01-02T05:00:00.000Z');
    const resolved = resolveLegalConsent(
      {
        agreedToTerms: true,
        attestedAdult: true,
        termsVersion: CURRENT_TERMS_VERSION,
        privacyVersion: CURRENT_PRIVACY_VERSION,
      },
      now,
    );
    expect(resolved).toEqual({
      ok: true,
      consent: {
        termsVersion: CURRENT_TERMS_VERSION,
        privacyVersion: CURRENT_PRIVACY_VERSION,
        legalAgreedAt: now,
        ageAttestedAt: now,
      },
    });
  });

  it('refuses missing or false terms agreement or adult confirmation', () => {
    expect(resolveLegalConsent({})).toEqual({ ok: false, code: 'legal_consent_required' });
    expect(resolveLegalConsent({ agreedToTerms: true, attestedAdult: false })).toEqual({ ok: false, code: 'legal_consent_required' });
    expect(resolveLegalConsent({ agreedToTerms: false, attestedAdult: true })).toEqual({ ok: false, code: 'legal_consent_required' });
  });

  it('refuses outdated terms or privacy versions', () => {
    expect(resolveLegalConsent({ agreedToTerms: true, attestedAdult: true, termsVersion: '2026-11-18' })).toEqual({
      ok: false,
      code: 'legal_version_outdated',
    });
    expect(resolveLegalConsent({ agreedToTerms: true, attestedAdult: true, privacyVersion: '2026-11-18' })).toEqual({
      ok: false,
      code: 'legal_version_outdated',
    });
  });
});

describe('OAuth state-bound legal consent cookie', () => {
  const app = new Hono()
    .get('/bind/:provider/:state', (c) => {
      bindOAuthLegalConsent(c, c.req.param('provider') as 'google' | 'apple', c.req.param('state'), {
        httpOnly: true,
        sameSite: 'Lax',
        path: '/',
        secure: false,
        maxAge: 600,
      });
      return c.json({ ok: true });
    })
    .get('/read/:provider/:state', (c) => {
      const record = readOAuthLegalConsent(c, c.req.param('provider') as 'google' | 'apple', c.req.param('state'));
      return c.json({ record });
    });

  it('binds consent to exact provider and state, and rejects tampering or cross-state reuse', async () => {
    const start = await app.request('/bind/google/state-1?legalAccepted=1');
    const cookie = start.headers.getSetCookie().find((line) => line.startsWith(`${OAUTH_LEGAL_COOKIE_NAME}=`))!.split(';', 1)[0]!;

    const ok = await app.request('/read/google/state-1', { headers: { Cookie: cookie } });
    expect(await ok.json()).toMatchObject({
      record: { termsVersion: CURRENT_TERMS_VERSION, privacyVersion: CURRENT_PRIVACY_VERSION },
    });

    const wrongState = await app.request('/read/google/state-2', { headers: { Cookie: cookie } });
    expect(await wrongState.json()).toEqual({ record: null });

    const wrongProvider = await app.request('/read/apple/state-1', { headers: { Cookie: cookie } });
    expect(await wrongProvider.json()).toEqual({ record: null });

    const tampered = await app.request('/read/google/state-1', { headers: { Cookie: `${cookie}x` } });
    expect(await tampered.json()).toEqual({ record: null });
  });

  it('does not issue a cookie when legalAccepted is absent or version is outdated', async () => {
    const missing = await app.request('/bind/google/state-1');
    expect(missing.headers.getSetCookie().join('; ')).not.toContain(`${OAUTH_LEGAL_COOKIE_NAME}=${CURRENT_TERMS_VERSION}`);

    const outdated = await app.request('/bind/apple/state-1?legalAccepted=1&termsVersion=2026-11-18');
    expect(outdated.headers.getSetCookie().join('; ')).not.toContain(`${OAUTH_LEGAL_COOKIE_NAME}=${CURRENT_TERMS_VERSION}`);
  });
});
