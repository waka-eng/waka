/**
 * SIGN IN WITH APPLE IN THE INSTALLED APP (iOS only).
 *
 * The system sheet (ASAuthorization, through the app's own tiny
 * `AppleSignIn` plugin: `ios/App/App/AppleSignInPlugin.swift`) proves the
 * person to Apple; the server proves the result:
 *
 *   1. the server makes a nonce for this one sign in (POST /auth/apple/nonce);
 *   2. the sheet is asked to have Apple sign its SHA-256 into the token;
 *   3. the token, the raw nonce and the name Apple gave (first time only) go
 *      to POST /auth/apple/native, which checks Apple's signature, the app's
 *      audience and the nonce, deletes the nonce, and answers a session;
 *   4. the session is adopted exactly as Google's handoff adopts one.
 *
 * Android has no Apple sheet, and App Review's equivalence rule is the App
 * Store's: Android keeps Google, and draws no Apple button.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { nativeSession, revokeRetiredNativeSessions } from '../api/transport';
import { apiPath, postJson } from '../api/http';
import type { AuthSessionResponse } from '../api/auth';
import { readStoredLocale, type SupportedLocale } from '../locales';
import { LEGAL_PRIVACY_VERSION, LEGAL_TERMS_VERSION } from '../../components/LegalLinks';
import { DEFAULT_REDIRECT, safeInAppPath } from '../sign-in-destination';

interface AppleAuthorization { identityToken: string; givenName?: string | null; familyName?: string | null }
const AppleSignIn = registerPlugin<{ authorize(input: { nonce: string }): Promise<AppleAuthorization> }>('AppleSignIn');

/** The person closed Apple's sheet: a choice, not a failure. */
export class AppleSignInCancelled extends Error { constructor() { super('Apple sign in was cancelled.'); this.name = 'AppleSignInCancelled'; } }

export function nativeAppleAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function signInWithAppleNatively(destination: string, locale: SupportedLocale = readStoredLocale(), legalAccepted = false): Promise<string> {
  if (!nativeAppleAvailable()) throw new Error('Apple sign in needs the iOS app.');
  const version = nativeSession.beginChange();
  const { nonce } = await postJson<{ nonce: string }>(apiPath('/auth/apple/nonce'), {}, 'Apple sign in could not start. Please try again.');
  let authorization: AppleAuthorization;
  try { authorization = await AppleSignIn.authorize({ nonce: await sha256Hex(nonce) }); }
  catch (error) {
    if ((error as { code?: unknown } | null)?.code === 'CANCELED') throw new AppleSignInCancelled();
    throw error;
  }
  if (version !== nativeSession.version) throw new Error('Sign-in was superseded.');
  const response = await postJson<AuthSessionResponse>(apiPath('/auth/apple/native'), {
    appId: import.meta.env.VITE_APP_ID, identityToken: authorization.identityToken, nonce,
    givenName: authorization.givenName ?? null, familyName: authorization.familyName ?? null, preferredLocale: locale,
    ...(legalAccepted ? {
      agreedToTerms: true,
      attestedAdult: true,
      termsVersion: LEGAL_TERMS_VERSION,
      privacyVersion: LEGAL_PRIVACY_VERSION,
    } : {}),
  }, 'Apple sign in could not finish. Please try again.');
  if (response.profile.type !== 'human' || response.profile.accountId !== response.account.id) throw new Error('Expected your personal profile.');
  try { await nativeSession.adopt(response.token, version); }
  catch (error) { void revokeRetiredNativeSessions(); throw error; }
  return safeInAppPath(destination) ?? DEFAULT_REDIRECT;
}
